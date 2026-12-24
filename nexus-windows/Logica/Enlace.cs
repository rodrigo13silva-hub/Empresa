using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Nexus;

/// <summary>
/// La conversación entre el computador y el celular que escucha y habla por él. Va por el cable, una línea JSON por mensaje.
/// Antes de obedecer, cada uno demuestra que conoce la clave que acordaron al vincularse, sin mandarla.
/// </summary>
public sealed class Enlace(Stream canal) : IDisposable
{
    public enum Estado { Listo, SinVincular, Rechazado }
    static readonly JsonSerializerOptions Llano = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    const int Largo = 200_000; // Ningún mensaje se acerca a esto: más largo es un error.
    readonly StreamReader entra = new(canal, new UTF8Encoding(false));
    readonly SemaphoreSlim turno = new(1);
    DateTime ultimo = DateTime.UtcNow;

    public static string Nonce() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));
    /// <summary>La demostración de quien habla. Lleva los dos números de esta conexión, así una respuesta vieja no sirve.</summary>
    public static string Prueba(byte[] clave, string quien, string delComputador, string delCelular) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(clave, Encoding.UTF8.GetBytes($"{quien}|{delComputador}|{delCelular}")));
    static bool Igual(string a, string b) => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    public async Task Enviar(JsonObject m)
    {
        var b = Encoding.UTF8.GetBytes(m.ToJsonString(Llano) + "\n");
        await turno.WaitAsync();
        try { await canal.WriteAsync(b); await canal.FlushAsync(); } finally { turno.Release(); }
    }

    async Task<JsonObject?> Recibir(CancellationToken fin)
    {
        var l = await entra.ReadLineAsync(fin);
        if (l == null || l.Length > Largo) return null;
        ultimo = DateTime.UtcNow;
        try { return JsonNode.Parse(l) as JsonObject; } catch (JsonException) { return null; }
    }
    static string De(JsonObject? m, string campo) => m?[campo] is JsonValue v && v.TryGetValue<string>(out var t) ? t : "";

    /// <summary>Comprueba que al otro lado está el celular vinculado.</summary>
    public async Task<Estado> Saludar(byte[]? clave, CancellationToken fin)
    {
        var mio = Nonce();
        await Enviar(new() { ["t"] = "hola", ["nonce"] = mio });
        var r = await Recibir(fin);
        if (De(r, "t") != "hola") return Estado.Rechazado;
        var suyo = De(r, "nonce");
        if (clave == null || suyo.Length < 32 || !Igual(De(r, "prueba"), Prueba(clave, "celular", mio, suyo))) return Estado.SinVincular;
        await Enviar(new() { ["t"] = "prueba", ["valor"] = Prueba(clave, "computador", mio, suyo) });
        return De(await Recibir(fin), "t") == "listo" ? Estado.Listo : Estado.Rechazado;
    }

    /// <summary>Propone una clave nueva. La persona tiene que aceptarla tocando el celular.</summary>
    public async Task<bool> Vincular(byte[] clave, CancellationToken fin)
    {
        await Enviar(new() { ["t"] = "vincular", ["clave"] = Convert.ToHexStringLower(clave) });
        return De(await Recibir(fin), "t") == "vinculado";
    }

    /// <summary>Entrega cada mensaje hasta que se corta. Con el cable puesto pero el otro lado mudo, también se da por cortado.</summary>
    public async Task Atender(Action<JsonObject> llega, TimeSpan mudo)
    {
        using var fin = new CancellationTokenSource();
        ultimo = DateTime.UtcNow;
        var pulso = Task.Run(async () =>
        {
            try
            {
                while (!fin.IsCancellationRequested)
                {
                    await Enviar(new() { ["t"] = "pulso" });
                    await Task.Delay(mudo / 4, fin.Token);
                    if (DateTime.UtcNow - ultimo > mudo) fin.Cancel();
                }
            }
            catch (Exception e) when (e is IOException or OperationCanceledException or ObjectDisposedException) { }
        });
        try { while (await Recibir(fin.Token) is { } m) llega(m); } // El pulso también trae noticias: la batería.
        catch (Exception e) when (e is IOException or OperationCanceledException or ObjectDisposedException) { }
        finally { fin.Cancel(); await pulso; }
    }

    public void Dispose() { canal.Dispose(); entra.Dispose(); }
}

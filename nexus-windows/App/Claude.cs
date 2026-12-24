using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace Nexus;

/// <summary>
/// Le pide búsquedas al Claude Code de la persona, el programa oficial de Anthropic sin modificar, con su propia sesión y plan.
/// Nexus nunca ve su clave. Claude solo recibe dos herramientas, buscar y leer páginas: no puede tocar el computador.
/// </summary>
static class Claude
{
    /// <summary>La prueba automática la cambia por un programa de mentira.</summary>
    public static string? Programa;
    static Process? andando;
    // Con una de estas, el uso se cobraría aparte en vez de salir del plan.
    static readonly string[] Pagadas = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"];

    static string? Encontrar()
    {
        if (Programa != null) return Programa;
        var casa = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return new[] { Path.Combine(casa, ".local", "bin"), Path.Combine(local, "Microsoft", "WinGet", "Links") }
            .Concat((Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries))
            .Select(c => Path.Combine(c.Trim('"'), "claude.exe")).FirstOrDefault(File.Exists);
    }

    static async Task<(int codigo, string salida, string error)> Correr(string programa, string[] argumentos, string entrada, TimeSpan tope, bool cancelable = false)
    {
        // Una carpeta vacía: ahí no hay archivos ni instrucciones que Claude pueda leer.
        var carpeta = Directory.CreateDirectory(Path.Combine(Datos.Carpeta, "claude")).FullName;
        var utf8 = new UTF8Encoding(false);
        var i = new ProcessStartInfo(programa, argumentos)
        {
            WorkingDirectory = carpeta, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardInputEncoding = utf8, StandardOutputEncoding = utf8, StandardErrorEncoding = utf8,
        };
        foreach (var p in Pagadas) i.Environment.Remove(p);
        using var proceso = Process.Start(i)!;
        if (cancelable) andando = proceso;
        try
        {
            var salida = proceso.StandardOutput.ReadToEndAsync();
            var error = proceso.StandardError.ReadToEndAsync();
            await proceso.StandardInput.WriteAsync(entrada);
            proceso.StandardInput.Close();
            using var reloj = new CancellationTokenSource(tope);
            try { await proceso.WaitForExitAsync(reloj.Token); }
            catch (OperationCanceledException) { proceso.Kill(true); return (-1, "", "tope"); }
            return (proceso.ExitCode, await salida, await error);
        }
        finally { if (cancelable) andando = null; }
    }

    /// <summary>«listo», «falta» si no está instalado, «cuenta» si no ha entrado, o «pagado» si su sesión no es la del plan.</summary>
    public static async Task<string> Estado()
    {
        if (Encontrar() is not { } programa) return "falta";
        try
        {
            var (_, salida, _) = await Correr(programa, ["auth", "status"], "", TimeSpan.FromSeconds(30));
            using var j = JsonDocument.Parse(salida);
            var como = j.RootElement.TryGetProperty("authMethod", out var a) ? a.GetString() : "none";
            return como switch { "claude.ai" => "listo", null or "none" => "cuenta", _ => "pagado" };
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or System.ComponentModel.Win32Exception or IOException) { Datos.Registro($"Claude: {e.Message}"); return "cuenta"; }
    }

    /// <summary>Devuelve los datos pedidos, o el motivo por el que no se pudo.</summary>
    public static async Task<(JsonElement? datos, string error)> Buscar(string pedido, string forma)
    {
        if (andando != null) return (null, "ocupado");
        var estado = await Estado();
        if (estado != "listo") return (null, estado);
        try
        {
            var (_, salida, error) = await Correr(Encontrar()!, ["-p", "--output-format", "json", "--json-schema", forma, "--model", "sonnet",
                "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch", "--permission-mode", "dontAsk",
                "--strict-mcp-config", "--setting-sources", "project", "--no-session-persistence"], pedido, TimeSpan.FromMinutes(10), true);
            if (error == "tope") return (null, "demora");
            if (salida.Length == 0) { Datos.Registro($"Claude: {error}"); return (null, "cancelado"); }
            return Leer(salida);
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or System.ComponentModel.Win32Exception or IOException) { Datos.Registro($"Claude: {e.Message}"); return (null, "nada"); }
    }
    static DateTime vista = DateTime.MinValue, fallo = DateTime.MinValue;
    /// <summary>Si se puede conversar con Claude ahora. Preguntarlo demora, así que se recuerda un rato.</summary>
    public static async Task<bool> Lista()
    {
        if (DateTime.UtcNow - vista < TimeSpan.FromMinutes(30)) return true;
        if (DateTime.UtcNow - fallo < TimeSpan.FromMinutes(5)) return false; // Recién no pudo: no se pierde tiempo en cada frase.
        // «auth status» dice que hay cuenta aunque la sesión esté vencida: solo una pregunta de verdad lo comprueba.
        var sirve = await Estado() == "listo" && (await Conversar("Responde solo ok.", "ok", """{"type":"object","properties":{"ok":{"type":"string"}},"required":["ok"]}""", false, TimeSpan.FromSeconds(30))).error == "";
        if (!sirve) fallo = DateTime.UtcNow;
        return sirve;
    }

    /// <summary>Una pregunta corta, con respuesta en segundos. Sin herramientas no puede ni buscar; con «busca» solo lee la web.</summary>
    public static async Task<(JsonElement? datos, string error)> Conversar(string instrucciones, string pedido, string forma, bool busca, TimeSpan tope)
    {
        if (Encontrar() is not { } programa) return (null, "falta");
        try
        {
            List<string> a = ["-p", "--output-format", "json", "--json-schema", forma, "--model", busca ? "sonnet" : "haiku", "--tools", busca ? "WebSearch" : ""];
            if (busca) a.AddRange(["--allowedTools", "WebSearch"]);
            a.AddRange(["--permission-mode", "dontAsk", "--strict-mcp-config", "--setting-sources", "project", "--no-session-persistence", "--system-prompt", instrucciones]);
            var reloj = Stopwatch.StartNew();
            var (_, salida, error) = await Correr(programa, [.. a], pedido, tope);
            Datos.Registro($"Claude: contestó en {reloj.ElapsedMilliseconds} ms{(error == "tope" ? ", muy tarde" : "")}");
            if (error == "tope") return (null, "demora");
            if (Leer(salida) is var (datos, falla) && falla.Length > 0) { (vista, fallo) = (DateTime.MinValue, DateTime.UtcNow); return (null, falla); }
            vista = DateTime.UtcNow;
            return (datos, "");
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or System.ComponentModel.Win32Exception or IOException) { Datos.Registro($"Claude: {e.Message}"); (vista, fallo) = (DateTime.MinValue, DateTime.UtcNow); return (null, "nada"); }
    }

    static (JsonElement? datos, string error) Leer(string salida)
    {
        using var j = JsonDocument.Parse(salida);
        var r = j.RootElement;
        var mal = r.TryGetProperty("is_error", out var m) && m.GetBoolean();
        if (!mal && r.TryGetProperty("structured_output", out var datos) && datos.ValueKind == JsonValueKind.Object) return (datos.Clone(), "");
        var dijo = r.TryGetProperty("result", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString()! : "";
        Datos.Registro($"Claude: {dijo}");
        return (null, dijo.Contains("limit", StringComparison.OrdinalIgnoreCase) ? "limite" : dijo.Contains("authenticate", StringComparison.OrdinalIgnoreCase) || dijo.Contains("expired", StringComparison.OrdinalIgnoreCase) || dijo.Contains("login", StringComparison.OrdinalIgnoreCase) ? "cuenta" : "nada");
    }

    public static void Cancelar() { try { andando?.Kill(true); } catch (InvalidOperationException) { /* ya terminó */ } }

    /// <summary>Abre una ventana a la vista que instala Claude Code, si falta, y pide entrar con la cuenta en el navegador.</summary>
    public static void Preparar()
    {
        fallo = DateTime.MinValue;
        var entrar = Encontrar() is { } p ? $"& '{p.Replace("'", "''")}' auth login" : "irm https://claude.ai/install.ps1 | iex; & \"$HOME\\.local\\bin\\claude.exe\" auth login";
        Process.Start(new ProcessStartInfo("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", entrar + "; Read-Host 'Listo. Presiona Enter y vuelve a Nexus'"]) { UseShellExecute = true })?.Dispose();
    }
}

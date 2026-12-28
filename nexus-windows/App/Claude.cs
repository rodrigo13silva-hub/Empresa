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
    static bool ocupado, cancelada;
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

    static Process Abrir(string programa, IEnumerable<string> argumentos)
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
        return Process.Start(i)!;
    }

    static async Task<(int codigo, string salida, string error)> Correr(string programa, string[] argumentos, string entrada, TimeSpan tope, bool cancelable = false)
    {
        using var proceso = Abrir(programa, argumentos);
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

    /// <summary>Un trabajo largo, de a uno. Devuelve los datos pedidos, o el motivo por el que no se pudo. Sin «web», Claude no tiene ninguna herramienta.</summary>
    public static async Task<(JsonElement? datos, string error)> Buscar(string pedido, string forma, bool web = true)
    {
        if (ocupado) return (null, "ocupado");
        (ocupado, cancelada) = (true, false);
        try
        {
            var estado = await Estado();
            if (estado != "listo") return (null, estado);
            if (cancelada) return (null, "cancelado");
            string[] usa = web ? ["--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch"] : ["--tools", ""];
            var (_, salida, error) = await Correr(Encontrar()!, ["-p", "--output-format", "json", "--json-schema", forma, "--model", "sonnet",
                .. usa, "--permission-mode", "dontAsk",
                "--strict-mcp-config", "--setting-sources", "project", "--no-session-persistence"], pedido, TimeSpan.FromMinutes(10), true);
            if (error == "tope") return (null, "demora");
            if (salida.Length == 0) { Datos.Registro($"Claude: {error}"); return (null, cancelada ? "cancelado" : "nada"); }
            return Leer(salida);
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or System.ComponentModel.Win32Exception or IOException) { Datos.Registro($"Claude: {e.Message}"); return (null, "nada"); }
        finally { ocupado = false; }
    }
    static DateTime vista = DateTime.MinValue, fallo = DateTime.MinValue;
    static Task<bool>? probando;
    /// <summary>Si se puede conversar con Claude ahora. Si ya contestó una vez, se confía hasta que falle: comprobarlo de nuevo hacía esperar cuatro segundos a quien hablaba.</summary>
    public static Task<bool> Lista()
    {
        if (vista != DateTime.MinValue) return Task.FromResult(true);
        // Varios preguntan a la vez al empezar una frase: basta una comprobación para todos.
        lock (Llave) return probando is { IsCompleted: false } ya ? ya : probando = Probar();
    }
    static async Task<bool> Probar()
    {
        if (DateTime.UtcNow - fallo < TimeSpan.FromMinutes(5)) return false; // Recién no pudo: no se pierde tiempo en cada frase.
        // «auth status» dice que hay cuenta aunque la sesión esté vencida: solo una pregunta de verdad lo comprueba.
        var sirve = await Estado() == "listo" && (await Conversar("Responde solo ok.", "ok", """{"type":"object","properties":{"ok":{"type":"string"}},"required":["ok"]}""", false, TimeSpan.FromSeconds(30))).error == "";
        if (!sirve) fallo = DateTime.UtcNow;
        return sirve;
    }

    // Abrir el programa toma unos dos segundos. Se deja abierto mientras la persona termina de hablar, y así contesta en cerca de uno.
    static readonly Lock Llave = new();
    static Process? abierto;
    static string para = "";
    static System.Threading.Timer? olvido;
    public static void Calentar(string instrucciones, string forma, bool busca, bool mira = false)
    {
        if (Encontrar() is not { } programa) return;
        lock (Llave)
        {
            var esta = $"{busca}|{mira}|{forma}|{instrucciones}";
            if (abierto is { HasExited: false } && para == esta) return;
            Matar(abierto);
            abierto = null;
            List<string> a = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--json-schema", forma, "--model", busca || mira ? "sonnet" : "haiku", "--tools", busca ? "WebSearch" : ""];
            if (busca) a.AddRange(["--allowedTools", "WebSearch"]);
            a.AddRange(["--permission-mode", "dontAsk", "--strict-mcp-config", "--setting-sources", "project", "--no-session-persistence", "--system-prompt", instrucciones]);
            try { abierto = Abrir(programa, a); } catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { Datos.Registro($"Claude: {e.Message}"); return; }
            abierto.ErrorDataReceived += (_, _) => { };
            abierto.BeginErrorReadLine();
            para = esta;
            // Si al final no hizo falta, no se queda ocupando memoria.
            olvido?.Dispose();
            olvido = new(_ => Enfriar(), null, TimeSpan.FromMinutes(3), Timeout.InfiniteTimeSpan);
        }
    }
    public static void Enfriar() { lock (Llave) { Matar(abierto); abierto = null; } }
    static void Matar(Process? p)
    {
        if (p == null) return;
        try { if (!p.HasExited) p.Kill(true); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or AggregateException) { /* ya terminó */ }
        p.Dispose();
    }

    /// <summary>Una pregunta corta, con respuesta en segundos. Sin herramientas no puede ni buscar; con «busca» solo lee la web.</summary>
    public static async Task<(JsonElement? datos, string error)> Conversar(string instrucciones, string pedido, string forma, bool busca, TimeSpan tope, byte[]? foto = null)
    {
        Process? p = null;
        try
        {
            Calentar(instrucciones, forma, busca, foto != null);
            lock (Llave) { p = abierto; abierto = null; }
            if (p == null) return (null, "falta");
            var reloj = Stopwatch.StartNew();
            object contenido = foto == null ? pedido : new object[] { new { type = "image", source = new { type = "base64", media_type = "image/jpeg", data = Convert.ToBase64String(foto) } }, new { type = "text", text = pedido } };
            await p.StandardInput.WriteLineAsync(JsonSerializer.Serialize(new { type = "user", message = new { role = "user", content = contenido } }));
            p.StandardInput.Close();
            var salida = "";
            using var corte = new CancellationTokenSource(tope);
            try { while (await p.StandardOutput.ReadLineAsync(corte.Token) is { } l) if (l.StartsWith('{') && l.Contains("\"type\":\"result\"")) { salida = l; break; } }
            catch (OperationCanceledException) { Datos.Registro("Claude: no contestó a tiempo"); return (null, "demora"); }
            Datos.Registro($"Claude: contestó en {reloj.ElapsedMilliseconds} ms");
            if (salida.Length == 0) { (vista, fallo) = (DateTime.MinValue, DateTime.UtcNow); return (null, "nada"); }
            if (Leer(salida) is var (datos, falla) && falla.Length > 0) { (vista, fallo) = (DateTime.MinValue, DateTime.UtcNow); return (null, falla); }
            vista = DateTime.UtcNow;
            return (datos, "");
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or System.ComponentModel.Win32Exception or IOException) { Datos.Registro($"Claude: {e.Message}"); (vista, fallo) = (DateTime.MinValue, DateTime.UtcNow); return (null, "nada"); }
        finally { Matar(p); }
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

    public static void Cancelar() { cancelada = true; try { andando?.Kill(true); } catch (InvalidOperationException) { /* ya terminó */ } }

    /// <summary>Abre una ventana a la vista que instala Claude Code, si falta, y pide entrar con la cuenta en el navegador.</summary>
    public static void Preparar()
    {
        fallo = DateTime.MinValue;
        var entrar = Encontrar() is { } p ? $"& '{p.Replace("'", "''")}' auth login" : "irm https://claude.ai/install.ps1 | iex; & \"$HOME\\.local\\bin\\claude.exe\" auth login";
        Process.Start(new ProcessStartInfo("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", entrar + "; Read-Host 'Listo. Presiona Enter y vuelve a Nexus'"]) { UseShellExecute = true })?.Dispose();
    }
}

using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Nexus;

/// <summary>La página de Nexus, la misma del celular: ahí viven la conversación, los datos de la empresa y el vínculo entre equipos.</summary>
sealed class Cerebro : Form
{
    /// <summary>Solo la prueba automática la cambia, para usar la página del repositorio antes de publicarla.</summary>
    public static string Pagina = "https://rodrigo13silva-hub.github.io/Empresa/";
    readonly WebView2 web = new() { Dock = DockStyle.Fill };
    readonly ConcurrentDictionary<int, TaskCompletionSource<JsonElement>> esperas = new();
    int serie;
    bool listo, salir;
    public Func<string, float, Task>? Hablar;
    public Action? Callar;
    public Action<string, float>? Adelantar;
    /// <summary>Suelta: la página no hizo una pregunta, espera cualquier pedido.</summary>
    public Func<bool, Task<string>>? Dictar;
    public Action? DejarDeDictar;
    public Func<bool>? Libre;
    /// <summary>La página avisó que no supo qué responder a la última pregunta.</summary>
    public string Duda { get; set; } = "";

    public Cerebro()
    {
        Text = "Nexus";
        Icon = Nexus.Icono();
        Size = new(1280, 820);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(web);
        FormClosing += (_, e) => { if (salir || e.CloseReason != CloseReason.UserClosing) return; e.Cancel = true; Hide(); };
    }
    public void Terminar() { salir = true; Close(); }

    public async Task Partir()
    {
        try
        {
            _ = Handle;
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Datos.Carpeta, "pagina"),
                new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows" });
            await web.EnsureCoreWebView2Async(env);
            var c = web.CoreWebView2;
            using var s = new StreamReader(typeof(Cerebro).Assembly.GetManifestResourceStream("puente.js")!);
            await c.AddScriptToExecuteOnDocumentCreatedAsync(await s.ReadToEndAsync());
            c.WebMessageReceived += Llego;
            // En esta ventana solo vive Nexus. Lo demás se abre en el navegador de la persona.
            c.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith(Pagina)) { e.Cancel = true; AbrirAfuera(e.Uri); } };
            c.NewWindowRequested += (_, e) => { e.Handled = true; AbrirAfuera(e.Uri); };
            // Default: Windows le pregunta a la persona. El portapapeles, además, solo si acaba de tocar algo.
            c.PermissionRequested += (_, e) => e.State = Pagina.StartsWith(e.Uri) && (e.PermissionKind is CoreWebView2PermissionKind.Geolocation or CoreWebView2PermissionKind.Camera || e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && e.IsUserInitiated) ? CoreWebView2PermissionState.Default : CoreWebView2PermissionState.Deny;
            c.NavigationCompleted += (_, e) => { listo = e.IsSuccess; if (!e.IsSuccess) { Datos.Registro($"Página: {e.WebErrorStatus}"); _ = Reintentar(); } };
            c.Navigate(Pagina);
        }
        catch (Exception e) { Datos.Registro($"Página: {e.Message}"); }
    }
    async Task Reintentar() { await Task.Delay(60000); if (!listo) web.CoreWebView2?.Navigate(Pagina); }
    static void AbrirAfuera(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme is "https" or "http" or "mailto" or "tel") Process.Start(new ProcessStartInfo(u!.AbsoluteUri) { UseShellExecute = true })?.Dispose();
    }

    void Enviar(object m) => web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(m));
    async void Llego(object? _, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!e.Source.StartsWith(Pagina)) return;
        try
        {
            using var doc = JsonDocument.Parse(e.TryGetWebMessageAsString());
            var m = doc.RootElement.Clone();
            var id = m.TryGetProperty("id", out var i) ? i.GetInt32() : 0;
            switch (m.GetProperty("t").GetString())
            {
                case "hablar": if (Hablar != null) await Hablar(m.GetProperty("texto").GetString()!, m.GetProperty("ritmo").GetSingle()); Enviar(new { t = "hablado", id }); break;
                case "adelantar": Adelantar?.Invoke(m.GetProperty("texto").GetString()!, m.GetProperty("ritmo").GetSingle()); break;
                case "callar": Callar?.Invoke(); break;
                case "dictar": Enviar(new { t = "dictado", id, texto = Dictar == null ? "" : await Dictar(m.TryGetProperty("suelta", out var s) && s.GetBoolean()) }); break;
                case "dictar-fin": DejarDeDictar?.Invoke(); break;
                case "libre": Enviar(new { t = "libre", id, r = Libre?.Invoke() ?? true }); break;
                case "boletin": Enviar(new { t = "boletin", id, r = Datos.Boletin() }); break;
                case "claude": Enviar(new { t = "claude", id, r = await ConClaude(m) }); break;
                case "dudas":
                    foreach (var d in m.GetProperty("lista").EnumerateArray())
                        Datos.NoPudo(d.GetProperty("text").GetString()!, "El celular no supo responder", "celular", DateTimeOffset.FromUnixTimeMilliseconds((long)d.GetProperty("at").GetDouble()).LocalDateTime, d.GetProperty("count").GetInt32());
                    break;
                case "persona": Persona = m.GetProperty("texto").GetString()!; break;
                case "duda": Duda = m.GetProperty("texto").GetString()!; break;
                case "respondida" or "celular" or "conoce" or "clientes": if (esperas.TryRemove(id, out var t)) t.TrySetResult(m); break;
            }
        }
        catch (Exception x) { Datos.Registro($"Mensaje de la página: {x.Message}"); }
    }

    static async Task<object> ConClaude(JsonElement m)
    {
        switch (m.GetProperty("que").GetString())
        {
            case "estado": return new { estado = await Claude.Estado() };
            case "preparar": Claude.Preparar(); return new { };
            case "cancelar": Claude.Cancelar(); return new { };
            case "buscar":
                var (datos, error) = await Claude.Buscar(m.GetProperty("pedido").GetString()!, m.GetProperty("forma").GetRawText());
                return new { datos, error };
            case "entender": // Una pregunta corta, sin herramientas ni búsqueda.
                if (!await Claude.Lista()) return new { error = "falta" };
                var (entendido, falla) = await Claude.Conversar(m.GetProperty("instrucciones").GetString()!, m.GetProperty("pedido").GetString()!, m.GetProperty("forma").GetRawText(), false, TimeSpan.FromSeconds(8));
                return new { datos = entendido, error = falla };
            case "contar": // Una historia o una respuesta completa. Puede buscar en la web, y nada más.
                if (!await Claude.Lista()) return new { error = await Claude.Estado() is var e && e == "listo" ? "nada" : e };
                var (contado, motivo) = await Claude.Conversar(m.GetProperty("instrucciones").GetString()!, m.GetProperty("pedido").GetString()!, m.GetProperty("forma").GetRawText(), true, TimeSpan.FromSeconds(100));
                return new { datos = contado, error = motivo };
            default: return new { error = "nada" };
        }
    }

    async Task<JsonElement?> Pedir(string que, string texto, int segundos)
    {
        if (!listo) return null;
        var id = ++serie;
        var t = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        esperas[id] = t;
        Enviar(new { t = que, id, texto });
        if (await Task.WhenAny(t.Task, Task.Delay(segundos * 1000)) == t.Task) return await t.Task;
        esperas.TryRemove(id, out _);
        return null;
    }
    /// <summary>Lo que la persona ha contado de sí misma. Queda en sus equipos y acompaña lo que se le pregunta a su Claude.</summary>
    public string Persona { get; private set; } = "";
    /// <summary>La última respuesta abrió una pantalla.</summary>
    public bool Mostro { get; private set; }
    /// <summary>Responde con lo que sabe Nexus. False si la página no está o no se hizo cargo.</summary>
    public async Task<bool> Preguntar(string texto)
    {
        (Duda, Mostro) = ("", false);
        if (await Pedir("preguntar", texto, 300) is not { } r || !r.GetProperty("tomada").GetBoolean()) return false;
        if (Mostro = r.GetProperty("ver").GetBoolean()) Ver();
        return true;
    }
    /// <summary>Qué haría la página con esta frase, sin hacerlo. Vacío si no la conoce o si no está.</summary>
    public async Task<string> Conoce(string texto) => await Pedir("conocer", texto, 3) is { } r && r.GetProperty("que").GetString() is { } q && q is not ("unknown" or "nothing") ? q : "";
    /// <summary>Busca empresas con el Claude de la persona y las guarda en Clientes nuevos. Puede tardar varios minutos. Null si la página no está.</summary>
    public async Task<string?> Clientes(string que, string donde) => await Pedir("clientes", JsonSerializer.Serialize(new { que, donde }), 660) is { } r ? r.GetProperty("r").GetString() : null;
    public void IrA(string lugar) { if (listo) Enviar(new { t = "ir", texto = lugar }); Ver(); }
    public async Task<string> AlCelular(string texto) => await Pedir("celular", texto, 75) is { } r ? r.GetProperty("r").GetString()! : listo ? "sin-respuesta" : "sin-pagina";
    public void Ver() { Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Win.AlFrente(Handle); }
}

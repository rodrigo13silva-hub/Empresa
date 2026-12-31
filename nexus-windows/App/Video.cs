using System.Windows.Automation;
using NAudio.CoreAudioApi;

namespace Nexus;

/// <summary>Reproduce un video en la página de YouTube del navegador de la persona, tocando el primer resultado igual que lo haría su mano.</summary>
static class Video
{
    public static string Sitio = "https://www.youtube.com";
    /// <summary>Cómo se abre una página. Las pruebas lo cambian para elegir navegador.</summary>
    public static Action<string> Abrir = url => System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true })?.Dispose();

    static readonly string[] Navegadores = ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi"];

    public static void Buscar(string que) => Abrir($"{Sitio}/results?search_query={Uri.EscapeDataString(que)}");

    /// <summary>Busca y pone el primer video. Devuelve su nombre, o null si no pudo tocarlo: en ese caso los resultados quedan a la vista.</summary>
    public static async Task<string?> Poner(string que)
    {
        if (await Task.Run(YaSuena)) Win.Teclas([Win.Codigos["medio-pausa"]]); // Dos videos a la vez no se entienden.
        Buscar(que);
        var reloj = System.Diagnostics.Stopwatch.StartNew();
        var antes = "";
        while (reloj.Elapsed < TimeSpan.FromSeconds(20))
        {
            await Task.Delay(500);
            var tarea = Task.Run(() => Mirar(que));
            if (await Task.WhenAny(tarea, Task.Delay(8000)) != tarea) return null;
            if (await tarea is not { } v) continue;
            // La página va apareciendo de a poco: se toca cuando el primero ya no cambia.
            if (v.Es.Url != antes) { antes = v.Es.Url; continue; }
            Win.AlFrente(v.Ventana);
            var toque = Task.Run(() => Tocar(v.Cosa));
            if (await Task.WhenAny(toque, Task.Delay(4000)) == toque && !await toque) return null;
            return v.Es.Nombre;
        }
        return null;
    }

    static (nint Ventana, AutomationElement Cosa, Enlazado Es)? Mirar(string que)
    {
        var busca = Texto.Plano(que);
        foreach (var h in Win.Ventanas())
        {
            var titulo = Win.Titulo(h);
            if (!titulo.Contains("YouTube") || !Texto.Plano(titulo).Contains(busca) || !Navegadores.Contains(Win.Programa(h).ToLowerInvariant())) continue;
            try { if (Leer(h) is { } v) return (h, v.Cosa, v.Es); }
            catch (Exception e) when (e is ElementNotAvailableException or System.Runtime.InteropServices.COMException or ArgumentException or InvalidOperationException) { }
        }
        return null;
    }

    static (AutomationElement Cosa, Enlazado Es)? Leer(nint ventana)
    {
        var pide = new CacheRequest { TreeScope = TreeScope.Element };
        foreach (var p in new[] { AutomationElement.NameProperty, AutomationElement.BoundingRectangleProperty, AutomationElement.ControlTypeProperty, ValuePattern.ValueProperty }) pide.Add(p);
        using var _ = pide.Activate();
        static string Url(AutomationElement x) => x.GetCachedPropertyValue(ValuePattern.ValueProperty) as string ?? "";
        PropertyCondition Tipo(ControlType t) => new(AutomationElement.ControlTypeProperty, t);
        foreach (AutomationElement pagina in AutomationElement.FromHandle(ventana).FindAll(TreeScope.Descendants, Tipo(ControlType.Document)))
        {
            // Otra pestaña con el mismo nombre puede ser el video de la vez anterior.
            if (!Url(pagina).StartsWith($"{Sitio}/results?")) continue;
            var cosas = new Dictionary<Enlazado, AutomationElement>();
            var enlaces = new List<Enlazado>();
            var avisos = new List<(int, int)>();
            foreach (AutomationElement x in pagina.FindAll(TreeScope.Descendants, new OrCondition(Tipo(ControlType.Hyperlink), Tipo(ControlType.Text))))
            {
                var r = x.Cached.BoundingRectangle;
                var (arriba, abajo) = r.IsEmpty ? (0, 0) : ((int)r.Top, (int)r.Bottom);
                var nombre = x.Cached.Name ?? "";
                if (x.Cached.ControlType == ControlType.Text) { if (abajo > arriba && Videos.EsAviso(nombre)) avisos.Add((arriba, abajo)); continue; }
                var e = new Enlazado(nombre, Url(x), arriba, abajo);
                enlaces.Add(e);
                cosas.TryAdd(e, x);
            }
            if (Videos.Elegir(enlaces, avisos, Sitio) is { } es) return (cosas[es], es);
        }
        return null;
    }

    static bool Tocar(AutomationElement cosa)
    {
        try { ((InvokePattern)cosa.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); return true; }
        catch (Exception e) when (e is ElementNotAvailableException or System.Runtime.InteropServices.COMException or InvalidOperationException) { Datos.Registro($"Video: {e.Message}"); return false; }
    }

    /// <summary>Si hay un YouTube abierto y su navegador está sonando ahora.</summary>
    static bool YaSuena()
    {
        try
        {
            if (!Win.Ventanas().Any(h => Win.Titulo(h).Contains("YouTube"))) return false;
            using var lista = new MMDeviceEnumerator();
            using var parlante = lista.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var sesiones = parlante.AudioSessionManager.Sessions;
            for (var i = 0; i < sesiones.Count; i++)
            {
                using var s = sesiones[i];
                if (s.AudioMeterInformation.MasterPeakValue < 0.001f) continue;
                using var p = System.Diagnostics.Process.GetProcessById((int)s.GetProcessID);
                if (Navegadores.Contains(p.ProcessName.ToLowerInvariant())) return true;
            }
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or ArgumentException or InvalidOperationException) { }
        return false;
    }
}

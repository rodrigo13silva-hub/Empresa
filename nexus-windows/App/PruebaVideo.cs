using System.Diagnostics;
using System.Net;
using System.Text;

namespace Nexus;

static partial class Prueba
{
    // Una página que se comporta como la de resultados: aparece de a poco, con un aviso pagado y un corto antes del primer video.
    const string Resultados = """
        <!doctype html><meta charset="utf-8"><title>YouTube</title><body><div id="r">Cargando</div><script>
        const q = new URLSearchParams(location.search).get('search_query');
        const fila = (v, t, aviso) => `<div style="height:120px"><a href="${v}"><img width="100" height="60" alt=""></a>${aviso ? '<span>Patrocinado</span>' : ''}<h3><a href="${v}">${t}</a></h3></div>`;
        setTimeout(() => { document.title = q + ' - YouTube'; }, 300);
        setTimeout(() => { document.getElementById('r').innerHTML = fila('/watch?v=aviso000000', 'Compra esto', true) + fila('/shorts/corto000000', 'Un corto') + fila('/watch?v=bueno000000', 'El video pedido') + fila('/watch?v=otro0000000', 'Otro video'); }, 1500);
        </script>
        """;
    const string Reproductor = """
        <!doctype html><meta charset="utf-8"><title>El video pedido - YouTube</title><body>Video<script>
        const v = new URLSearchParams(location.search).get('v');
        // Un segundo de tono, con sonido: el navegador solo lo deja sonar si alguien tocó la página.
        const n = 8000, b = new Uint8Array(44 + n), d = new DataView(b.buffer), s = (p, t) => [...t].forEach((c, i) => b[p + i] = c.charCodeAt(0));
        s(0, 'RIFF'); d.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); s(36, 'data'); d.setUint32(40, n, true);
        for (let i = 0; i < n; i++) b[44 + i] = 128 + 40 * Math.sin(i / 3);
        new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))).play().then(() => 'suena', e => e.name).then(r => fetch(`/fue?v=${v}&r=${r}`));
        </script>
        """;

    /// <summary>De la voz al video sonando, en los navegadores de verdad de este Windows y con una página de mentira: no toca YouTube.</summary>
    static async Task PonerVideo(Func<string, int, Task<(string dijo, double demora)>> oye)
    {
        var (sitio, abrir) = (Video.Sitio, Video.Abrir);
        Video.Sitio = "http://localhost:8017";
        using var servidor = new HttpListener();
        servidor.Prefixes.Add(Video.Sitio + "/");
        servidor.Start();
        var fue = "";
        _ = Task.Run(async () =>
        {
            while (servidor.IsListening)
                try
                {
                    var c = await servidor.GetContextAsync();
                    var ruta = c.Request.Url!;
                    if (ruta.AbsolutePath == "/fue") fue = ruta.Query;
                    var b = Encoding.UTF8.GetBytes(ruta.AbsolutePath == "/results" ? Resultados : ruta.AbsolutePath == "/watch" ? Reproductor : "");
                    c.Response.ContentType = "text/html; charset=utf-8";
                    c.Response.OutputStream.Write(b);
                    c.Response.Close();
                }
                catch (Exception e) when (e is HttpListenerException or ObjectDisposedException) { }
        });
        foreach (var (nombre, programa) in new[] { ("Edge", @"Microsoft\Edge\Application\msedge.exe"), ("Chrome", @"Google\Chrome\Application\chrome.exe") })
        {
            var exe = new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 }.Select(f => Path.Combine(Environment.GetFolderPath(f), programa)).FirstOrDefault(File.Exists);
            if (exe == null) { Es(false, $"No está {nombre} para probar el video"); continue; }
            var perfil = Directory.CreateTempSubdirectory().FullName;
            Process? abierto = null;
            Video.Abrir = url =>
            {
                var i = new ProcessStartInfo(exe) { UseShellExecute = false };
                foreach (var a in new[] { "--no-first-run", "--no-default-browser-check", $"--user-data-dir={perfil}", url }) i.ArgumentList.Add(a);
                abierto = Process.Start(i);
            };
            fue = "";
            var reloj = Stopwatch.StartNew();
            var (dijo, _) = await oye("Oye Nexus, reproduce un video de volcanes en YouTube", 25);
            for (var i = 0; i < 40 && fue == ""; i++) await Task.Delay(250);
            Es(fue == "?v=bueno000000&r=suena", $"Pone el video en {nombre} y suena ({reloj.Elapsed.TotalSeconds:0.0} s): {fue} {dijo}");
            try { abierto?.Kill(true); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
            await Task.Delay(1000);
        }
        (Video.Sitio, Video.Abrir) = (sitio, abrir);
        servidor.Stop();
    }
}

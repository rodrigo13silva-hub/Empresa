using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using Microsoft.Win32;

namespace Nexus;

/// <summary>Mantiene andando el modelo de lenguaje dentro del computador, y elige el tamaño según el equipo.</summary>
sealed class Cabeza : IDisposable
{
    readonly HttpClient web = new() { Timeout = TimeSpan.FromSeconds(60) };
    Process? motor;
    int caidas;
    bool cerrado, partio;
    public Mente? Mente { get; private set; }

    static double Gigas(long b) => b / 1073741824.0;
    static double Memoria => Gigas(GC.GetGCMemoryInfo().TotalAvailableMemoryBytes);
    /// <summary>La memoria de la mejor tarjeta gráfica, según Windows.</summary>
    static double Grafica()
    {
        var mejor = 0L;
        using var clase = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}");
        foreach (var n in clase?.GetSubKeyNames().Where(x => x.All(char.IsDigit)) ?? [])
            try { using var k = clase!.OpenSubKey(n); if (k?.GetValue("HardwareInformation.qwMemorySize") is long v) mejor = Math.Max(mejor, v); }
            catch (System.Security.SecurityException) { }
        return Gigas(mejor);
    }

    static string? Elegido => Datos.Ajustes.Mente switch { "no" => null, "grande" => Modelos.Grande, "chica" => Modelos.Chica, _ => Memoria >= 14 ? Modelos.Grande : Memoria >= 7 ? Modelos.Chica : null };
    readonly SemaphoreSlim turno = new(1);

    /// <summary>Deja el modelo bajado, sin cargarlo: sirve el día que no haya internet.</summary>
    public async Task Preparar(Action<string> avisa)
    {
        Datos.Registro("Pienso con Claude: el modelo del computador queda sin cargar");
        await turno.WaitAsync();
        try { Matar(); if (Elegido is { } modelo) await Modelos.PrepararMente(modelo, avisa); }
        catch (Exception e) { Datos.Registro($"Modelo: {e.Message}"); }
        finally { turno.Release(); }
    }

    /// <summary>Carga el modelo, una sola vez aunque se pida de nuevo.</summary>
    public async Task Partir(Action<string> avisa)
    {
        if (partio) return;
        partio = true;
        await turno.WaitAsync(); // Si todavía se está bajando, lo espera: dos descargas a la vez dañan el archivo.
        try
        {
            if (cerrado) return;
            var (memoria, grafica, nucleos) = (Memoria, Grafica(), Environment.ProcessorCount);
            var modelo = Elegido;
            Datos.Registro($"Equipo: {memoria:0.0} GB de memoria, {grafica:0.0} GB de gráfica, {nucleos} núcleos. Modelo: {modelo ?? "ninguno"}");
            if (modelo == null) return;
            await Modelos.PrepararMente(modelo, avisa);
            Matar(); // Uno que haya quedado de una partida anterior.
            await Levantar(modelo, grafica >= 7.5);
        }
        catch (Exception e) { Datos.Registro($"Modelo: {e.Message}"); }
        finally { turno.Release(); }
    }

    static string Pid => Path.Combine(Datos.Carpeta, "mente.pid");
    static void Matar()
    {
        try
        {
            if (!File.Exists(Pid) || !int.TryParse(File.ReadAllText(Pid), out var id)) return;
            using var p = Process.GetProcessById(id);
            if (p.ProcessName == "llama-server" && p.MainModule?.FileName.StartsWith(Modelos.Carpeta) == true) { p.Kill(); p.WaitForExit(3000); }
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or IOException or System.ComponentModel.Win32Exception) { }
    }

    async Task Levantar(string modelo, bool grafica)
    {
        using (var libre = new TcpListener(IPAddress.Loopback, 0))
        {
            libre.Start();
            Puerto = ((IPEndPoint)libre.LocalEndpoint).Port;
        }
        // Solo atiende a este computador, y con una clave distinta en cada partida.
        var clave = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16));
        var i = new ProcessStartInfo(Modelos.Ruta("mente/llama-server.exe")) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Modelos.Ruta("mente") };
        foreach (var a in new[] { "-m", Modelos.Ruta(modelo), "--host", "127.0.0.1", "--port", $"{Puerto}", "-c", "6144", "--parallel", "1", "--jinja", "--reasoning-budget", "0", "--no-webui",
            "-ngl", grafica ? "99" : "0", "-t", $"{Math.Clamp(Environment.ProcessorCount / 2, 2, 8)}", "--sleep-idle-seconds", "900", "--no-warmup" }) i.ArgumentList.Add(a);
        if (!grafica) foreach (var a in new[] { "--device", "none" }) i.ArgumentList.Add(a); // Una tarjeta chica no ayuda, y prepararla puede tardar minutos.
        i.Environment["LLAMA_API_KEY"] = clave;
        var p = motor = Process.Start(i)!;
        // Lo último que dijo el motor, para saber por qué no parte. No incluye lo que se le pregunta.
        var dijo = new Queue<string>();
        void Oye(object _, DataReceivedEventArgs e) { if (e.Data is { Length: > 0 } t) lock (dijo) { dijo.Enqueue(t); if (dijo.Count > 60) dijo.Dequeue(); } }
        p.OutputDataReceived += Oye;
        p.ErrorDataReceived += Oye;
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        File.WriteAllText(Pid, $"{p.Id}");
        try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        web.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", clave);
        var url = $"http://127.0.0.1:{Puerto}";
        var r = Stopwatch.StartNew();
        while (r.Elapsed < TimeSpan.FromMinutes(12) && !p.HasExited && !cerrado)
        {
            try { if ((await web.GetAsync(url + "/health")).IsSuccessStatusCode) { Mente = new(web, url); break; } } catch (HttpRequestException) { }
            await Task.Delay(500);
        }
        if (Mente == null)
        {
            if (cerrado) return;
            lock (dijo) File.WriteAllLines(Path.Combine(Datos.Carpeta, "mente.log"), dijo);
            Datos.Registro($"El modelo no partió{(p.HasExited ? $", código {p.ExitCode}" : "")}");
            if (!p.HasExited) p.Kill();
            if (grafica) await Levantar(modelo, false); // Con el procesador solo, siempre se puede.
            return;
        }
        Datos.Registro($"Modelo listo en {r.ElapsedMilliseconds} ms, {(grafica ? "con" : "sin")} tarjeta gráfica");
        try { r.Restart(); await Mente.Pensar("hola", "", default); Datos.Registro($"Primera respuesta: {r.ElapsedMilliseconds} ms"); } catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { Datos.Registro($"Primera respuesta: {e.Message}"); }
        _ = p.WaitForExitAsync().ContinueWith(async _ =>
        {
            Mente = null;
            if (cerrado || ++caidas > 3) return;
            Datos.Registro("El modelo se cerró solo. Lo levanto de nuevo.");
            await Task.Delay(3000);
            if (!cerrado) await Levantar(modelo, grafica && caidas < 2);
        });
    }
    int Puerto;

    public void Dispose()
    {
        cerrado = true;
        try { motor?.Kill(); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
    }
}

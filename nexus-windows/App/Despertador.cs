using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;

namespace Nexus;

/// <summary>Guarda las alarmas, las hace sonar y, veinte minutos después de la última, entrega el informe de la mañana.</summary>
sealed class Despertador(Func<string, Task> decir, Func<Task> informar, Action<string> muestra)
{
    static readonly TimeSpan Descanso = TimeSpan.FromMinutes(20);
    readonly List<Alarma> lista = Datos.LeerAlarmas();
    readonly HashSet<DateTime> calladas = Datos.LeerCalladas(); // Las que ya no suenan porque la persona despertó. Se guardan: si Nexus se cierra y vuelve, tampoco suenan.
    DateTime revisado = DateTime.Now;
    DateTime? informe, otra;
    CancellationTokenSource? corte;
    /// <summary>Para las pruebas: cuánto dura cada vuelta y cuánto espera una respuesta.</summary>
    public (int vueltas, int espera) Ritmo { get; set; } = (4, 9000);
    /// <summary>Por dónde suenan las campanas.</summary>
    public Func<float[], int, CancellationToken, Task> Campana { get; set; } = Boca.Sonar;
    public bool Suena => corte != null;
    public IReadOnlyList<Alarma> Lista => lista;

    public void Poner(Alarma a) { lista.Add(a); Datos.GuardarAlarmas(lista); }
    public int Borrar() { var n = lista.Count; lista.Clear(); (informe, otra) = (null, null); corte?.Cancel(); Datos.GuardarAlarmas(lista); return n; }
    /// <summary>Corta solo lo que está sonando.</summary>
    public void Callar() => corte?.Cancel();
    public void Posponer(int minutos, DateTime ahora) { corte?.Cancel(); otra = ahora.AddMinutes(minutos); informe = null; }
    /// <summary>Ya despertó: no suena más esta vez, y el informe se cuenta desde ahora. False si no había nada que apagar.</summary>
    public bool Desperto(DateTime ahora)
    {
        var serie = lista.Where(a => a.Despertar).Select(a => a.Proxima(ahora)).Where(s => s.Count > 0 && s[0] < ahora.AddMinutes(1)).ToList();
        if (!Suena && serie.Count == 0 && otra == null && informe == null) return false;
        foreach (var d in serie.SelectMany(s => s)) calladas.Add(d);
        Datos.GuardarCalladas(calladas);
        // La que era para una sola vez ya cumplió. Las de todos los días quedan para mañana.
        if (lista.RemoveAll(a => a.Fecha != null && a.Proxima(ahora) is { Count: > 0 } s && s.All(calladas.Contains)) > 0) Datos.GuardarAlarmas(lista);
        corte?.Cancel();
        otra = null;
        informe = ahora + Descanso;
        return true;
    }

    /// <summary>Lo próximo que va a pasar, para no dejar que el computador se suspenda antes.</summary>
    public DateTime? Proximo(DateTime ahora) => lista.SelectMany(a => a.Proxima(ahora)).Where(d => d > ahora && !calladas.Contains(d)).Select(d => (DateTime?)d).Append(informe).Append(otra).Where(d => d != null).Min();

    public void Revisar(DateTime ahora)
    {
        // Si el computador estuvo suspendido, lo que pasó hace poco suena igual.
        var desde = revisado < ahora.AddMinutes(-10) ? ahora.AddMinutes(-10) : revisado;
        revisado = ahora;
        var toca = lista.SelectMany(a => a.Proxima(desde).Select(d => (a, d, ultima: d == a.Proxima(desde)[^1]))).Where(x => x.d > desde && x.d <= ahora && !calladas.Contains(x.d)).ToList();
        foreach (var (a, d, ultima) in toca) if (a.Despertar && ultima) informe = d + Descanso;
        if (otra <= ahora) { otra = null; if (informe == null) informe = ahora + Descanso; toca.Add((new([], [], null, true), ahora, false)); }
        if (toca.Count > 0 && !Suena) _ = Sonar(toca[^1].a.Despertar, ahora);
        else if (informe <= ahora && !Suena) { informe = null; _ = informar(); }
        if (calladas.RemoveWhere(d => d < ahora.AddDays(-1)) > 0) Datos.GuardarCalladas(calladas);
        if (lista.RemoveAll(a => a.Fecha != null && a.Proxima(ahora).Count == 0) > 0) Datos.GuardarAlarmas(lista);
        Energia.Despierto(Proximo(ahora), ahora);
    }

    async Task Sonar(bool manana, DateTime ahora)
    {
        var mio = corte = new();
        float? antes = null;
        var mudo = false;
        try
        {
            Datos.Registro("Suena la alarma");
            (antes, mudo) = Volumen(0.55f, false);
            for (var i = 0; i < Ritmo.vueltas && !mio.IsCancellationRequested; i++)
            {
                muestra(manana ? "Di «ya desperté», o «cinco minutos más»" : "Di «apágala»");
                // Sin campanas igual habla: una alarma no puede quedarse callada por un error de sonido.
                try { await Campana(Campanas(0.10f + 0.06f * i), 24000, mio.Token); }
                catch (Exception e) when (e is not OperationCanceledException) { Datos.Registro($"Campanas: {e.Message}"); }
                if (mio.IsCancellationRequested) break;
                await decir((manana ? "Buenos días. " : "") + Nexus.Hora(DateTime.Now) + (i > 0 ? "" : manana ? " Cuando despiertes, avísame." : " Esta es tu alarma."));
                try { await Task.Delay(Ritmo.espera, mio.Token); } catch (TaskCanceledException) { }
            }
        }
        catch (Exception e) { Datos.Registro($"Alarma: {e.Message}"); }
        finally
        {
            if (corte == mio) corte = null;
            if (antes is { } v) try { Volumen(v, mudo, true); } catch (Exception e) when (e is COMException) { }
        }
    }

    // Sube el volumen si está muy bajo, y después lo deja como estaba.
    static (float?, bool) Volumen(float minimo, bool mudo, bool exacto = false)
    {
        try
        {
            using var todos = new MMDeviceEnumerator();
            using var p = todos.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var v = p.AudioEndpointVolume;
            var estaba = (v.MasterVolumeLevelScalar, v.Mute);
            if (exacto || estaba.MasterVolumeLevelScalar < minimo) v.MasterVolumeLevelScalar = minimo;
            v.Mute = mudo;
            return estaba;
        }
        catch (Exception e) { Datos.Registro($"Volumen: {e.Message}"); return (null, false); }
    }

    /// <summary>Campanas suaves que suben, unos cuatro segundos.</summary>
    static float[] Campanas(float fuerza)
    {
        const int hz = 24000;
        double[] notas = [523.25, 659.25, 783.99, 1046.5];
        var x = new float[hz * 4];
        for (var n = 0; n < 8; n++)
            for (int i = n * hz * 45 / 100, k = 0; i < x.Length && k < hz; i++, k++)
                x[i] += (float)(fuerza * Math.Exp(-3.5 * k / hz) * Math.Min(1, k / 240.0) * (Math.Sin(2 * Math.PI * notas[n % 4] * k / hz) + 0.3 * Math.Sin(4 * Math.PI * notas[n % 4] * k / hz)));
        return x;
    }
}

/// <summary>Mantiene el computador encendido mientras haya una alarma cerca, y pide a Windows que lo encienda si alcanzó a suspenderse.</summary>
static class Energia
{
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint e);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern nint CreateWaitableTimerW(nint a, bool manual, string? nombre);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetWaitableTimer(nint h, ref long cuando, int periodo, nint f, nint arg, bool despierta);
    [DllImport("kernel32.dll")] static extern bool CancelWaitableTimer(nint h);
    static nint reloj;
    static DateTime? puesto;
    static bool pide;
    /// <summary>Que no se suspenda aunque no haya alarmas: sigue trabajando con las pantallas apagadas.</summary>
    public static bool Siempre;

    public static void Despierto(DateTime? proximo, DateTime ahora)
    {
        // La pantalla sí se puede apagar.
        var falta = Siempre || proximo is { } p && p - ahora < TimeSpan.FromHours(14);
        if (falta != pide) { pide = falta; SetThreadExecutionState(0x80000000 | (falta ? 1u : 0)); }
        if (proximo == puesto) return;
        puesto = proximo;
        if (reloj == 0) reloj = CreateWaitableTimerW(0, true, null);
        if (proximo is not { } q) { CancelWaitableTimer(reloj); return; }
        var en = q.AddSeconds(-40).ToFileTimeUtc();
        if (!SetWaitableTimer(reloj, ref en, 0, 0, 0, true)) Datos.Registro($"Windows no aceptó encender el computador: {Marshal.GetLastWin32Error()}");
    }

    /// <summary>Otro programa está usando el micrófono: la persona puede estar dictando o en una llamada.</summary>
    public static bool OtroOye()
    {
        const string Ruta = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone";
        var yo = (Environment.ProcessPath ?? "").Replace('\\', '#');
        try
        {
            using var raiz = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(Ruta);
            using var sueltos = raiz?.OpenSubKey("NonPackaged");
            foreach (var (k, n) in (raiz?.GetSubKeyNames() ?? []).Where(n => n != "NonPackaged").Select(n => (raiz, n)).Concat((sueltos?.GetSubKeyNames() ?? []).Select(n => (sueltos, n))))
            {
                if (n.Equals(yo, StringComparison.OrdinalIgnoreCase)) continue;
                using var uso = k!.OpenSubKey(n);
                if (uso?.GetValue("LastUsedTimeStop") is long and 0 && uso.GetValue("LastUsedTimeStart") is long and > 0) return true;
            }
        }
        catch (Exception e) when (e is System.Security.SecurityException or IOException or UnauthorizedAccessException) { }
        return false;
    }
}

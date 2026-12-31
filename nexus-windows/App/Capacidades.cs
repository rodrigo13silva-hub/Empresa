using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows.Automation;
using NAudio.CoreAudioApi;

namespace Nexus;

/// <summary>Lo que Nexus hace además de abrir y escribir: varias cosas en una frase, rutinas, tareas a una hora y los controles del equipo.</summary>
sealed partial class Nexus
{
    // --- Seguir la conversación ---
    DateTime sigueOrden = DateTime.MinValue; // Tras cumplir algo, hasta cuándo se acepta otra orden sin el nombre. Solo si se entiende y no hace daño.
    DateTime Invitado => sigue > sigueOrden ? sigue : sigueOrden;
    string ultimaOrden = "";

    void Invitar()
    {
        if (!Datos.Ajustes.Seguido || descansa || dicta || espera != null || DateTime.UtcNow < sigue) return;
        sigueOrden = DateTime.UtcNow.AddSeconds(8);
        Reposo();
    }
    /// <summary>Si se puede cumplir sin que lo hayan llamado: se entiende completa y no cierra, borra, escribe ni apaga nada.</summary>
    async Task<bool> SinLlamar(string t)
    {
        if (Texto.Plano(t).Split(' ').Length is < 2 or > 16 || Energia.OtroOye()) return false;
        if (Falta(t) is { } falta) return Flujo.Inofensiva([falta]);
        if (Contexto.Corregida(t) is { Length: > 0 } bien) t = bien;
        var trozos = Flujo.Trozos(t);
        foreach (var x in trozos.Count > 0 ? trozos : [t])
        {
            var o = Ordenes.Entender(x);
            if (o.Count > 0 ? !Flujo.Inofensiva(o) : Libros.Buscar(x, Libros.Respuestas) == null && !Flujo.DeSeguido(await cerebro.Conoce(x), x)) return false;
        }
        return true;
    }
    /// <summary>Si la página ya sabe contestar lo dicho, no se espera más de lo justo.</summary>
    async Task Acortar(List<string> mia)
    {
        try
        {
            var (va, cuantos, desde) = (Turno.Unir(mia), mia.Count, DateTime.UtcNow);
            if (Turno.AMedias(va) || Ordenes.Entender(va).Count > 0 || Turno.Espera(va) <= Flujo.Corta) return;
            if (!Flujo.Completa(await cerebro.Conoce(va), va) || junta != mia || mia.Count != cuantos) return;
            var corta = desde.AddMilliseconds(Flujo.Corta);
            if (corta < hasta) hasta = corta;
        }
        catch (Exception e) { Datos.Registro($"Acortar: {e.Message}"); }
    }

    // --- Varias cosas en una frase ---
    /// <summary>Los pedidos de la frase, si trae varios y todos se saben hacer. Vacío si es uno solo.</summary>
    async Task<List<string>> Varias(string frase)
    {
        var t = Flujo.Trozos(frase);
        for (var i = 0; i < t.Count; i++)
        {
            if (Ordenes.Entender(t[i]).Count > 0) continue;
            var que = await cerebro.Conoce(t[i]);
            if (que.Length == 0 || i < t.Count - 1 && Flujo.Dicta(que)) return [];
        }
        return t;
    }
    async Task<bool> SeHacer(string haz) => Ordenes.Entender(haz).Count > 0 || Datos.Sabe().Atajos.Any(a => a.Di.Any(d => Texto.Plano(d) == Texto.Plano(haz))) || (await Varias(haz)).Count > 0 || (await cerebro.Conoce(haz)).Length > 0;

    /// <summary>Para la prueba.</summary>
    public async Task<bool> Conoce(string t) => (await cerebro.Conoce(t)).Length > 0;
    public void Apagado() { icono.Visible = false; panel.Hide(); guardian.Dispose(); cerebro.Terminar(); }

    // --- Confirmaciones ---
    /// <summary>Un «listo» que en modo breve es solo un tono.</summary>
    async Task Hecha(string t) { if (Datos.Ajustes.Breve) { Tono(true); Muestra("Listo", t, Verde); } else await Di(t); }

    async Task<bool> NoEntiendo(string frase)
    {
        if (Flujo.Pregunta(frase)) return await Ofrecer(frase, "Esa no la sé.", "No supo la respuesta");
        await Falla(Flujo.NoEntendi(), "No entendió la orden");
        sigue = DateTime.UtcNow.AddSeconds(10);
        Reposo();
        return false;
    }
    /// <summary>No pudo, y ofrece buscarlo en internet. Queda anotado igual.</summary>
    async Task<bool> Ofrecer(string que, string dice, string motivo)
    {
        Datos.NoPudo(pedido, motivo);
        Tono(false);
        if (!Ordenes.EsSi(await Pregunta($"{dice} ¿Lo busco en internet?"))) { Reposo(); return false; }
        Web("https://www.google.com/search?q=" + Uri.EscapeDataString(que));
        return true;
    }

    // --- Cada orden nueva ---
    async Task<bool> Capaz(Orden o)
    {
        switch (o.Hacer)
        {
            case "repetir": await Di(anterior.Length > 0 ? anterior : "Todavía no te he dicho nada."); return true;
            case "de-nuevo":
                if (ultimaOrden.Length == 0) { await Di("Todavía no me has pedido nada que repetir."); return true; }
                await Cumplir(ultimaOrden, 1);
                return true;
            case "ritmo":
                Datos.Ajustes.Ritmo = o.Que == "normal" ? 1.05f : Math.Clamp(Datos.Ajustes.Ritmo + (o.Que == "lento" ? -0.12f : 0.12f), 0.75f, 1.4f);
                Datos.GuardarAjustes();
                await Di(o.Que switch { "lento" => "Ya, te hablo más lento.", "rapido" => "Ya, te hablo más rápido.", _ => "Vuelvo a mi velocidad de siempre." });
                return true;
            case "breve":
                Datos.Ajustes.Breve = o.Que == "si";
                Datos.GuardarAjustes();
                await Di(Datos.Ajustes.Breve ? "Modo breve. Cuando algo quede hecho, solo escucharás un tono." : "Ya, vuelvo a contarte lo que hago.");
                return true;
            case "seguido":
                Datos.Ajustes.Seguido = o.Que == "si";
                Datos.GuardarAjustes();
                sigueOrden = DateTime.MinValue;
                await Di(Datos.Ajustes.Seguido ? "Listo. Después de cada orden te escucho ocho segundos más, sin que me llames." : "Listo. Voy a responder solo cuando me llames.");
                return true;
            case "cuenta":
                if (Cuentas.Responder(o.Que, DateTime.Now, Hora) is not { } r) return await Falla("Esa cuenta no me salió.", "Cuenta sin resultado");
                await Di(r);
                return true;

            case "crear-rutina": return await CrearRutina();
            case "rutinas": await ContarRutinas(); return true;
            case "olvidar-rutina": return await Olvidar(o.Que);
            case "programar": return await Programar(o.Que);
            case "cancelar-apagado": return await CancelarApagado();

            case "leer-copiado": return await Leer(Clipboard.ContainsText() ? Clipboard.GetText() : "", "No hay texto copiado.");
            case "leer-marcado": return await Leer(await Marcado(), "No veo texto marcado en esta ventana.");

            case "brillo": return await Brillo(o);
            case "tema":
                using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                    foreach (var v in new[] { "AppsUseLightTheme", "SystemUsesLightTheme" }) k.SetValue(v, o.Que == "claro" ? 1 : 0, Microsoft.Win32.RegistryValueKind.DWord);
                SendNotifyMessage(0xFFFF, 0x1A, 0, "ImmersiveColorSet");
                await Hecha($"Listo, modo {o.Que}.");
                return true;
            case "vaciar-papelera": return await VaciarPapelera();
            case "espacio": await Di(Espacio()); return true;
            case "memoria": await Di(Memoria()); return true;
            case "abiertos":
                var abiertos = Suyas().Select(NombreDe).Where(n => n.Length > 0).Distinct().ToList();
                await Di(abiertos.Count == 0 ? "No tienes nada abierto." : $"Tienes {Junta(abiertos.Take(6))}{(abiertos.Count > 6 ? $", y {Cifra(abiertos.Count - 6)} más" : "")}.");
                return true;
            case "configuracion": Web("ms-settings:" + o.Que); await Hecha("Te dejé abierta esa configuración."); return true;
            case "administrador": Web("taskmgr.exe"); return true;
            case "ultima-descarga": return await UltimaDescarga();
            case "dividir": return await Dividir(o.Que, o.En);
            case "cerrar-todo": return await CerrarTodo();
        }
        return await Falla("Eso todavía no lo sé hacer. Lo dejé anotado.", $"Orden sin programar: {o.Hacer}");
    }
    static string Junta(IEnumerable<string> cosas) => cosas.ToList() is { Count: > 1 } l ? $"{string.Join(", ", l[..^1])} y {l[^1]}" : cosas.FirstOrDefault() ?? "";

    // --- Rutinas ---
    async Task<bool> CrearRutina()
    {
        var di = (await Pregunta("¿Con qué frase la activo?")).Trim(' ', '.', '¿', '?', '¡', '!');
        if (di.Length == 0 || Ordenes.EsAlto(di)) { await Di("Dejamos la rutina para otro momento."); return true; }
        var haz = (await Pregunta($"¿Y qué hago cuando digas {di}? Dímelo todo seguido.")).Trim(' ', '.');
        if (haz.Length == 0 || Ordenes.EsAlto(haz)) { await Di("Dejamos la rutina para otro momento."); return true; }
        return await Aprender(di, haz);
    }
    async Task<bool> Aprender(string di, string haz)
    {
        if (!await SeHacer(haz)) return await Falla("Entendí la frase, pero no lo que tengo que hacer. Prueba con órdenes que ya conozca, separadas por una y.", "No entendió lo que se le enseñaba");
        Datos.Ensenar(di, haz);
        await Di($"Aprendido. Cuando digas {di}, haré esto: {haz}.");
        return true;
    }
    async Task ContarRutinas()
    {
        var frases = Datos.Sabe().Atajos.Where(a => a.Di.Count > 0 && !a.Solo).ToList();
        var ahora = DateTime.Now;
        if (frases.Count + programadas.Count == 0) { await Di("Todavía no tienes rutinas. Para crear una, di: crea una rutina."); return; }
        var t = frases.Count == 0 ? "" : $"{(frases.Count == 1 ? "Tienes una rutina" : $"Tienes {Cifra(frases.Count)} rutinas")}. {string.Concat(frases.Take(5).Select(a => $"Con {a.Di[0]}, hago esto: {a.Haz.TrimEnd('.')}. "))}";
        await Di((t + string.Join(" ", programadas.Take(5).Select(p => $"{Cuenta(p.Cuando, ahora, "")[..^1]}: {p.Haz}."))).Trim());
    }
    async Task<bool> Olvidar(string que)
    {
        if (que.Length == 0) que = await Pregunta("¿Cuál olvido?");
        if (que.Length == 0 || Ordenes.EsAlto(que)) { Reposo(); return true; }
        var hay = Texto.Elegir(que, Datos.Sabe().Atajos.Where(a => a.Di.Count > 0).ToList(), a => a.Di[0]);
        if (hay.Count > 0)
        {
            if (!await Confirma($"¿Olvido la rutina {hay[0].Di[0]}?")) return false;
            Datos.Olvidar(hay[0]);
            await Hecha("Listo, la olvidé.");
            return true;
        }
        var estas = Texto.Elegir(que, programadas, p => p.Haz);
        if (estas.Count == 0) { await Di("No tengo ninguna rutina con ese nombre."); return true; }
        if (!await Confirma($"¿Dejo de hacer esto?: {estas[0].Haz}.")) return false;
        programadas.Remove(estas[0]);
        Datos.GuardarProgramadas(programadas);
        await Hecha("Listo, ya no lo haré.");
        return true;
    }

    // --- Tareas a una hora ---
    readonly List<Programada> programadas = Datos.LeerProgramadas();
    DateTime revisado = DateTime.Now;
    readonly HashSet<(string haz, DateTime cuando)> anunciadas = [], saltadas = [];
    bool programando;

    static bool Apaga(string haz) => Ordenes.Simple(haz).Any(o => o.Hacer == "equipo");
    async Task<bool> Programar(string dicho)
    {
        var ahora = DateTime.Now;
        if (Flujo.Programar(dicho, ahora) is not { } p) return await Falla("No entendí a qué hora lo hago.", "Tarea sin hora");
        var recuerda = Flujo.Recordatorio(p.Haz);
        var o = Ordenes.Simple(p.Haz);
        if (recuerda == null && (o.Count > 0 ? !Flujo.SePrograma(o) : !await SeHacer(p.Haz))) return await Falla("A esa hora no vas a estar para confirmarme, o no sé hacerlo. Prueba con otra cosa.", "No se puede programar");
        var cuando = Cuenta(p.Cuando, ahora, "").TrimEnd('.');
        // Se confirma ahora, porque a esa hora puede no haber nadie. Un minuto antes avisa y se puede cancelar.
        if (Apaga(p.Haz) && !await Confirma($"{cuando}: {p.Haz}. ¿Lo dejo así?")) return false;
        programadas.RemoveAll(x => Texto.Plano(x.Haz) == Texto.Plano(p.Haz) && x.Cuando.Fecha == null == (p.Cuando.Fecha == null));
        programadas.Add(p);
        Datos.GuardarProgramadas(programadas);
        await Di($"Listo. {cuando}, {(recuerda != null ? $"te recuerdo: {recuerda}" : $"hago esto: {p.Haz}")}.");
        return true;
    }
    async Task<bool> CancelarApagado()
    {
        var ahora = DateTime.Now;
        var eran = programadas.Where(p => Apaga(p.Haz)).ToList();
        Process.Start(new ProcessStartInfo("shutdown.exe", "/a") { CreateNoWindow = true, UseShellExecute = false })?.Dispose();
        foreach (var p in eran.Where(p => p.Cuando.Fecha == null)) if (p.Cuando.Proxima(ahora) is [var d, ..]) saltadas.Add((p.Haz, d));
        programadas.RemoveAll(p => p.Cuando.Fecha != null && eran.Contains(p));
        Datos.GuardarProgramadas(programadas);
        await Di(eran.Count == 0 ? "No había ningún apagado pendiente." : eran.Any(p => p.Cuando.Fecha == null) ? "Listo, por esta vez no lo apago. Si no quieres que lo haga más, di: olvida la tarea programada." : "Listo, ya no lo apago.");
        return true;
    }
    /// <summary>Cumple lo que toca ahora. Si la persona está hablando o dictando, espera a que termine.</summary>
    public async Task RevisarProgramadas()
    {
        if (programando || programadas.Count == 0) { if (!programando) revisado = DateTime.Now; return; }
        if (Ocupado) return;
        programando = true;
        try
        {
            var ahora = DateTime.Now;
            // El computador estuvo suspendido: lo de hace más de diez minutos ya no se hace.
            var desde = ahora - revisado > TimeSpan.FromMinutes(10) ? ahora.AddMinutes(-10) : revisado;
            revisado = ahora;
            foreach (var p in Flujo.Toca(programadas, desde.AddMinutes(1), ahora.AddMinutes(1)).Where(p => Apaga(p.Haz)))
                if (p.Cuando.Proxima(ahora) is [var d, ..] && !saltadas.Contains((p.Haz, d)) && anunciadas.Add((p.Haz, d))) await Di($"En un minuto hago lo que me pediste: {p.Haz}. Si cambiaste de idea, di: oye Nexus, cancela el apagado.");
            foreach (var p in Flujo.Toca(programadas, desde, ahora))
            {
                var toco = p.Cuando.Proxima(desde)[0];
                if (saltadas.Remove((p.Haz, toco))) continue;
                Datos.Registro("Hago una tarea programada");
                if (p.Cuando.Fecha != null) { programadas.Remove(p); Datos.GuardarProgramadas(programadas); }
                if (Flujo.Recordatorio(p.Haz) is { } r) { Tono(true); await Di($"Acuérdate: {r}."); continue; }
                var o = Ordenes.Simple(p.Haz);
                if (o is [{ Hacer: "equipo" } e]) { if (anunciadas.Remove((p.Haz, toco))) await Equipo(e.Que, true); continue; }
                // La tecla de pausa también vuelve a poner música: si no suena nada, no se toca.
                if (o is [{ Hacer: "medio", Que: "pausa" }] && !Suena()) continue;
                await Cumplir(p.Haz);
            }
            if (programadas.RemoveAll(p => Flujo.Vencida(p, ahora)) > 0) Datos.GuardarProgramadas(programadas);
        }
        catch (Exception e) { Datos.Registro($"Tarea programada: {e}"); }
        finally { programando = false; }
    }
    static bool Suena()
    {
        using var lista = new MMDeviceEnumerator();
        using var parlante = lista.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
        for (var i = 0; i < 20; i++) { if (parlante.AudioMeterInformation.MasterPeakValue > 0.001f) return true; Thread.Sleep(50); }
        return false;
    }

    // --- Leer lo copiado o marcado ---
    /// <summary>Lo lee sin guardarlo en ninguna parte: puede ser privado.</summary>
    async Task<bool> Leer(string texto, string nada)
    {
        texto = texto.Trim();
        if (texto.Length == 0) { await Di(nada); return true; }
        Muestra("Leyendo", "Di «Nexus, alto» para parar", Azul);
        await boca!.Decir(texto.Length > 6000 ? texto[..6000] : texto);
        Reposo();
        return true;
    }
    [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
    static async Task<string> Marcado()
    {
        try
        {
            var directo = await Task.Run(() => AutomationElement.FocusedElement is { } f && f.TryGetCurrentPattern(TextPattern.Pattern, out var x) ? string.Concat(((TextPattern)x).GetSelection().Select(r => r.GetText(6000))) : "");
            if (directo.Trim().Length > 0) return directo;
        }
        catch (Exception e) when (e is ElementNotAvailableException or InvalidOperationException or COMException or ArgumentException) { /* se prueba copiando */ }
        // En una consola, copiar detiene lo que está corriendo. Y una imagen copiada se perdería.
        if (Win.Clase(Win.GetForegroundWindow()) is "ConsoleWindowClass" or "CASCADIA_HOSTING_WINDOW_CLASS" || !Clipboard.ContainsText() && Clipboard.GetDataObject()?.GetFormats().Length > 0) return "";
        var (antes, numero) = (Clipboard.ContainsText() ? Clipboard.GetText() : "", GetClipboardSequenceNumber());
        Win.Teclas([0x11, 0x43]);
        for (var i = 0; i < 10 && GetClipboardSequenceNumber() == numero; i++) await Task.Delay(50);
        if (GetClipboardSequenceNumber() == numero) return "";
        await Task.Delay(50);
        var texto = Clipboard.ContainsText() ? Clipboard.GetText() : "";
        if (antes.Length > 0) Clipboard.SetText(antes); else Clipboard.Clear();
        return texto;
    }

    // --- Equipo ---
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SendNotifyMessage(nint h, uint m, nint w, string l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Fisico { public nint Mango; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Nombre; }
    [DllImport("user32.dll")] static extern nint MonitorFromPoint(Point p, uint f);
    [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(nint h, out uint n);
    [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(nint h, uint n, [Out] Fisico[] f);
    [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, Fisico[] f);
    [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(nint h, out uint min, out uint va, out uint max);
    [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(nint h, uint v);

    async Task<bool> Brillo(Orden o)
    {
        // Nunca queda en negro: después no se vería cómo volver.
        int Nuevo(int va) => Math.Clamp(o.Que switch { "sube" => va + (o.N ?? 15), "baja" => va - (o.N ?? 15), _ => o.N ?? 50 }, 10, 100);
        var puntos = Screen.AllScreens.Select(s => new Point(s.Bounds.X + 1, s.Bounds.Y + 1)).ToList();
        var pudo = await Task.Run(() =>
        {
            var alguno = false;
            foreach (var p in puntos)
            {
                var m = MonitorFromPoint(p, 2);
                if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out var n) || n == 0) continue;
                var f = new Fisico[n];
                if (!GetPhysicalMonitorsFromHMONITOR(m, n, f)) continue;
                foreach (var x in f)
                    if (GetMonitorBrightness(x.Mango, out var min, out var va, out var max) && max > min)
                        alguno |= SetMonitorBrightness(x.Mango, min + (uint)Math.Round(Nuevo((int)((va - min) * 100 / (max - min))) / 100.0 * (max - min)));
                DestroyPhysicalMonitors(n, f);
            }
            return alguno;
        });
        // La pantalla de un notebook se maneja por otro camino.
        var cuenta = o.Que switch { "sube" => $"$b+{o.N ?? 15}", "baja" => $"$b-{o.N ?? 15}", _ => $"{o.N ?? 50}" };
        if (!pudo) pudo = await Consola($"$b=(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness; $n=[Math]::Max(10,[Math]::Min(100,{cuenta})); Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{{Timeout=[uint32]0;Brightness=[byte]$n}} | Out-Null");
        if (!pudo) return await Falla("Tus pantallas no dejan que les cambie el brillo desde aquí. Hay que usar sus botones.", "Los monitores no aceptan cambiar el brillo");
        Tono(true);
        return true;
    }
    static async Task<bool> Consola(string que)
    {
        using var p = Process.Start(new ProcessStartInfo("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", $"$ErrorActionPreference='Stop'; try {{ {que}; exit 0 }} catch {{ exit 1 }}"]) { CreateNoWindow = true, UseShellExecute = false });
        if (p == null) return false;
        using var tope = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        try { await p.WaitForExitAsync(tope.Token); return p.ExitCode == 0; } catch (OperationCanceledException) { p.Kill(true); return false; }
    }

    [StructLayout(LayoutKind.Sequential)] struct Papelera { public int Largo; public long Bytes, Cosas; }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHQueryRecycleBin(string? raiz, ref Papelera p);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(nint h, string? raiz, uint f);
    async Task<bool> VaciarPapelera()
    {
        var p = new Papelera { Largo = Marshal.SizeOf<Papelera>() };
        if (SHQueryRecycleBin(null, ref p) == 0 && p.Cosas == 0) { await Di("La papelera ya está vacía."); return true; }
        if (!await Confirma($"En la papelera hay {(p.Cosas == 1 ? "una cosa" : $"{Cifra((int)Math.Min(p.Cosas, int.MaxValue))} cosas")}, y al vaciarla no se pueden recuperar. ¿La vacío?")) return false;
        if (SHEmptyRecycleBin(0, null, 7) != 0) return await Falla("Windows no me dejó vaciarla.", "No se pudo vaciar la papelera");
        await Hecha("Listo, papelera vacía.");
        return true;
    }
    static string Tamano(double bytes) => bytes >= 1e12 ? $"{(bytes / 1e12).ToString("0.#", Chile)} teras" : $"{Cifra((int)Math.Round(bytes / 1e9))} gigas";
    static string Espacio() => string.Join(" ", DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady).Select(d => $"En el disco {d.Name[0]} quedan {Tamano(d.AvailableFreeSpace)} libres de {Tamano(d.TotalSize)}."));
    static string Memoria()
    {
        var m = GC.GetGCMemoryInfo();
        var usa = (int)Math.Round(100.0 * m.MemoryLoadBytes / m.TotalAvailableMemoryBytes);
        var todos = Process.GetProcesses();
        var mayor = todos.GroupBy(p => p.ProcessName).Select(g => (g.Key, usa: g.Sum(p => { try { return p.WorkingSet64; } catch (InvalidOperationException) { return 0; } }))).Where(x => x.Key is not ("Memory Compression" or "svchost" or "Idle" or "System")).MaxBy(x => x.usa);
        foreach (var p in todos) p.Dispose();
        return $"Está usando {Cifra(usa)} por ciento de la memoria. Lo que más ocupa es {Bonito(mayor.Key)}, con {(mayor.usa >= 1e9 ? $"{(mayor.usa / 1e9).ToString("0.#", Chile)} gigas" : $"{mayor.usa / 1_000_000} megas")}.";
    }
    static string Bonito(string proceso) => proceso.ToLowerInvariant() switch { "chrome" => "Chrome", "msedge" => "Edge", "explorer" => "la carpeta", "winword" => "Word", "excel" => "Excel", "powerpnt" => "PowerPoint", "notepad" => "el bloc de notas", "applicationframehost" => "", "code" => "Visual Studio Code", _ => proceso };
    static string NombreDe(nint h) => Bonito(Win.Programa(h)) is { Length: > 0 } n ? n : Win.Titulo(h);
    /// <summary>Las ventanas de la persona, sin las de Nexus.</summary>
    static List<nint> Suyas() => [.. Win.Ventanas().Where(h => Win.Proceso(h) != Environment.ProcessId)];

    async Task<bool> UltimaDescarga()
    {
        var carpeta = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
        var ultima = Directory.Exists(carpeta) ? new DirectoryInfo(carpeta).EnumerateFiles().Where(f => !f.Attributes.HasFlag(FileAttributes.Hidden) && f.Extension.ToLowerInvariant() is not (".crdownload" or ".part" or ".tmp" or ".ini")).MaxBy(f => f.LastWriteTime > f.CreationTime ? f.LastWriteTime : f.CreationTime) : null;
        if (ultima == null) { await Di("No veo nada en tus descargas."); return true; }
        // Lo que instala o ejecuta algo lo abre la persona, no la voz.
        if (Regex.IsMatch(ultima.Extension, @"^\.(?:exe|msi|msix|bat|cmd|com|scr|ps1|vbs|js|jse|wsf|hta|jar|reg|lnk|url|iso|img|appx|appinstaller|cpl)$", RegexOptions.IgnoreCase))
        {
            Process.Start("explorer.exe", $"/select,\"{ultima.FullName}\"")?.Dispose();
            await Di($"Lo último es {Path.GetFileNameWithoutExtension(ultima.Name)}, y es un programa. Te lo dejé a la vista para que decidas tú.");
            return true;
        }
        Muestra("Abriendo", ultima.Name, Azul);
        Indice.Abrir(ultima.FullName);
        Tono(true);
        return true;
    }
    async Task<bool> Dividir(string a, string b)
    {
        var dos = new List<nint>();
        foreach (var que in new[] { a, b })
        {
            var h = Ventana(que);
            if (h == null) { if (!await Abrir(new("abrir", que))) return false; }
            for (var i = 0; i < 40 && h == null; i++) { await Task.Delay(500); h = Ventana(que); }
            if (h is not { } v || dos.Contains(v)) return await Falla($"No veo la ventana de {que}.", "No encontró la ventana para dividir la pantalla");
            dos.Add(v);
        }
        var area = Screen.FromHandle(dos[0]).WorkingArea;
        for (var i = 0; i < 2; i++)
        {
            Win.ShowWindow(dos[i], 9);
            Win.SetWindowPos(dos[i], 0, area.X + i * area.Width / 2, area.Y, area.Width / 2, area.Height, 4);
        }
        Win.AlFrente(dos[1]);
        Win.AlFrente(dos[0]);
        Tono(true);
        return true;
    }
    async Task<bool> CerrarTodo()
    {
        var todas = Suyas();
        if (todas.Count == 0) { await Di("No tienes nada abierto."); return true; }
        if (!await Confirma($"¿Cierro {(todas.Count == 1 ? "la ventana que tienes abierta" : $"las {Cifra(todas.Count)} ventanas que tienes abiertas")}? Si falta guardar algo, el programa te lo va a preguntar.")) return false;
        foreach (var h in todas) Win.PostMessage(h, 0x10, 0, 0);
        Tono(true);
        return true;
    }
}

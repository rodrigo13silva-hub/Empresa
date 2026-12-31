using System.Runtime.InteropServices;
using System.Text;

namespace Nexus;

/// <summary>Las funciones de Windows que usa Nexus.</summary>
static class Win
{
    [StructLayout(LayoutKind.Sequential)] public struct Punto { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct Marco { public int Izq, Arriba, Der, Abajo; }
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int Dx, Dy; public uint Dato, Flags, Hora; public nint Extra; }
    [StructLayout(LayoutKind.Sequential)] struct Tecla { public ushort Vk, Scan; public uint Flags, Hora; public nint Extra; }
    [StructLayout(LayoutKind.Explicit)] struct Union { [FieldOffset(0)] public Mouse M; [FieldOffset(0)] public Tecla T; }
    [StructLayout(LayoutKind.Sequential)] struct Entrada { public uint Tipo; public Union U; }

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, Entrada[] e, int tam);
    [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint tipo);
    [DllImport("user32.dll")] public static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] static extern nint WindowFromPoint(Punto p);
    /// <summary>La ventana que recibiría un clic en ese punto.</summary>
    public static nint En(System.Drawing.Point p) => WindowFromPoint(new() { X = p.X, Y = p.Y });
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(nint h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(nint h);
    [DllImport("user32.dll")] public static extern bool ShowWindow(nint h, int cmd);
    [DllImport("user32.dll")] public static extern bool IsIconic(nint h);
    [DllImport("user32.dll")] public static extern bool IsZoomed(nint h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint h);
    [DllImport("user32.dll")] public static extern bool PostMessage(nint h, uint m, nint w, nint l);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(nint h, out Marco r);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(nint h, nint tras, int x, int y, int w, int a, uint f);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint h, out uint pid);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool si);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(nint h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(nint h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern nint GetWindow(nint h, uint c);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern nint GetWindowLongPtr(nint h, int i);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(nint h, int a, out int v, int n);
    [DllImport("user32.dll")] public static extern bool LockWorkStation();
    delegate bool Visita(nint h, nint l);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visita f, nint l);

    // --- Ventanas ---
    public static string Titulo(nint h) { var s = new StringBuilder(300); GetWindowText(h, s, 300); return s.ToString(); }
    /// <summary>Un aviso, un menú o algo del propio Windows: no es un programa que la persona tenga abierto.</summary>
    public static bool Pasajera(nint h) => (GetWindowLongPtr(h, -20) & (0x80 | 0x08000000)) != 0 || Clase(h) is "Progman" or "WorkerW" or "Shell_TrayWnd" or "ForegroundStaging" or "XamlExplorerHostIslandWindow" or "Windows.UI.Core.CoreWindow";
    public static string Clase(nint h) { var s = new StringBuilder(200); GetClassName(h, s, 200); return s.ToString(); }
    public static uint Proceso(nint h) { GetWindowThreadProcessId(h, out var p); return p; }
    public static string Programa(nint h) { try { using var p = System.Diagnostics.Process.GetProcessById((int)Proceso(h)); return p.ProcessName; } catch { return ""; } }

    /// <summary>Las ventanas que una persona ve en la barra de tareas, de la más reciente a la más antigua.</summary>
    public static List<nint> Ventanas()
    {
        var lista = new List<nint>();
        EnumWindows((h, _) =>
        {
            const int Herramienta = 0x80, SinActivar = 0x08000000;
            var estilo = GetWindowLongPtr(h, -20);
            if (!IsWindowVisible(h) || GetWindow(h, 4) != 0 || (estilo & (Herramienta | SinActivar)) != 0) return true;
            if (DwmGetWindowAttribute(h, 14, out var oculta, 4) == 0 && oculta != 0) return true;
            if (Titulo(h).Length == 0 || Clase(h) is "Progman" or "WorkerW") return true;
            lista.Add(h);
            return true;
        }, 0);
        return lista;
    }

    /// <summary>Trae una ventana al frente. Windows lo impide a veces, así que se verifica.</summary>
    public static bool AlFrente(nint h)
    {
        if (IsIconic(h)) ShowWindow(h, 9);
        for (var i = 0; i < 3; i++)
        {
            if (GetForegroundWindow() == h) return true;
            var (yo, otro) = (GetCurrentThreadId(), GetWindowThreadProcessId(GetForegroundWindow(), out _));
            var unido = otro != 0 && otro != yo && AttachThreadInput(yo, otro, true);
            BringWindowToTop(h);
            SetForegroundWindow(h);
            if (unido) AttachThreadInput(yo, otro, false);
            if (GetForegroundWindow() == h) return true;
            // Windows cede el frente a quien acaba de recibir una tecla. F24 no hace nada en ningún programa.
            Enviar([T(0x87, false), T(0x87, true)]);
            SetForegroundWindow(h);
            Thread.Sleep(60);
        }
        return GetForegroundWindow() == h;
    }

    // --- Teclado y mouse ---
    [StructLayout(LayoutKind.Sequential)] struct Toque { public uint Largo, Hora; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Toque t);
    static uint mio; // Cuándo movió algo el propio Nexus.
    /// <summary>Hace cuántos milisegundos alguien usó el teclado o el mouse. Null si lo último lo hizo Nexus.</summary>
    public static uint? TocadoHace()
    {
        var t = new Toque { Largo = 8 };
        if (!GetLastInputInfo(ref t) || t.Hora - mio + 500 < 2500) return null;
        return (uint)Environment.TickCount - t.Hora;
    }
    static void Enviar(Entrada[] e)
    {
        mio = (uint)Environment.TickCount;
        if (SendInput((uint)e.Length, e, Marshal.SizeOf<Entrada>()) != e.Length) throw new InvalidOperationException("Windows no me deja escribir en esa ventana. Puede que esté abierta como administrador.");
    }
    // Con código de tecla y también de teclado físico: los juegos leen el segundo.
    static Entrada T(ushort vk, bool sube)
    {
        var extendida = vk is >= 0x21 and <= 0x28 or 0x2D or 0x2E or 0x5B;
        return new() { Tipo = 1, U = new() { T = new() { Vk = vk, Scan = (ushort)MapVirtualKey(vk, 0), Flags = (extendida ? 1u : 0) | (sube ? 2u : 0) } } };
    }
    public static void Teclas(IReadOnlyList<ushort> vks, bool baja = true, bool sube = true)
    {
        if (baja) foreach (var v in vks) { Enviar([T(v, false)]); Thread.Sleep(15); }
        if (baja && sube) Thread.Sleep(30);
        if (sube) foreach (var v in vks.Reverse()) Enviar([T(v, true)]);
    }
    public static void Escribir(string texto)
    {
        foreach (var c in texto)
        {
            if (c is '\n') { Teclas([0x10, 0x0D]); continue; }
            Enviar([
                new() { Tipo = 1, U = new() { T = new() { Scan = c, Flags = 4 } } },
                new() { Tipo = 1, U = new() { T = new() { Scan = c, Flags = 6 } } },
            ]);
            Thread.Sleep(2);
        }
    }
    /// <summary>Avisa antes de mover o apretar el mouse, para que nada de Nexus quede en medio.</summary>
    public static Action? AntesDeTocar;
    static void Boton(uint flags, int dato = 0) { AntesDeTocar?.Invoke(); Enviar([new() { Tipo = 0, U = new() { M = new() { Flags = flags, Dato = (uint)dato } } }]); }
    /// <summary>Un roce del mouse: es lo que Windows reconoce para volver a encender las pantallas.</summary>
    public static void Roce() { foreach (var d in new[] { 1, -1 }) Enviar([new() { Tipo = 0, U = new() { M = new() { Flags = 1, Dx = d } } }]); }
    [DllImport("powrprof.dll")] static extern uint CallNtPowerInformation(int que, nint entra, uint a, byte[] sale, uint b);
    /// <summary>En algunos equipos portátiles, apagar la pantalla también duerme el computador.</summary>
    public static bool DuermeConLaPantalla() { var b = new byte[76]; return CallNtPowerInformation(4, 0, 0, b, 76) == 0 && b[20] != 0; }
    public static void Clic(string tipo = "", bool baja = true, bool sube = true)
    {
        var (a, b) = tipo == "derecho" ? (8u, 16u) : (2u, 4u);
        for (var i = 0; i < (tipo == "doble" ? 2 : 1); i++)
        {
            if (baja) Boton(a);
            Thread.Sleep(40);
            if (sube) Boton(b);
            Thread.Sleep(40);
        }
    }
    public static void Rueda(int pasos)
    {
        for (var i = 0; i < Math.Abs(pasos); i++) { Boton(0x0800, Math.Sign(pasos) * 120); Thread.Sleep(15); }
    }

    public static readonly Dictionary<string, ushort> Codigos = new()
    {
        ["enter"] = 0x0D, ["escape"] = 0x1B, ["tab"] = 0x09, ["espacio"] = 0x20, ["borrar"] = 0x08, ["suprimir"] = 0x2E, ["inicio"] = 0x24, ["fin"] = 0x23, ["repag"] = 0x21, ["avpag"] = 0x22,
        ["arriba"] = 0x26, ["abajo"] = 0x28, ["izquierda"] = 0x25, ["derecha"] = 0x27, ["windows"] = 0x5B, ["control"] = 0x11, ["alt"] = 0x12, ["shift"] = 0x10, ["impr"] = 0x2C,
        ["medio-pausa"] = 0xB3, ["medio-siguiente"] = 0xB0, ["medio-anterior"] = 0xB1,
    };
    public static List<ushort> Vks(string combinacion) => [.. combinacion.Split('+').Select(k =>
        Codigos.TryGetValue(k, out var v) ? v : k.Length > 1 && k[0] == 'f' ? (ushort)(0x6F + int.Parse(k[1..])) : (ushort)char.ToUpperInvariant(k[0]))];
}

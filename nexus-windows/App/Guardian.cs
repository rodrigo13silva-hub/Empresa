using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace Nexus;

/// <summary>Una ventana con transparencia suave, sin foco ni botón en la barra. Los clics la atraviesan, salvo que se pida lo contrario.</summary>
abstract class Capa : Form
{
    [StructLayout(LayoutKind.Sequential)] struct Mezcla { public byte Op, Flags, Alfa, Formato; }
    [StructLayout(LayoutKind.Sequential)] struct Cabecera { public int Largo, Ancho, Alto; public short Planos, Bits; public int Comp, Peso, X, Y, Usados, Clave; }
    [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(nint h, nint dst, in Win.Punto en, in Win.Punto mide, nint src, in Win.Punto desde, int clave, in Mezcla m, int flags);
    [DllImport("gdi32.dll")] static extern nint CreateCompatibleDC(nint h);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(nint h);
    [DllImport("gdi32.dll")] static extern nint SelectObject(nint dc, nint o);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(nint o);
    [DllImport("gdi32.dll")] static extern nint CreateDIBSection(nint dc, in Cabecera c, uint uso, out nint bits, nint s, uint d);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern nint Lee(nint h, int i);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern nint Pone(nint h, int i, nint v);

    nint dc, dib, antes;
    Bitmap? lienzo;
    protected Capa()
    {
        (FormBorderStyle, ShowInTaskbar, StartPosition, AutoScaleMode) = (FormBorderStyle.None, false, FormStartPosition.Manual, AutoScaleMode.None);
        Bounds = new(0, 0, 1, 1);
    }
    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x20 | 0x80 | 0x80000 | 8; return p; } }
    bool seToca;
    /// <summary>Si recibe el mouse. Lo cambia al tiro, también desde otro hilo.</summary>
    protected bool SeToca { get => seToca; set { if (seToca == value) return; seToca = value; var e = Lee(Handle, -20); Pone(Handle, -20, value ? e & ~0x20 : e | 0x20); } }

    protected void Pintar(Point donde, Size mide, Action<Graphics> dibuja)
    {
        if (lienzo == null || lienzo.Size != mide)
        {
            Soltar();
            dc = CreateCompatibleDC(0);
            var c = new Cabecera { Largo = 40, Ancho = mide.Width, Alto = -mide.Height, Planos = 1, Bits = 32 };
            dib = CreateDIBSection(dc, c, 0, out var bits, 0, 0);
            if (dib == 0) { Soltar(); return; }
            antes = SelectObject(dc, dib);
            lienzo = new(mide.Width, mide.Height, mide.Width * 4, PixelFormat.Format32bppPArgb, bits);
        }
        using (var g = Graphics.FromImage(lienzo)) { g.Clear(Color.Transparent); g.SmoothingMode = SmoothingMode.AntiAlias; dibuja(g); g.Flush(FlushIntention.Sync); }
        Win.Punto en = new() { X = donde.X, Y = donde.Y }, tam = new() { X = mide.Width, Y = mide.Height };
        UpdateLayeredWindow(Handle, 0, en, tam, dc, default, 0, new() { Alfa = 255, Formato = 1 }, 2);
    }
    void Soltar()
    {
        lienzo?.Dispose();
        lienzo = null;
        if (dc != 0) { SelectObject(dc, antes); DeleteDC(dc); }
        if (dib != 0) DeleteObject(dib);
        (dc, dib) = (0, 0);
    }
    protected override void Dispose(bool si) { Soltar(); base.Dispose(si); }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x21) { m.Result = 3; return; } // Tocarlo no le quita el foco a lo que la persona estaba usando.
        base.WndProc(ref m);
    }
}

/// <summary>Lo que dice, al lado de su cabeza.</summary>
sealed class Globo : Capa
{
    string estado = "", texto = "";
    List<string> opciones = [];
    Color luz;
    Size mide;
    int dpi;
    bool cambio;
    static readonly StringFormat Forma = new(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisWord };
    public Rectangle Donde { get; private set; }
    float E => dpi / 96f;
    Font F(float t, FontStyle s = FontStyle.Regular) => new("Segoe UI", t * E, s, GraphicsUnit.Pixel);
    public void Poner(string estado, string texto, Color luz, List<string>? opciones) { (this.estado, this.texto, this.luz, this.opciones, cambio) = (estado, texto, luz, opciones ?? [], true); }
    public void Ver(Point pies, Rectangle area, Rectangle cosa, float e, int puntos)
    {
        if (dpi != puntos) (dpi, cambio) = (puntos, true);
        if (cambio)
        {
            using var g = Graphics.FromHwnd(0);
            using Font f = F(15), n = F(12, FontStyle.Bold);
            var ancho = 300 * E;
            var t = g.MeasureString(texto, f, new SizeF(ancho, f.GetHeight(g) * 7), Forma);
            var o = opciones.Select(x => g.MeasureString("9. " + x, f, new SizeF(ancho, f.GetHeight(g) * 1.2f), Forma)).ToList();
            var w = Math.Max(g.MeasureString(estado, n, new SizeF(ancho, 99), Forma).Width + 16 * E, Math.Max(t.Width, o.Count > 0 ? o.Max(x => x.Width) : 0)) + 6 * E;
            mide = new((int)(w + 28 * E), (int)(n.GetHeight(g) + (texto.Length > 0 ? t.Height + 3 * E : 0) + opciones.Count * 25 * E + 22 * E));
        }
        var en = Andar.Globo(mide, pies, area, cosa, e);
        if (!cambio && Visible && Donde.Location == en) return;
        (Donde, cambio) = (new(en, mide), false);
        Pintar(en, mide, Dibuja);
        if (!Visible) Show();
    }
    void Dibuja(Graphics g)
    {
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        using var caja = new GraphicsPath();
        var (r, w, h) = (12 * E, mide.Width - 2f, mide.Height - 2f);
        caja.AddArc(1, 1, r, r, 180, 90); caja.AddArc(w - r, 1, r, r, 270, 90); caja.AddArc(w - r, h - r, r, r, 0, 90); caja.AddArc(1, h - r, r, r, 90, 90); caja.CloseFigure();
        using var fondo = new SolidBrush(Color.FromArgb(244, 18, 13, 16));
        using var borde = new Pen(Color.FromArgb(227, 21, 15), 1.5f * E);
        using var punto = new SolidBrush(luz);
        using var suave = new SolidBrush(Color.FromArgb(255, 190, 176));
        g.FillPath(fondo, caja);
        g.DrawPath(borde, caja);
        using Font f = F(15), n = F(12, FontStyle.Bold);
        var (x, y) = (14 * E, 10 * E);
        g.FillEllipse(punto, x, y + 4 * E, 8 * E, 8 * E);
        g.DrawString(estado, n, suave, x + 14 * E, y, Forma);
        y += n.GetHeight(g) + 3 * E;
        var ancho = mide.Width - 24 * E;
        if (texto.Length > 0) { g.DrawString(texto, f, Brushes.White, new RectangleF(x, y, ancho, mide.Height - y - 7 * E - opciones.Count * 25 * E), Forma); y = mide.Height - 9 * E - opciones.Count * 25 * E; }
        for (var i = 0; i < opciones.Count; i++) g.DrawString($"{i + 1}. {opciones[i]}", f, Brushes.White, new RectangleF(x, y + i * 25 * E, ancho, f.GetHeight(g) * 1.2f), Forma);
    }
}

/// <summary>El Guardián: el cuerpo de Nexus en el escritorio. Camina, mira el mouse, escucha, habla y señala. No decide nada: muestra lo que Nexus está haciendo.</summary>
sealed class Guardian : Capa
{
    readonly System.Windows.Forms.Timer pulso = new() { Interval = 33 };
    readonly Globo globo = new();
    readonly System.Diagnostics.Stopwatch reloj = System.Diagnostics.Stopwatch.StartNew();
    readonly Random azar = new();
    /// <summary>Si puede estar a la vista, y si la voz suena en este momento.</summary>
    public Func<bool> Permiso = () => true, Habla = () => false;
    /// <summary>La ventana de la página: ahí no se para encima, porque puede haber un video.</summary>
    public Func<Rectangle> Pagina = () => Rectangle.Empty;
    public event Action? Toque, ClicDerecho;
    public event Action<Point>? Mudado;

    PointF pies;
    Point casa;
    Point? va;
    Rectangle cosa; // Lo que señala.
    double hasta, toca, gestoHasta, revisa, paseo = 45, libre, antes, quieto;
    string gesto = "", fijo = ""; // «fijo» es el de lo que está haciendo; «gesto», uno pasajero.
    bool tapado, ausente, conGlobo, abajo, lleva;
    int dir = -1;
    float paso, fase, aire;
    PointF ojo;
    Point agarre, desde;

    double T => reloj.Elapsed.TotalSeconds;
    float E => 0.8f * DeviceDpi / 96f;
    Rectangle Area => Screen.FromPoint(new((int)pies.X, (int)pies.Y - 20)).WorkingArea;
    Point Pies => Point.Round(pies);
    /// <summary>Está a la vista, así que lo que Nexus dice va en su globo.</summary>
    public bool Presente => Visible && !tapado && !ausente;
    public Rectangle Cuerpo => Andar.Cuerpo(Pies, E);
    public Rectangle Texto => globo.Visible ? globo.Donde : Rectangle.Empty;
    /// <summary>Cuánto demora dibujarlo, en milisegundos.</summary>
    public double Costo { get; private set; }

    public Guardian(Point? guardada)
    {
        var a = Screen.PrimaryScreen!.WorkingArea;
        _ = Handle;
        if (guardada is { } g && Screen.AllScreens.Any(s => s.WorkingArea.Contains(g.X, g.Y - 5))) casa = g; else casa = new(a.Right - (int)(80 * E), a.Bottom);
        casa = Andar.Cabe(casa, Screen.FromPoint(new(casa.X, casa.Y - 20)).WorkingArea, E);
        pies = casa;
        pulso.Tick += (_, _) => { try { Pulso(); } catch (Exception e) when (e is ExternalException or ArgumentException or InvalidOperationException) { Datos.Registro($"Guardián: {e.Message}"); pulso.Interval = 2000; } };
    }
    public void Partir() { Revisar(); pulso.Start(); }

    // --- Lo que le pide Nexus ---
    public void Dice(string estado, string texto, Color luz, List<string>? opciones, bool verGlobo)
    {
        fijo = estado is "Te escucho" or "Te sigo escuchando" or "Confirma" || texto == "Puedes seguir sin llamarme" ? "escucha" : estado is "Nexus" or "Listo" or "Dictado" or "Números" or "Alarma" ? "" : luz == Color.Gold ? "escucha" : "piensa";
        if (estado.StartsWith("Sin ") || estado.Contains("no pudo")) Gesto("susto", 1.5);
        if (estado == "Listo") Gesto("celebra", 1.4);
        conGlobo = verGlobo;
        globo.Poner(estado, texto, luz, opciones);
        Despierta();
    }
    public void Calla(bool descansa = false) { conGlobo = false; globo.Hide(); fijo = descansa ? "brazos" : ""; Despierta(); }
    public void Gesto(string g, double segundos = 2.5) { (gesto, gestoHasta) = (g, T + segundos); Despierta(); }
    /// <summary>Va al lado de algo y lo señala. «Toca» es cuando además Nexus hace clic.</summary>
    public void Senala(Rectangle que, double segundos = 6, bool clic = false)
    {
        if (!Presente) return;
        if (que.Width < 16 || que.Height < 16) que.Inflate(8, 8);
        cosa = que;
        hasta = T + segundos;
        va = Andar.Junto(que, Screen.FromRectangle(que).WorkingArea, Pies, E);
        if (clic) toca = T + 0.9;
        Despierta();
    }
    public void Suelta() { if (cosa.IsEmpty) return; cosa = default; va = casa; }
    /// <summary>Lo que se toca debajo tiene que recibir el clic, no él.</summary>
    public void Traspasa(double segundos = 1.5) { libre = T + segundos; SeToca = false; }
    public void Ven(Point p) { var a = Screen.FromPoint(p).WorkingArea; Mudar(Andar.Cabe(new(p.X + (int)((p.X > a.X + a.Width / 2 ? -90 : 90) * E), p.Y + (int)(90 * E)), a, E)); }
    public void Pasea()
    {
        var a = Area;
        var x = azar.Next(a.Left, a.Right);
        if (Math.Abs(x - pies.X) < 200 * E) x += (int)((x < a.X + a.Width / 2 ? 500 : -500) * E);
        Mudar(Andar.Cabe(new(x, a.Bottom), a, E));
    }
    void Mudar(Point p) { cosa = default; casa = p; va = p; Mudado?.Invoke(p); Despierta(); }
    /// <summary>Sale un momento, por ejemplo para una foto de la pantalla.</summary>
    public void Fuera(bool si) { ausente = si; Ajustar(); }
    void Despierta() { quieto = T; if (Visible) pulso.Interval = 33; }

    // --- Cuándo se esconde ---
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int e);
    void Revisar()
    {
        revisa = T + 0.6;
        var h = Win.GetForegroundWindow();
        var s = Screen.FromPoint(new(Pies.X, Pies.Y - 20));
        // Un juego o un video a pantalla completa en su mismo monitor.
        var estaba = tapado;
        tapado = h != 0 && !Win.Pasajera(h) && Win.GetWindowRect(h, out var r) && Rectangle.FromLTRB(r.Izq, r.Arriba, r.Der, r.Abajo).Contains(s.Bounds)
            && (!Win.IsZoomed(h) || SHQueryUserNotificationState(out var q) == 0 && q is 2 or 3 or 4);
        if (tapado && !estaba) Datos.Registro($"El Guardián se esconde: {Win.Clase(h)} ocupa toda la pantalla");
        if (Pagina() is { IsEmpty: false } p && cosa.IsEmpty && va == null && !abajo && p.IntersectsWith(Cuerpo))
        {
            var a = Area;
            int[] lados = [p.Right + (int)(60 * E), p.Left - (int)(60 * E)];
            var cabe = lados.Where(x => x - 50 * E > a.Left && x + 50 * E < a.Right).ToList();
            if (cabe.Count > 0) va = new(cabe.MinBy(x => Math.Abs(x - pies.X)), a.Bottom); else tapado = true;
        }
        Ajustar();
    }
    void Ajustar()
    {
        var ver = !tapado && !ausente && Permiso();
        if (ver == Visible) return;
        if (ver) { Show(); Dibujar(); Despierta(); } else { Hide(); globo.Hide(); SeToca = false; pulso.Interval = 600; }
    }

    // --- Cada cuadro ---
    void Pulso()
    {
        var t = T;
        var dt = (float)Math.Min(0.1, t - antes);
        antes = t;
        if (t > revisa) Revisar();
        if (!Visible) return;
        var mouse = Cursor.Position;
        var habla = Habla();
        if (!cosa.IsEmpty && t > hasta && !habla) Suelta();
        if (gesto.Length > 0 && t > gestoHasta) gesto = "";
        // Cuando nadie lo usa, da una vuelta corta cada tanto y vuelve a su lugar.
        if (va == null && cosa.IsEmpty && !abajo && !conGlobo && !habla && t > paseo)
        {
            paseo = t + azar.Next(70, 160);
            var a = Area;
            if (fijo.Length > 0 || Cuerpo.Contains(mouse)) { }
            else if (Pies != casa) va = casa;
            else if (azar.Next(3) == 0) Gesto(azar.Next(2) == 0 ? "brazos" : "saluda", 3);
            else va = Andar.Cabe(new(casa.X + azar.Next(-260, 261), casa.Y), a, E);
        }
        Mover(dt);
        // Solo recibe el mouse cuando la persona se lo pone encima, y nunca mientras Nexus lo está usando.
        SeToca = abajo || t > libre && va == null && Cuerpo.Contains(mouse);
        var k = Math.Min(1, dt * 6);
        var cabeza = new PointF(pies.X, pies.Y - 170 * E);
        var mira = cosa.IsEmpty ? mouse : new(cosa.X + cosa.Width / 2, cosa.Y + cosa.Height / 2);
        ojo = new(ojo.X + (Math.Clamp((mira.X - cabeza.X) / 300f, -1, 1) - ojo.X) * k, 0);
        if (va == null && cosa.IsEmpty && Math.Abs(mira.X - cabeza.X) > 120 * E) dir = mira.X > cabeza.X ? 1 : -1;
        Dibujar();
        if (conGlobo) globo.Ver(Pies, Area, cosa, E, DeviceDpi); else if (globo.Visible) globo.Hide();
        var activo = va != null || habla || gesto.Length > 0 || abajo || fijo is "escucha" or "piensa" || !cosa.IsEmpty || t - quieto < 1;
        var intervalo = activo ? 33 : 100;
        if (pulso.Interval != intervalo) pulso.Interval = intervalo;
    }
    void Mover(float dt)
    {
        if (abajo || va is not { } a) { paso = Math.Max(0, paso - dt * 5); aire += ((abajo && lleva ? 1 : 0) - aire) * Math.Min(1, dt * 10); return; }
        var (dx, dy) = (a.X - pies.X, a.Y - pies.Y);
        var d = MathF.Sqrt(dx * dx + dy * dy);
        // Lejos va más rápido: nunca hace esperar.
        var v = Math.Max(cosa.IsEmpty ? 150 : 520, d * 2.6f) * E;
        if (d <= v * dt || d < 2) { pies = a; va = null; if (cosa.IsEmpty && casa != a) paseo = T + 12; if (!cosa.IsEmpty) dir = cosa.X + cosa.Width / 2 >= pies.X ? 1 : -1; return; }
        pies = new(pies.X + dx / d * v * dt, pies.Y + dy / d * v * dt);
        if (Math.Abs(dx) > 3) dir = dx > 0 ? 1 : -1;
        var vuela = Math.Abs(dy) > 12 * E;
        aire += ((vuela ? 1 : 0) - aire) * Math.Min(1, dt * 8);
        paso += ((vuela ? 0.3f : 1) - paso) * Math.Min(1, dt * 8);
        fase += dt * Math.Clamp(v / E / 26, 5, 15);
    }
    void Dibujar()
    {
        var antes = reloj.Elapsed.TotalMilliseconds;
        var e = E;
        var mide = new Size((int)(250 * e), (int)(262 * e));
        var origen = new Point(mide.Width / 2, (int)(238 * e));
        // Si es muy ancho, apunta a la parte que tiene más cerca.
        var medio = cosa.Width > 2 * Andar.Alcance * e ? Math.Clamp(pies.X, cosa.Left, cosa.Right) : cosa.X + cosa.Width / 2f;
        PointF? apunta = cosa.IsEmpty || va != null ? null : new((medio - pies.X) / e, (cosa.Y + cosa.Height / 2f - pies.Y) / e);
        var pose = new Pose(dir, paso, fase, ojo, Habla() ? 0.7f + 0.3f * MathF.Sin((float)T * 5) : 0, apunta, T < toca ? 1 : 0, aire, abajo && lleva ? "susto" : gesto.Length > 0 ? gesto : fijo);
        Pintar(new(Pies.X - origen.X, Pies.Y - origen.Y), mide, g =>
        {
            g.TranslateTransform(origen.X, origen.Y);
            g.ScaleTransform(e, e);
            Figura.Dibuja(g, pose, (float)T);
        });
        Costo = Costo * 0.9 + (reloj.Elapsed.TotalMilliseconds - antes) * 0.1;
    }

    // --- Tocarlo y llevarlo ---
    protected override void OnMouseDown(MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Right) { ClicDerecho?.Invoke(); return; }
        if (e.Button != MouseButtons.Left) return;
        (abajo, lleva, desde, agarre) = (true, false, Cursor.Position, new(Cursor.Position.X - Pies.X, Cursor.Position.Y - Pies.Y));
        va = null;
        cosa = default;
        Capture = true;
        Despierta();
    }
    protected override void OnMouseMove(MouseEventArgs e)
    {
        if (!abajo) return;
        var c = Cursor.Position;
        if (!lleva && Math.Abs(c.X - desde.X) + Math.Abs(c.Y - desde.Y) < 8) return;
        lleva = true;
        pies = new(c.X - agarre.X, c.Y - agarre.Y);
    }
    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (!abajo || e.Button != MouseButtons.Left) return;
        abajo = false;
        Capture = false;
        if (!lleva) { Toque?.Invoke(); return; }
        lleva = false;
        Mudar(Andar.Cabe(Pies, Screen.FromPoint(Cursor.Position).WorkingArea, E));
    }
    protected override void Dispose(bool si) { if (si) { pulso.Dispose(); globo.Dispose(); } base.Dispose(si); }
}

record struct Pose(int Dir, float Paso, float Fase, PointF Ojo, float Habla, PointF? Apunta, float Toca, float Aire, string Gesto);

/// <summary>El dibujo, el mismo de docs/js/guardian.js: los pies en (0,0), mide cerca de 200 unidades y hacia arriba es negativo. Si cambia uno, cambia el otro.</summary>
static class Figura
{
    static readonly Color R = C(0xe3150f), RO = C(0x8d0a08), RC = C(0xff4a35), N = C(0x0d0a0c), N2 = C(0x1d1518), N3 = C(0x33211f);
    static readonly Bitmap Cara = new(typeof(Figura).Assembly.GetManifestResourceStream("guardian.png")!);
    static readonly Dictionary<int, Bitmap> Caras = []; // Cabeza con su borde rojo, ya achicada para cada tamaño de pantalla.
    static Color C(int c) => Color.FromArgb(255, Color.FromArgb(c));
    static float Sin(double x) => (float)Math.Sin(x);
    static float Cos(double x) => (float)Math.Cos(x);
    const float AnchoCara = 53, AltoCara = 83, Orilla = 2;

    static Bitmap Cabeza(float e)
    {
        var alto = (int)Math.Ceiling((AltoCara + 2 * Orilla) * e);
        if (Caras.TryGetValue(alto, out var hecha)) return hecha;
        var b = new Bitmap((int)Math.Ceiling((AnchoCara + 2 * Orilla) * e), alto, PixelFormat.Format32bppPArgb);
        using var g = Graphics.FromImage(b);
        (g.InterpolationMode, g.PixelOffsetMode) = (InterpolationMode.HighQualityBicubic, PixelOffsetMode.HighQuality);
        g.ScaleTransform(e, e);
        using var rojo = new ImageAttributes();
        rojo.SetColorMatrix(new([[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 0.29f, 0.21f, 0, 1]]));
        foreach (var (x, y) in new[] { (-1.2f, 0f), (1.2f, 0), (0, -1.3f), (0, 1) })
            g.DrawImage(Cara, [new(Orilla + x, Orilla + y), new(Orilla + x + AnchoCara, Orilla + y), new PointF(Orilla + x, Orilla + y + AltoCara)], new RectangleF(0, 0, Cara.Width, Cara.Height), GraphicsUnit.Pixel, rojo);
        g.DrawImage(Cara, Orilla, Orilla, AnchoCara, AltoCara);
        return Caras[alto] = b;
    }
    static void P(Graphics g, Brush? f, Color? borde, float w, params ReadOnlySpan<(float x, float y)> p)
    {
        var q = new PointF[p.Length];
        for (var i = 0; i < q.Length; i++) q[i] = new(p[i].x, p[i].y);
        if (f != null) g.FillPolygon(f, q);
        if (borde is { } b) { using var l = new Pen(b, w) { LineJoin = LineJoin.Round }; g.DrawPolygon(l, q); }
    }
    static void P(Graphics g, Color f, Color? borde, float w, params ReadOnlySpan<(float x, float y)> p) { using var b = new SolidBrush(f); P(g, b, borde, w, p); }
    static LinearGradientBrush Baja(float y0, float y1, Color a, Color b) => new(new PointF(0, y0), new PointF(0, y1), a, b) { WrapMode = WrapMode.TileFlipXY };
    static void Luz(Graphics g, float x, float y, float r, float a)
    {
        using var c = new GraphicsPath();
        c.AddEllipse(x - r, y - r, 2 * r, 2 * r);
        using var b = new PathGradientBrush(c) { CenterPoint = new(x, y), CenterColor = Color.FromArgb((int)(Math.Clamp(a, 0, 1) * 255), 255, 50, 30), SurroundColors = [Color.FromArgb(0, 255, 50, 30)] };
        g.FillPath(b, c);
    }
    /// <summary>Dos huesos: dónde quedan el codo y la mano. «s» dice para qué lado dobla.</summary>
    static (float ex, float ey, float x, float y) Dobla(float ax, float ay, float bx, float by, float l1, float l2, int s)
    {
        var (dx, dy) = (bx - ax, by - ay);
        var d = Math.Max(0.01f, MathF.Sqrt(dx * dx + dy * dy));
        var m = l1 + l2 - 0.5f;
        if (d > m) { (bx, by) = (ax + dx / d * m, ay + dy / d * m); (dx, dy, d) = (bx - ax, by - ay, m); }
        var a = Math.Atan2(dy, dx) + Math.Acos(Math.Clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) * s;
        return (ax + Cos(a) * l1, ay + Sin(a) * l1, bx, by);
    }
    static void Hueso(Graphics g, float ax, float ay, float bx, float by, float w1, float w2, Color f, Color s)
    {
        var a = Math.Atan2(by - ay, bx - ax);
        var (x, y, mx, my, w) = (-Sin(a), Cos(a), ax + (bx - ax) * 0.3f, ay + (by - ay) * 0.3f, Math.Max(w1, w2) * 1.12f);
        P(g, f, s, 1.1f, (ax + x * w1 * .7f, ay + y * w1 * .7f), (mx + x * w, my + y * w), (bx + x * w2, by + y * w2), (bx - x * w2, by - y * w2), (mx - x * w, my - y * w), (ax - x * w1 * .7f, ay - y * w1 * .7f));
    }

    public static void Dibuja(Graphics g, Pose p, float t)
    {
        var e = g.Transform.Elements[0];
        if (p.Dir < 0)
        {
            g.ScaleTransform(-1, 1);
            p = p with { Ojo = new(-p.Ojo.X, p.Ojo.Y), Apunta = p.Apunta is { } q ? new PointF(-q.X, q.Y) : null };
        }
        var (w, f, a) = (p.Paso, p.Fase, p.Aire);
        float res = Sin(t * 2) * 1.2f * (1 - w), bob = -Math.Abs(Sin(f)) * 4 * w + res * .5f, inc = w * 5;
        float cad = -79 + bob + (p.Gesto == "celebra" ? -Math.Abs(Sin(t * 7)) * 5 : 0), hom = cad - 52;
        // Capa
        float vu = Sin(t * 2.3) * 3 + w * Sin(f * 2) * 4, at = -(w * 20 + a * 16);
        using (var b = Baja(hom, 0, C(0xa30d0a), C(0x2a0405)))
            P(g, b, C(0xff3a26), 1.2f, (-24, hom - 2), (24, hom - 2), (33 + at * .6f + vu, -34 + bob), (30 + at + vu, -13), (21 + at + vu * 1.2f, -24), (13 + at - vu, -9), (3 + at + vu, -22), (-8 + at - vu, -8), (-17 + at + vu, -23), (-28 + at - vu, -11), (-34 + at * .6f - vu, -36 + bob));
        // Piernas
        foreach (var i in (int[])[1, 0])
        {
            var q = f + i * Math.PI;
            float fx = (i == 1 ? -13 : 13) * (1 - w * .55f) + Cos(q) * 22 * w + a * (i == 1 ? -12 : 10), fy = -Math.Max(0, Sin(q)) * 13 * w - a * (i == 1 ? 8 : 20) - 4, hx = i == 1 ? -10 : 10;
            var (kx, ky, ex, ey) = Dobla(hx, cad, fx, fy - 6, 36, 36, -1);
            Hueso(g, hx, cad, kx, ky, 10, 7.5f, i == 1 ? N : N2, i == 1 ? RO : RC);
            Hueso(g, kx, ky, ex, ey, 8.5f, 6.5f, i == 1 ? RO : R, RC);
            P(g, N, RC, 1, (kx - 6, ky - 6), (kx + 7, ky - 7), (kx + 8, ky + 4), (kx, ky + 9), (kx - 6, ky + 4));
            P(g, N2, RC, 1.3f, (ex - 7, ey - 3), (ex + 6, ey - 4), (ex + 17, ey + 7), (ex + 17, ey + 10), (ex - 9, ey + 10));
        }
        void Brazo(int i, bool delante)
        {
            float hx = i == 1 ? -29 : 29, hy = hom + 7, mx = hx + (i == 1 ? -9 : 9) - Cos(f + i * Math.PI) * 18 * w, my = hom + 56 - Math.Abs(Cos(f)) * 6 * w + res;
            var (s, senala) = (i == 1 ? 1 : -1, p.Apunta != null);
            if (p.Gesto == "brazos" && !senala) (mx, my) = (i == 1 ? 16 : -16, hom + (i == 1 ? 27 : 31));
            if (p.Gesto == "saluda" && i == 0 && !senala) (mx, my, s) = (hx + 17 + Sin(t * 9) * 7, hom - 38, 1);
            if (p.Gesto == "celebra") (mx, my, s) = (hx + (i == 1 ? -13 : 13), hom - 42 + Sin(t * 7 + i) * 5, i == 1 ? -1 : 1);
            if (p.Gesto == "susto") (mx, my, s) = (hx + (i == 1 ? -22 : 22) + Sin(t * 20 + i) * 3, hom - 22, i == 1 ? -1 : 1);
            if (p.Gesto == "escucha" && i == 0 && !senala) (mx, my, s) = (32, hom - 40 + Sin(t * 3) * 1.5f, 1);
            if (p.Gesto == "piensa" && i == 0 && !senala) (mx, my, s) = (10, hom - 12 + Sin(t * 2) * 1.5f, 1);
            if (p.Apunta is { } al && i == 0)
            {
                var g0 = Math.Atan2(al.Y - hy, al.X - hx);
                var l = 44 + p.Toca * 13;
                (mx, my, s) = (hx + Cos(g0) * l, hy + Sin(g0) * l, al.Y > hy ? -1 : 1);
            }
            var (ex, ey, gx, gy) = Dobla(hx, hy, mx, my, 29, 29, s);
            Hueso(g, hx, hy, ex, ey, 7.5f, 6, N2, delante ? RC : RO);
            Hueso(g, ex, ey, gx, gy, 8.5f, 5.5f, delante ? R : RO, RC);
            var antes = g.Save();
            g.TranslateTransform(gx, gy);
            g.RotateTransform((float)(Math.Atan2(gy - ey, gx - ex) * 180 / Math.PI));
            if (senala && i == 0) { P(g, N2, RC, 1.3f, (-2, -5.5f), (7, -5.5f), (8, -2.5f), (20, -2), (20, 1), (8, 1.5f), (7, 6), (-2, 5.5f)); Luz(g, 21, 0, 13, .9f); }
            else
            {
                P(g, N2, RC, 1.3f, (-2, -5.5f), (8, -5.5f), (11, 0), (8, 5.5f), (-2, 5.5f));
                if (p.Gesto != "brazos") foreach (var k in (int[])[-4, 0, 4]) P(g, N3, null, 0, (8, k - 1.4f), (15, k * .8f), (8, k + 1.4f));
            }
            g.Restore(antes);
        }
        if (p.Gesto != "brazos") Brazo(1, false);
        // Torso
        var e0 = g.Save();
        g.TranslateTransform(0, cad); g.RotateTransform(inc); g.TranslateTransform(0, -cad);
        P(g, N2, RC, 1.3f, (-13, cad - 12), (13, cad - 12), (15, cad + 2), (6, cad + 13), (-6, cad + 13), (-15, cad + 2));
        P(g, R, null, 0, (-6, cad - 6), (6, cad - 6), (0, cad + 11));
        using (var b = Baja(hom, hom + 42, C(0x2c1c1e), N)) P(g, b, RC, 1.3f, (-31, hom), (31, hom), (27, hom + 20), (14, hom + 42), (-14, hom + 42), (-27, hom + 20));
        using (var b = Baja(hom, hom + 24, C(0xff2a1b), RO)) P(g, b, RC, 1, (-27, hom + 3), (-4, hom + 5), (-4, hom + 22), (-20, hom + 24));
        using (var b = Baja(hom, hom + 24, C(0xd3140e), C(0x6b0706))) P(g, b, RC, 1, (27, hom + 3), (4, hom + 5), (4, hom + 22), (20, hom + 24));
        foreach (var y in (int[])[28, 34]) P(g, N3, RO, .8f, (-10, hom + y), (10, hom + y), (8, hom + y + 4), (-8, hom + y + 4));
        Luz(g, 0, hom + 14, 17, .55f + .25f * Sin(t * 2.4) + .3f * p.Habla);
        using (var b = new SolidBrush(C(0xffb09c))) g.FillEllipse(b, -3.4f, hom + 10.6f, 6.8f, 6.8f);
        g.Restore(e0);
        P(g, RO, RC, 1.3f, (-20, hom - 7), (-37, hom - 5), (-46, hom + 7), (-38, hom + 17), (-25, hom + 11));
        using (var b = Baja(hom - 7, hom + 17, C(0xff3524), RO)) P(g, b, RC, 1.3f, (20, hom - 7), (37, hom - 5), (46, hom + 7), (38, hom + 17), (25, hom + 11));
        if (p.Gesto == "brazos") Brazo(1, false);
        Brazo(0, true);
        // La cabeza del logo
        var e1 = g.Save();
        g.TranslateTransform(p.Ojo.X * 2.2f + inc * .7f, hom + 9 + res * .6f);
        g.RotateTransform((p.Gesto switch { "saluda" => Sin(t * 4) * 4, "escucha" => 7, "piensa" => -5, _ => 0 }) + p.Ojo.X * 3);
        P(g, N2, RO, 1, (-9, -10), (9, -10), (12, 6), (-12, 6));
        g.DrawImage(Cabeza(e), -AnchoCara / 2 - Orilla, -AltoCara - Orilla, AnchoCara + 2 * Orilla, AltoCara + 2 * Orilla);
        var c = t % 4.3f;
        var ojos = .35f + .4f * (c < .13f ? Math.Abs(c - .065f) / .065f : 1) + (p.Gesto is "susto" or "escucha" ? .35f : 0);
        foreach (var x in (int[])[-13, 12]) Luz(g, x, -AltoCara * .543f, 9, ojos);
        if (p.Habla > 0)
        {
            using var b = new SolidBrush(C(0xff8c70));
            for (var i = 0; i < 9; i++) { var v = 1 + p.Habla * 9 * (1 - Math.Abs(i - 4) / 5f) * Math.Abs(Sin(t * (9 + i * 1.9) + i * 2)); g.FillRectangle(b, -10.5f + i * 2.5f, -AltoCara * .19f - v / 2, 1.6f, v); }
        }
        g.Restore(e1);
        // Ondas de voz: entran cuando escucha y salen cuando habla.
        var oye = p.Gesto == "escucha";
        var fuerza = oye ? 1 : p.Habla;
        if (fuerza < .05f) return;
        foreach (var lado in (int[])[-1, 1])
            for (var i = 0; i < 3; i++)
            {
                var u = ((t * (oye ? -.9f : 1.1f) + i / 3f) % 1 + 1) % 1;
                using var l = new Pen(Color.FromArgb((int)(Math.Clamp(Sin(u * Math.PI) * .85f * fuerza, 0, 1) * 255), 255, 110, 85), 3);
                var r = 20 + u * 26;
                g.DrawArc(l, lado * 20 - r, -168 - r, 2 * r, 2 * r, lado > 0 ? -34 : 146, 68);
            }
    }
}

using System.Drawing.Drawing2D;
using System.Windows.Automation;

namespace Nexus;

/// <summary>Una ventana transparente encima de todo, que deja pasar los clics y nunca quita el foco.</summary>
abstract class Encima : Form
{
    static readonly Color Nada = Color.FromArgb(1, 2, 3);
    protected Encima(Rectangle donde)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        Bounds = donde;
        BackColor = Nada;
        TransparencyKey = Nada;
        DoubleBuffered = true;
    }
    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams
    {
        get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x20 | 0x80 | 0x80000 | 8; return p; } // Sin activar, clic a través, fuera de la barra de tareas, siempre encima.
    }
    protected static void Etiqueta(Graphics g, string t, float x, float y, Font f)
    {
        var m = g.MeasureString(t, f);
        var r = new RectangleF(x, y, m.Width + 2, m.Height);
        using var borde = new Pen(Color.White, 1);
        g.FillRectangle(Brushes.Black, r);
        g.DrawRectangle(borde, r.X, r.Y, r.Width, r.Height);
        g.DrawString(t, f, Brushes.White, r.X + 1, r.Y);
    }
}

record Marca(int N, Rectangle Donde, string Nombre, AutomationElement? Cosa);

/// <summary>Un número sobre cada cosa que se puede tocar en la ventana de adelante.</summary>
sealed class Numeros : Encima
{
    readonly List<Marca> marcas;
    public Numeros(Rectangle pantalla, List<Marca> marcas) : base(pantalla) => this.marcas = marcas;
    protected override void OnPaint(PaintEventArgs e)
    {
        using var f = new Font("Segoe UI", 11 * DeviceDpi / 96f, FontStyle.Bold, GraphicsUnit.Pixel);
        using var letra = new Font(f.FontFamily, 14 * DeviceDpi / 96f, FontStyle.Bold, GraphicsUnit.Pixel);
        foreach (var m in marcas) Etiqueta(e.Graphics, $"{m.N}", m.Donde.X - Left, m.Donde.Y - Top, letra);
    }

    static readonly HashSet<ControlType> Tocables = [ControlType.Button, ControlType.Hyperlink, ControlType.MenuItem, ControlType.TabItem, ControlType.ListItem, ControlType.CheckBox, ControlType.RadioButton, ControlType.ComboBox, ControlType.Edit, ControlType.TreeItem, ControlType.SplitButton, ControlType.DataItem, ControlType.Slider];

    /// <summary>Lo que se puede tocar en la ventana de adelante, leído con la misma función que usan los lectores de pantalla.</summary>
    public static async Task<List<Marca>> Leer(nint ventana)
    {
        // Algunos programas demoran en mostrar sus botones la primera vez, o se quedan pegados.
        for (var i = 0; ; i++)
        {
            var tarea = Task.Run(() => Una(ventana));
            if (await Task.WhenAny(tarea, Task.Delay(6000)) != tarea) return [];
            var r = await tarea;
            if (r.Count > 5 || i == 1) return r;
            await Task.Delay(700);
        }
    }
    static List<Marca> Una(nint ventana)
    {
        var salida = new List<Marca>();
        try
        {
            var raiz = AutomationElement.FromHandle(ventana);
            var pide = new CacheRequest { TreeScope = TreeScope.Element };
            pide.Add(AutomationElement.BoundingRectangleProperty);
            pide.Add(AutomationElement.NameProperty);
            using (pide.Activate())
            {
                var que = new AndCondition(new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new PropertyCondition(AutomationElement.IsEnabledProperty, true),
                    new OrCondition([.. Tocables.Select(t => new PropertyCondition(AutomationElement.ControlTypeProperty, t))]));
                var visible = SystemInformation.VirtualScreen;
                foreach (AutomationElement x in raiz.FindAll(TreeScope.Descendants, que))
                {
                    var r = x.Cached.BoundingRectangle;
                    if (r.IsEmpty || r.Width < 4 || r.Height < 4) continue;
                    var d = new Rectangle((int)r.X, (int)r.Y, (int)r.Width, (int)r.Height);
                    if (!visible.IntersectsWith(d) || salida.Any(m => m.Donde == d)) continue;
                    salida.Add(new(salida.Count + 1, d, x.Cached.Name ?? "", x));
                    if (salida.Count >= 300) break;
                }
            }
        }
        catch (Exception e) when (e is ElementNotAvailableException or System.Runtime.InteropServices.COMException or ArgumentException or InvalidOperationException) { Datos.Registro($"Botones: {e.Message}"); }
        return salida;
    }

    /// <summary>El nombre de lo que hay en un punto, para no tocar «Pagar» sin preguntar.</summary>
    public static async Task<string> NombreEn(Point p)
    {
        var t = Task.Run(() => { try { return AutomationElement.FromPoint(new System.Windows.Point(p.X, p.Y)).Current.Name ?? ""; } catch { return ""; } });
        return await Task.WhenAny(t, Task.Delay(1500)) == t ? await t : "";
    }

    /// <summary>Si el cursor está en un cuadro de clave.</summary>
    public static async Task<bool> EnClave()
    {
        var t = Task.Run(() => { try { return AutomationElement.FocusedElement?.Current.IsPassword == true; } catch { return false; } });
        return await Task.WhenAny(t, Task.Delay(1500)) == t && await t;
    }

    static bool EsTexto(AutomationElement x) => x.Current.ControlType == ControlType.Edit || (x.Current.ControlType == ControlType.Document && x.Current.IsKeyboardFocusable);
    /// <summary>Deja el cursor en un cuadro de texto de la ventana, si no lo está ya.</summary>
    public static async Task IrAlTexto(nint ventana)
    {
        var t = Task.Run(() =>
        {
            try
            {
                var foco = AutomationElement.FocusedElement;
                if (foco != null && EsTexto(foco) && foco.Current.ControlType == ControlType.Edit) return;
                var que = new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit), new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new PropertyCondition(AutomationElement.IsKeyboardFocusableProperty, true));
                // En un chat, el cuadro para escribir es el que está más abajo.
                var cajas = AutomationElement.FromHandle(ventana).FindAll(TreeScope.Descendants, que).Cast<AutomationElement>().ToList();
                cajas.MaxBy(c => c.Current.BoundingRectangle.Bottom)?.SetFocus();
            }
            catch (Exception e) { Datos.Registro($"Cuadro de texto: {e.Message}"); }
        });
        await Task.WhenAny(t, Task.Delay(4000));
    }
}

/// <summary>Nueve cuadros numerados. Cada número acerca más, hasta llegar al punto exacto.</summary>
sealed class Cuadricula : Encima
{
    public Rectangle Zona { get; private set; }
    public Cuadricula(Rectangle pantalla) : base(pantalla) => Zona = pantalla;
    public Point Centro => new(Zona.X + Zona.Width / 2, Zona.Y + Zona.Height / 2);
    public void Acercar(int n)
    {
        if (n is < 1 or > 9 || Zona.Width < 12) return;
        var (w, h) = (Zona.Width / 3, Zona.Height / 3);
        Zona = new(Zona.X + (n - 1) % 3 * w, Zona.Y + (n - 1) / 3 * h, w, h);
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        var z = new Rectangle(Zona.X - Left, Zona.Y - Top, Zona.Width, Zona.Height);
        using var negro = new Pen(Color.Black, 3);
        using var rojo = new Pen(Color.FromArgb(255, 70, 60), 1);
        using var f = new Font("Segoe UI", Math.Clamp(z.Height / 9f, 11, 60), FontStyle.Bold, GraphicsUnit.Pixel);
        foreach (var lapiz in new[] { negro, rojo })
            for (var i = 0; i < 4; i++)
            {
                g.DrawLine(lapiz, z.X + z.Width * i / 3, z.Y, z.X + z.Width * i / 3, z.Bottom);
                g.DrawLine(lapiz, z.X, z.Y + z.Height * i / 3, z.Right, z.Y + z.Height * i / 3);
            }
        if (z.Height < 60) return; // Tan cerca los números taparían lo que se quiere tocar.
        for (var n = 0; n < 9; n++) Etiqueta(g, $"{n + 1}", z.X + z.Width * (n % 3) / 3f + 4, z.Y + z.Height * (n / 3) / 3f + 4, f);
    }
}

/// <summary>Tapa una pantalla de negro, para los equipos que se dormirían si se apaga de verdad. Cualquier tecla o clic la quita.</summary>
sealed class Oscura : Form
{
    readonly Point partio = Cursor.Position;
    public Oscura(Rectangle r)
    {
        (FormBorderStyle, StartPosition, Bounds, BackColor, TopMost, ShowInTaskbar) = (FormBorderStyle.None, FormStartPosition.Manual, r, Color.Black, true, false);
        Shown += (_, _) => Cursor.Hide();
        FormClosed += (_, _) => Cursor.Show();
        MouseDown += (_, _) => Close();
        KeyDown += (_, _) => Close();
        MouseMove += (_, _) => { var p = Cursor.Position; if (Math.Abs(p.X - partio.X) + Math.Abs(p.Y - partio.Y) > 40) Close(); };
    }
}

/// <summary>El número de cada pantalla, en grande.</summary>
sealed class NumeroPantalla : Encima
{
    readonly int n;
    public NumeroPantalla(Rectangle r, int n) : base(new(r.X + r.Width / 2 - 150, r.Y + r.Height / 2 - 150, 300, 300)) => this.n = n;
    protected override void OnPaint(PaintEventArgs e)
    {
        using var f = new Font("Segoe UI", 200, FontStyle.Bold, GraphicsUnit.Pixel);
        e.Graphics.FillRectangle(Brushes.Black, ClientRectangle);
        TextRenderer.DrawText(e.Graphics, $"{n}", f, ClientRectangle, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
}

/// <summary>El recuadro chico que muestra qué oyó Nexus y qué está haciendo.</summary>
sealed class Panel : Encima
{
    string estado = "Partiendo", texto = "";
    List<string> opciones = [];
    Color luz = Color.Gray;
    public string Texto => texto;
    public Panel() : base(new(0, 0, 10, 10)) { Opacity = 0.94; Acomodar(); }
    int E(int v) => v * DeviceDpi / 96;
    void Acomodar()
    {
        var a = Screen.PrimaryScreen!.WorkingArea;
        var alto = E(64 + opciones.Count * 24);
        Bounds = new(a.Right - E(380), a.Bottom - alto - E(12), E(368), alto);
    }
    public void Mostrar(string estado, string texto, Color luz, List<string>? opciones = null)
    {
        (this.estado, this.texto, this.luz, this.opciones) = (estado, texto, luz, opciones ?? []);
        Acomodar();
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.None;
        g.FillRectangle(Brushes.Black, ClientRectangle);
        using var punto = new SolidBrush(luz);
        g.FillRectangle(punto, 0, 0, E(5), Height);
        using var fuerte = new Font("Segoe UI", E(14), FontStyle.Bold, GraphicsUnit.Pixel);
        using var normal = new Font("Segoe UI", E(14), FontStyle.Regular, GraphicsUnit.Pixel);
        const TextFormatFlags corta = TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix;
        TextRenderer.DrawText(g, estado, fuerte, new Rectangle(E(16), E(8), Width - E(24), E(22)), Color.White, corta);
        TextRenderer.DrawText(g, texto, normal, new Rectangle(E(16), E(32), Width - E(24), E(22)), Color.Gainsboro, corta);
        for (var i = 0; i < opciones.Count; i++) TextRenderer.DrawText(g, $"{i + 1}. {opciones[i]}", normal, new Rectangle(E(16), E(60 + i * 24), Width - E(24), E(22)), Color.White, corta);
    }
}

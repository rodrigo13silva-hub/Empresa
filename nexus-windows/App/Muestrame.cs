using System.Text.Json;

namespace Nexus;

/// <summary>El Guardián unido a la conversación: tocarlo es llamarlo, y puede mostrar dónde está algo o cómo se hace, sin tocar nada.</summary>
sealed partial class Nexus
{
    readonly Guardian guardian = new(Datos.Ajustes.MonitoX is { } x && Datos.Ajustes.MonitoY is { } y ? new Point(x, y) : null);
    public Guardian Figura => guardian;

    void PonerGuardian()
    {
        guardian.Permiso = () => Datos.Ajustes.Monito && !EnCelular && !Energia.Siempre;
        guardian.Habla = () => boca?.Sonando == true;
        guardian.Pagina = () => cerebro.Visible && cerebro.WindowState != FormWindowState.Minimized && Win.GetForegroundWindow() == cerebro.Handle ? cerebro.Bounds : Rectangle.Empty;
        guardian.Toque += () => _ = Tocado();
        guardian.ClicDerecho += () => icono.ContextMenuStrip!.Show(Cursor.Position);
        guardian.Mudado += p => { (Datos.Ajustes.MonitoX, Datos.Ajustes.MonitoY) = (p.X, p.Y); Datos.GuardarAjustes(); };
        Win.AntesDeTocar = () => guardian.Traspasa();
        guardian.Partir();
    }

    /// <summary>Un toque es decirle «oye Nexus». Si está hablando, se calla.</summary>
    public async Task Tocado()
    {
        if (descansa) { Descansar(false); return; }
        if (boca is not { } b) return;
        if (b.Sonando) { b.Callar(); maniobra++; Reposo(); return; }
        if (espera != null || junta != null || dicta) return; // Ya está escuchando.
        conoce = false; // Quien lo toca manda, aunque no sea la voz que conoce.
        var mia = llamado = DateTime.UtcNow;
        Tono(true);
        Muestra("Te escucho", "Dime, te escucho", Amarillo);
        await Task.Delay(8200);
        if (llamado == mia && !habla && panel.Texto == "Dime, te escucho") Reposo();
    }

    async Task<bool> ElGuardian(string que)
    {
        if (que is "esconder" or "mostrar")
        {
            Datos.Ajustes.Monito = monitoMenu.Checked = que == "mostrar";
            Datos.GuardarAjustes();
            if (que == "esconder") { guardian.Calla(); await Di("Me escondo. Sigo escuchando. Di: oye Nexus, aparece, y vuelvo."); return true; }
            guardian.Gesto("saluda");
            await Di(EnCelular ? "Aparezco en este computador cuando deje de trabajar el celular." : "Aquí estoy.");
            return true;
        }
        if (!guardian.Presente) { await Di(Datos.Ajustes.Monito ? "Ahora no estoy a la vista." : "Estoy escondido. Di: aparece."); return true; }
        switch (que)
        {
            case "pasea": guardian.Pasea(); break;
            case "ven": guardian.Ven(Cursor.Position); break;
            default: guardian.Gesto(que, 4); break;
        }
        Tono(true);
        return true;
    }

    // --- Mostrar dónde, sin tocar ---
    string guia = ""; // Lo que le está enseñando a hacer.
    readonly List<string> pasos = [];
    (Rectangle donde, string nombre, nint ventana, DateTime cuando) mostrado;
    async Task Senala(Rectangle donde, string nombre, nint ventana, string dice)
    {
        mostrado = (donde, nombre, ventana, DateTime.UtcNow);
        if (guardian.Presente) guardian.Senala(donde, 9);
        else Marcar([new(1, donde, nombre, null)]); // Sin él a la vista, lo marca un número.
        await Di(dice);
        sigue = DateTime.UtcNow.AddSeconds(12);
    }
    async Task<bool> DondeEsta(string que)
    {
        var h = Win.GetForegroundWindow();
        var hay = Texto.Elegir(que, await Numeros.Leer(h), m => m.Nombre, minimo: 0.8);
        if (hay.Count == 1) { guia = ""; await Senala(hay[0].Donde, hay[0].Nombre, h, "Aquí está. Si quieres que lo toque, di: tócalo."); return true; }
        if (hay.Count > 1) { Marcar([.. hay.Select((m, i) => m with { N = i + 1 })]); await Di("Hay varios. Te los marqué con números."); return true; }
        if (!await Claude.Lista()) return await Falla($"No veo {que} en esta ventana.", "No encontró lo que había que señalar");
        return await ComoSeHace($"muéstrame dónde está {que}");
    }
    /// <summary>Un paso a la vez: lo señala, lo explica y espera a que la persona lo haga.</summary>
    async Task<bool> ComoSeHace(string que)
    {
        if (que.Length > 0) { guia = que; pasos.Clear(); }
        else if (guia.Length == 0 || DateTime.UtcNow - mostrado.cuando > TimeSpan.FromMinutes(10)) { await Di("Dime qué quieres aprender a hacer en esta ventana."); sigue = DateTime.UtcNow.AddSeconds(12); return true; }
        if (!await PuedeMirar()) return true;
        var mia = ++maniobra;
        var h = Win.GetForegroundWindow();
        var zona = Zona(h);
        if (zona.Width < 20 || zona.Height < 20) return await Falla("No veo ninguna ventana al frente. Ábrela y pídemelo de nuevo.", "No había ventana al frente");
        var (jpg, escala, vacia) = await Mirar(zona);
        if (vacia) return await Falla("Este programa no me deja ver su imagen. Si es un juego, ponlo en modo ventana sin bordes.", "La foto salió vacía");
        List<Marca> botones = [.. (await Numeros.Leer(h)).Where(b => b.Nombre.Trim().Length > 0).Take(120).Select((b, i) => b with { N = i + 1 })];
        Muestra("Mirando", guia, Azul);
        var (ancho, alto) = ((int)(zona.Width * escala), (int)(zona.Height * escala));
        var pide = $"Quiere aprender: «{guia}»\nVentana: {Win.Titulo(h)}\nLa foto mide {ancho} por {alto} píxeles.\n"
            + (pasos.Count > 0 ? $"Ya le mostraste: {string.Join("; ", pasos.TakeLast(10))}. Dice que lo hizo: revisa en la foto y muestra el que sigue.\n" : "")
            + (botones.Count > 0 ? "Botones:\n" + string.Join("\n", botones.Select(b => $"{b.N}. {(b.Nombre.Length > 70 ? b.Nombre[..70] : b.Nombre).ReplaceLineEndings(" ")}")) : "");
        var (datos, error) = await Avisando(Claude.Conversar(Maniobra.Guia, pide, Maniobra.FormaGuia, false, TimeSpan.FromSeconds(40), jpg), 2500, "Estoy mirando.");
        if (mia != maniobra) return false;
        if (datos is not { } d || Maniobra.LeerGuia(d, botones.Count, ancho, alto) is not { } p) return await Falla(error == "limite" ? "Tu plan de Claude llegó a su límite por ahora. Prueba más tarde." : "No alcancé a ver cómo se hace. Pídemelo de nuevo.", $"Claude al mostrar: {error}");
        if (p.Listo) guia = "";
        if (!p.Senala || Win.GetForegroundWindow() != h || Zona(h) != zona) { mostrado.cuando = DateTime.UtcNow; await Di(p.Decir); sigue = DateTime.UtcNow.AddSeconds(12); return true; }
        pasos.Add(p.Decir);
        var donde = p.N is { } n ? botones[n - 1].Donde : new Rectangle(zona.X + (int)(p.X / escala) - 12, zona.Y + (int)(p.Y / escala) - 12, 24, 24);
        await Senala(donde, p.N is { } k ? botones[k - 1].Nombre : "", h, p.Decir + (pasos.Count == 1 && !p.Listo ? " Cuando esté, dime: y ahora." : ""));
        return true;
    }
    async Task<bool> TocarLoMostrado()
    {
        var m = mostrado;
        if (DateTime.UtcNow - m.cuando > TimeSpan.FromMinutes(2)) return await Clic(Cursor.Position, "");
        if (Win.GetForegroundWindow() != m.ventana) { await Di("La ventana cambió. Pídeme de nuevo que te lo muestre."); return false; }
        mostrado = default;
        return await Clic(new(m.donde.X + m.donde.Width / 2, m.donde.Y + m.donde.Height / 2), "", m.nombre.Length > 0 ? m.nombre : null, m.donde);
    }
}

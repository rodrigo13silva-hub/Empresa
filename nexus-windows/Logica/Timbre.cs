namespace Nexus;

public enum Quien
{
    /// <summary>No alcanza para saberlo: muy corto, muy ruidoso o todavía no conoce la voz de la persona.</summary>
    NoSe,
    Suya,
    Otra,
}

/// <summary>De quién es una frase, cuánto se parece (de 0 a 1) y qué partes del audio son suyas. Sin partes: sirve completo.</summary>
public sealed record Juicio(Quien Quien, float Nota, List<(int desde, int hasta)> Partes);

/// <summary>
/// Reconoce la voz de la persona por su timbre, entre videos, música y otra gente. No es una clave: solo sirve para saber a quién hacerle caso.
/// Mientras alguien habla, compara cada 0,4 segundos lo último que oyó con la huella de la persona. Es lo mismo que Timbre.kt en el celular, y se cambian juntos.
/// Los límites salen de medir 11 voces reales en español, de cerca, con eco y con otra voz o música de fondo.
/// </summary>
public sealed class Timbre(Func<float[], float[]?> sacar)
{
    public const int Hertz = 16000, Ventana = 25600, Paso = 6400;
    const float Alto = 0.40f, Segura = 0.50f, Bajo = 0.30f, Ajena = 0.25f;
    const int Fuera = 3; // Notas bajas seguidas para decir que ya no habla la persona.

    /// <summary>La huella de la persona. Null: todavía no la conoce y no juzga a nadie.</summary>
    public volatile float[]? Mia;
    readonly float[] ultimo = new float[Ventana];
    readonly List<(long fin, float nota)> notas = [];
    long dados, desdeHabla = -1, proxima;

    /// <summary>La persona habló, y lo que sigue sonando ya no es ella: conviene cortar aquí, sin esperar un silencio que con una tele no llega.</summary>
    public bool SeFue { get; private set; }
    /// <summary>Lo que suena ahora no es la persona.</summary>
    public bool Ajeno { get; private set; }

    /// <summary>Cada trozo que recibe el detector de voz, en el mismo orden. habla: si el detector oye una voz.</summary>
    public void Oir(float[] x, bool habla)
    {
        foreach (var v in x) ultimo[dados++ % Ventana] = v;
        if (Mia == null) return;
        if (!habla) { if (desdeHabla >= 0) { desdeHabla = -1; SeFue = Ajeno = false; } return; }
        if (desdeHabla < 0) { desdeHabla = dados - x.Length; proxima = Math.Max(desdeHabla + Ventana, dados); }
        if (dados < proxima || dados < Ventana) return;
        proxima = dados + Paso;
        var trozo = new float[Ventana];
        for (var i = 0; i < Ventana; i++) trozo[i] = ultimo[(dados + i) % Ventana];
        notas.Add((dados, Nota(trozo)));
        if (notas.Count > 200) notas.RemoveRange(0, 100);
        var estas = notas.Where(n => n.fin > desdeHabla).Select(n => n.nota).ToList();
        Ajeno = estas.Count >= Fuera && estas.TakeLast(Fuera).All(n => n < Bajo);
        SeFue = Ajeno && Tramos(estas).Count > 0;
    }

    /// <summary>El detector partió de cero: su cuenta de muestras también.</summary>
    public void Nuevo() { notas.Clear(); (dados, desdeHabla, proxima, SeFue, Ajeno) = (0, -1, 0, false, false); }

    float Nota(float[] x) => Mia is { } m && sacar(x) is { } v ? Parecido(m, v) : 0;

    /// <summary>De quién es la frase que empieza en «desde», contando igual que el detector.</summary>
    public Juicio Juzgar(float[] x, long desde)
    {
        if (Mia == null) return new(Quien.NoSe, 0, []);
        var toda = Nota(x.Length <= Hertz * 5 ? x : x[..(Hertz * 5)]);
        if (x.Length < Hertz * 0.8) return new(Quien.NoSe, toda, []); // Un «sí» no alcanza para saber de quién es.
        var mias = notas.Where(n => n.fin - Ventana >= desde - Paso && n.fin <= desde + x.Length + Paso).ToList();
        var valores = mias.Select(n => n.nota).ToList();
        var tramos = Tramos(valores);
        if (toda >= Alto && !HayAjeno(valores)) return new(Quien.Suya, toda, []);
        if (tramos.Count > 0)
        {
            // Las notas dicen por dónde anda la persona, con un segundo de duda. El borde fino lo da el volumen: ella está más cerca que la tele.
            var partes = tramos.Select(t => Ajustar(x,
                t.de == 0 ? 0 : (int)Math.Clamp(mias[t.de].fin - Ventana - Paso - desde, 0, x.Length),
                t.a == valores.Count - 1 ? x.Length : (int)Math.Clamp(mias[t.a].fin - desde, 0, x.Length))).Where(p => p.hasta > p.desde).ToList();
            for (var i = partes.Count - 1; i > 0; i--) if (partes[i].desde <= partes[i - 1].hasta) { partes[i - 1] = (partes[i - 1].desde, partes[i].hasta); partes.RemoveAt(i); }
            return new(Quien.Suya, tramos.Max(t => valores[t.de..(t.a + 1)].Max()), partes);
        }
        var mejor = valores.Count > 0 ? Math.Max(toda, valores.Max()) : toda;
        return new(toda >= (valores.Count >= 3 ? Segura : Alto) ? Quien.Suya : mejor >= (x.Length < Ventana ? Ajena - 0.07f : Bajo) ? Quien.NoSe : Quien.Otra, mejor, []);
    }

    /// <summary>Corre los bordes hasta donde suena tan fuerte como la persona. Si el fondo suena casi igual, quedan donde estaban.</summary>
    static (int desde, int hasta) Ajustar(float[] x, int desde, int hasta)
    {
        const int cuadro = 800;
        var f = Enumerable.Range(0, (hasta - desde) / cuadro).Select(i => MathF.Sqrt(x.AsSpan(desde + i * cuadro, cuadro).ToArray().Sum(v => v * v) / cuadro)).ToArray();
        if (f.Length < 10) return (desde, hasta);
        var piso = f.OrderDescending().ElementAt(f.Length / 4) * 0.35f;
        var (a, b) = (0, f.Length - 1);
        while (a < Ventana / cuadro && a < b && f[a] < piso) a++;
        while (f.Length - b < Ventana / cuadro && b > a && f[b] < piso) b--;
        return (desde + Math.Max(0, a - 4) * cuadro, Math.Min(hasta, desde + (b + 4) * cuadro));
    }

    static bool HayAjeno(List<float> n)
    {
        var seguidas = 0;
        foreach (var v in n) { seguidas = v < Ajena ? seguidas + 1 : 0; if (seguidas >= Fuera) return true; }
        return false;
    }

    /// <summary>Dónde habla la persona: dos notas altas, o una muy alta, más las dudosas que la rodean.</summary>
    static List<(int de, int a)> Tramos(List<float> n)
    {
        var salida = new List<(int, int)>();
        for (var i = 0; i < n.Count;)
        {
            if (n[i] < Bajo) { i++; continue; }
            var (de, a, bajas) = (i, i, 0);
            for (i++; i < n.Count && bajas < Fuera; i++) if (n[i] >= Bajo) { a = i; bajas = 0; } else bajas++;
            var son = n[de..(a + 1)];
            if (son.Count(v => v >= Alto) >= 2 || son.Any(v => v >= Segura)) salida.Add((de, a));
        }
        return salida;
    }

    public static float Parecido(float[] a, float[] b)
    {
        if (a.Length != b.Length) return 0; // Una huella de otro motor.
        double p = 0, x = 0, y = 0;
        for (var i = 0; i < a.Length; i++) { p += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
        return x == 0 || y == 0 ? 0 : (float)(p / Math.Sqrt(x * y));
    }

    /// <summary>Une varias frases en una huella. Null si no parecen de la misma persona: había otra voz o mucho ruido.</summary>
    public static float[]? Unir(IReadOnlyList<float[]> frases)
    {
        // Una frase que no se parece a las demás se descarta.
        var buenas = frases.Where(f => frases.Count(o => o != f && Parecido(o, f) >= Alto) * 2 >= frases.Count - 1).ToList();
        if (buenas.Count < 3) return null;
        var suma = new float[buenas[0].Length];
        foreach (var f in buenas) { var largo = MathF.Sqrt(f.Sum(v => v * v)); for (var i = 0; i < suma.Length; i++) suma[i] += f[i] / largo; }
        var todo = MathF.Sqrt(suma.Sum(v => v * v));
        return [.. suma.Select(v => MathF.Round(v / todo, 5))];
    }
}

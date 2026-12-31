using Nexus;

/// <summary>De quién es cada parte de un audio, con un motor de mentira: el signo de las muestras dice quién habla.</summary>
static class PruebaTimbre
{
    public delegate void Frase(string dicho, params string[] espera);
    public static void Correr(Frase es, Action<bool, string> si)
    {
        foreach (var d in new[] { "aprende mi voz", "reconoce mi timbre de voz", "quiero que reconozcas mi voz", "aprende mi voz de nuevo" }) es(d, "mi-voz:::");
        es("olvida mi voz", "olvidar-voz:::"); es("¿me reconoces?", "quien-habla:::"); es("¿sabes quién soy?", "quien-habla:::"); es("¿quién eres?", "presentarse:::");

        float[] suya = [1, 0], otra = [0, 1];
        // Su parte pesa según cuántas muestras positivas hay en la ventana.
        Timbre Nuevo() => new(x => { var p = x.Count(v => v > 0) / (float)x.Length; return [p, 1 - p]; }) { Mia = suya };
        static float[] Suena(double s, float v) => [.. Enumerable.Repeat(v, (int)(s * 16000) / 512 * 512)];
        (Timbre t, List<int> seFue) Oir(float[] x)
        {
            var t = Nuevo();
            var cortes = new List<int>();
            for (var i = 0; i < x.Length; i += 512) { t.Oir(x[i..(i + 512)], true); if (t.SeFue) cortes.Add(i); }
            return (t, cortes);
        }
        var sola = Suena(4, 0.5f);
        var (a, ca) = Oir(sola);
        si(a.Juzgar(sola, 0) is { Quien: Quien.Suya, Partes.Count: 0 } && ca.Count == 0, "una frase suya va completa");
        var tele = Suena(6, -0.1f);
        var (b, cb) = Oir(tele);
        si(b.Juzgar(tele, 0).Quien == Quien.Otra && cb.Count == 0 && b.Ajeno, "un video no es ella, y no hay nada que cortar");
        float[] mezcla = [.. tele, .. Suena(3, 0.5f), .. tele];
        var (c, cc) = Oir(mezcla);
        var j = c.Juzgar(mezcla, 0);
        si(j is { Quien: Quien.Suya, Partes: [var p] } && p.desde is > 80000 and <= 96000 && p.hasta is >= 143000 and < 160000, $"recorta lo que dijo ella: {string.Join(", ", j.Partes)}");
        si(cc.Count > 0 && cc[0] / 16000.0 is > 9 and < 12, "nota que dejó de hablar aunque el video siga");
        si(new Timbre(_ => suya).Juzgar(sola, 0).Quien == Quien.NoSe, "sin conocerla no juzga a nadie");
        si(Nuevo().Juzgar(Suena(0.5, -0.5f), 0).Quien == Quien.NoSe, "un «sí» es muy corto para saber de quién es");
        c.Nuevo();
        si(!c.SeFue && !c.Ajeno, "parte de cero");
        si(Timbre.Unir([[1, 0.1f], [1, 0], [1, 0.05f], [0, 1]]) is { } u && Timbre.Parecido(u, suya) > 0.99 && Timbre.Unir([suya, otra, [-1, 0], [0, -1]]) == null, "la huella deja fuera la frase de otra persona");
        si(Timbre.Parecido([1, 0, 0], suya) == 0, "una huella de otro motor no sirve");
    }
}

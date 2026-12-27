using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>
/// Leer un párrafo de corrido. La voz se calcula por frases para empezar luego, pero cada una llega con medio segundo de silencio
/// en cada borde y a veces con una pausa donde no hay coma. Aquí se decide cuánto se calla de verdad: lo que piden los signos.
/// El celular hace lo mismo en Corrido.kt.
/// </summary>
public static class Corrido
{
    const double Tramo = 0.01, Orilla = 0.03, Minima = 0.12, Junta = 0.06, Tope = 0.45;

    /// <summary>Los trozos que se calculan por separado. Uno muy corto va con el siguiente, para que siempre alcance el tiempo.</summary>
    public static List<string> Partes(string texto)
    {
        var partes = new List<string>();
        foreach (var f in Regex.Split(texto.Trim(), @"(?<=[.!?…])\s+|\s*\n\s*").Where(f => f.Length > 0))
            if (partes.Count > 0 && partes[^1].Length < 25) partes[^1] += " " + f; else partes.Add(f);
        // Una primera frase larga se corta en una coma: así empieza a hablar antes.
        if (partes is [{ Length: > 90 } larga, ..] && Regex.Match(larga[..90], @"^.{20,}[,;:](?=\s)") is { Success: true } m)
        {
            partes[0] = m.Value;
            partes.Insert(1, larga[m.Length..].Trim());
        }
        return partes;
    }

    /// <summary>Cuántos segundos se calla después de un trozo.</summary>
    public static double Pausa(string parte) => parte.TrimEnd('"', '»', ')', ' ') is { Length: > 0 } p ? p[^1] switch
    {
        ',' => 0.16,
        ';' or ':' => 0.26,
        '…' => 0.45,
        '.' or '?' or '!' => 0.32,
        _ => 0.28,
    } : 0;

    /// <summary>Quita el silencio de los bordes y acorta las pausas que no corresponden a ningún signo.</summary>
    public static float[] Limpiar(float[] x, int hz, string parte)
    {
        var paso = (int)(hz * Tramo);
        var n = x.Length / paso;
        if (n == 0) return x;
        var fuerza = new double[n];
        for (var i = 0; i < n; i++)
        {
            var s = 0.0;
            for (var k = i * paso; k < (i + 1) * paso; k++) s += x[k] * x[k];
            fuerza[i] = Math.Sqrt(s / paso);
        }
        var piso = fuerza.Max() * 0.02;
        var desde = Array.FindIndex(fuerza, f => f >= piso);
        var hasta = Array.FindLastIndex(fuerza, f => f >= piso) + 1;
        if (piso <= 0 || desde < 0) return x;

        // Las pausas de adentro, con cuánta voz hubo antes de cada una.
        var pausas = new List<(int En, int Largo, int Voz)>();
        var voz = 0;
        for (var i = desde; i < hasta;)
        {
            var j = i;
            while (j < hasta && fuerza[j] < piso) j++;
            if ((j - i) * Tramo >= Minima) pausas.Add((i, j - i, voz)); else voz += Math.Max(1, j - i);
            i = Math.Max(j, i + 1);
        }
        // Cada signo se queda con la pausa más cercana a donde debería ir. Las demás sobran.
        var suyas = new HashSet<int>();
        foreach (Match m in Regex.Matches(parte, @"[.,;:!?…)—](?=\s+\S)|\s[(—-](?=\S)"))
        {
            var lugar = (double)m.Index / parte.Length * voz;
            var cerca = Enumerable.Range(0, pausas.Count).Where(k => !suyas.Contains(k)).DefaultIfEmpty(-1).MinBy(k => k < 0 ? 0 : Math.Abs(pausas[k].Voz - lugar));
            if (cerca >= 0 && Math.Abs(pausas[cerca].Voz - lugar) <= 0.12 * voz + 0.4 / Tramo) suyas.Add(cerca);
        }

        var sale = new List<float>(x.Length);
        var va = Math.Max(0, desde * paso - (int)(Orilla * hz));
        for (var k = 0; k < pausas.Count; k++)
        {
            var (en, largo, _) = pausas[k];
            var queda = suyas.Contains(k) ? Math.Min(largo * Tramo, Tope) : Junta;
            // Se saca del medio, donde no suena nada, para no tocar el final ni el comienzo de una palabra.
            var medio = (int)(queda * hz / 2);
            sale.AddRange(x.AsSpan(va, en * paso + medio - va));
            va = (en + largo) * paso - medio;
        }
        sale.AddRange(x.AsSpan(va, Math.Min(x.Length, hasta * paso + (int)(Orilla * 2 * hz)) - va));
        return [.. sale];
    }
}

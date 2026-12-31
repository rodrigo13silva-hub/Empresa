using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Limpieza y comparación de lo que se oye con los nombres reales de programas y archivos.</summary>
public static partial class Texto
{
    /// <summary>Minúsculas, sin tildes ni signos. La «ñ» se conserva como «n».</summary>
    public static string Plano(string s)
    {
        var b = new StringBuilder(s.Length);
        foreach (var c in s.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            b.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }
        return Espacios().Replace(b.ToString(), " ").Trim();
    }

    static readonly string[] Unidades = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidos", "veintitres", "veinticuatro", "veinticinco", "veintiseis", "veintisiete", "veintiocho", "veintinueve"];
    static readonly string[] Decenas = ["treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
    static readonly Dictionary<string, int> Orden = new()
    {
        ["un"] = 1, ["una"] = 1, ["primer"] = 1, ["primero"] = 1, ["primera"] = 1, ["segundo"] = 2, ["segunda"] = 2, ["tercero"] = 3, ["tercera"] = 3, ["tercer"] = 3, ["cuarto"] = 4, ["cuarta"] = 4, ["quinto"] = 5, ["quinta"] = 5,
    };
    static readonly Dictionary<string, string> Romanos = new() { ["ii"] = "2", ["iii"] = "3", ["iv"] = "4", ["v"] = "5", ["vi"] = "6", ["vii"] = "7", ["viii"] = "8", ["ix"] = "9" };

    /// <summary>El primer número de una frase, en cifras o en palabras («treinta y dos», «ciento cinco»). Null si no hay.</summary>
    public static int? Numero(string dicho)
    {
        var p = Plano(dicho).Split(' ');
        for (var i = 0; i < p.Length; i++)
        {
            if (int.TryParse(p[i], out var n)) return n;
            if (p[i] is "cien" or "ciento") return 100 + (i + 1 < p.Length ? Numero(string.Join(' ', p[(i + 1)..])) ?? 0 : 0);
            var u = Array.IndexOf(Unidades, p[i]);
            if (u >= 0) return u;
            var d = Array.IndexOf(Decenas, p[i]);
            if (d >= 0)
            {
                var resto = i + 2 < p.Length && p[i + 1] == "y" ? Array.IndexOf(Unidades, p[i + 2]) : -1;
                return (d + 3) * 10 + (resto is > 0 and < 10 ? resto : 0);
            }
            if (Orden.TryGetValue(p[i], out var o)) return o;
        }
        return null;
    }

    /// <summary>Solo es un número, con adornos: «el dos», «la número 14», «opción tres».</summary>
    public static int? SoloNumero(string dicho)
    {
        var t = Adornos().Replace(Plano(dicho), "").Trim();
        if (t.Length == 0) return null;
        var p = t.Split(' ');
        var valido = p.All(x => int.TryParse(x, out _) || Unidades.Contains(x) || Decenas.Contains(x) || Orden.ContainsKey(x) || x is "y" or "cien" or "ciento");
        return valido ? Numero(t) : null;
    }

    static readonly HashSet<string> Vacias = ["el", "la", "los", "las", "un", "una", "de", "del", "mi", "mis", "al", "en", "y", "the", "of", "a", "que", "se", "llama"];

    static readonly ConcurrentDictionary<string, string> Iguales = new();
    /// <summary>Las palabras que importan de un nombre. Conviene calcularlas una vez y guardarlas.</summary>
    public static string[] Palabras(string s)
    {
        // «Civilization6» y «civilization 6» son lo mismo.
        var t = LetraNumero().Replace(Plano(CamelCase().Replace(s, "$1 $2")), "$1 $2");
        var todas = t.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(p =>
        {
            if (Romanos.TryGetValue(p, out var r)) return r;
            var u = Array.IndexOf(Unidades, p);
            return u >= 0 ? u.ToString() : p;
        }).ToArray();
        var utiles = todas.Where(p => !Vacias.Contains(p)).ToArray();
        // Las palabras se repiten mucho entre archivos: se guarda una sola copia de cada una.
        return [.. (utiles.Length > 0 ? utiles : todas).Select(p => Iguales.GetOrAdd(p, p))];
    }

    /// <summary>Cómo suena una palabra en español: junta las letras que se confunden al oír.</summary>
    static string Sonido(string p)
    {
        if (int.TryParse(p, out _)) return p;
        var s = p.Replace("ph", "f").Replace("sh", "s").Replace("ch", "x").Replace("th", "t").Replace("qu", "k").Replace("ck", "k").Replace("ll", "y").Replace("tion", "sion").Replace("ee", "i").Replace("ea", "i").Replace("oo", "u");
        s = Regex.Replace(s, "c(?=[ei])", "s");
        s = Regex.Replace(s, "g(?=[ei])", "j");
        s = s.Replace('c', 'k').Replace('z', 's').Replace('v', 'b').Replace('w', 'u').Replace("h", "");
        return Regex.Replace(s, @"(.)\1+", "$1");
    }

    internal static double Igualdad(string a, string b)
    {
        if (a == b) return 1;
        if (char.IsDigit(a[0]) || char.IsDigit(b[0])) return 0;
        var (x, y) = (Sonido(a), Sonido(b));
        if (x == y) return 0.97;
        if (x.Length == 0 || y.Length == 0) return 0;
        if (x.Length > 3 && y.StartsWith(x)) return 0.92;
        var r = 1 - (double)Distancia(x, y) / Math.Max(x.Length, y.Length);
        return Math.Min(x.Length, y.Length) < 4 ? r * 0.8 : r;
    }

    /// <summary>De 0 a 1, cuánto se parecen dos frases por el sonido, sin mirar dónde se separan las palabras.</summary>
    public static double SuenaIgual(string a, string b)
    {
        var (x, y) = (Sonido(Plano(a).Replace(" ", "")), Sonido(Plano(b).Replace(" ", "")));
        return x.Length == 0 || y.Length == 0 ? 0 : 1 - (double)Distancia(x, y) / Math.Max(x.Length, y.Length);
    }

    internal static int Distancia(string a, string b)
    {
        var antes = Enumerable.Range(0, b.Length + 1).ToArray();
        for (var i = 1; i <= a.Length; i++)
        {
            var fila = new int[b.Length + 1];
            fila[0] = i;
            for (var j = 1; j <= b.Length; j++) fila[j] = Math.Min(Math.Min(fila[j - 1], antes[j]) + 1, antes[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
            antes = fila;
        }
        return antes[^1];
    }

    /// <summary>De 0 a 1, cuánto se parece lo que se dijo a un nombre. Todas las palabras dichas tienen que estar.</summary>
    public static double Parecido(string dicho, string nombre) => Parecido(Palabras(dicho), Palabras(nombre), []);
    // sabidas: comparaciones ya hechas en esta búsqueda, por palabra dicha.
    static double Parecido(string[] d, string[] n, Dictionary<(string, string), double> sabidas)
    {
        double Igual(string p, string q) => sabidas.TryGetValue((p, q), out var v) ? v : sabidas[(p, q)] = Igualdad(p, q);
        if (d.Length == 0 || n.Length == 0) return 0;
        double suma = 0;
        var peor = 1.0;
        foreach (var p in d)
        {
            var mejor = 0.0;
            foreach (var q in n) mejor = Math.Max(mejor, Igual(p, q));
            suma += mejor;
            peor = Math.Min(peor, mejor);
        }
        // «You Tube» y «YouTube», «what sapp» y «WhatsApp».
        var (largoD, largoN) = (d.Sum(x => x.Length), n.Sum(x => x.Length));
        var junto = d[0][0] == n[0][0] && largoN <= largoD * 1.3 && largoD <= largoN * 1.3 ? Igualdad(string.Concat(d), string.Concat(n)) : 0;
        var sobra = Math.Max(0, n.Length - d.Length) / (double)n.Length;
        var puntos = peor < 0.6 ? suma / d.Length * 0.6 : suma / d.Length - 0.12 * sobra;
        return Math.Max(junto, puntos);
    }

    /// <summary>Los que más se parecen. Si uno gana con claridad viene solo; si no, vienen los que empatan para preguntar.</summary>
    public static List<T> Elegir<T>(string dicho, IEnumerable<T> cosas, Func<T, string> nombre, Func<T, double>? ventaja = null, double minimo = 0.74) => Elegir(dicho, cosas, c => Palabras(nombre(c)), ventaja, minimo);
    /// <summary>Igual, con las palabras de cada cosa ya calculadas: para miles de archivos.</summary>
    public static List<T> Elegir<T>(string dicho, IEnumerable<T> cosas, Func<T, string[]> palabras, Func<T, double>? ventaja = null, double minimo = 0.74)
    {
        var d = Palabras(dicho);
        var sabidas = new Dictionary<(string, string), double>();
        var hallados = cosas.Select(c => (c, p: Parecido(d, palabras(c), sabidas))).Where(x => x.p >= minimo)
            .Select(x => (x.c, p: x.p + (ventaja?.Invoke(x.c) ?? 0))).OrderByDescending(x => x.p).Take(9).ToList();
        if (hallados.Count == 0) return [];
        var tope = hallados[0].p;
        return hallados.TakeWhile(x => x.p > tope - 0.04).Select(x => x.c).ToList();
    }

    [GeneratedRegex(@"\s+")] private static partial Regex Espacios();
    [GeneratedRegex(@"\b(?:el|la|numero|opcion|al|a|haz|clic|click|en)\b")] private static partial Regex Adornos();
    [GeneratedRegex(@"([a-z])(\d)")] private static partial Regex LetraNumero();
    [GeneratedRegex(@"(\p{Ll})(\p{Lu})")] private static partial Regex CamelCase();
}

using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Lleva una frase libre a una forma conocida: quita rodeos, corrige arrepentimientos, ordena «Steam, ábrelo» y reconoce dichos. Las palabras están en docs/js/habla.js, y la misma lógica para la página, en docs/js/sintaxis.js.</summary>
public static class Habla
{
    const string Clitico = "(?:me|nos|te|se|les?|l[oa]s?)*";
    static readonly Dictionary<string, string> Piezas = [];
    static readonly (Regex, string)[] Corrige, Dichos;
    static readonly Regex[] Rodeos;
    static readonly Regex Colas, Razon;
    static readonly (string canon, bool me, Regex forma)[] Verbos;

    static Habla()
    {
        using var s = new StreamReader(typeof(Habla).Assembly.GetManifestResourceStream("habla.js")!);
        var todo = s.ReadToEnd();
        var desde = todo.IndexOf("\nexport default", StringComparison.Ordinal) + "\nexport default".Length;
        using var d = JsonDocument.Parse(todo[desde..].Trim().TrimEnd(';'));
        var r = d.RootElement;
        foreach (var m in r.GetProperty("macros").EnumerateObject()) Piezas[m.Name] = m.Value.GetString()!;
        List<(string, string)> Pares(string n) => [.. r.GetProperty(n).EnumerateArray().Select(x => (x[0].GetString()!, x[1].GetString()!))];
        var verbos = Pares("verbos");
        Piezas["V"] = $"(?=(?:{string.Join('|', verbos.Select(v => v.Item2))}){Clitico}(?: |$))";
        Verbos = [.. verbos.Select(v => (v.Item1.TrimEnd('*'), v.Item1.EndsWith('*'), Forma($"^(?:{v.Item2}){Clitico}$")))];
        Corrige = [.. Pares("corrige").Select(x => (Forma(x.Item1), x.Item2))];
        Dichos = [.. Pares("dichos").Select(x => (Forma($"^(?:{x.Item1})$"), x.Item2))];
        Rodeos = [.. r.GetProperty("rodeos").EnumerateArray().Select(x => Forma("^" + x.GetString()))];
        Colas = Forma(r.GetProperty("colas").GetString()!);
        Razon = Forma(r.GetProperty("razon").GetString()!);
    }
    static Regex Forma(string p)
    {
        for (var i = 0; i < 4 && Regex.IsMatch(p, @"\{[A-Z]+\}"); i++) p = Regex.Replace(p, @"\{([A-Z]+)\}", m => Piezas[m.Groups[1].Value]);
        return new(p, RegexOptions.CultureInvariant);
    }

    /// <summary>La frase sin tildes ni signos, y de qué letra salió cada una: así lo dictado se recorta tal como se dijo.</summary>
    readonly struct Llana
    {
        public readonly string T;
        readonly string crudo;
        readonly List<int> en;
        public Llana(string dicho, bool comas = false)
        {
            (crudo, en) = (dicho, []);
            var b = new StringBuilder();
            for (var i = 0; i < dicho.Length; i++)
            {
                var c = char.IsSurrogate(dicho[i]) ? ' ' : char.ToLowerInvariant(dicho[i].ToString().Normalize(NormalizationForm.FormD)[0]);
                if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
                if (!char.IsLetterOrDigit(c) && !(comas && c == ',')) c = ' ';
                if (c == ' ' && (b.Length == 0 || b[^1] == ' ')) continue;
                b.Append(c);
                en.Add(i);
            }
            while (b.Length > 0 && b[^1] is ' ' or ',') b.Length--;
            T = b.ToString();
        }
        public string Corta(int desde, int hasta) => hasta > desde ? crudo[en[desde]..(en[hasta - 1] + 1)] : "";
        public string Pon(string a, Match m)
        {
            var yo = this;
            return Junta(Regex.Replace(a, @"\$(\d)", x => m.Groups[int.Parse(x.Groups[1].Value)] is { Success: true } g ? yo.Corta(g.Index, g.Index + g.Length) : ""));
        }
    }
    static string Junta(string s) => Regex.Replace(s, @"\s+", " ").Trim();
    static string? Verbo(string p)
    {
        foreach (var (canon, me, forma) in Verbos) if (forma.IsMatch(p)) return canon + (me && Regex.IsMatch(p, "me(?:l[oa]s?)?$") ? "me" : "");
        return null;
    }

    /// <summary>«Abre Word, no, perdón, Excel» es «abre Excel». Se hace siempre, antes de entender.</summary>
    public static string Enmendar(string dicho)
    {
        foreach (var (forma, a) in Corrige)
        {
            var l = new Llana(dicho, true);
            if (forma.Match(l.T) is { Success: true } m) dicho = $"{l.Pon(a, m)} {l.Corta(m.Length, l.T.Length)}".Trim();
        }
        return dicho;
    }

    static string? Paso(string dicho)
    {
        var l = new Llana(dicho);
        var t = l.T;
        foreach (var (forma, a) in Dichos)
            if (forma.Match(t) is { Success: true } m && l.Pon(a, m) is var sale && new Llana(sale).T != t) return sale;
        if (Colas.Match(t) is { Success: true, Index: > 0 } cola) return l.Corta(0, cola.Index);
        foreach (var r in Rodeos)
            if (r.Match(t) is { Success: true, Length: > 0 } m && m.Length < t.Length) return l.Corta(m.Length, t.Length);
        var p = t.Split(' ');
        var primero = Verbo(p[0]);
        if (primero != null && primero != p[0]) return $"{primero} {(p.Length > 1 ? l.Corta(p[0].Length + 1, t.Length) : "")}".Trim();
        if (primero != null) return null;
        // «El Word, ciérralo»: primero la cosa y después qué hacer con ella.
        for (var i = 1; i < Math.Min(p.Length, 9); i++)
        {
            if (Regex.Replace(p[i], "l[oa]s?$", "") is var raiz && (raiz == p[i] || Verbo(raiz) == null) || Verbo(p[i]) is not { } haz) continue;
            var hasta = string.Join(' ', p[..i]).Length;
            var cosa = Regex.Replace(l.Corta(0, hasta), "^(?:y |(?:ya )?no (?:necesito|quiero|uso|ocupo) (?:m[aá]s )?|en cuanto a )+", "", RegexOptions.IgnoreCase);
            return Junta($"{haz} {cosa} {l.Corta(Math.Min(t.Length, hasta + p[i].Length + 2), t.Length)}");
        }
        return null;
    }

    static readonly ConcurrentDictionary<string, IReadOnlyList<string>> Sabidas = new();
    /// <summary>Las formas conocidas a las que se parece una frase, de la más cercana a la más cambiada.</summary>
    public static IReadOnlyList<string> Formas(string dicho)
    {
        if (Sabidas.TryGetValue(dicho, out var ya)) return ya;
        if (Sabidas.Count > 300) Sabidas.Clear();
        return Sabidas[dicho] = Buscar(dicho);
    }
    static List<string> Buscar(string dicho)
    {
        var salen = new List<string>();
        var vistas = new HashSet<string> { new Llana(dicho).T };
        void Anda(string s)
        {
            for (var i = 0; i < 9 && Paso(s) is { Length: > 0 } sigue && vistas.Add(new Llana(sigue).T); i++) salen.Add(s = sigue);
        }
        Anda(dicho);
        // «No te escucho bien, sube el volumen»: la razón no es la orden.
        if (Regex.IsMatch(new Llana(dicho).T, "^(?:anota|apunta|escribe|recuerda|agrega|manda|dile|cuando)")) return salen;
        var partes = Regex.Split(dicho, @"[,;.]+\s*|\s+(?:as[ií] que|entonces|por eso|por lo que)\s+", RegexOptions.IgnoreCase).Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
        if (partes.Count is < 2 or > 4) return salen;
        var razones = partes.Where(x => Razon.IsMatch(new Llana(x).T)).ToList();
        var ordenes = partes.Except(razones).ToList();
        if (razones.Count == 0 || ordenes.Count > 1) return salen;
        if (ordenes.Count == 0 || !new Llana(ordenes[0]).T.Contains(' ')) razones.ForEach(Anda);
        if (ordenes.Count > 0) { if (vistas.Add(new Llana(ordenes[0]).T)) salen.Add(ordenes[0]); Anda(ordenes[0]); }
        return salen;
    }
}

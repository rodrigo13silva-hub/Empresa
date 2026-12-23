using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Chileno hablado, dicho como lo conocen las órdenes. Solo se usa cuando la frase no calzó tal cual. Para el celular: docs/js/modismos.js.</summary>
public static class Modismos
{
    const RegexOptions Asi = RegexOptions.IgnoreCase | RegexOptions.Compiled;
    static readonly (Regex, string)[] Inicio = [.. new (string, string)[]
    {
        (@"^(?:(?:oye|ya|yapo|wena|buena|pucha|chuta|hermano|hermanito|compadre|compa|socio|viejo|bro|loco|perrito|mi rey|cabro|amigo|w[eé]?[oó]n|hue[oó]n)(?: po)?[\s,]+)+(?=\S)", ""),
        (@"^(?:hazme|h[aá]game) (?:el|la|un|una) (?:favor|paleteada|gauchada|cortes[ií]a)(?: de)?[\s,]+", ""),
        (@"^(?:s[eé] (?:buenito|bueno|paleta)|ap[uú]rate)(?: y| con| de)?[\s,]+", ""),
        (@"^(?:a ver si|te tinca|qu[eé] tal si|por qu[eé] no) (?:me )?", ""),
        (@"^(?:s[uú]bele)(?: (?:un poco|m[aá]s))?[.!]?$|^(?:ponle bueno|dale color)[.!]?$", "sube el volumen"),
        (@"^(?:b[aá]jale)(?: (?:un poco|m[aá]s))?[.!]?$", "baja el volumen"),
        (@"^(s[uú]be|b[aá]ja)le a(?:l volumen| la (?:m[uú]sica|bulla|weá|cuesti[oó]n))[.!]?$", "$1 el volumen"),
        (@"^(?:pr[eé]nde(?:me)?|enchufa(?:me)?|levanta(?:me)?|[aá]brete|t[ií]rame|m[eé]tete (?:al?|en)|p[eé]gate un)(?=\s)", "abre"),
        (@"^(?:mata|s[aá]cate|vuela|corta|apaga)(?=\s+(?!el|la|los|las|esto|eso|ventana|todo)\w)", "cierra"),
        (@"^(?:ponte|m[eé]tele|m[aá]ndate|t[ií]rate|[eé]chate) (?=.+ en (?:el )?you ?tube)", "pon "),
        (@"^(?:p[eé]gale|[eé]chale|dale) (?:una |un )?(?:mirada|vistazo|ojeada|miradita) (?:al? )?(?:la |el )?", "abre "),
        (@"^(?:b[uú]scate|p[ií]llame)(?=\s)", "busca"),
        (@"^(?:echemos|vamos a echar|tir[eé]monos|juguemos) (?:una (?:partida|pichanga|partidita)|un partidito) (?:de |del |al? )", "juega "),
        (@"^(?:c[aá]mbiate|t[ií]rate|p[aá]sate) (?=(?:para|pal?) )", "cambia "),
    }.Select(x => (new Regex(x.Item1, Asi), x.Item2))];
    static readonly (Regex, string)[] Palabras = [.. new (string, string)[]
    {
        (@"pa'?l", "al"), (@"cambia pa'? la", "cambia a la"), (@"pa'?", "para"), ("compu", "computador"), ("fono|celu", "celular"), ("tem[oó]n|temazo|rola", "canción"), ("bulla|bullicio", "volumen"), ("al lado|otra pantalla al lado", "otra pantalla"),
        ("ten[ií]s", "tienes"), ("pod[ií]s", "puedes"), ("sab[ií]s", "sabes"), ("est[aá]i", "estás"),
    }.Select(x => (new Regex($@"(?<!\w)(?:{x.Item1})(?!\w)", Asi), x.Item2))];
    static readonly Regex Final = new(@"(?:[\s,]+(?:al ?tiro|altoque|al toque|de una|en una|ahora ya|po|poh|cach[aá]i|w[eé]?[oó]n|hue[oó]n|hermano|compadre|compa|socio|bro|loco|perrito))+(?=[\s.!?]*$)", Asi);

    /// <summary>Solo el comienzo y el final: lo que se dicta en medio queda con sus palabras.</summary>
    public static string Bordes(string dicho) => Inicio.Aggregate(Final.Replace(dicho.Trim().TrimStart('¿', '¡', ' '), ""), (t, r) => r.Item1.Replace(t, r.Item2)).Trim();
    /// <summary>La frase entera.</summary>
    public static string Todo(string dicho) => Bordes(Palabras.Aggregate(Bordes(dicho), (t, r) => r.Item1.Replace(t, r.Item2)));
}

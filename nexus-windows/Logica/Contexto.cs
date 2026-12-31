using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Lo que se entiende por lo recién dicho: «ábrelo de nuevo», «un poco más», «no, quería decir…», y qué se aprende de eso. Lo de los clientes y la agenda lo entiende la página, en docs/js/contexto.js.</summary>
public static class Contexto
{
    const RegexOptions Asi = RegexOptions.IgnoreCase | RegexOptions.Singleline;
    static readonly Regex Arregla = new(@"^\W*(?:(?:no+|oye|pero)[\s,.]+)*(?:(?:eso no|as[ií] no|es[ea] no|no era eso|no es eso|no te ped[ií] eso|no me entendiste(?: bien)?|me entendiste mal|no quiero eso|no dije eso)(?:[\s,.]+(?:yo )?(?:lo que )?(?:quer[ií]a decir|quer[ií]a|quise decir|te dije|te ped[ií]|digo|era)[\s,:]+|[\s,.]+)|(?:yo )?(?:lo que )?(?:quer[ií]a decir|quise decir|me refer[ií]a a|me refiero a|lo que quer[ií]a era|lo que te ped[ií] (?:era|fue)|te estaba pidiendo)[\s,:]+)(?:que )?(?<q>\S.*)$", Asi);
    /// <summary>«No, quería decir las noticias» → «las noticias». Vacío si no está corrigiendo.</summary>
    public static string Corregida(string dicho) => Arregla.Match(dicho.Trim()) is { Success: true } m ? m.Groups["q"].Value.Trim(' ', '.', '!', '?') : "";

    static readonly HashSet<string> Sigue = ["volumen", "brillo", "rueda", "ritmo"];
    static readonly Dictionary<string, string> Contrario = new() { ["sube"] = "baja", ["baja"] = "sube", ["lento"] = "rapido", ["rapido"] = "lento" };
    /// <summary>La orden que falta en la frase, según lo último que se hizo. Null si la frase no depende de eso. abierto: lo último que se abrió.</summary>
    public static Orden? Seguir(string dicho, IReadOnlyList<Orden> ultimas, string abierto)
    {
        var t = Regex.Replace(Texto.Plano(dicho), @"^(?:(?:ya|y|oye|ahora|por favor|porfa) )+| (?:por favor|porfa|po|jefe|ya)$", "");
        if (abierto.Length > 0 && Regex.IsMatch(t, "^(?:(?:vuelve a|volver a) abrirl[oa]|abrel[oa](?: (?:de nuevo|otra vez|denuevo|nuevamente))?)$")) return new("abrir", abierto);
        if (ultimas is not [{ } u] || !Sigue.Contains(u.Hacer) || u.N != null) return null;
        if (Regex.IsMatch(t, "^(?:(?:un )?(?:poco|poquito) mas|mas|otro (?:poco|poquito)|(?:dale|sigue)(?: un poco)?(?: mas)?|todavia (?:mas|no)|mucho mas)$")) return u;
        if (Contrario.TryGetValue(u.Que, out var al) && Regex.IsMatch(t, "^(?:(?:un )?(?:poco|poquito) menos|menos|no tanto|tanto no|te pasaste|es mucho|muy (?:fuerte|alto|rapido|bajo|lento))$")) return u with { Que = al };
        return null;
    }

    static readonly Regex Apunta = new(@"\b(?:es[aeo]s?|est[aeo]s?|ahi|aqui|alli|alla|otr[ao]s?|tambien|ell[ao]s?|mism[ao]s?|anterior|antes|ultim[ao]|siguiente|ahora)\b|\b\w{3,}(?:[aei]l[ao]s?)$");
    /// <summary>Si vale la pena recordar que esta frase quería decir estos pasos. Solo lo que no hace daño, y nunca lo que dependía del momento.</summary>
    public static bool SeAprende(string dicho, IReadOnlyCollection<string> pasos, Func<string, bool> inofensivo)
    {
        var t = Texto.Plano(dicho);
        return pasos.Count is > 0 and <= 3 && t.Split(' ').Length is >= 2 and <= 12 && !Apunta.IsMatch(t) && pasos.All(inofensivo);
    }
}

/// <summary>Una frase que Claude tradujo, y cuántas veces dio lo mismo. A la segunda sin que la persona la corrija, Nexus la entiende solo.</summary>
public sealed record Vista(string Di, string Haz, int Veces);

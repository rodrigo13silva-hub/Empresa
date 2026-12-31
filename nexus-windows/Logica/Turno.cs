using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Cuánto silencio esperar antes de dar por terminada una frase. Quien dicta su día piensa y respira entremedio.</summary>
public static class Turno
{
    // Órdenes que pueden traer algo más detrás, dicho libremente.
    static readonly HashSet<string> Abiertas = ["escribir", "celular", "ensenar", "youtube", "google", "alarma", "clientes", "averiguar", "claude", "programar"];
    /// <summary>Cuánto más lento o más rápido espera, según lo que pidió la persona.</summary>
    public static double Paciencia { get; set; } = 1;
    const string Cierre = @"(?:eso es todo|eso seria todo|eso nomas|nada mas|termine|ya termine|listo nexus|fin del mensaje)";
    const string Explica = @"(?:te (?:voy a|quiero|tengo que) (?:explicar|contar|decir)|escuchame|pon atencion|necesito explicarte|quiero explicarte)";

    /// <summary>Milisegundos de silencio, contados desde que se oyó el último trozo. Cero: está completa.</summary>
    public static int Espera(string dicho) => (int)(Base(dicho) * Paciencia);

    /// <summary>Para una explicación larga: espera hasta que diga «eso es todo» o se quede callado un buen rato.</summary>
    public static int EsperaLarga(string dicho) => Regex.IsMatch(Texto.Plano(dicho), $@"\b{Cierre}$") ? 0 : (int)(7000 * Math.Max(1, Paciencia));

    /// <summary>Quita el «eso es todo» del final.</summary>
    public static string SinCierre(string dicho) => Regex.Match(dicho, @"^(.*?\S)[\s,;]+(?:eso es todo|eso ser[ií]a todo|eso nom[aá]s|(?:ya )?termin[eé]|listo nexus|fin del mensaje)[\s.!]*$", RegexOptions.IgnoreCase | RegexOptions.Singleline) is { Success: true } m ? m.Groups[1].Value : dicho;

    /// <summary>«…y», «…a», «…hasta», una coma o unos puntos suspensivos: falta algo.</summary>
    public static bool AMedias(string dicho)
    {
        var limpio = dicho.TrimEnd();
        return limpio.EndsWith(',') || limpio.EndsWith("...") || limpio.EndsWith('…') || Regex.IsMatch(Texto.Plano(dicho), @"\b(?:y|e|o|u|ni|a|al|de|del|en|con|sin|para|pa|por|que|la|el|los|las|un|una|mi|mis|su|hasta|desde|hacia|donde|cuando|despues|luego|tambien|entonces|ademas|porque|pero|eh|em|este|mmm|o sea)$");
    }

    static int Base(string dicho)
    {
        var t = Texto.Plano(dicho);
        if (t.Length == 0 || Regex.IsMatch(t, $@" {Cierre}$")) return 0;
        if (Regex.IsMatch(t, $"^{Explica}\\b.*") && t.Split(' ').Length > 5) return 7000;
        if (AMedias(dicho)) return 3500;
        var limpio = dicho.TrimEnd();
        // Una pregunta con su signo de cierre está completa: el motor lo pone cuando la voz sube y termina.
        if (limpio.EndsWith('?') && t.Split(' ').Length >= 3) return 400;
        // «Necesito que me busques…», «manda al celular…», «dime cuántos clientes…»: falta lo principal.
        if (Regex.IsMatch(t, @"^(?:(?:necesito|quiero|quisiera|me gustaria) que(?: me| te| le| lo| la)? \w+|(?:manda|mandale|envia|enviale|pon|reproduce|abre|busca)(?: al| en el| en mi) (?:celular|telefono|computador)|(?:dime|cuentame|averigua) (?:cuantos|cuantas|cual|cuales|que|si) \w+)$")) return 3000;
        var o = Ordenes.Entender(dicho);
        if (o.Count > 0) return o.Any(x => Abiertas.Contains(x.Hacer)) && !(o is [{ Hacer: "escribir", Que: "" }]) ? 1800 : t.Split(' ').Length >= 7 ? 700 : o.Any(x => x.Hacer is "abrir" or "ubicar") ? 200 : 0; // «Abre Visual…»: el nombre puede venir en dos partes.
        if (Regex.IsMatch(t, @"^(?:si|cuando|mientras|apenas|cada vez que) \w+ \w+") && !limpio.TrimStart().StartsWith("sí", StringComparison.OrdinalIgnoreCase)) return 3000; // Una condición: falta qué hacer.
        // Listas, notas y rutas: se dictan de a pedazos.
        if (Regex.IsMatch(t, @"\b(?:ruta|recorrido|visitar|visitas?|visite|me toca|tengo que|hay que|anota|apunta|nota|agrega|suma|recuerda(?:me)?|recordar|acuerdate|agenda|pregunta(?:le)?|cotizacion|dictado|hoy (?:voy|vamos|dia))\b")) return 3000;
        return t.Split(' ').Length switch { <= 4 => 800, <= 8 => 1300, _ => 2200 };
    }

    /// <summary>Al responder una pregunta: un sí, un número o una opción corta se toman de inmediato.</summary>
    public static int EsperaRespuesta(string dicho) =>
        Ordenes.EsSi(dicho) && Texto.Plano(dicho).Split(' ').Length <= 3 || Texto.SoloNumero(dicho) != null || Regex.IsMatch(Texto.Plano(dicho), "^(?:no|nopo|nada|ninguno|ninguna|cancela)$") ? 0 : Math.Max(700, Espera(dicho));

    /// <summary>Une los trozos como una sola frase: sin el punto que el motor pone en cada pausa ni la mayúscula que le sigue.</summary>
    public static string Unir(IEnumerable<string> trozos)
    {
        var todo = "";
        foreach (var x in trozos.Select(x => x.Trim()).Where(x => x.Length > 0))
        {
            if (todo.Length == 0) { todo = x; continue; }
            var sigue = x.Length > 1 && char.IsUpper(x[0]) && !char.IsUpper(x[1]) && Regex.IsMatch(x, @"^(?:Y|E|O|A|Al|De|Del|En|Con|Para|Por|Que|La|El|Los|Las|Un|Una|Después|Luego|También|Pero|Hasta|Donde)\b") ? char.ToLower(x[0]) + x[1..] : x;
            var base_ = todo.TrimEnd('.', ' ', '…');
            todo = Regex.IsMatch(sigue, @"^(?:y|e|o|a|al|de|del|en|con|para|por|que|hasta|donde)\b") || Regex.IsMatch(base_, @"\b(?:y|e|o|a|al|de|del|en|con|para|por|que|la|el|los|las|un|una|mi|hasta)$|,$") ? $"{base_} {sigue}" : $"{base_}, {sigue}";
        }
        return todo;
    }

    /// <summary>«No, equivocado. Necesito…»: Nexus entendió otra cosa. Devuelve lo que sigue después del último reclamo, vacío si no dijo más. Null si no reclama.</summary>
    public static string? Corrige(string dicho)
    {
        const string Reclamo = @"(?:no[,.\s]+)?(?:(?:est[aá]s?|t[uú]) )?(?:equivocad[oa]|te equivocaste|eso no(?: era)?|no era eso|no es eso|as[ií] no|me entendiste mal|entendiste mal|no te ped[ií] eso)";
        if (!Regex.IsMatch(dicho.Trim(), $@"^(?:ay|oye|pero|no)?[,\s]*{Reclamo}\s*(?:[.,;!]|$)", RegexOptions.IgnoreCase)) return null;
        return Regex.Match(dicho, $@".*\b{Reclamo}\s*(?:[.,;!]\s*|$)(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline).Groups[1].Value.Trim();
    }

    /// <summary>«…y pon música», dicho justo después de una orden que ya se cumplió. Null si no la continúa.</summary>
    public static string? Continua(string dicho)
    {
        var m = Regex.Match(dicho.Trim(), @"^(?:y|luego|despu[eé]s|tambi[eé]n|ah,? y)[\s,]+(?:luego |despu[eé]s |tambi[eé]n )?(.+)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        return m.Success ? m.Groups[1].Value : null;
    }
}

using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Algo que Nexus hace solo a una hora: una vez, o ciertos días.</summary>
public sealed record Programada(string Haz, Alarma Cuando);

/// <summary>Cómo avanza la conversación: qué se acepta sin repetir el nombre, cuándo se responde antes y cómo se separan varias cosas dichas de una vez. Las reglas están en REGLAS.md.</summary>
public static class Flujo
{
    const RegexOptions Asi = RegexOptions.IgnoreCase | RegexOptions.Singleline;

    // --- Seguir sin repetir el nombre ---
    // Solo lo que no hace daño si lo dijo la tele o alguien que pasaba.
    static readonly HashSet<string> Inofensivas = ["hora", "fecha", "bateria", "volumen", "medio", "abrir", "ubicar", "youtube", "google", "pagina", "alarma", "numeros", "cuadricula", "quitar-marcas", "ir-a-pantalla", "ver-pantallas", "ventana", "rueda", "repetir", "de-nuevo", "ritmo", "cuenta", "brillo", "espacio", "memoria", "abiertos", "configuracion", "azar", "rutinas", "leer-copiado", "ayuda", "por-donde", "que-veo", "pantallazo", "agentes"];
    public static bool Inofensiva(IReadOnlyCollection<Orden> o) => o.Count > 0 && o.All(x => Inofensivas.Contains(x.Hacer));

    // --- Responder antes ---
    // Lo que la página ya entiende completo. Una nota, una ruta o una tarea no están: ahí la persona puede seguir dictando.
    static readonly HashSet<string> Completas = ["weather", "time", "mail", "readMail", "firm", "agenda", "dayAhead", "tasks", "spent", "money", "calc", "timers", "clearTimers", "quotes", "news", "progress", "what", "play", "pause", "step", "repeat", "sayAgain", "improved", "list", "clearList", "nearSites", "talk", "learn", "football", "sales", "debts", "buyList"];
    public static bool Completa(string que, string dicho) => Completas.Contains(que) || que == "timer" && Regex.IsMatch(Texto.Plano(dicho), $"^(?:pon(?:me)?|activa|crea|programa) (?:un |el )?(?:temporizador|timer|cronometro|aviso) (?:de|en|para|por) (?:media hora|(?:un )?cuarto de hora|.{{1,25}} (?:minutos?|horas?|segundos?))$");
    /// <summary>De eso, lo que se acepta sin que lo nombren: ni borrar, ni meterse en una conversación ajena.</summary>
    public static bool DeSeguido(string que, string dicho) => que is not ("talk" or "clearTimers" or "clearList") && Completa(que, dicho);
    /// <summary>Lo que se espera, en milisegundos, si ya se sabe qué contestar.</summary>
    public static int Corta => (int)(700 * Turno.Paciencia);

    // --- Varias cosas en una frase ---
    static readonly Regex Corte = new(@"[\s,.;]+(?:y|luego|despu[eé]s)\s+(?:(?:luego|despu[eé]s|tambi[eé]n)\s+)?(?=(?:me\s+)?(?:dime|dame|cu[eé]ntame|l[eé]eme|lee|recu[eé]rdame|av[ií]same|an[oó]ta|agr[eé]ga|mu[eé]strame|abre|juega|cierra|pon|ponme|sube|baja|busca|apaga|enciende|maximiza|minimiza|cambia|pasa|saca|pausa|qu[eé]|c[oó]mo|cu[aá]nto|cu[aá]ndo|mis (?:tareas|correos|avisos)|(?:las )?noticias|el clima)\b)", Asi | RegexOptions.Compiled);
    // Texto libre: lo que sigue es parte de lo dictado, no otra orden.
    static readonly HashSet<string> Libres = ["escribir", "celular", "ensenar", "alarma", "clientes", "averiguar", "agente", "claude", "programar", "en-pantalla"];
    /// <summary>Los pedidos de una frase, por separado, si puede traer más de uno. Quien llama comprueba que cada uno se sepa hacer.</summary>
    public static List<string> Trozos(string dicho)
    {
        if (Ordenes.Entender(dicho).Any(o => Libres.Contains(o.Hacer))) return [];
        var t = Corte.Split(dicho.Trim()).Select(x => x.Trim(' ', ',', '.', ';')).Where(x => x.Length > 0).ToList();
        // «Abre YouTube y pon salsa» es una sola cosa: poner el video ya abre la página.
        for (var i = 0; i + 1 < t.Count; i++)
            if (Ordenes.Entender(t[i]) is [{ Hacer: "abrir", Que: "youtube" or "pagina de youtube" }] && Ordenes.Entender($"{t[i]} y {t[i + 1]}") is [{ Hacer: "youtube" }]) { t[i] = $"{t[i]} y {t[i + 1]}"; t.RemoveAt(i + 1); }
        return t.Count is > 1 and <= 6 ? t : [];
    }
    /// <summary>Con esto se dicta: si viene otra orden detrás, no se sabe dónde termina.</summary>
    public static bool Dicta(string que) => que is "note" or "addTask" or "plan" or "visit" or "addToVisit" or "reply" or "claude" or "timer" or "appointment" or "reschedule" or "buy" or "bought";

    // --- Hacer algo a una hora ---
    const string Dia = @"(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)";
    const string Dias = $@"(?:todos los d[ií]as|cada d[ií]a|todas las (?:ma[nñ]anas|tardes|noches)|(?:de )?{Dia} a {Dia}|(?:todos )?los {Dia}(?:(?:,| y| e)(?: los)? {Dia})*|los fines de semana|los d[ií]as de semana)";
    const string Num = @"(?:\d{1,2}|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)";
    const string Min = @"(?:\d{1,2}|media|cuarto|cinco|diez|quince|veinte|veinticinco|treinta|treinta y cinco|cuarenta|cuarenta y cinco|cincuenta|cincuenta y cinco)";
    const string Hora = $@"a las? {Num}(?::\d\d)?(?: y {Min})?(?: (?:de|en) la (?:ma[nñ]ana|tarde|noche|madrugada))?";
    const string Falta = @"(?:en|dentro de) (?:media hora|(?:un )?cuarto de hora|una hora(?: y (?:media|cuarto))?|(?:\d{1,3}|[a-zé]+(?: y [a-z]+)?) (?:minutos?|horas?(?: y media)?))";
    static readonly Regex[] Repite = [new($@"^(?<c>{Dias}[\s,]+{Hora})[\s,:]+(?<h>.+)$", Asi), new($@"^(?<h>.+?)[\s,]+(?<c>{Dias}[\s,]+{Hora})$", Asi), new($@"^(?<h>.+?)[\s,]+(?<c>{Hora}[\s,]+{Dias})$", Asi), new($@"^(?<h>(?:recu[eé]rdame|av[ií]same))[\s,]+(?<c>{Dias}[\s,]+{Hora})[\s,]+(?<r>.+)$", Asi)];
    static readonly Regex[] Una = [new($@"^(?<c>{Falta}|{Hora})[\s,:]+(?<h>.+)$", Asi), new($@"^(?<h>.+?)[\s,]+(?<c>{Falta}|{Hora})$", Asi)];
    static readonly HashSet<string> ConHora = ["volumen", "medio", "equipo", "abrir", "cerrar", "apagar-monitores", "encender-monitores", "youtube", "tema", "brillo"];

    /// <summary>Si se puede dejar para una hora en que quizás no haya nadie para confirmar.</summary>
    public static bool SePrograma(IReadOnlyCollection<Orden> o) => o.All(x => ConHora.Contains(x.Hacer) || Inofensivas.Contains(x.Hacer) || x.Hacer is "celular" or "averiguar" or "agente" or "claude") && (o.Count == 1 || o.All(x => x.Hacer != "equipo")) && o.All(x => x is not { Hacer: "equipo", Que: "bloquea" });

    /// <summary>«Todos los días a las ocho dime las noticias», «apaga el computador en una hora». Null si no pide eso: los recordatorios de una vez los lleva la página, y las alarmas, el despertador.</summary>
    public static Programada? Programar(string dicho, DateTime ahora)
    {
        var limpio = dicho.Trim().TrimEnd('.', '!', '?').TrimStart('¿', '¡', ' ');
        if (Alarmas.Entender(limpio, ahora) != null || Regex.IsMatch(limpio, @"^(?:escribe|dicta|anota|agrega|agenda|ag[eé]ndame|cuando|en el (?:celular|tel[eé]fono)|preg[uú]nta|tengo|hay)\b", Asi)) return null;
        // «Redáctame un correo que diga que abrimos todos los días a las ocho»: la hora es parte del encargo.
        if (Agentes.Entender(limpio)?.Hacer == "agente") return null;
        foreach (var r in Repite)
            if (r.Match(limpio) is { Success: true } m)
            {
                var haz = $"{m.Groups["h"].Value} {m.Groups["r"].Value}".Trim();
                return Hacer(haz) is { Length: > 0 } h && Reloj(m.Groups["c"].Value, ahora, false) is { Dias.Count: > 0 } a ? new(h, a) : null;
            }
        foreach (var r in Una)
            if (r.Match(limpio) is { Success: true } m && Hacer(m.Groups["h"].Value) is { Length: > 0 } h && Ordenes.Simple(h) is { Count: > 0 } o && o.All(x => ConHora.Contains(x.Hacer)))
                return Reloj(m.Groups["c"].Value, ahora, true) is { Fecha: not null } a ? new(h, a) : null;
        return null;
    }
    static string Hacer(string t) => Regex.Replace(t.Trim(' ', ',', ':'), @"^(?:(?:quiero|necesito) que(?: me)?|haz|me)\s+", "", Asi);
    static Alarma? Reloj(string cuando, DateTime ahora, bool una)
    {
        var parte = Regex.IsMatch(cuando, @"\b(?:de|en) la (?:ma[nñ]ana|tarde|noche|madrugada)\b", Asi);
        var de = Regex.Match(cuando, "todas las (ma[nñ]anas|tardes|noches)", Asi);
        if (de.Success) cuando = cuando.Replace(de.Value, "todos los días", StringComparison.OrdinalIgnoreCase) + (parte ? "" : $" de la {de.Groups[1].Value.TrimEnd('s', 'S')}");
        if (Alarmas.Entender($"pon una sola alarma {cuando}", ahora) is not { Que: Alarmas.Que.Poner, Alarma: { } a }) return null;
        a = a with { Horas = [a.Horas[0]], Despertar = false };
        // «A las diez», dicho a las nueve de la noche, es en una hora y no mañana.
        if (una && !parte && !de.Success && Regex.IsMatch(cuando, "^a las? ", Asi) && a.Horas[0].Hour is > 0 and < 13)
        {
            var otra = a.Horas[0].AddHours(12);
            var (x, y) = (Sigue(a.Horas[0], ahora), Sigue(otra, ahora));
            var antes = x < y ? x : y;
            a = a with { Horas = [TimeOnly.FromDateTime(antes)], Fecha = DateOnly.FromDateTime(antes) };
        }
        return a;
    }
    static DateTime Sigue(TimeOnly h, DateTime ahora) => ahora.Date + h.ToTimeSpan() is var d && d > ahora ? d : d.AddDays(1);

    /// <summary>Las que toca hacer entre dos momentos.</summary>
    public static List<Programada> Toca(IEnumerable<Programada> lista, DateTime desde, DateTime ahora) => [.. lista.Where(p => p.Cuando.Proxima(desde).Any(d => d > desde && d <= ahora))];
    /// <summary>Si era de una sola vez y ya pasó.</summary>
    public static bool Vencida(Programada p, DateTime ahora) => p.Cuando.Fecha != null && p.Cuando.Proxima(ahora).Count == 0;
    /// <summary>«Recuérdame tomar agua»: qué decir a la hora. Null si es una orden.</summary>
    public static string? Recordatorio(string haz) => Regex.Match(haz, @"^(?:recu[eé]rdame|av[ií]same)(?: que| de)?\s+(.+)$", Asi) is { Success: true } m ? m.Groups[1].Value : null;

    // --- Cuando no sabe ---
    /// <summary>Parece una pregunta de las que se buscan, no una orden.</summary>
    public static bool Pregunta(string dicho) => Texto.Plano(dicho) is var t && t.Split(' ').Length >= 3 && Regex.IsMatch(t, "^(?:(?:dime|sabes|me (?:dices|puedes decir)) )?(?:que|quien|quienes|cual|cuales|cuanto|cuanta|cuantos|cuantas|cuando|donde|como|por que) ") && !Regex.IsMatch(t, @"\b(?:mi|mis|me|tu|tus|te|tengo|estas|eres|puedes|sabes|estamos|vamos|dije|dijiste)\b");
    /// <summary>Pide que le cuenten o le expliquen algo del mundo, no de lo suyo: eso lo contesta Claude completo.</summary>
    public static bool Abierta(string dicho) => Texto.Plano(dicho) is var t && Regex.IsMatch(t, @"^(?:(?:hablame|cuentame|platicame) (?:de|del|sobre|acerca)|explica\w*|ensename (?:de|sobre)|que sabes (?:de|del|sobre)|quien (?:fue|era|invento|descubrio)|como (?:funcionan?|se (?:hace|hacen|formo|formaron|invento))|que (?:es|son|fue|significa)) \w") && !Regex.IsMatch(t, @"\b(?:mis?|me|tus?|te|est[aeo]s?|es[aeo]s?|tengo|clientes?|computador|pantalla|ventana)\b");
    static readonly string[] Perdidas = ["Esa no la caché. Dímela de otra forma.", "Me perdí en esa. ¿Me la dices más corta?", "No te seguí. Prueba partiendo por la acción: abre, pon, busca, dime.", "Esa me faltó. ¿Cómo más la dirías?", "Quedé en blanco con esa. Repítemela con otras palabras.", "No te capté bien. ¿Qué quieres que haga?"];
    static int vez = -1;
    public static string NoEntendi() => Perdidas[vez = (vez + 1) % Perdidas.Length];
}

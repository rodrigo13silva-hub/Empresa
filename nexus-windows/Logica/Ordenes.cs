using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Qué hacer. Que: nombre o texto. En: dónde. N: número, veces o cantidad.</summary>
public record Orden(string Hacer, string Que = "", string En = "", int? N = null);

/// <summary>Convierte una frase en órdenes, con reglas propias. No usa internet.</summary>
public static partial class Ordenes
{
    // El motor no conoce «Nexus» y a veces junta el «oye»: «hoy en Nexus», «o en Exus», «y en Nexus».
    const string Yo = @"n[eé]x[uo][sx]?|n?[eé]n?xus|n[eé][csz]+[uo]s|lexus|n[eé]ctus|neksus|nexxus|next\s?us";
    const string Verbos = "abr|abre|abri|inici|ejecut|lanz|jueg|jug|reproduc|escrib|dict|cierr|cerr|cambi|pas|muev|mand|llev|maximiz|minimiz|aprie|aprét|apret|presion|puls|haz|sub|baj|busc|copi|peg|envi|enví|guard|selec|muestr|mostr|pon|ve |and|entr|en (?:la )?biblioteca";

    /// <summary>Lo que viene después del nombre. Null si no lo llamaron; vacío si solo dijeron el nombre.</summary>
    public static string? TrasNombre(string dicho)
    {
        var m = Regex.Match(dicho, $@"^[\s¿¡""]*(?:(?:oye|oe|oy|hoy|o|oí|y|hola|hey|jey|hei|ei|ok|okey|eh|ey|ya|a ver)[\s,.!¡]+)?(?:en\s+)?(?:oy?e|e)?(?:(?:{Yo})\b|next\s?us(?=as\b))[\s,.:;!?¡¿]*(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        // «Hoy en Ex, abre…»: se come el final del nombre. Solo vale si sigue una orden.
        if (!m.Success) m = Regex.Match(dicho, $@"^[\s¿¡""]*(?:oye|oe|oy|hoy|o)[\s,.]+(?:en\s+)?n?[eé]x[\s,.:;]+((?:{Verbos}).*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (!m.Success) m = Regex.Match(dicho, $@"\b(?:oye|hola|hey|ok)[\s,.!¡]+(?:en\s+)?(?:(?:{Yo})\b|next\s?us(?=as\b))[\s,.:;!?¡¿]*(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        return m.Success ? m.Groups[1].Value.Trim() : null;
    }

    // Cómo se oye «oye Nexus» cuando sale pegado o cambiado: «Oi nexus», «Heinexus», «O inexor», «Hoy en Exo», «One exus», «O ennekus». Exige el llamado delante y nada más parecido.
    [GeneratedRegex(@"^\s*(?:o yeah|oye|oy|oi|hoi|hoj|voj|oj|hoy|one|or|o|oh|hei|hey|ei|ey|he|jey|ok|okay)\s*(?:en\s+|e|h)?(?:n?[aei]?n[aei](?:x|ks|cs)(?:[uoie]?(?:s|x|r|sh)?)|in[ei]ks?[ou]?s?|[ei]?n?(?:ex|eks)(?:us|os|o|u)|enaxus|inaxus|[ei]n{1,2}eks?us|nekus|enxus|next|nix)\b")] private static partial Regex Parecido();
    static string? MalOido(string dicho)
    {
        // Letra por letra, para que lo que sigue al nombre quede tal como se dijo.
        var llano = string.Concat(dicho.Select(c => char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c.ToString().Normalize(System.Text.NormalizationForm.FormD)[0]) : ' '));
        return Parecido().Match(llano) is { Success: true } m ? dicho[m.Length..].Trim(' ', ',', '.', ':', ';', '!', '?', '¡', '¿') : null;
    }

    // Con la conversación abierta, «Mensus, dime…» es el nombre mal oído. Exige la pausa después: así «meses», «menos» y el resto quedan como están.
    [GeneratedRegex(@"^[\s¿¡""]*[mn][ei]n?(?:[sxzc]+|ks)[uo]s\s*[,.:;!]\s*(?=\S)", RegexOptions.IgnoreCase)] private static partial Regex NombreCambiado();
    /// <summary>La orden sin el nombre repetido: de «Hola Nexus, oye Nexus, abre Steam» quedaba «oye Nexus, abre Steam».</summary>
    public static string SinLlamar(string orden)
    {
        // Solo si el llamado viene primero: en «escribe hola, Nexus, qué tal» es parte de lo que se pide.
        while (TrasNombre(orden) is { Length: > 0 } resto && resto.Length < orden.Length && Texto.Plano(orden[..^resto.Length]).Split(' ').Length <= 2) orden = resto;
        return NombreCambiado().Replace(orden, "");
    }

    public static bool Nombra(string dicho) => Regex.IsMatch(dicho, $@"\b(?:{Yo})\b", RegexOptions.IgnoreCase);

    /// <summary>Lo que se le pide cuando lo llaman de verdad: «oye Nexus», «hey Nexus» o un saludo. El nombre solo no basta. Null si no lo llamaron.</summary>
    public static string? Llamada(string dicho)
    {
        const string borde = @"[\s,.:;!?¡¿]*";
        var s = Regex.Match(dicho, $@"^{borde}((?:muy\s+)?(?:buenos\s+d[ií]as|buen\s+d[ií]a|buenas\s+(?:tardes|noches))(?:\s+(?:buenos\s+d[ií]as|buenas\s+(?:tardes|noches)))?)\b{borde}((?:en\s+)?(?:{Yo})\b)?{borde}(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (s.Success)
        {
            var resto = s.Groups[3].Value.Trim();
            // «Buenos días a todos» no es para Nexus: sin su nombre, solo vale el saludo solo o seguido de una orden.
            if (resto.Length == 0) return s.Groups[1].Value.ToLowerInvariant();
            return TrasNombre(resto) ?? (s.Groups[2].Success || Entender(resto).Count > 0 ? resto : null);
        }
        var orden = TrasNombre(dicho);
        if (orden == null) return MalOido(dicho);
        // Con «oye», que a veces se oye «hoy en», «o» o pegado al nombre.
        return Regex.IsMatch(dicho, $@"^{borde}(?:(?:oye|oe|oy|hoy|o|oí|hola|hey|jey|hei|ey|ei|eh|ok|okey)[\s,.!¡]+|(?:y\s+)?en\s+|oy?e(?=n|\s?n?[eé]n?x))", RegexOptions.IgnoreCase)
            || Regex.IsMatch(dicho, $@"\b(?:oye|hola|hey|ok)[\s,.!¡]+(?:en\s+)?(?:{Yo})\b", RegexOptions.IgnoreCase) ? orden : null;
    }

    public static bool EsAlto(string dicho) => Regex.IsMatch(Texto.Plano(dicho), "^(?:para|parale|callate|calla|cancela|cancelar|basta|detente|alto|silencio|stop|olvidalo|nada)(?: ya)?$");
    public static bool EsSi(string dicho) => Regex.IsMatch(Texto.Plano(dicho), "^(?:si|sip|sipo|ya|yapo|dale|claro|confirmo|confirma|hazlo|correcto|eso|ok|obvio|por supuesto|hagale|de una(?! vez)|de todas maneras)\\b");

    public static bool EsNo(string dicho) => Regex.IsMatch(Texto.Plano(dicho), "^(?:no|nopo|nop|na|nunca|mejor no|cancela|dejalo|olvidalo|nada)\\b");

    /// <summary>Todas las órdenes de una frase, o una lista vacía si no se entiende completa.</summary>
    public static List<Orden> Entender(string dicho)
    {
        // «Escríbele que voy atrasado» es un mensaje para alguien, no un dictado: la página sabe de quién se habla.
        if (Regex.IsMatch(Texto.Plano(dicho), @"^(?:(?:por favor|porfa|oye|ya|y|puedes|quiero|necesito) )*escrib(?:e|ir)les? ")) return [];
        dicho = Habla.Enmendar(dicho);
        if (Directo(dicho) is { Count: > 0 } tal) return tal;
        // Dicho a la chilena. Lo que se dicta o se manda al celular se queda con sus palabras: ahí solo cambian los bordes.
        var bordes = Modismos.Bordes(dicho);
        if (bordes != dicho && Directo(bordes) is { Count: > 0 } casi) return casi;
        var todo = Modismos.Todo(dicho);
        if (todo != bordes && Directo(todo) is { Count: > 0 } o && !o.Any(x => x.Hacer is "escribir" or "ensenar")) return o;
        // Dicho con rodeos, en otro orden o con otras palabras.
        foreach (var forma in Habla.Formas(bordes))
            if ((Directo(forma) is { Count: > 0 } a ? a : Directo(Modismos.Todo(forma))) is { Count: > 0 } libre) return libre;
        return [];
    }

    /// <summary>Igual que Entender, sin mirar si pide hacerlo a otra hora.</summary>
    public static List<Orden> Simple(string dicho) { sinHora = true; try { return Entender(dicho); } finally { sinHora = false; } }
    [ThreadStatic] static bool sinHora;

    static List<Orden> Directo(string dicho)
    {
        var limpio = dicho.Trim().TrimEnd(',', ';').TrimStart('¿', '¡', ' ');
        limpio = Cortesia().Replace(limpio, "").Trim();
        limpio = Regex.Replace(limpio, @"^h?a(?:[sz]|sk) cli(?:c|ck|k)?\s?(?:in|en) ", "haz clic en ", RegexOptions.IgnoreCase);
        limpio = Regex.Replace(limpio, @"^ad\s?cli(?:c|ck|k)\s?(?:en|in)\s+", "haz clic en ", RegexOptions.IgnoreCase);
        // «Abre Steam» suena igual que «abres team», o sale todo pegado.
        limpio = Regex.Replace(limpio, @"^(abre|juega|cierra)(?=(?:steam|claude|spotify|whatsapp|youtube|chrome|excel|word|discord)\b)", "$1 ", RegexOptions.IgnoreCase);
        limpio = Regex.Replace(limpio, @"^abres\s+s?team\b", "abre Steam", RegexOptions.IgnoreCase);
        limpio = Regex.Replace(limpio, @"^(abre|juega|cierra|inicia)s\b", "$1", RegexOptions.IgnoreCase);
        // «Abre Steam y en biblioteca…» pierde la «y» al oírse.
        limpio = Regex.Replace(limpio, @"^(abre steam)[\s,.]+en (?:la )?biblioteca[\s,.]+(?=(?:reproduc|abr|jueg|jug|pon|inici|lanz|ejecut))", "$1 y en biblioteca ", RegexOptions.IgnoreCase);
        // Y «abre Claude y escribe», que «abre Claudia escribe».
        limpio = Regex.Replace(limpio, @"^(abre|anda a|ve a)\s+cl(?:au|ou?)[dr]\w{0,2}\s+(?:y\s+)?(?=(?:escrib|dict))", "$1 Claude y ", RegexOptions.IgnoreCase);
        limpio = PegadoClic().Replace(limpio, "haz clic");
        if (limpio.Length == 0) return [];
        // «Todos los días a las ocho dime las noticias»: todo lo demás es para esa hora.
        if (!sinHora && Flujo.Programar(limpio, DateTime.Now) != null) return [new("programar", limpio.Trim(' ', '.'))];
        // Lo que se dicta o se manda al celular es texto libre: no se parte.
        if (Una(limpio) is { } sola && (sola.Hacer is "escribir" or "celular" or "ensenar" or "alarma" or "clientes" or "averiguar" or "agente" or "agentes" or "agentes-cambia" or "claude" or "dividir" or "cuenta" || !Union().IsMatch(limpio))) return [sola];
        var partes = Union().Split(limpio);
        for (var corte = 1; corte < partes.Length; corte++)
        {
            var antes = string.Join(" y ", partes[..corte]);
            if (Una(antes) is not { } primera) continue;
            var resto = Directo(string.Join(" y ", partes[corte..]));
            if (resto.Count == 0) continue;
            // «Abre Claude y escribe hola»: se escribe en lo que se acaba de abrir.
            if (primera.Hacer == "abrir" && resto[0] is { Hacer: "escribir", En: "" }) resto[0] = resto[0] with { En = primera.Que };
            // «Abre YouTube y reproduce…»: poner el video ya abre la página.
            if (primera is { Hacer: "abrir", Que: "youtube" } && resto[0].Hacer == "youtube") return resto;
            return [primera, .. resto];
        }
        return Una(limpio) is { } o ? [o] : Pegada(limpio) is { } p ? [p] : [];
    }

    // Dichas rápido, el motor las pega: «keorais», «subel volumen». Solo órdenes que no hacen daño si se confunden.
    static readonly string[] Pegables = ["que hora es", "que dia es hoy", "sube el volumen", "baja el volumen", "muestra los numeros", "pausa la musica", "siguiente cancion"];
    static Orden? Pegada(string dicho)
    {
        var (mejor, p) = Pegables.Select(x => (x, p: Texto.SuenaIgual(dicho, x))).MaxBy(x => x.p);
        return p >= 0.84 ? Regla(mejor) : null;
    }

    static readonly (Regex, Func<Match, string, Orden?>)[] Reglas = Armar();

    // Nombres que el motor siempre oye en otra palabra.
    static readonly Dictionary<string, string> SeOye = new() { ["cloud"] = "claude", ["clod"] = "claude", ["clot"] = "claude", ["claud"] = "claude", ["clode"] = "claude", ["klaud"] = "claude", ["guasap"] = "whatsapp", ["wasap"] = "whatsapp", ["huasap"] = "whatsapp", ["yutub"] = "youtube", ["exel"] = "excel" };
    static Orden? Una(string crudo)
    {
        if (Regla(crudo) is not { } o) return null;
        if (o.Hacer is "abrir" or "ubicar" or "cerrar" or "ir-a-ventana" or "ventana-a-pantalla" && SeOye.TryGetValue(Texto.Plano(o.Que), out var bien)) return o with { Que = bien };
        return o.En.Length > 0 && SeOye.TryGetValue(Texto.Plano(o.En), out bien) ? o with { En = bien } : o;
    }

    static Orden? Regla(string crudo)
    {
        var t = Texto.Plano(crudo);
        if (t.Length == 0) return null;
        // Buscar clientes ya tiene su propio camino, con lo que se sabe de la empresa.
        if (Agentes.Entender(crudo) is { } equipo) return equipo.En == "equipo" && Clientes(equipo.Que) is { } suyo ? suyo : equipo;
        // Texto libre primero, sobre lo que se dijo tal cual, para no perder tildes ni comas.
        if (EnCelular(crudo) is { } c) return c;
        var ensena = Ensenar().Match(crudo);
        if (ensena.Success) return new("ensenar", ensena.Groups[1].Value.Trim(' ', ',', '"', '«', '»'), ensena.Groups[2].Value.Trim(' ', '.'));
        var escribe = Escribir().Match(crudo);
        if (escribe.Success)
        {
            var donde = escribe.Groups["en"].Value.Trim();
            return new("escribir", escribe.Groups["que"].Value.Trim(), donde);
        }
        if (Clientes(crudo) is { } busca) return busca;
        // Conversar con Claude. «Escribe en Claude» es otra cosa: eso dicta en su ventana.
        var claude = Regex.Match(crudo, @"^(?:(?:preg[uú]nta|cons[uú]lta)(?:r|le|lo|les)?(?:\s+(?:algo|esto|una cosa|lo siguiente))?\s+(?:a|con)|(?:quiero\s+)?(?:habla|conversa)r?\s+con|(?:con[eé]cta(?:me|te)?|comun[ií]ca(?:me|te)?)\s+con)\s+(?:claude|cloud|clod|claud|cl[oa]ude?|clau|claudio|claudia)\b[\s,.:;]*(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (claude.Success) return new("claude", claude.Groups[1].Value.Trim(' ', '.', ','));
        var averigua = Regex.Match(crudo, @"^(?:(?:averigua|averíguame|averiguame|investiga|investígame|investigame)|busca(?:me)?\s+(?:t[uú]|por dentro|internamente|con claude))[\s,:]+(.+)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (averigua.Success) return new("averiguar", averigua.Groups[1].Value.Trim(' ', '.'));
        if (Alarmas.Entender(crudo, DateTime.Now) != null) return new("alarma", crudo.Trim(' ', '.'));
        foreach (var (forma, hacer) in Reglas)
        {
            var m = forma.Match(t);
            if (m.Success && hacer(m, crudo) is { } o) return o;
        }
        return null;
    }

    /// <summary>«Busca clientes de construcción en la comuna de Rengo»: qué empresas y dónde. Los de «cerca de aquí» o «mi ruta» los sabe la página.</summary>
    static Orden? Clientes(string crudo)
    {
        const string Nuevos = @"nuev[oa]s|posibles|potenciales";
        const string Web = @"en (?:google|internet|la web)|por dentro|internamente|con claude";
        var m = Regex.Match(crudo, $@"^(?:me\s+)?(?:busc|busqu|encuentr|encontr|consig|consegu)\w*\s+(?:(?:{Web}|t[uú]|m[aá]s|un[oa]s|algun[oa]s|otr[oa]s|{Nuevos})\s+)*(?:clientes|empresas|prospectos|compradores)\b(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (!m.Success) return null;
        // «Busca clientes de poleras en Google» pide ver Google, no un trabajo por dentro.
        if (Regex.IsMatch(m.Groups[1].Value, @"\ben (?:google|internet|la web)[\s.?!]*$", RegexOptions.IgnoreCase) && !Regex.IsMatch(m.Groups[1].Value, @"\bpara (?:mi|la|rys|r y s)\b", RegexOptions.IgnoreCase)) return null;
        // «¿Puedes hacerlo?» no es parte de lo pedido.
        var resto = Regex.Replace(Regex.Split(m.Groups[1].Value, @"[.?!¿¡]+\s*")[0], $@"\b(?:{Web}|(?:para|a) (?:mi (?:empresa|negocio)|la empresa|rys|r y s|m[ií])|{Nuevos})\b", " ", RegexOptions.IgnoreCase);
        resto = Regex.Replace(resto, @"\s+", " ").Trim(' ', ',');
        if (Regex.IsMatch(Texto.Plano(resto), @"\b(?:aqui|aca|cerca de mi|mi (?:ruta|camino|recorrido|zona)|donde (?:fui|anduve|estuve|pase)|cerca)$|^cerca\b(?! de )|\bcerca de (?:aqui|aca|mi|donde)\b")) return null;
        var d = Regex.Match(resto, @"^(?<q>.*?)\s*\b(?:(?:en|por|cerca de|alrededor de)|de(?= la (?:zona|comuna|ciudad|regi[oó]n|provincia)| el sector|l sector))l?\s+(?:(?:la|el|las|los)\s+)?(?:(?:zonas?|comunas?|sector|ciudad|regi[oó]n|provincia|alrededores|parte)\s+(?:del?\s+)?)?(?<d>\S.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        var que = Regex.Replace(d.Success ? d.Groups["q"].Value : resto, @"^(?:del? (?:rubro|[aá]rea)(?: del?)?|de|del|que (?:sean|tengan|trabajen con))\s+", "", RegexOptions.IgnoreCase).Trim(' ', ',');
        return new("clientes", que, d.Success ? d.Groups["d"].Value.Trim(' ', ',', '.') : "");
    }

    static Orden? EnCelular(string crudo)
    {
        const string Cel = "(?:en|desde|con) (?:el|mi) (?:celular|tel[eé]fono|m[oó]vil|cel)";
        var m = Regex.Match(crudo, $@"^{Cel}[\s,:]+(.+)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (m.Success) return new("celular", m.Groups[1].Value.Trim(' ', '.'));
        m = Regex.Match(crudo, $@"^(.+?)[\s,]+{Cel}\b[\s,]*(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
        if (!m.Success || Regex.IsMatch(m.Groups[1].Value, "^(?:escribe|anota)", RegexOptions.IgnoreCase)) return null;
        return new("celular", $"{m.Groups[1].Value} {m.Groups[2].Value}".Trim(' ', '.'));
    }

    static readonly Dictionary<string, string> Teclas = new()
    {
        ["enter"] = "enter", ["entrar"] = "enter", ["intro"] = "enter", ["escape"] = "escape", ["esc"] = "escape", ["tab"] = "tab", ["tabulador"] = "tab", ["espacio"] = "espacio", ["barra espaciadora"] = "espacio",
        ["borrar"] = "borrar", ["retroceso"] = "borrar", ["suprimir"] = "suprimir", ["supr"] = "suprimir", ["inicio"] = "inicio", ["fin"] = "fin", ["repag"] = "repag", ["avpag"] = "avpag", ["pagina arriba"] = "repag", ["pagina abajo"] = "avpag",
        ["arriba"] = "arriba", ["abajo"] = "abajo", ["izquierda"] = "izquierda", ["derecha"] = "derecha", ["flecha arriba"] = "arriba", ["flecha abajo"] = "abajo", ["flecha izquierda"] = "izquierda", ["flecha derecha"] = "derecha",
        ["windows"] = "windows", ["control"] = "control", ["alt"] = "alt", ["shift"] = "shift", ["mayuscula"] = "shift", ["imprimir pantalla"] = "impr",
        ["be"] = "b", ["ce"] = "c", ["de"] = "d", ["efe"] = "f", ["ge"] = "g", ["hache"] = "h", ["jota"] = "j", ["ka"] = "k", ["ele"] = "l", ["eme"] = "m", ["ene"] = "n", ["pe"] = "p", ["cu"] = "q", ["erre"] = "r", ["ese"] = "s", ["te"] = "t", ["uve"] = "v", ["ve"] = "v", ["equis"] = "x", ["zeta"] = "z",
    };

    /// <summary>«control c», «alt f cuatro», «flecha abajo» en teclas unidas por «+». Null si alguna no existe.</summary>
    public static string? Combinacion(string dicho)
    {
        var p = Texto.Plano(dicho).Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(x => x is not ("la" or "tecla" or "las" or "el" or "mas" or "y" or "letra" or "flecha")).ToList();
        var hechas = new List<string>();
        for (var i = 0; i < p.Count; i++)
        {
            if (i + 1 < p.Count && Teclas.TryGetValue($"{p[i]} {p[i + 1]}", out var doble)) { hechas.Add(doble); i++; }
            else if (p[i] is "f" or "efe" && i + 1 < p.Count && Texto.SoloNumero(p[i + 1]) is >= 1 and <= 12 and var f) { hechas.Add($"f{f}"); i++; }
            else if (Regex.IsMatch(p[i], "^f(?:[1-9]|1[0-2])$")) hechas.Add(p[i]);
            else if (Teclas.TryGetValue(p[i], out var una)) hechas.Add(una);
            else if (p[i].Length == 1) hechas.Add(p[i]);
            else if (Texto.SoloNumero(p[i]) is >= 0 and <= 9 and var n) hechas.Add($"{n}");
            else return null;
        }
        return hechas.Count is > 0 and < 5 ? string.Join('+', hechas) : null;
    }

    static (Regex, Func<Match, string, Orden?>)[] Armar()
    {
        var r = new List<(Regex, Func<Match, string, Orden?>)>();
        void R(string forma, Func<Match, string, Orden?> hacer) => r.Add((new Regex($"^(?:{forma})$", RegexOptions.Compiled), hacer));
        void F(string forma, string hacer, string que = "") => R(forma, (_, _) => new(hacer, que));
        const string Pant = "(?:pantallas?|monitor(?:es)?)";

        // Conversación y control de Nexus
        F("(?:oye )?(?:escuchame|pon atencion|necesito explicarte|quiero explicarte)(?: bien| con atencion)?(?: (?:algo|una cosa))?|te (?:voy a|quiero|tengo que) (?:explicar|contar|decir)(?: (?:algo|una cosa|varias cosas))?(?: (?:largo|larga))?", "escuchar-largo");
        F("(?:repite(?:me|lo|melo)?|dimelo de nuevo|dilo de nuevo)(?: (?:eso|lo que dijiste|lo ultimo|por favor))?|(?:que|como) (?:dijiste|fue lo que dijiste)|no te (?:escuche|oi)(?: bien)?", "repetir");
        // El Guardián, que se ve en el escritorio
        const string Mono = "(?:al |el |a tu |tu )?(?:guardian|monito|monitos?|mono|muneco|munequito|personaje)";
        F($"esconde(?:te|r)|ocultate|desaparece|(?:esconde|oculta|quita|saca) {Mono}(?: de (?:la |mi )?pantalla)?", "monito", "esconder");
        F($"aparece(?:te)?|muestrate|(?:muestra|pon|trae)(?:me)? {Mono}(?: (?:en|a) (?:la |mi )?pantalla)?|que (?:aparezca|vuelva) {Mono}", "monito", "mostrar");
        F("(?:camina|pasea|paseate|muevete)(?: (?:un poco|un rato|por (?:la |mi )?pantalla|para otro lado|a otro lado))?|(?:da|date) una vuelta", "monito", "pasea");
        F("ven(?: (?:aca|aqui|conmigo|para aca))?|acercate", "monito", "ven");
        F("saluda(?:me)?|haz(?:me)? un saludo", "monito", "saluda");
        F("baila|celebra|haz(?:me)? un baile", "monito", "celebra");
        F("tocalo|aprietalo|pinchalo|(?:haz(?:le)?|dale) clic ahi|toca ahi|hazlo tu(?: por mi)?", "tocar-eso");
        F("y ahora(?: que(?: (?:hago|toco|sigue))?)?|(?:cual es )?(?:el )?(?:siguiente|proximo) paso|que toco ahora", "como-se-hace");
        const string Ahi = "(?: (?:aqui|en (?:la |esta |mi )(?:pantalla|ventana|pagina)|en este (?:programa|juego)))";
        const string Parte = "(?:el |la |los |las )?(?:boton|opcion|menu|icono|enlace|pestana|casilla|cuadro)";
        R($"(?:senala(?:me|r)?|indica(?:me)?|muestra(?:me)?|dime|ensena(?:me)?)? ?(?:en )?donde (?:esta|queda|sale|aparece) ({Parte}(?: (?:de|del|para|que dice))? .+?|.+?(?={Ahi}$)){Ahi}?", (m, _) => new("donde-esta", Regex.Replace(m.Groups[1].Value, $"^{Parte}(?: (?:de|del|para|que dice))? |^(?:el|la|los|las) ", "")));
        R($"senala(?:me)? (?:el |la |los |las )?(?:boton |opcion |menu |icono )?(?:de |del |que dice )?(.+?){Ahi}?", (m, _) => new("donde-esta", m.Groups[1].Value));
        R($"(?:(?:ensename|muestrame|explicame|dime) )?como (?:se (?:puede )?|puedo |hago (?:para )?)(.+){Ahi}|(?:ensename|muestrame) a (.+){Ahi}", (m, _) => new("como-se-hace", m.Groups[1].Value + m.Groups[2].Value));
        R("guiame (?:paso a paso )?para (.+)|(?:ensename|muestrame|guiame) paso a paso (?:como |a )?(.+)", (m, _) => new("como-se-hace", m.Groups[1].Value + m.Groups[2].Value));
        F("(?:hazlo|otra vez|de nuevo)(?: (?:otra vez|de nuevo))?(?<!^hazlo)|repite (?:la orden|lo que hiciste)", "de-nuevo");
        F("(?:habla(?:me)?|lee(?:me)?|di(?:lo)?) (?:un poco )?mas (?:lento|despacio|pausado)|mas lento|no hables tan rapido", "ritmo", "lento");
        F("(?:habla(?:me)?|lee(?:me)?) (?:un poco )?mas (?:rapido|ligero)|no hables tan lento", "ritmo", "rapido");
        F("(?:habla|vuelve a hablar|lee)(?:me)? (?:a velocidad )?normal|velocidad normal", "ritmo", "normal");
        F("(?:activa (?:el )?)?modo breve|(?:se|habla) mas breve|habla menos|responde(?:me)? (?:mas )?(?:corto|breve)", "breve", "si");
        F("(?:quita|desactiva|sal del) (?:el )?modo breve|respuestas? (?:normales|completas)|responde(?:me)? (?:normal|completo)", "breve", "no");
        F("(?:activa (?:el )?)?modo seguido|sigue(?:me)? (?:escuchando|oyendo) (?:despues|sin que te llame|sin (?:decir )?tu nombre)", "seguido", "si");
        F("(?:quita|desactiva) (?:el )?modo seguido|(?:escucha(?:me)?|responde(?:me)?) solo (?:cuando|si) te (?:llame|llamo|nombre)", "seguido", "no");
        // Rutinas y tareas a una hora
        F("(?:crea(?:r)?|haz|arma|agrega|quiero|nueva)(?:me)? ?(?:una )?(?:nueva )?rutina(?: nueva)?", "crear-rutina");
        F("(?:que|cuales|dime|muestra(?:me)?|mis)(?: (?:son|mis|las))? ?(?:rutinas|tareas programadas)(?: (?:tengo|tienes|hay|sabes))?|que (?:tienes|tengo|hay) programado", "rutinas");
        F("(?:cancela|anula|deten|para) (?:el )?(?:apagado|reinicio)|no (?:lo )?apagues(?: el computador)?|ya no apagues el computador", "cancelar-apagado");
        R("(?:borra|olvida|elimina|quita|cancela) (?:la |esa )?(?:rutina|frase|tarea programada|orden programada)(?: (?:de |que (?:dice|se llama) )?(.+))?", (m, _) => new("olvidar-rutina", m.Groups[1].Value));
        // Lo que se copió o está marcado
        F("lee(?:me|lo)? (?:lo que )?(?:(?:tengo|esta|hay) )?(?:copie|copiado|(?:en )?el portapapeles)|lee(?:me)? lo que (?:copie|hay copiado|esta copiado)", "leer-copiado");
        F("lee(?:me|lo)? (?:(?:lo que (?:tengo |esta )?)?(?:seleccionado|marcado|seleccione|marque)|(?:la seleccion|(?:este|ese|el) (?:parrafo|texto)(?: (?:seleccionado|marcado))?))", "leer-marcado");
        F("no me (?:interrumpas|cortes|entrecortes|apures)|me (?:cortas|interrumpes|entrecortas|estas cortando)(?: las palabras| la palabra)?|espera(?:me)? mas(?: tiempo)?(?: (?:antes de responder|a que termine))?|dame mas tiempo(?: para hablar)?|ten(?:me)? (?:mas )?paciencia", "paciencia", "mas");
        F("responde(?:me)? mas rapido|no esperes tanto|contesta mas rapido|espera menos", "paciencia", "menos");
        F("muestramel[oa]s|(?:muestrame|abre|quiero ver) (?:los clientes|las empresas|el resultado|lo) que (?:encontraste|hallaste)|muestrame lo que encontraste|muestrame los clientes nuevos", "ver-clientes");
        F("cancela la busqueda|deja de buscar", "cancelar-busqueda");
        // El celular antiguo que escucha y habla por el computador.
        F("(?:usa|ocupa|conecta(?:te)? (?:a|con)|pasa(?:te)? a|cambia(?:te)? a|muda(?:te)? a|trabaja (?:en|desde|con)|escucha(?:me)? (?:en|desde|por|con)) ?(?:el |mi |al |a mi |el otro |mi otro )?(?:celular|telefono)(?: (?:antiguo|viejo|samsung))?(?: (?:como pantalla|como segunda pantalla|para escuchar(?:me)?))?|pasa(?:te)? al celular|cambia(?:te)? al celular|conecta(?:te)? al celular", "usar-celular");
        F("(?:vuelve|pasa(?:te)?|cambia(?:te)?) (?:al|a mi) (?:computador|pc)|(?:deja de (?:usar|ocupar)|no uses(?: mas)?|desconecta(?:te)?(?: de)?l?) ?(?:el |mi )?(?:celular|telefono)(?: (?:antiguo|viejo))?|escucha(?:me)? (?:en|desde|por|con) (?:el|mi) (?:computador|pc)", "usar-computador");
        F($"(?:apaga|oscurece)(?:r|me)? (?:(?:la|las|el|los|todas las|todos los|mis?|ambos|ambas|las dos|los dos) )?{Pant}(?: del (?:computador|pc))?|(?:pon|deja)(?:me)? (?:(?:la|las|el|los) )?{Pant} en negro", "apagar-monitores");
        F($"(?:enciende|prende|despierta)(?:r|me)? (?:(?:la|las|el|los|todas las|todos los|mis?|ambos|ambas) )?{Pant}(?: del (?:computador|pc))?", "encender-monitores");
        F("descansa|duermete|deja de (?:escuchar|oir)(?:me)?|no (?:me )?escuches(?: mas)?|(?:apaga|cancela|silencia|corta) el (?:microfono|micro)", "descansar");
        F("despierta|vuelve|escucha(?:me)?|estas ahi", "despertar");
        F("(?:(?:y|ya|si|ahora|entonces|a ver) )*me (?:escuchas|oyes|copias|entiendes|estas (?:escuchando|oyendo|entendiendo))(?: (?:bien|ahora|si|ya|o no))*|(?:sigues|andas) ahi|hay alguien(?: ahi)?|probando(?: (?:uno|dos|tres|probando))*", "aqui");
        R("(?:(?:(?:quiero|prefiero) que )?me (?:digas|llames)|(?:puedes|podrias) (?:decirme|llamarme)|llamame) (?!(?:a|al|manana|hoy|luego|despues|cuando|la|el|los|las|lo|que|si|por|como|cuanto|cuantos|donde|quien|cual|algo|todo|mas|noticias|chistes)\\b)([a-z]+)", (_, crudo) => new("trato", crudo.Trim(' ', '.', '!').Split(' ') is var p && p.Length > 1 && Texto.Plano(p[^2]) is "digas" or "llames" or "decirme" or "llamarme" or "llamame" ? p[^1].ToLowerInvariant() : string.Join(' ', p[^2..]).ToLowerInvariant()));
        F("no me (?:digas|llames|nombres) (?:mas )?(?:por )?(?:mi nombre|asi)|no me nombres(?: mas| tanto)?|no digas mi nombre", "trato");
        F("(?:aprende(?:te)?|aprender|graba|registra|memoriza|estudia|reconoce|configura)(?: a reconocer)? (?:mi voz|mi timbre(?: de voz)?|como hablo)(?: de nuevo| otra vez| por favor)?|(?:(?:quiero|necesito) que )?(?:aprendas|reconozcas|registres|grabes|memorices)(?: a reconocer)? (?:mi voz|mi timbre(?: de voz)?)|(?:quiero )?ensenarte mi voz|te (?:voy a ensenar|enseno) mi voz", "mi-voz");
        F("(?:olvida(?:te de)?|borra|elimina) (?:mi voz|mi timbre(?: de voz)?|la huella de mi voz)|deja de reconocer mi voz|escucha a todos", "olvidar-voz");
        F("me (?:reconoces|conoces|distingues)|(?:reconoces|conoces|distingues) (?:mi voz|quien (?:soy|habla))|sabes quien (?:soy|habla|te habla)|quien (?:soy(?: yo)?|te habla|esta hablando)|es mi voz", "quien-habla");
        F("presentate(?: .*)?|quien eres", "presentarse");
        F("ayuda|ayudame|que (?:puedes|sabes) hacer|que te puedo (?:decir|pedir)|comandos|muestra(?:me)? (?:la ayuda|los comandos)", "ayuda");
        F("(?:muestra(?:me)?|abre|abrete|muestrate) ?(?:tu ventana|nexus|la ventana de nexus)?(?<=ventana|nexus|muestrate|abrete)", "ver-nexus");
        F("(?:esconde|oculta|cierra)(?:te)?(?: (?:tu ventana|nexus|la ventana de nexus))|escondete|ocultate", "ocultar-nexus");
        F("actualizate|instala la (?:version nueva|actualizacion)", "actualizarse");
        F("reiniciate|cierrate y (?:vuelve a )?abre(?:te)?", "reiniciarse");
        F("(?:genera|haz|muestra(?:me)?|dame|abre|lee)(?:me)? (?:el |un )?informe(?: de la semana| semanal)?|que no (?:has |pudiste )?(?:entend\\w+|hacer)", "informe");
        F("(?:actualiza|vuelve a buscar|refresca) (?:los |mis )?(?:archivos|programas|juegos)", "reindexar");

        F("(?:me )?(?:puedes|podrias|estas|logras)? ?(?:ver|viendo|mirando|mirar|ves|miras) (?:lo que (?:estoy|ando) (?:haciendo|jugando|viendo)|mi pantalla|la pantalla|el juego|mi juego|como (?:juego|voy))(?: .*)?|(?:que|cual) (?:ventana|programa|juego) (?:tengo|esta|hay) (?:abierto|abierta|al frente|adelante)|en que (?:programa|ventana) estoy|que estoy (?:haciendo|jugando)", "que-veo");

        // Hora y equipo
        F("(?:me (?:puedes decir|dices) |dime )?(?:que (?:h|ah)ora es|la hora|que hora tienes|que horas son|hora)(?: (?:actual|exacta|es|ahora))?(?: por favor)?", "hora");
        F("(?:(?:en|por|de|desde) )?donde (?:me )?(?:(?:estas|andas) )?(?:escuchas|oyes|escuchando|oyendo|hablas|hablando)(?:me)?(?: ahora)?|(?:con|por|en) (?:que|cual) (?:microfono|equipo|aparato|parlante) (?:me )?(?:estas )?(?:escuchas|oyes|escuchando|oyendo|hablas|hablando|usando|usas)(?: ahora)?|(?:que|cual) microfono (?:estas usando|usas|ocupas|estas ocupando)", "por-donde");
        F("(?:me (?:puedes decir|dices) |dime )?(?:que (?:dia|fecha) (?:es|estamos)(?: hoy)?|la fecha|a cuanto estamos|fecha)(?: de hoy)?", "fecha");
        F("(?:cuanta|como (?:esta|va)|cuanto (?:le )?queda (?:de|a)) ?(?:la )?bateria(?: (?:queda|tengo|tiene|me queda))?", "bateria");
        R("(apaga|reinicia|suspende|bloquea|hiberna)(?:r)? (?:el |la |mi )?(?:computador|computadora|equipo|pc|notebook|pantalla|sesion|windows)", (m, _) => new("equipo", m.Groups[1].Value));

        // El equipo
        R("(sube|baja|aumenta|disminuye)(?:le)?(?: (?:el|al))? brillo(?: (?:de la pantalla|del monitor))?(?: (.+))?", (m, _) => new("brillo", m.Groups[1].Value is "sube" or "aumenta" ? "sube" : "baja", "", Texto.Numero(m.Groups[2].Value)));
        R("(?:pon(?:le)? )?(?:el )?brillo (?:al?|en) (.+?)(?: por ciento)?", (m, _) => m.Groups[1].Value.Contains("maximo") ? new("brillo", "poner", "", 100) : Texto.Numero(m.Groups[1].Value) is { } n ? new("brillo", "poner", "", n) : null);
        F("(?:pon|activa|usa|cambia a)(?:me)? ?(?:el )?(?:modo|tema) (?:oscuro|noche)", "tema", "oscuro");
        F("(?:pon|activa|usa|cambia a)(?:me)? ?(?:el )?(?:modo|tema) (?:claro|dia)|quita (?:el )?(?:modo|tema) oscuro", "tema", "claro");
        F("(?:vacia|limpia)(?:r)? la papelera(?: de reciclaje)?", "vaciar-papelera");
        F("cuanto espacio (?:libre )?(?:me )?(?:queda|tengo|hay)(?: libre)?(?: (?:en|de) (?:el |mi |los )?(?:discos?|computador|pc))?|(?:como esta|cuanto le queda al?) (?:el )?disco", "espacio");
        F("cuanta memoria (?:estoy usando|tengo(?: libre)?|queda|me queda|hay)(?: libre)?", "memoria");
        F("que (?:programas|ventanas|aplicaciones|cosas) (?:tengo|hay|estan|tienes) (?:abiert[oa]s|andando)|que tengo abierto", "abiertos");
        R("(?:abre|muestra(?:me)?|entra a)(?: la)? configuracion(?: (?:de|del)(?: la| el| los| las)?)? (.+)|(?:prende|enciende|activa|apaga|desactiva|quita|conecta|desconecta)(?: el| la)? (wifi|wi fi|bluetooth|luz nocturna)", (m, _) => Pagina(m.Groups[1].Value + m.Groups[2].Value) is { } p ? new("configuracion", p) : null);
        F("(?:abre|muestra(?:me)?)(?: el)? administrador de tareas", "administrador");
        F("abre (?:la |mi |el )?(?:ultima descarga|ultimo archivo (?:descargado|que (?:baje|descargue))|lo ultimo que (?:baje|descargue))", "ultima-descarga");
        R("(?:divide|parte)(?: la)? pantalla (?:con|entre) (.+?) y (.+)|pon (.+?) y (.+?) (?:lado a lado|uno al lado del otro|en media pantalla)", (m, _) => new("dividir", m.Groups[1].Value + m.Groups[3].Value, m.Groups[2].Value + m.Groups[4].Value));
        F("cierra(?:r)? (?:todo|todos los programas|todas las ventanas|todo lo abierto)", "cerrar-todo");
        R(".+", (_, crudo) => Cuentas.Responder(crudo, DateTime.Now, _ => "x") != null ? new("cuenta", crudo.Trim(' ', '.')) : null);

        // Pantallas y ventanas
        F($"(?:identifica|numera|muestra(?:me)?|cuales son)(?: (?:las|mis|los))? (?:numeros? de (?:las |los )?)?{Pant}(?: que tengo)?|cuantas {Pant} tengo", "ver-pantallas");
        R($"(?:pasa|mueve|manda|lleva|envia|pon|cambia)(?:r|me|la|lo)?(?: (?:esta ventana|esto|la ventana|el programa|eso))? (?:a|al|en) (?:la |el )?(?:otra|otro|siguiente) {Pant}", (_, c) => new("ventana-a-pantalla", "", "", null));
        R($"(?:pasa|mueve|manda|lleva|envia|pon)(?:r|me|la|lo)?(?: (.+?))? (?:a|al|en) (?:la |el )?{Pant}(?: numero)? (.+)", (m, _) =>
            Texto.SoloNumero(m.Groups[2].Value) is { } n ? new("ventana-a-pantalla", Regex.Replace(m.Groups[1].Value, "^(?:esta ventana|esto|la ventana|el programa|eso|la ventana de|el|la)(?: |$)", ""), "", n) : null);
        R($"(?:(?:saca|sacame|toma|tomame|haz|hazme|guarda|captura)(?: (?:un|una|el|la))? )?(?:pantallazo|screenshot|captura(?: de pantalla)?|foto (?:de|a) (?:la )?pantalla)(?: (?:(?:de|a|en) )?(?:la |el )?(?:{Pant}(?: numero)? )?(.+?)(?: {Pant})?)?", (m, _) =>
            m.Groups[1].Value is "" or "completa" or "principal" ? new("pantallazo") : m.Groups[1].Value == "otra" ? new("pantallazo", "", "", 2) : Texto.SoloNumero(m.Groups[1].Value) is { } n ? new("pantallazo", "", "", n) : null);
        R($"(?:(?:cambia(?:te|me)?|ve|anda|vamos|salta|ir|pasa|pasate) (?:a |al |de )?)?(?:la |el )?{Pant}(?: numero)? (.+)", (m, _) => Texto.SoloNumero(m.Groups[1].Value) is { } n ? new("ir-a-pantalla", "", "", n) : null);
        R($"(?:cambia(?:te|me)?|ve|anda|vamos|salta) (?:a |al |de )?(?:la |el )?(?:otra |otro )?{Pant}", (_, _) => new("ir-a-pantalla"));
        F("maximiza(?:r|la|lo)?(?: (?:esta |la )?(?:ventana|pantalla))?|agranda(?:r)? (?:la |esta )?ventana", "ventana", "maximizar");
        F("minimiza(?:r|la|lo)?(?: (?:esta |la )?ventana)?", "ventana", "minimizar");
        F("restaura(?:r)?(?: (?:esta |la )?ventana)?|achica(?:r)? (?:la |esta )?ventana", "ventana", "restaurar");
        F("(?:ventana|ponla|pon (?:esta |la )?ventana) a la izquierda", "teclas", "windows+izquierda");
        F("(?:ventana|ponla|pon (?:esta |la )?ventana) a la derecha", "teclas", "windows+derecha");
        F("(?:muestra(?:me)?|ve|anda|abre)(?: al?)? ?(?:el )?escritorio|minimiza todo", "teclas", "windows+d");
        F("(?:cambia (?:de|la) ventana|siguiente ventana|otra ventana|ventana anterior|vuelve a la ventana anterior)", "ventana", "siguiente");
        F("pantalla completa|(?:pon|sal de|quita)(?:r)? (?:la )?pantalla completa", "teclas", "f11");
        F("cierra(?:r)? (?:la |esta )?pestana", "teclas", "control+w");
        F("cierra(?:r)?(?: (?:esto|eso|esta ventana|la ventana|el programa|este programa|el juego|este juego))?", "cerrar");
        R("(?:cierra|cerrar|sal de|salir de) (?:el |la |los |las )?(?:programa |juego |aplicacion |ventana de )?(.+)", (m, _) => new("cerrar", m.Groups[1].Value));

        // Volumen y música
        R("(?:pon(?:le)? )?(?:el )?volumen (?:al?|en) (.+?)(?: por ciento)?", (m, _) => Texto.Numero(m.Groups[1].Value) is { } n ? new("volumen", "poner", "", n) : m.Groups[1].Value.Contains("maximo") ? new("volumen", "poner", "", 100) : null);
        R("(?:sube|baja)(?:le)?(?: (?:el |al )?volumen) (?:al?|hasta) (?:el )?(.+?)(?: por ciento)?", (m, _) => m.Groups[1].Value == "maximo" ? new("volumen", "poner", "", 100) : Texto.Numero(m.Groups[1].Value) is { } n ? new("volumen", "poner", "", n) : null);
        R("(sube|baja)(?:le)?(?: (?:el |al )?volumen)(?: (.+))?", (m, _) => new("volumen", m.Groups[1].Value, "", Texto.Numero(m.Groups[2].Value)));
        F("(?:habla(?:me)? )?mas fuerte|sube(?:le)? el sonido", "volumen", "sube");
        F("(?:habla(?:me)? )?mas (?:bajo|bajito|despacito)|mas despacio|baja(?:le)? el sonido", "volumen", "baja");
        F("(?:silencia|enmudece|quita|apaga)(?:r)? (?:el |todo el )?(?:sonido|volumen|audio|computador)|mudo", "volumen", "silenciar");
        F("(?:pon|deja)(?: el)? (?:computador|sonido|equipo) en (?:silencio|mudo)", "volumen", "silenciar");
        F("(?:activa|devuelve|prende|vuelve)(?: a poner)? el (?:sonido|volumen|audio)", "volumen", "activar");
        F("(?:pausa|pausar|para|deten)(?:la)?(?: (?:la |el )?(?:musica|cancion|video|reproduccion))?", "medio", "pausa");
        F("(?:sigue|continua|reanuda|play|dale play)(?: (?:con )?(?:la |el )?(?:musica|cancion|video|reproduccion))?", "medio", "pausa");
        F("(?:pon (?:la )?)?(?:siguiente|proxima|otra) (?:cancion|video|tema)|(?:cambia|salta)(?: (?:de|la|el))? (?:cancion|video|tema)", "medio", "siguiente");
        F("(?:pasa|cambia|salta|sigue) (?:a|con) (?:la|el) (?:que sigue|siguiente|proxim[ao])", "medio", "siguiente");
        F("(?:pon (?:la )?|vuelve a(?: la|l) )?(?:cancion|video|tema) (?:anterior|de antes)", "medio", "anterior");

        // Internet
        // Poner un video lo reproduce; buscarlo o pedir que lo muestre deja los resultados a la vista.
        const string Poner = "(?:pon(?:me|er)?|coloca(?:me)?|reproduce(?:me)?|reproducir|toca(?:me)?|quiero (?:ver|escuchar|oir))", Mirar = "(?:busca(?:me|r)?|muestra(?:me)?)", Tubo = "(?:el )?you ?tube";
        static Orden Tele(string que, bool busca = false) => new("youtube", busca ? que : Regex.Replace(que, "^(?:(?:un|el|algun|otro) video|(?:unos |los )?videos) (?:de |del |sobre |con )", ""), busca ? "buscar" : "");
        R($"(?:abre|entra (?:a|en)|anda a|ve a) (?:la pagina (?:web )?(?:de )?)?{Tubo} (?:y|para) (?:me )?(?:(?<p>{Poner})|{Mirar}) (?<q>.+)", (m, _) => Tele(m.Groups["q"].Value, !m.Groups["p"].Success));
        R($"(?:{Poner}|abre) (?:un |el |algun |otro )?video en {Tubo} (?:de |del |sobre )(.+)", (m, _) => Tele(m.Groups[1].Value));
        R($"(?:{Poner}|abre) ((?:(?:un|el|algun|otro) video|videos) (?:de |del |sobre |con ).+?) (?:en|de|desde) {Tubo}", (m, _) => Tele(m.Groups[1].Value));
        R($"{Poner} ((?:un|el|algun|otro) video (?:de |del |sobre |con ).+)", (m, _) => Tele(m.Groups[1].Value));
        R($"{Poner} (?:la cancion|el tema|una cancion de|un tema de|el videoclip de) (.+)", (m, _) => Regex.IsMatch(m.Groups[1].Value, "^(?:anterior|siguiente|que (?:sigue|viene)|de (?:antes|nuevo)|otra vez)") ? null : Tele(Regex.Replace(m.Groups[1].Value, $" en {Tubo}$", "")));
        R($"{Poner} algo de (.+?) en {Tubo}", (m, _) => Tele(m.Groups[1].Value));
        R("(?:pon(?:me)?|reproduce|toca|quiero (?:escuchar|oir)) (?:(?:a (?!la\\b|el\\b|las\\b|los\\b|mi\\b|un|cargar|grabar|descargar|bajar)|algo de |musica de |canciones de |temas de )(.+)|((?:salsa|cumbia|bachata|merengue|rock|jazz|blues|reggaeton|regueton|rap|trap|tango|bolero|boleros|vals|pop|rancheras|baladas|romanticas|electronica|musica (?:clasica|romantica|suave|relajante|chilena|electronica|alegre|tranquila))(?: .+)?))", (m, _) => new("youtube", m.Groups[1].Length > 0 ? $"{m.Groups[1].Value} canciones" : $"{m.Groups[2].Value} mix"));
        R($"(?:(?<p>{Poner})|{Mirar}) (?:(?<q>.+?) en {Tubo}|en {Tubo} (?<q>.+))", (m, _) => Tele(m.Groups["q"].Value, !m.Groups["p"].Success));
        R("(?:busca(?:me)?|averigua) (.+?) en (?:google|internet|la web)|(?:busca(?:me)?|averigua) en (?:google|internet|la web) (.+)|googlea (.+)", (m, _) => (m.Groups[1].Value + m.Groups[2].Value + m.Groups[3].Value) is var que && Regex.IsMatch(que, @"\bclientes para (?:rys|mi (?:empresa|negocio|pyme|tienda))\b") ? null : new("google", que)); // Eso lo busca Nexus, no Google.
        R("(?:abre|anda a|ve a|entra a)(?: la| el)?(?: (?:pagina|sitio|web)(?: web)?)?(?: de)? .+", (_, crudo) => Direccion().Match(crudo.Replace(" punto ", ".").Replace(" ", "").ToLowerInvariant()) is { Success: true } d && Regex.IsMatch(crudo, @"\w(?:\.| punto )\w", RegexOptions.IgnoreCase) ? new("pagina", Regex.Replace(d.Value, "^(?:abre|andaa|vea|entraa)?(?:la|el)?(?:pagina|página|sitio)?(?:web)?(?:de)?", "")) : null);

        // Mouse
        F("(?:muestra(?:me)?|pon(?:me)?|ver?) (?:los )?numeros|numeros|numera(?: (?:la pantalla|todo|los botones))?", "numeros");
        F("(?:muestra(?:me)?|pon(?:me)?|abre)?(?: ?la)? ?cuadricula|(?:muestra(?:me)?|pon(?:me)?) (?:la )?grilla|grilla", "cuadricula");
        F("(?:quita|esconde|oculta|saca|cierra)(?:r)? (?:los numeros|la cuadricula|la grilla)", "quitar-marcas");
        F("(?:haz |has |dale )?(?:un )?(?:doble|2) cli(?:c|ck|k)|(?:haz |has |dale )?cli(?:c|ck|k) doble", "clic", "doble");
        F("(?:haz |has |dale )?(?:un )?cli(?:c|ck|k) derecho|boton derecho", "clic", "derecho");
        F("(?:haz |has |dale )?(?:un )?cli(?:c|ck|k)(?: ahi| aqui)?|aprieta ahi", "clic");
        R("(?:(?:haz |has |dale )?(?:un )?(doble |)cli(?:c|ck|k)(?: (derecho|doble))?(?: (?:en|al?|sobre))?(?: (?:el|la|los|las))?|toca|dale a|elige|aprieta el boton|presiona el boton|aprieta (?:en|donde dice)) (.+)", (m, _) =>
        {
            var tipo = m.Groups[1].Length > 0 || m.Groups[2].Value == "doble" ? "doble" : m.Groups[2].Value;
            return Texto.SoloNumero(m.Groups[3].Value) is { } n ? new("clic-numero", tipo, "", n) : new("clic-en", Regex.Replace(m.Groups[3].Value, "^(?:el |la )?(?:boton |enlace )?(?:de |que dice |donde dice )?", ""), tipo);
        });
        R("mueve(?:r)? (?:el )?(?:mouse|raton|cursor|puntero) (?:(un poco|mucho) )?(?:(?:hacia|a|para) )?(?:la |el )?(arriba|abajo|izquierda|derecha|centro)(?: (.+))?", (m, _) =>
            new("mover", m.Groups[2].Value, "", Texto.Numero(m.Groups[3].Value) ?? (m.Groups[1].Value + m.Groups[3].Value) switch { "un poco" => 40, "mucho" => 500, _ => 150 }));
        F("agarra|arrastra|toma(?: eso| esto)?|mantiene el clic|manten el clic", "arrastrar", "tomar");
        F("suelta(?: (?:el )?(?:mouse|clic|eso|esto))?|sueltalo|suelta todo", "arrastrar", "soltar");
        R("(baja|sube|avanza|retrocede)(?:r)?(?: (?:la |en la )?pagina)?(?: (un poco|mucho|mas|hasta (?:abajo|arriba|el final|el principio)|.+ veces))?", (m, _) =>
            m.Groups[2].Value.StartsWith("hasta") ? new("teclas", m.Groups[1].Value is "baja" or "avanza" ? "control+fin" : "control+inicio")
            : new("rueda", m.Groups[1].Value is "baja" or "avanza" ? "baja" : "sube", "", m.Groups[2].Value switch { "un poco" => 2, "mucho" => 15, "" or "mas" => 5, var x => 5 * Math.Clamp(Texto.Numero(x) ?? 1, 1, 20) }));

        // Teclado y edición
        F("copia(?:r|lo|la)?(?: (?:eso|esto))?", "teclas", "control+c");
        F("pega(?:r|lo|la)?(?: (?:eso|esto))?", "teclas", "control+v");
        F("corta(?:r|lo|la)?(?: (?:eso|esto))?", "teclas", "control+x");
        F("(?:deshace|deshaz|deshacer)(?:lo)?(?: (?:eso|esto))?", "teclas", "control+z");
        F("(?:rehace|rehaz|rehacer)(?:lo)?", "teclas", "control+y");
        F("(?:selecciona|seleccionar|marca)(?:lo)? todo", "teclas", "control+a");
        F("(?:guarda|guardar)(?:lo)?(?: (?:el )?(?:archivo|documento|cambios|los cambios|esto))?", "teclas", "control+s");
        F("nueva pestana|abre (?:una )?(?:nueva pestana|pestana nueva)", "teclas", "control+t");
        F("(?:siguiente|otra) pestana|cambia (?:de|la) pestana", "teclas", "control+tab");
        F("pestana anterior", "teclas", "control+shift+tab");
        F("(?:pagina anterior|atras|vuelve atras|volver atras|ve atras)", "teclas", "alt+izquierda");
        F("(?:pagina siguiente|adelante)", "teclas", "alt+derecha");
        F("(?:recarga|actualiza)(?:r)?(?: la pagina)?", "teclas", "f5");
        F("(?:envia|enviar|manda)(?:lo|la)?(?: (?:el |ese )?mensaje)?|dale enter|acepta(?:r)?", "teclas", "enter");
        F("borra(?:r)? (?:eso|lo ultimo|lo que escribiste)", "borrar-ultimo");
        F("borra(?:r)? la ultima palabra", "teclas", "control+borrar");
        F("(?:borra|elimina)(?:r)? (?:este archivo|el archivo|esta carpeta|los archivos seleccionados)", "borrar-archivo");
        R("(?:manten|mantiene)(?: (?:apretad[oa]|presionad[oa]))?(?: la)?(?: tecla)? (.+)", (m, _) => Combinacion(m.Groups[1].Value) is { } k ? new("mantener", k) : null);
        R("suelta(?: la)?(?: tecla)? (.+)", (m, _) => Combinacion(m.Groups[1].Value) is { } k ? new("soltar", k) : null);
        R("(?:aprieta|apreta|presiona|pulsa|oprime|dale|teclea|tecla)(?: a)?(?: la)?(?: tecla)? (.+?)(?: (\\S+) veces)?", (m, _) => Combinacion(m.Groups[1].Value) is { } k ? new("teclas", k, "", m.Groups[2].Length > 0 ? Math.Clamp(Texto.Numero(m.Groups[2].Value) ?? 1, 1, 50) : null) : null);
        F("(?:abre )?(?:el )?acceso por voz", "acceso-por-voz");

        // Manejar lo que se ve, con los ojos de Claude.
        R("(?:en (?:la |esta |el |este )?(?:pantalla|pagina|juego|ventana|programa)|mira (?:la pantalla|el juego|la pagina) y|con lo que ves)(?: que tengo(?: abiert[oa]| al frente)?)? (?!(?:numero |uno|dos|tres|cuatro|\\d))(.+)", (m, _) => new("en-pantalla", m.Groups[1].Value));

        // Dictado
        F("dicta(?:me|r|do)?|(?:empieza|comienza|activa|modo)(?: (?:a|el))? (?:dictar|dictado|escribir)|toma(?:r)? dictado|escribe(?: lo que (?:te )?(?:digo|diga|voy a dictar|te dicte|te voy a dictar))?", "escribir");
        F("(?:termina|fin|deja|para|cierra|detiene)(?: (?:el|del|de))? (?:dictado|dictar|escribir)", "fin-dictado");

        // Abrir. Va al final: «abre» acepta cualquier nombre.
        const string Abre = "(?:abre(?:me)?|abrir|inicia|iniciar|ejecuta|lanza|entra (?:a|en)|muestra(?:me)?)";
        R("(?:(?:sabes )?(?:en )?donde (?:esta|estan|quedo|quedaron|tengo|tenia|guarde|deje|puse)|ubica(?:me)?) (?:el |la |los |las |mi |mis |un |una )?(carpeta|archivo|documento|pdf|excel|word|planilla|foto|imagen|video)s? (?:de |del |que se llama |llamad[oa] )?(.+)", (m, _) => new("ubicar", m.Groups[1].Value is "carpeta" or "archivo" or "documento" ? m.Groups[2].Value : $"{m.Groups[1].Value} {m.Groups[2].Value}", m.Groups[1].Value == "carpeta" ? "carpeta" : "archivo"));
        R($"{Abre} (?:la |mi |una )?carpeta (?:de |que se llama |llamada )?(.+)", (m, _) => new("abrir", m.Groups[1].Value, "carpeta"));
        R($"{Abre} (?:el |mi |un )?(?:archivo|documento|pdf|excel|word|foto|imagen|video)(?! y )(?: de| que se llama| llamado)? (.+)|(?:busca|encuentra)(?:me)? (?:el |mi |un )?(?:archivo|documento|pdf)(?: de| que se llama| llamado)? (.+)", (m, _) => new("abrir", m.Groups[1].Value + m.Groups[2].Value, "archivo"));
        R("(?:en (?:la )?biblioteca )?(?:(?:abre|inicia|ejecuta|lanza|reproduce|pon|juega|corre)(?:me)?(?: a| al)? (?:el |un )?juego(?: de)?|juega(?: al?)?|quiero jugar(?: al?)?|juguemos(?: al?)?|jugar(?: al?)?) (.+?)(?: en (?:steam|epic|la biblioteca))?", (m, _) => new("abrir", m.Groups[1].Value, "juego"));
        R("en (?:la )?biblioteca (?:abre|reproduce|inicia|pon|busca) (?:el juego )?(.+)", (m, _) => new("abrir", m.Groups[1].Value, "juego"));
        R("(?:abre(?:me)?|abrir|inicia|iniciar|ejecuta|lanza|entra (?:a|en)) (?:el |la |los |las |mi |mis )?(?:programa |aplicacion |app )?(.+)", (m, _) => new("abrir", m.Groups[1].Value));
        R("(?:cambia(?:te)?|ve|anda|vuelve|pasa) (?:al? )(?:la ventana de )?(.+)", (m, _) => new("ir-a-ventana", m.Groups[1].Value));
        return [.. r];
    }

    // Las páginas de Configuración de Windows, por cómo se piden.
    static string? Pagina(string que) => Regex.Replace(que, "^(?:mi |la |el )", "") switch
    {
        "sonido" or "audio" or "parlantes" or "volumen" => "sound", "pantalla" or "pantallas" or "monitor" or "monitores" or "brillo" => "display", "wifi" or "wi fi" => "network-wifi", "internet" or "red" => "network", "bluetooth" => "bluetooth",
        "luz nocturna" => "nightlight", "actualizaciones" or "windows update" or "actualizacion" => "windowsupdate", "bateria" or "energia" => "powersleep", "aplicaciones" or "programas" => "appsfeatures", "impresora" or "impresoras" => "printers",
        "mouse" or "raton" => "mousetouchpad", "teclado" => "easeofaccess-keyboard", "idioma" => "regionlanguage", "microfono" => "privacy-microphone", "privacidad" => "privacy", "notificaciones" => "notifications", "fondo" or "fondo de pantalla" => "personalization-background", "almacenamiento" or "disco" => "storagesense", "fecha" or "hora" => "dateandtime",
        _ => null,
    };

    /// <summary>Lo que se puede decir a solas mientras se dicta. Null: es texto para escribir.</summary>
    public static Orden? EnDictado(string dicho)
    {
        var t = Texto.Plano(dicho);
        if (Regex.IsMatch(t, "^(?:(?:termina|fin|deja|para|cierra|detiene)(?: (?:el|del|de))? (?:dictado|dictar|escribir)|listo nexus)$")) return new("fin-dictado");
        if (Regex.IsMatch(t, "^(?:nueva linea|punto (?:y )?aparte|salto de linea)$")) return new("teclas", "shift+enter");
        if (Regex.IsMatch(t, "^(?:borra eso|borra lo ultimo|corrige eso)$")) return new("borrar-ultimo");
        if (t == "borra la ultima palabra") return new("teclas", "control+borrar");
        if (Regex.IsMatch(t, "^(?:envialo|envia el mensaje|enviar mensaje|manda el mensaje)$")) return new("teclas", "enter");
        return null;
    }

    /// <summary>Botones que gastan plata, borran o publican: siempre se pregunta antes.</summary>
    public static bool Delicado(string boton) => Regex.IsMatch(Texto.Plano(boton), @"\b(?:pagar|paga|comprar|compra|transferir|eliminar|elimina|borrar|vaciar|desinstalar|formatear|publicar|suscribir\w*|girar|confirmar (?:pago|compra|pedido)|realizar pedido|delete|remove|pay|buy|purchase|place order|checkout|uninstall|subscribe)\b");

    [GeneratedRegex(@"^(?:por favor|porfa|porfavor|me puedes|puedes|podr[ií]as|quiero que|necesito que|ahora|ya)[\s,]+|[\s,]+(?:por favor|porfa|porfavor|gracias)[.!]?$", RegexOptions.IgnoreCase)] private static partial Regex Cortesia();
    [GeneratedRegex($@"[\s,.;]+(?:y|luego|despu[eé]s)\s+(?:(?:luego|despu[eé]s|ah[ií]|automáticamente)\s+)?(?=(?:{Verbos}))|[,.;]\s+(?=(?:{Verbos}))", RegexOptions.IgnoreCase)] private static partial Regex Union();
    [GeneratedRegex(@"^(?:h?a(?:[szd]|sk)\s?)cli(?:ck|c|k)\b", RegexOptions.IgnoreCase)] private static partial Regex PegadoClic();
    [GeneratedRegex(@"^cuando (?:yo )?(?:te )?diga[\s,:]+(.+?)(?:[\s,]+(?:tienes que|quiero que|t[uú]|haz|significa|quiere decir)[\s,:]+|\s*,\s*|\s+(?=(?:abre|pon|dime|cierra|juega|sube|baja|busca|lee|apaga|cu[eé]ntame)\s))(.+)$", RegexOptions.IgnoreCase | RegexOptions.Singleline)] private static partial Regex Ensenar();
    [GeneratedRegex(@"^(?:escribe|escribir|escr[ií]beme|anota ah[ií]|dicta)(?:[\s,]+en (?:el |la )?(?<en>[\wÁ-ú]+(?: (?!lo |que |esto)[\wÁ-ú]+)?)(?=[\s,:]+(?:lo siguiente|esto|que)\b|\s*[,:]|$))?(?:[\s,:]+(?:lo siguiente|esto))?(?:[\s,:.]+(?<que>.+))?$", RegexOptions.IgnoreCase | RegexOptions.Singleline)] private static partial Regex Escribir();
    [GeneratedRegex(@"[\w-]+(?:\.[\w-]+)*\.(?:cl|com|net|org|io|ai|gob|tv|es|app|dev)(?:\.\w{2})?(?:/\S*)?$")] private static partial Regex Direccion();
}

using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Lo que decidió el modelo: órdenes que Nexus ya sabe cumplir, y lo que se dice en voz alta.</summary>
public record Decision(List<string> Pasos, string Decir);

/// <summary>Un modelo de lenguaje que corre en este computador. Traduce lo que se dijo libremente a órdenes conocidas: no maneja nada por su cuenta, y lo que propone pasa por las mismas reglas y confirmaciones.</summary>
public sealed class Mente(HttpClient web, string url)
{
    /// <summary>Las mismas instrucciones sirven para el modelo local y para Claude.</summary>
    public static string Instrucciones => Base;
    const string Base = """
        Eres Nexus, el asistente de voz de una persona chilena que maneja su computador y su celular solo hablando. Recibes lo que se oyó por el micrófono, que puede traer palabras mal oídas o repetidas.
        Responde solo con JSON: {"pasos": [...], "decir": "..."}.

        "pasos": las órdenes que cumplen lo pedido, en orden, escritas EXACTAMENTE con una de estas formas:
        - abre NOMBRE | juega NOMBRE | cierra NOMBRE | abre la carpeta NOMBRE | abre el archivo NOMBRE | dónde está la carpeta NOMBRE | dónde está el archivo NOMBRE
        - cambia a la pantalla N | pasa esta ventana a la pantalla N | maximiza | minimiza
        - escribe TEXTO | escribe en PROGRAMA lo siguiente: TEXTO | aprieta TECLA | copia | pega | guarda
        - muestra los números | haz clic en BOTÓN | baja la página | sube la página
        - en la pantalla, TAREA (para manejar lo que está a la vista en un juego, un programa o una página: mover una pieza, elegir una opción, llenar un cuadro, entrar a un enlace; TAREA lleva todo lo que pidió)
        - sube el volumen | baja el volumen | volumen al N | pausa | siguiente canción
        - pon ALGO en YouTube | busca ALGO en Google
        - en el celular, ORDEN
        - hoy me toca ir a LUGAR, LUGAR y LUGAR (cuando nombra los lugares adonde irá) | llévame a LUGAR | mi ruta (solo si pregunta por la que ya tiene)
        - qué tengo hoy | qué tengo mañana | mis tareas | agrega la tarea TEXTO | anota TEXTO
        - recuérdame en N minutos TEXTO | cómo está el clima | va a llover mañana | noticias de TEMA
        - cuándo juega EQUIPO | clientes cerca | cotizaciones | gasté MONTO en COSA | cuánto he gastado
        - busca clientes de RUBRO en LUGAR | averigua PREGUNTA (para algo que hay que buscar en internet)
        - pídele al investigador TAREA (un informe largo) | pídele al comprador TAREA (comparar precios) | pídele al redactor TAREA (correo, carta o texto que queda en borrador; nadie lo envía) | pídele al planificador TAREA (una meta en pasos) | pídele al guionista TAREA (el plan de un video: guion, tomas y publicación) | pídele al vendedor TAREA (propuesta de ropa de trabajo o corporativa de RYS para un cliente, en borrador) | vigila TAREA (mirarlo todos los días) | pídele al equipo TAREA (un trabajo con varias partes) | ordena mis descargas | cómo van los agentes
        - pon una alarma a las HORA | qué alarmas tengo | borra las alarmas | cuánto le queda al temporizador | cancela el temporizador
        - todos los días a las HORA ORDEN | ORDEN en N minutos | cancela el apagado (ORDEN es otra de estas formas)
        - agrega COSA a la lista de compras | qué hay en la lista de compras | saca COSA de la lista de compras
        - sube el brillo | baja el brillo | pon el modo oscuro | pon el modo claro | abre la configuración de TEMA | vacía la papelera | cuánto espacio me queda en el disco | qué programas tengo abiertos | lee lo que copié | lee lo marcado
        - qué hora es | qué puedes hacer

        "decir": lo que contestas en voz alta, en español chileno, cálido y breve, máximo dos frases.

        Reglas:
        - Si hay algo que hacer, llena "pasos" y deja "decir" vacío: cada orden ya avisa su resultado.
        - Si solo conversa o pregunta algo general, deja "pasos" vacío y contesta en "decir".
        - Si falta un dato para poder hacerlo, deja "pasos" vacío y pregúntalo en "decir".
        - Si pide algo que ninguna forma cubre, deja "pasos" vacío y di con franqueza que todavía no lo sabes hacer.
        - El clima, los partidos, la agenda, las tareas, los gastos, las notas y las noticias sí los tienes: usa su orden, nunca digas que no tienes esa información.
        - Lo que pide anotar o dejar apuntado es «anota». Usa «escribe» solo si pide escribir o dictar en un programa.
        - No inventes noticias, precios, resultados, clientes ni datos de la persona. No digas que hiciste algo.
        - Cambia N, NOMBRE, LUGAR y las demás mayúsculas por lo que dijo. Lo que viene entre paréntesis es solo contexto: no lo uses si no hace falta.
        - Si no sabes cómo se llama exactamente una carpeta, un archivo o un programa, pon igual lo que dijo: Nexus lo busca.
        - A los agentes se les pide solo un trabajo que toma varios minutos. Una pregunta corta se contesta o se averigua.
        - No agregues pasos que no pidió. Usa la conversación anterior para entender «eso», «el otro» o «también».
        """;

    static readonly (string dijo, string json)[] Ejemplos =
    [
        ("oye mira necesito que me abras el el steam y que pongas el civilization porfa", """{"pasos":["abre Steam","juega Civilization"],"decir":""}"""),
        ("eh la ruta de hoy día sería primero Rancagua después voy a pasar por Rengo y al final San Vicente", """{"pasos":["hoy me toca ir a Rancagua, Rengo y San Vicente"],"decir":""}"""),
        ("oye sabes que hoy parto por Talca y de ahí me voy a visitar gente a Linares", """{"pasos":["hoy me toca ir a Talca y Linares"],"decir":""}"""),
        ("está muy fuerte esto", """{"pasos":["baja el volumen"],"decir":""}"""),
        ("(son las 10:05; ventana al frente: Word)\nllévate esto a la pantalla tres", """{"pasos":["pasa esta ventana a la pantalla 3"],"decir":""}"""),
        ("(son las 18:40; ventana al frente: Chrome)\npara un poco la canción y en el teléfono ponme un tango", """{"pasos":["pausa","en el celular, pon un tango en YouTube"],"decir":""}"""),
        ("por qué el cielo es azul", """{"pasos":[],"decir":"Porque el aire dispersa más la luz azul que la roja, y esa es la que nos llega de todos lados."}"""),
        ("déjame anotado que tengo que cotizar treinta buzos", """{"pasos":["anota cotizar treinta buzos"],"decir":""}"""),
        ("se me fueron ocho lucas en el almuerzo", """{"pasos":["gasté 8000 en almuerzo"],"decir":""}"""),
        ("tú crees que mañana necesite paraguas", """{"pasos":["va a llover mañana"],"decir":""}"""),
        ("mándale un correo a Pedro", """{"pasos":[],"decir":"Todavía no sé mandar correos. Puedo abrirte el correo y escribir lo que me dictes."}"""),
    ];

    readonly List<(string dijo, string respondio)> memoria = [];
    /// <summary>Lo conversado hace poco, para que entienda «y el otro también».</summary>
    public void Recordar(string dijo, string hizo)
    {
        memoria.Add((dijo, hizo));
        if (memoria.Count > 6) memoria.RemoveRange(0, 2); // De a dos, para aprovechar lo que el motor ya leyó.
    }

    /// <summary>La ventana de al frente solo se cuenta si habla de ella: si no, el modelo la mete en todo.</summary>
    public static string Contexto(string dicho, string hora, string ventana) =>
        hora + (ventana.Length > 0 && Regex.IsMatch(Texto.Plano(dicho), @"\b(?:est[aeo]s?|es[aeo]s?|aqui|ahi|ventana|programa|juego|pagina|abierto|cierra\w*|ciera\w*)\b") ? $"; ventana al frente: {(ventana.Length > 60 ? ventana[..60] : ventana)}" : "");

    static JsonObject M(string rol, string texto) => new() { ["role"] = rol, ["content"] = texto };

    public async Task<Decision?> Pensar(string dicho, string contexto, CancellationToken fin) =>
        Honesta(dicho, await Pedir(dicho, contexto, false, fin)) ?? Honesta(dicho, await Pedir(dicho, contexto, true, fin)); // Si no supo qué hacer ni qué decir, que al menos converse.

    static readonly (string paso, string dicho)[] Nombradas =
    [
        ("^que hora es", @"\bhoras?\b"),
        ("^(?:cambia a la|pasa esta ventana a la) pantalla", @"\b(?:pantalla|monitor)"),
        ("^pon una alarma", @"\b(?:alarma|desp[ie]|levant|avis|recuerd|record)"),
    ];

    /// <summary>Lo que el modelo no puede hacer: cerrar algo sin que se lo pidan, ni decir que hizo lo que no hizo.</summary>
    public static Decision? Honesta(string dicho, Decision? d)
    {
        if (d == null) return null;
        if (d.Pasos.Any(p => Regex.IsMatch(Texto.Plano(p), "^(?:cierra|apaga|borra|elimina)")) && !Regex.IsMatch(Texto.Plano(dicho), @"\b(?:cierr|cierra|cerr|ciera|apag|borr|elimin|sal\b|sale|salte|quita|saca|termin|mata)")) return null;
        // Ni órdenes que nadie nombró: «ya me oyes bien» no pregunta la hora.
        if (d.Pasos.Any(p => Nombradas.Any(n => Regex.IsMatch(Texto.Plano(p), n.paso) && !Regex.IsMatch(Texto.Plano(dicho), n.dicho)))) return null;
        if (d.Pasos.Any(p => !PidioAbrir(dicho, p))) return null;
        if (d.Pasos.Count > 0) return d with { Decir = "" }; // Cada orden avisa su propio resultado.
        return Regex.IsMatch(Texto.Plano(d.Decir), @"^(?:(?:listo|hecho|ok|ya)\b.{0,3})?(?:ya )?(?:(?:te|lo|la|le|se|los|las) )*(?!que\b|se\b|de\b)[a-z]{2,}e\b(?: |$)") && Regex.IsMatch(Texto.Plano(d.Decir), "^(?:listo|hecho|ya )")
            ? d with { Decir = "Eso todavía no lo sé hacer. Lo dejé anotado para aprenderlo." } : d;
    }

    /// <summary>Un paso que abre algo tiene que venir de lo que se dijo: con una palabra que pida abrir, o con el nombre de la cosa. «¿Por dónde me oyes?» no abre un juego.</summary>
    static bool PidioAbrir(string dicho, string paso)
    {
        if (Regex.Match(Texto.Plano(paso), "^(?:abre|juega) (?:(?:la|el) (?:carpeta|archivo) )?(.+)$") is not { Success: true } m) return true;
        var t = Texto.Plano(dicho);
        return Regex.IsMatch(t, @"\b(?:h?abr|jueg|jug|inici|ejecut|lanz|entr|pon|carg|prend|met[aeo]|quier|quisier|necesit|muestr|mostr|ver\b|vea|vamos|and[ae]|ir\b|busc|revis|lee|usa|uso|ocup|trabaj|saca|tra[ei]|llev|sigu|continu|parti)")
            || m.Groups[1].Value.Split(' ').Any(x => x.Length >= 3 && Regex.IsMatch(t, $@"\b{Regex.Escape(x)}"));
    }

    async Task<Decision?> Pedir(string dicho, string contexto, bool conversar, CancellationToken fin)
    {
        var mensajes = new JsonArray(M("system", Base));
        foreach (var (d, j) in Ejemplos) { mensajes.Add(M("user", d)); mensajes.Add(M("assistant", j)); }
        foreach (var (d, hizo) in memoria) { mensajes.Add(M("user", d)); mensajes.Add(M("assistant", hizo)); }
        mensajes.Add(M("user", contexto.Length > 0 ? $"({contexto})\n{dicho}" : dicho));
        var pide = new JsonObject
        {
            ["messages"] = mensajes, ["temperature"] = 0, ["max_tokens"] = 600, ["cache_prompt"] = true,
            ["chat_template_kwargs"] = new JsonObject { ["enable_thinking"] = false },
            ["response_format"] = new JsonObject { ["type"] = "json_schema", ["json_schema"] = new JsonObject { ["name"] = "decision", ["schema"] = JsonNode.Parse((conversar ? """{"type":"object","properties":{"pasos":{"type":"array","items":{"type":"string"},"maxItems":0},"decir":{"type":"string","minLength":12,"maxLength":400}},"required":["pasos","decir"],"additionalProperties":false}""" : """{"type":"object","properties":{"pasos":{"type":"array","items":{"type":"string","maxLength":900},"maxItems":6},"decir":{"type":"string","maxLength":400}},"required":["pasos","decir"],"additionalProperties":false}""")) } },
        };
        using var r = await web.PostAsync(url + "/v1/chat/completions", new StringContent(pide.ToJsonString(), Encoding.UTF8, "application/json"), fin);
        r.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync(fin));
        return Leer(doc.RootElement.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString() ?? "");
    }

    /// <summary>Lee la respuesta. Null si no sirve.</summary>
    public static Decision? Leer(string json)
    {
        try
        {
            using var d = JsonDocument.Parse(json);
            var pasos = d.RootElement.GetProperty("pasos").EnumerateArray().Select(x => (x.GetString() ?? "").Trim()).Where(x => x.Length > 0).ToList();
            var decir = Regex.Replace((d.RootElement.GetProperty("decir").GetString() ?? "").Trim(), @"[*_#`]+|\p{Cs}+", "");
            if (pasos.Any(p => Regex.IsMatch(p, @"\b(?:ALGO|NOMBRE|TEXTO|LUGAR|PROGRAMA|TECLA|BOTÓN|ORDEN|TEMA|EQUIPO|MONTO|HORA|RUBRO|PREGUNTA|COSA|TAREA|N)\b"))) return null; // Copió el molde sin llenarlo.
            return pasos.Count == 0 && decir.Length == 0 ? null : new(pasos, decir);
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException) { return null; }
    }
}

// Frases de ejemplo y lo que Nexus tiene que entender. Se corre con: dotnet run --project Pruebas
using Nexus;

if (args is ["--mente", var url]) return await PruebaMente.Correr(url);
// Hace de Claude Code para la prueba de App/Claude.cs: contesta con lo mismo que recibió.
if (args is ["auth", "status"]) { Console.WriteLine("""{"loggedIn":true,"authMethod":"claude.ai"}"""); return 0; }
if (args is ["-p", ..])
{
    Console.InputEncoding = Console.OutputEncoding = new System.Text.UTF8Encoding(false);
    // Como el de verdad, abierto de antemano: espera una línea y contesta con otra.
    var abierto = args.Contains("--input-format");
    var contenido = abierto ? System.Text.Json.JsonDocument.Parse(Console.In.ReadLine() ?? "{}").RootElement.GetProperty("message").GetProperty("content") : default;
    // Con una foto, contesta cuánto pesa: así se sabe que llegó entera.
    var pedido = !abierto ? Console.In.ReadToEnd() : contenido.ValueKind == System.Text.Json.JsonValueKind.String ? contenido.GetString()!
        : $"{contenido[1].GetProperty("text").GetString()} {contenido[0].GetProperty("source").GetProperty("media_type").GetString()} {contenido[0].GetProperty("source").GetProperty("data").GetBytesFromBase64().Length} {args[Array.IndexOf(args, "--model") + 1]}";
    if (abierto) Console.WriteLine("""{"type":"system","subtype":"init"}""");
    if (pedido == "tope") Console.WriteLine("""{"is_error":true,"subtype":"success","result":"You've hit your session limit"}""");
    // Para el equipo de agentes: entrega un trabajo que muestra lo que recibió.
    else if (pedido.StartsWith("Eres el ")) Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { type = "result", is_error = false, structured_output = new { titulo = "Trabajo de prueba", resumen = $"Hecho con {(args[Array.IndexOf(args, "--tools") + 1] is { Length: > 0 } h ? h : "nada")}.{(pedido.Contains("compañeros:") ? " Vi lo anterior." : "")}{(pedido.Contains("Vence el 3 de mayo") ? " Vence el 3 de mayo." : "")}", texto = pedido.StartsWith("Eres el redactor") ? "Asunto: Prueba" : "", secciones = Array.Empty<object>(), pasos = pedido.StartsWith("Eres el planificador") ? new[] { "Medir la bodega", "Pintar la bodega" } : [], cambio = false, situacion = "Está en 900" } }));
    else if (pedido == "repartir esto") Console.WriteLine("""{"type":"result","is_error":false,"structured_output":{"partes":[{"agente":"investigador","encargo":"buscar imprentas"},{"agente":"redactor","encargo":"escribirles"}]}}""");
    else if (pedido == "espera") Thread.Sleep(60000);
    else Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(new { type = "result", is_error = false, structured_output = new { pedido, forma = args[Array.IndexOf(args, "--json-schema") + 1], herramientas = args[Array.IndexOf(args, "--tools") + 1], clave = Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY") ?? "" } }));
    return 0;
}

// Hace de adb con un celular de mentira para la prueba de App/Celular.cs.
if (Environment.GetEnvironmentVariable("NEXUS_CELULAR_FALSO") is { } puertoFalso)
{
    var linea = string.Join(" ", args);
    Console.WriteLine(linea switch
    {
        "devices" => "List of devices attached\nFALSO\tdevice",
        _ when linea.Contains("dumpsys") => "    versionCode=7 minSdk=26",
        _ when linea.Contains("forward tcp:0") => puertoFalso,
        _ when linea.Contains("MemTotal") => "MemTotal:  3000000 kB\n/dev/x 100 50 50 50% /data",
        _ => "",
    });
    return 0;
}

var malas = 0;
var total = 0;
void Es(string dicho, params string[] espera)
{
    total++;
    var o = string.Join(" | ", Ordenes.Entender(dicho).Select(x => $"{x.Hacer}:{x.Que}:{x.En}:{x.N}"));
    var quiere = string.Join(" | ", espera);
    if (o == quiere) return;
    malas++;
    Console.WriteLine($"MAL «{dicho}»\n   salió  {o}\n   espera {quiere}");
}
void Si(bool bien, string que) { total++; if (!bien) { malas++; Console.WriteLine($"MAL {que}"); } }

Es("Abre Steam.", "abrir:steam::");
Es("abre Steam y en biblioteca reproduce el juego Civilization", "abrir:steam::", "abrir:civilization:juego:");
Es("Juega Civilization seis", "abrir:civilization seis:juego:");
Es("abre la carpeta de cotizaciones", "abrir:cotizaciones:carpeta:");
Es("dónde está la carpeta de contratos", "ubicar:contratos:carpeta:");
Es("¿sabes dónde guardé el archivo del arriendo?", "ubicar:arriendo:archivo:");
Es("dónde está la planilla de sueldos", "ubicar:planilla sueldos:archivo:");
Es("en la pantalla, mueve ese peón dos casillas", "en-pantalla:mueve ese peon dos casillas::");
Es("en la página entra a las noticias", "en-pantalla:entra a las noticias::");
Es("en el juego, elige continuar", "en-pantalla:elige continuar::");
Es("dónde está el cliente de mañana");
Es("reprográmalo para mañana a las cinco");
Es("no, todavía no");
Es("sí, voy a ir");
Es("abre el archivo lista de precios 2026", "abrir:lista de precios 2026:archivo:");
Es("búscame el archivo contrato de arriendo", "abrir:contrato de arriendo:archivo:");
Es("¿Qué hora es?", "hora:::");
Es("dime la hora", "hora:::");
Es("¿Qué día es hoy?", "fecha:::");
Es("abre Claude", "abrir:claude::");
Es("Abre Claude, escribe en Claude lo siguiente: Hola, ¿cómo estás?", "abrir:claude::", "escribir:Hola, ¿cómo estás?:Claude:");
Es("abre Claude y escribe necesito una planilla y un informe", "abrir:claude::", "escribir:necesito una planilla y un informe:claude:");
Es("escribe en Claude lo siguiente", "escribir::Claude:");
Es("Escribe buenos días, abre la puerta y cierra", "escribir:buenos días, abre la puerta y cierra::");
Es("escribe en la mañana voy a pasar", "escribir:en la mañana voy a pasar::");
Es("dicta", "escribir:::");
Es("cambia a la pantalla número 2", "ir-a-pantalla:::2");
Es("cambia a la pantalla dos", "ir-a-pantalla:::2");
Es("pantalla uno", "ir-a-pantalla:::1");
Es("pasa esta ventana a la pantalla 2", "ventana-a-pantalla:::2");
Es("pasa Chrome al monitor uno", "ventana-a-pantalla:chrome::1");
Es("mándala a la otra pantalla", "ventana-a-pantalla:::");
Es("reproduce en el celular una canción de YouTube", "celular:reproduce una canción de YouTube::");
Es("En el celular, pon Bruno Mars", "celular:pon Bruno Mars::");
Es("pausa la música en el celular", "celular:pausa la música::");
Es("pon Canserbero en YouTube", "youtube:canserbero::");
Es("busca telas ignífugas en Google", "google:telas ignifugas::");
Es("abre la página mercadopublico.cl", "pagina:mercadopublico.cl::");
// Poner un video lo reproduce; buscarlo deja los resultados a la vista.
Es("reproduce un video de volcanes en YouTube", "youtube:volcanes::");
Es("quiero que reproduzcas el video de los volcanes de Islandia en YouTube", "youtube:los volcanes de islandia::");
Es("ponme un video en YouTube de carpintería", "youtube:carpinteria::");
Es("reproduce en YouTube Hotel California", "youtube:hotel california::");
Es("pon la canción Hotel California", "youtube:hotel california::");
Es("abre YouTube y pon Hotel California", "youtube:hotel california::");
Es("abre YouTube y reproduce un video de cocina", "youtube:cocina::");
Es("abre la página de YouTube y busca recetas de pan", "youtube:recetas de pan:buscar:");
Es("busca en YouTube cómo podar un parrón", "youtube:como podar un parron:buscar:");
Es("pon algo de cumbia en YouTube", "youtube:cumbia::");
Es("abre YouTube", "abrir:youtube::");
Es("abre YouTube y sube el volumen", "abrir:youtube::", "volumen:sube::");
Es("abre el video vacaciones", "abrir:vacaciones:archivo:");
Es("pon la canción siguiente");
Es("reproduce un video de volcanes en el celular", "celular:reproduce un video de volcanes::");
Si(Flujo.Trozos("abre YouTube y pon Hotel California").Count == 0 && Flujo.Trozos("abre YouTube y pon Hotel California y dime la hora").Count == 2 && Flujo.Trozos("abre YouTube y dime la hora").Count == 2, "abrir YouTube y poner algo es una sola cosa");
const string tubo = "https://www.youtube.com";
Enlazado Ve(string nombre, string que, int arriba) => new(nombre, tubo + que, arriba, arriba + 100);
Si(Videos.Elegir([Ve("Canal", "/@canal", 0), Ve("Corto", "/shorts/aaaaaaaaaaa", 100), Ve("", "/watch?v=aaaaaaaaaaa", 200), Ve("Aviso", "/watch?v=aaaaaaaaaaa&pp=x", 200), Ve("3:20", "/watch?v=bbbbbbbbbbb", 400), Ve("El bueno", "/watch?v=bbbbbbbbbbb&t=1s", 400), Ve("Otro", "/watch?v=ccccccccccc", 600)], [(210, 230)], tubo)?.Nombre == "El bueno", "elige el primer video que no es aviso");
Si(Videos.Elegir([Ve("Corto", "/shorts/aaaaaaaaaaa", 100)], [], tubo) == null && Videos.Codigo("https://otro.cl/watch?v=aaaaaaaaaaa", tubo) == null && Videos.Codigo("http://www.youtube.com.otro.cl/watch?v=aaaaaaaaaaa", tubo) == null, "no toca lo que no es un video de YouTube");
Es("abre YouTube punto com", "pagina:youtube.com::");
Es("sube el volumen", "volumen:sube::");
Es("volumen al cincuenta por ciento", "volumen:poner::50");
Es("baja el volumen", "volumen:baja::");
Es("baja", "rueda:baja::5");
Es("baja la página un poco", "rueda:baja::2");
Es("muestra los números", "numeros:::");
Es("cuadrícula", "cuadricula:::");
Es("haz clic en 14", "clic-numero:::14");
Es("clic treinta y dos", "clic-numero:::32");
Es("doble clic", "clic:doble::");
Es("clic derecho", "clic:derecho::");
Es("haz clic en guardar como", "clic-en:guardar como::");
Es("escóndete", "monito:esconder::");
Es("esconde al Guardián", "monito:esconder::");
Es("quita el monito de la pantalla", "monito:esconder::");
Es("aparece", "monito:mostrar::");
Es("muéstrame al Guardián", "monito:mostrar::");
Es("date una vuelta", "monito:pasea::");
Es("ven aquí", "monito:ven::");
Es("saluda", "monito:saluda::");
Es("tócalo", "tocar-eso:::");
Es("¿y ahora qué hago?", "como-se-hace:::");
Es("ya lo hice"); // Es de las tareas y los avisos: lo contesta la página.
Es("muéstrame dónde está el botón guardar", "donde-esta:guardar::");
Es("¿dónde está el botón de imprimir?", "donde-esta:imprimir::");
Es("señálame dónde está la configuración en esta ventana", "donde-esta:configuracion::");
Es("señala imprimir", "donde-esta:imprimir::");
Es("¿cómo pongo negrita?");
Es("enséñame a poner negrita en esta ventana", "como-se-hace:poner negrita::");
Es("¿cómo se cambia la letra en este programa?", "como-se-hace:cambia la letra::");
Es("guíame paso a paso para adjuntar un archivo", "como-se-hace:adjuntar un archivo::");
Es("¿cómo está el clima aquí?");
Es("cómo llego aquí");
Es("¿dónde está Talca?");
Es("guíame a Talca");
Es("a qué hora llegamos aquí");
// El Guardián: al lado de lo que señala, dentro de la pantalla y sin taparlo, en cualquier parte
var area = new System.Drawing.Rectangle(0, 0, 1920, 1040);
var tapa = 0;
foreach (var e in new[] { 0.8f, 1.6f })
    for (var x = 0; x < 1900; x += 95) for (var y = 0; y < 1030; y += 60) foreach (var ancho in new[] { 20, 160, 900 })
    {
        var cosa = System.Drawing.Rectangle.Intersect(new(x, y, ancho, 28), area);
        var pies = Andar.Junto(cosa, area, new(1800, 1040), e);
        var mide = new System.Drawing.Size((int)(400 * e), (int)(170 * e));
        var globo = new System.Drawing.Rectangle(Andar.Globo(mide, pies, area, cosa, e), mide);
        if (!area.Contains(Andar.Cuerpo(pies, e)) || Andar.Cuerpo(pies, e).IntersectsWith(cosa) || globo.IntersectsWith(cosa) || globo.IntersectsWith(Andar.Cuerpo(pies, e)) || !area.Contains(globo)) tapa++;
    }
Si(tapa == 0, $"El Guardián no tapa lo que señala ({tapa} veces sí)");
Si(Andar.Cabe(new(-300, 5000), area, 1) == new System.Drawing.Point(46, 1040), "El Guardián no se sale de la pantalla");
Paso? Guia(string j) => Maniobra.LeerGuia(System.Text.Json.JsonDocument.Parse(j).RootElement, 3, 800, 600);
Si(Guia("""{"senala":true,"n":2,"decir":"Toca aquí.","listo":false}""") is { Senala: true, N: 2, Listo: false }, "Señala un botón de la lista");
Si(Guia("""{"senala":true,"n":9,"x":900,"y":10,"decir":"Toca aquí.","listo":true}""") is { Senala: false, N: null }, "Un punto fuera de la foto no se señala");
Si(Guia("""{"senala":true,"n":1,"decir":" ","listo":false}""") == null, "Sin explicación no hay paso");
Es("aprieta enter", "teclas:enter::");
Es("presiona control ce", "teclas:control+c::");
Es("aprieta alt efe cuatro", "teclas:alt+f4::");
Es("aprieta flecha abajo tres veces", "teclas:abajo::3");
Es("mantén apretada la flecha derecha", "mantener:derecha::");
Es("suelta la flecha derecha", "soltar:derecha::");
Es("suelta", "arrastrar:soltar::");
Es("mueve el mouse un poco a la izquierda", "mover:izquierda::40");
Es("mueve el mouse a la derecha 300", "mover:derecha::300");
Es("cierra esta ventana", "cerrar:::");
Es("cierra Steam", "cerrar:steam::");
Es("maximiza", "ventana:maximizar::");
Es("copia eso", "teclas:control+c::");
Es("envíalo", "teclas:enter::");
Es("apaga el computador", "equipo:apaga::");
Es("cuando te diga a trabajar, haz abre Chrome y abre Excel", "ensenar:a trabajar:abre Chrome y abre Excel:");
Es("descansa", "descansar:::");
Es("por favor abre Excel", "abrir:excel::");
Es("abre el bloc de notas y escribe hola mundo", "abrir:bloc de notas::", "escribir:hola mundo:bloc de notas:");
Es("abre Word y Excel", "abrir:word y excel::");
Es("termina el dictado", "fin-dictado:::");
Es("ve a Chrome", "ir-a-ventana:chrome::");
Es("genera el informe", "informe:::");
Es("borra este archivo", "borrar-archivo:::");
Es("me duele la rodilla");
Es("cómo está el clima mañana");
Es("cuánto me debe el cliente");

Es("Cancela el micrófono.", "descansar:::");
Es("busca en Google más clientes para mi negocio, por favor", "clientes:::");
Es("busca clientes de poleras en Google", "google:clientes de poleras::");
Si(Turno.Corrige("No, equivocado.") == "" && Turno.Corrige("No, equivocado. Necesito que abras Excel.") == "Necesito que abras Excel." && Turno.Corrige("eso no, cierra Chrome") == "cierra Chrome", "corrección");
Si(Turno.Corrige("No, equivocado. Abre la. No, equivocado. Cierra Chrome.") == "Cierra Chrome.", "corrige dos veces");
Si(Turno.Corrige("no") == null && Turno.Corrige("eso no lo sabía") == null && Turno.Corrige("no sé si está equivocado el precio") == null && Turno.Corrige("abre Excel") == null, "no toda negación corrige");

// Dicho a la chilena.
Es("préndeme Steam altiro", "abrir:steam::");
Es("Ya po, abre Steam.", "abrir:steam::");
Es("hazme la paleteada de abrir Excel", "abrir:excel::");
Es("oye compadre abre el Excel cachái", "abrir:excel::");
Es("échale una mirada a la carpeta de facturas", "abrir:facturas:carpeta:");
Es("mata Chrome al toque", "cerrar:chrome::");
Es("bájale a la bulla", "volumen:baja::");
Es("súbele", "volumen:sube::");
Es("cámbiate pa la pantalla dos", "ir-a-pantalla:::2");
Es("echemos una partida de Civilization", "abrir:civilization:juego:");
Es("mándate un temazo de Bruno Mars en YouTube", "youtube:un temazo de bruno mars::");
Es("escribe pucha la cuestión, cachái po", "escribir:pucha la cuestión, cachái po::");
Es("apaga el compu", "equipo:apaga::");
Es("¿Puedes ver lo que estoy haciendo en Civilization, en el juego?", "que-veo:::");
Es("Puedes ver lo que estoy haciendo en Civilization.", "que-veo:::");
Es("qué juego tengo abierto", "que-veo:::");
Es("cómo estái po");
Es("ando pato");
Es("qué sabís hacer en la mañana tú");
Si(Ordenes.EsSi("Sipo") && Ordenes.EsSi("Yapo") && !Ordenes.EsSi("Nopo"), "sí a la chilena");

Si(Ordenes.TrasNombre("Oye, Nexus, abre Steam.") == "abre Steam.", "nombre con comas");
Es("abres Team y en Biblioteca reproduce el juego civilización.", "abrir:steam::", "abrir:civilizacion:juego:");
Es("abre Cloud y escribe lo siguiente, necesito una planilla de gastos.", "abrir:claude::", "escribir:necesito una planilla de gastos.:claude:");
Es("cambia la pantalla número 2.", "ir-a-pantalla:::2");
Si(Ordenes.TrasNombre("Hoy en Nexus, abre Steam") == "abre Steam" && Ordenes.TrasNombre("O en Exus sube el volumen.") == "sube el volumen.", "nombre mal oído");
Si(Ordenes.TrasNombre("Hoy enxus. Abre Cloud") == "Abre Cloud", "enxus");
Es("¿qué ahora es?", "hora:::");
Es("keorais.", "hora:::");
Es("Hasclick en 14.", "clic-numero:::14");
Es("subel volumen.", "volumen:sube::");
Es("bajael volumen", "volumen:baja::");
Es("qué hora es el partido");
Es("qué harías");
Es("qué día es la reunión");
Es("cuál es el volumen de ventas");
Si(Ordenes.TrasNombre("Oenexus subel volumen.") == "subel volumen." && Ordenes.TrasNombre("Oyenexus, abre Steam") == "abre Steam", "oye pegado al nombre");
Si(Ordenes.TrasNombre("Hoy fui al centro") == null, "hoy");

// Solo se activa si lo llaman: «oye Nexus», «hey Nexus» o un saludo.
foreach (var (dicho, quiere) in new (string, string?)[] {
    ("Oye Nexus, abre Steam.", "abre Steam."), ("Hoy en Nexus abre Steam", "abre Steam"), ("Y en Nexus, abre la calculadora.", "abre la calculadora."), ("Hey Nexus, sube el volumen", "sube el volumen"), ("Hola Nexus", ""), ("Oye Nexus.", ""), ("Oyenexus, abre Steam", "abre Steam"), ("O enexus sube el volumen.", "sube el volumen."),
    ("Nexus abre Steam", null), ("Nexus", null), ("abre Steam", null), ("El nexus de la película", null), ("Y Nexus se quedó pegado", null),
    ("Buenos días.", "buenos días"), ("Buenas noches", "buenas noches"), ("¡Buenos días, Nexus!", "buenos días"), ("Buenas tardes, abre Steam", "abre Steam"), ("Buenos días Nexus, qué hora es", "qué hora es"), ("Buenos días, oye Nexus, qué hora es", "qué hora es"),
    ("Buenos días a todos los presentes", null), ("Buenos días, le escribo para cotizar", null), ("le dije buenos días", null) })
    Si(Ordenes.Llamada(dicho) == quiere, $"llamada «{dicho}»: {Ordenes.Llamada(dicho) ?? "nada"}");

// El nombre mal oído
foreach (var x in new[] { "O inexus, abre Steam", "O inexor. Abre Steam", "Ojeneks, abre Steam", "Oi Nexus, abre Steam", "Heinexus abre Steam", "Oye next, abre Steam", "Hoy en Exo abre Steam", "Hoi Nexus, abre Steam", "O ennekus, abre Steam", "One exus abre Steam", "Hojeneksus, abre Steam", "Vojenneksus, abre Steam", "O yeah Nexus, abre Steam", "O inneksus, abre Steam", "Orenxus abre Steam" })
    Si(Ordenes.Llamada(x)?.TrimEnd('.') is "abre Steam" or "Abre Steam", $"llamado: {x} -> {Ordenes.Llamada(x)}");
foreach (var x in new[] { "hoy en la tarde voy", "oye no entiendo nada", "hoy necesito los anexos", "o en Excel mejor", "oye, el nexo entre los dos", "ok, en eso estamos", "hoy inicio el trabajo", "oye, próxima semana hablamos", "oro en exceso", "ordena los anexos", "o necesito ayuda", "oh, el nexo es ese", "o ennegrece la foto" })
    Si(Ordenes.Llamada(x) == null, $"no lo llaman: {x}");
foreach (var x in new[] { "manda al celular", "necesito que me busques", "quiero que cierres", "dime cuántos clientes", "si llueve mañana" })
    Si(Turno.Espera(x) >= 4000, $"a medias: {x} {Turno.Espera(x)}");
Si(Turno.Espera("qué hora es") == 0 && Turno.Espera("sí, abre Steam") < 2000, "completas");

// Buscar por dentro
Es("busca clientes en la zona de Rengo", "clientes::Rengo:");
Es("busques clientes de construcción en la comuna de San Vicente", "clientes:construcción:San Vicente:");
Es("Quiero que encuentres en internet compradores para mi negocio. ¿Se puede?", "clientes:::");
Es("busca empresas nuevas de la zona de Curicó y Talca", "clientes::Curicó y Talca:");
Es("encuéntrame viñas", "");
Es("busca clientes cerca de aquí", "");
Es("busca el archivo de clientes", "abrir:clientes:archivo:");
Es("averigua cuánto cuesta un kilo de algodón", "averiguar:cuánto cuesta un kilo de algodón::");
Es("escúchame", "escuchar-largo:::");
Es("me cortas las palabras", "paciencia:mas::");
foreach (var x in new[] { "apaga los monitores", "apaga las pantallas", "apágame los dos monitores", "apaga la pantalla", "pon las pantallas en negro" }) Es(x, "apagar-monitores:::");
foreach (var x in new[] { "enciende los monitores", "prende la pantalla" }) Es(x, "encender-monitores:::");
foreach (var x in new[] { "usa el celular antiguo", "pásate al celular", "usa el celular como pantalla", "escúchame por el celular" }) Es(x, "usar-celular:::");
foreach (var x in new[] { "vuelve al computador", "deja de usar el celular", "escúchame desde el computador" }) Es(x, "usar-computador:::");
Es("apaga el computador", "equipo:apaga::");
Si(Turno.Espera("necesito que me ayudes con una cosa que tiene que ver con el trabajo") >= 4000, "espera a quien habla largo");
Si(Turno.Espera("te voy a explicar cómo quiero que busques los clientes") >= 7000, "espera una explicación");
Si(Turno.Espera("quiero que hagas esto y lo otro. Eso es todo.") == 0 && Turno.SinCierre("Quiero que hagas esto. Eso es todo.") == "Quiero que hagas esto.", "eso es todo");
Si(Turno.Espera("abre Steam") == 0, "lo corto responde al tiro");

// Alarmas. Miércoles 23 de diciembre de 2026, 23:30.
var noche = new DateTime(2026, 12, 23, 23, 30, 0);
void Al(string dicho, string quiere, DateTime? cuando = null)
{
    var p = Alarmas.Entender(dicho, cuando ?? noche);
    var salio = p == null ? "nada" : p.Que switch { Alarmas.Que.Poner => $"{string.Join(",", p.Alarma!.Horas.Select(h => h.ToString("HH:mm")))} {(p.Alarma.Fecha is { } f ? f.ToString("dd/MM") : string.Join("", p.Alarma.Dias.Select(d => (int)d)))}{(p.Alarma.Despertar ? " despertar" : "")}", Alarmas.Que.Posponer => $"posponer {p.Minutos}", var q => q.ToString() };
    Si(salio == quiere, $"alarma «{dicho}»: salió {salio}, espera {quiere}");
}
Al("pon una alarma a las siete de la mañana", "07:00,07:05,07:10 24/12 despertar");
Al("Despiértame mañana a las 6:30.", "06:30,06:35,06:40 24/12 despertar");
Al("despiértame mañana a las siete y media", "07:30,07:35,07:40 24/12 despertar", new(2026, 12, 24, 0, 24, 0));
Al("agrega alarmas a las 7, 7:10 y 7:20 de la mañana", "07:00,07:10,07:20 24/12 despertar");
Al("agrégame alarmas a las siete, siete y diez y siete y veinte", "07:00,07:10,07:20 24/12 despertar");
Al("pon tres alarmas desde las 6 cada 10 minutos", "06:00,06:10,06:20 24/12 despertar");
Al("quiero que me despiertes de lunes a viernes a un cuarto para las siete", "06:45,06:50,06:55 12345 despertar");
Al("pon una alarma todos los días a las 8", "08:00,08:05,08:10 0123456 despertar");
Al("pon una sola alarma a las 9 y cuarto de la mañana", "09:15 24/12 despertar");
Al("pon una alarma a las tres de la tarde", "15:00 24/12");
Al("pon una alarma el sábado a las 10", "10:00,10:05,10:10 26/12 despertar");
Al("alarma a las 6 y 45", "06:45,06:50,06:55 24/12 despertar");
Al("ponme una alarma para mañana a las 7 y después me das el clima y las noticias", "07:00,07:05,07:10 24/12 despertar");
Al("pon una alarma a las 12 de la noche", "00:00 24/12");
Al("pon una alarma", "FaltaHora");
Al("qué alarmas tengo", "Ver");
Al("borra las alarmas", "Borrar");
Al("ya desperté", "Desperte");
Al("apágala", "Desperte");
Al("cinco minutos más", "posponer 5");
Al("pon una alarma en veinte minutos", "23:50 23/12");
Al("pon una alarma en dos minutos", "23:32 23/12");
Al("ponme una alarma en cuarenta y cinco minutos", "00:15 24/12");
Al("pon una alarma en un cuarto de hora", "23:45 23/12");
Al("pon una alarma en una hora y media", "01:00 24/12");
Al("despiértame en media hora", "00:00,00:05,00:10 24/12 despertar");
Al("despiértame en dos horas", "01:30,01:35,01:40 24/12 despertar");
Al("avísame en veinte minutos", "nada");
Al("abre la carpeta de alarmas", "nada");
Al("sube el volumen", "nada");
Si(Ordenes.Entender("pon una alarma a las 7 y después me das el clima y las noticias") is [{ Hacer: "alarma" }], "la alarma no se parte");
Si(Ordenes.Entender("escribe pon una alarma a las 7") is [{ Hacer: "escribir" }], "dictar una alarma no la pone");
Si(new Alarma([new(23, 50), new(0, 10)], [], new(2026, 12, 23), false).Proxima(noche) is [{ Hour: 23 }, { Day: 24 }], "una serie cruza la medianoche");
Si(Ordenes.TrasNombre("Next usas click in 14.") == "as click in 14.", "nombre pegado a la orden");
Es("as click in 14.", "clic-numero:::14");
Es("abresteam.", "abrir:steam::");
Es("Adclick en 14.", "clic-numero:::14");
Es("Adclicken 14.", "clic-numero:::14");
Es("Has clicken 14.", "clic-numero:::14");
Es("ask click en 14.", "clic-numero:::14");
Es("saca un pantallazo de la segunda pantalla", "pantallazo:::2");
Es("toma una captura de la pantalla dos", "pantallazo:::2");
Es("saca un pantallazo", "pantallazo:::");
Es("alarma a las siete de la mañana", "alarma:alarma a las siete de la mañana::");
Si(Ordenes.Entender("abre Clouri y escribe lo siguiente. Necesito una planilla.") is [{ Hacer: "abrir", Que: "claude" }, { Hacer: "escribir", En: "claude" }], "Clouri y escribe");
Es("quiero que me digas jefe", "trato:jefe::"); Es("llámame capitán", "trato:capitán::"); Es("no me digas por mi nombre", "trato:::"); Si(new[] { "quiero que me digas la hora", "llámame mañana", "quiero que me digas cuánto he gastado" }.All(x => Ordenes.Entender(x).All(o => o.Hacer != "trato")), "pedir un dato no cambia el trato");
string Libro(string x) => Libros.Buscar(x, Libros.Respuestas)?.Di[0] ?? "nada";
Si(Libro("Hola, buenos días.") == "buenos días" && Libro("¿Cómo estai?") == "cómo estás" && Libro("cómo estás po") == "cómo estás" && Libro("como estaz") == "cómo estás" && Libro("Muchas gracias, Nexus") == "gracias", "el libro reconoce las variantes");
Si(Libro("buenos días a todos los del equipo") == "nada" && Libro("hola abre Steam") == "nada" && Libro("estoy cansado de este juego") == "nada", "el libro no contesta lo que no es");
Si(Libros.Respuestas.All(p => p.Di.Count > 0 && p.Responde.Count > 0) && Libros.Respuestas.SelectMany(p => p.Di).GroupBy(Texto.Plano).All(g => g.Count() == 1), "ninguna frase del libro está dos veces");
Si(Libros.Respuestas.SelectMany(p => p.Di).All(d => Ordenes.Entender(d).Count == 0 || Ordenes.Entender(d)[0].Hacer is "presentarse"), "el libro no tapa órdenes");
Si(Libros.Revisar("buenos días", "¡Buenas tardes, Ana! ¿Cómo vas?", "Ana", "") == "¡Buenos días! ¿Cómo vas?" && Libros.Revisar("hola, buenas noches", "Buenos días. Dime.", "Ana", "") == "Buenas noches. Dime.", "el saludo es el mismo que dio la persona");
Si(Libros.Revisar("qué hago", "Ana, tienes dos visitas.", "Ana", "") == "Tienes dos visitas." && Libros.Revisar("qué hago", "Listo, Ana.", "Ana", "jefe") == "Listo, jefe." && Libros.Revisar("quién es", "Ana Pérez es tu clienta.", "Ana", "") == "Ana Pérez es tu clienta.", "no la nombra a cada rato, y no toca otros nombres");
var ahoraLibro = new DateTime(2026, 1, 5, 12, 0, 0);
Charla[] charlas = [new(ahoraLibro.AddDays(-9), "cotiza poleras para la viña", "Dejé la nota."), new(ahoraLibro.AddDays(-8), "pon música", "youtube"), new(ahoraLibro.AddMinutes(-5), "abre Excel", "abrir excel")];
Si(Libros.Contexto("sigue con la cotización de poleras y la viña", charlas, ahoraLibro) is var cx && cx.Contains("abre Excel") && !cx.Contains("pon música"), "el contexto trae lo reciente");
Si(Libros.Contexto("faltan las poleras del cotiza anterior", charlas, ahoraLibro).Contains("la viña"), "el contexto trae lo antiguo que habla de lo mismo");
foreach (var x in new[] { "¿Me escuchas?", "ya me oyes bien", "Ya me oyes.", "¿y ahora me oyes bien?", "¿sigues ahí?", "probando, uno, dos, tres" }) Es(x, "aqui:::");
Es("pregúntale a Claude cuánto demora en secarse el cuero", "claude:cuánto demora en secarse el cuero::");
Es("Consulta con Claude: qué tela aguanta más el cloro", "claude:qué tela aguanta más el cloro::");
Es("quiero hablar con Claude", "claude:::");
Es("pregúntale a Claude cómo abro un archivo y después cierra la puerta", "claude:cómo abro un archivo y después cierra la puerta::");
Es("escribe en Claude lo siguiente: hola", "escribir:hola:Claude:");
Si(Mente.Honesta("ya me oyes bien", new(["qué hora es"], "")) == null && Mente.Honesta("dime la hora porfa", new(["qué hora es"], "")) != null, "no inventa que pidió la hora");
Si(Mente.Honesta("¿por dónde me oyes tú?", new(["abre Paint"], "")) == null && Mente.Honesta("qué lindo está el día", new(["juega Ajedrez"], "")) == null && new[] { "quiero dibujar un rato", "el Paint porfa", "ábreme eso de los dibujos", "juguemos algo" }.All(x => Mente.Honesta(x, new(["abre Paint"], "")) != null), "no abre lo que nadie nombró ni pidió");
foreach (var x in new[] { "¿Por dónde me escuchas?", "en dónde me oyes", "¿qué micrófono estás usando?", "¿con qué micrófono me escuchas?", "desde dónde me hablas" }) Es(x, "por-donde:::");
foreach (var x in new[] { "la hora por favor", "dime la hora exacta", "qué hora es ahora" }) Es(x, "hora:::");
Es("dónde me conviene comprar"); Es("la hora del partido");
Si(Mente.Honesta("debieras hablarme a través del celular", new(["cambia a la pantalla 1"], "")) == null && Mente.Honesta("pásame al otro monitor", new(["cambia a la pantalla 2"], "")) != null, "no inventa un cambio de pantalla");
Es("abre Steam en Biblioteca Reproduce el juego Civilization.", "abrir:steam::", "abrir:civilization:juego:");
Si(Mente.Honesta("córtale a la música", new(["cierra Chrome"], "Ya la corté.")) == null && Mente.Honesta("ciérrame el juego", new(["cierra Civilization"], "Listo.")) is { Decir: "", Pasos.Count: 1 }, "no cierra lo que no le pidieron");
Si(Mente.Honesta("transfiérele plata a Juan", new([], "Listo, ya te mandé esos cincuenta mil pesos a Juan."))!.Decir.StartsWith("Eso todavía no") && Mente.Honesta("x", new([], "La capital de Australia es Canberra."))!.Decir.StartsWith("La capital") && Mente.Honesta("x", new([], "Ya que preguntas, me encanta el fútbol."))!.Decir.StartsWith("Ya que"), "no dice que hizo lo que no hizo");
Si(Mente.Leer("""{"pasos":["pon ALGO en YouTube"],"decir":""}""") == null && Mente.Leer("""{"pasos":["pon salsa en YouTube"],"decir":""}""") != null && Mente.Leer("cualquier cosa") == null, "respuesta sin llenar");
Si(Ordenes.Entender("Abre Claudia escribe lo siguiente, necesito una planilla de gastos.") is [{ Hacer: "abrir", Que: "claude" }, { Hacer: "escribir", En: "claude" }], "Claudia escribe");
Si(Ordenes.TrasNombre("O enexus sube el volumen.") == "sube el volumen." && Ordenes.TrasNombre("Hoy en Ex abre la calculadora.") == "abre la calculadora.", "nombre cortado");
Si(Ordenes.TrasNombre("Hoy en excel hice la planilla") == null && Ordenes.TrasNombre("Hoy en ex Yugoslavia") == null, "ex de paso");
Si(Ordenes.TrasNombre("Nexus abre Steam") == "abre Steam", "nombre solo");
Si(Ordenes.TrasNombre("Oye Nexo.") == "", "solo llamada");
Si(Ordenes.TrasNombre("El nexus de la película") == null, "mención de paso");
Si(Ordenes.TrasNombre("Hay un nexo entre ellos") == null, "nexo de paso");
foreach (var (dicho, quiere) in new[] { ("oye Nexus, abre Steam", "abre Steam"), ("Nexus, oye Nexus, abre Steam", "abre Steam"), ("Mexus, abre Steam", "abre Steam"), ("Mensus, lee mis notas", "lee mis notas"), ("abre Steam", "abre Steam"), ("oye Nexus", "oye Nexus"), ("Meses, dos", "Meses, dos"), ("Menos, baja el volumen", "Menos, baja el volumen"), ("Mexus abre Steam", "Mexus abre Steam"), ("busca oye Nexus en la página", "busca oye Nexus en la página"), ("escribe hola, Nexus, qué tal", "escribe hola, Nexus, qué tal") })
    Si(Ordenes.SinLlamar(dicho) == quiere, $"sin llamar «{dicho}»: {Ordenes.SinLlamar(dicho)}");
Si(Ordenes.TrasNombre("no sé, oye Nexus qué hora es") == "qué hora es", "llamada a mitad de frase");
Si(Ordenes.EsAlto("para") && Ordenes.EsAlto("Cancela.") && !Ordenes.EsAlto("para mañana"), "alto");
Si(Ordenes.EnDictado("Nueva línea.")?.Que == "shift+enter" && Ordenes.EnDictado("Envía saludos a todos") == null, "dictado");
Si(Ordenes.Delicado("Pagar ahora") && Ordenes.Delicado("Eliminar") && !Ordenes.Delicado("Guardar"), "delicado");

// Cuánto esperar antes de dar por terminada una frase.
Si(Turno.Espera("abre Steam.") == 0 && Turno.Espera("sube el volumen") == 0 && Turno.Espera("qué hora es") == 0, "lo corto se cumple de inmediato");
Si(Turno.Espera("hoy me toca ir a Rancagua.") >= 2500 && Turno.Espera("hoy me toca ir a Rancagua y a") >= 3000 && Turno.Espera("la ruta de hoy es,") >= 3000, "la ruta espera");
Si(Turno.Espera("abre Steam y") >= 3000 && Turno.Espera("cuánto me debe el cliente") is > 0 and <= 2500, "a medias");
Si(Turno.EsperaRespuesta("Sí.") == 0 && Turno.EsperaRespuesta("La dos") == 0 && Turno.EsperaRespuesta("No") == 0 && Turno.EsperaRespuesta("Viña San Pedro y") >= 3000, "respuestas");
Si(Turno.Unir(["hoy me toca ir a Rancagua.", "Después a San Fernando y a.", "Santa Cruz."]) is "hoy me toca ir a Rancagua, después a San Fernando y a Santa Cruz.", "unir: " + Turno.Unir(["hoy me toca ir a Rancagua.", "Después a San Fernando y a.", "Santa Cruz."]));
Si(Turno.Continua("y pon música") == "pon música" && Turno.Continua("ya veremos") == null, "continúa");

// El cable con el celular: solo se obedece a quien demuestra tener la clave.
async Task<(Enlace.Estado pc, string cel, List<string> llegan)> Cable(byte[]? delComputador, byte[]? delCelular, bool copia = false)
{
    var oye = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
    oye.Start();
    using var c = new System.Net.Sockets.TcpClient();
    var une = c.ConnectAsync("127.0.0.1", ((System.Net.IPEndPoint)oye.LocalEndpoint).Port);
    using var s = await oye.AcceptTcpClientAsync();
    await une;
    using var lee = new StreamReader(s.GetStream());
    using var di = new StreamWriter(s.GetStream()) { AutoFlush = true };
    using var e = new Enlace(c.GetStream());
    using var tope = new CancellationTokenSource(3000);
    string De(string l, string campo) => (string?)System.Text.Json.Nodes.JsonNode.Parse(l)![campo] ?? "";
    var celular = Task.Run(async () =>
    {
        var suyo = De((await lee.ReadLineAsync())!, "nonce");
        var mio = Enlace.Nonce();
        await di.WriteLineAsync($$"""{"t":"hola","nonce":"{{mio}}","prueba":"{{(delCelular == null ? "" : Enlace.Prueba(delCelular, copia ? "computador" : "celular", suyo, mio))}}"}""");
        if (await lee.ReadLineAsync() is not { } l || De(l, "valor") != Enlace.Prueba(delCelular ?? [], "computador", suyo, mio)) return "desconocido";
        await di.WriteLineAsync("""{"t":"listo"}""");
        await di.WriteLineAsync("""{"t":"frase","texto":"mañana, ¿sí?"}""");
        await lee.ReadLineAsync();
        s.Close();
        return "conocido";
    });
    var r = Enlace.Estado.Rechazado;
    try { r = await e.Saludar(delComputador, tope.Token); } catch (Exception x) when (x is IOException or OperationCanceledException) { }
    var llegan = new List<string>();
    if (r == Enlace.Estado.Listo) await e.Atender(m => llegan.Add((string)m["texto"]!), TimeSpan.FromSeconds(2)); else c.Close();
    return (r, await celular, llegan);
}
var (llave, ajena) = (new byte[32], Enumerable.Repeat((byte)7, 32).ToArray());
var bien = await Cable(llave, llave);
Si(bien is { pc: Enlace.Estado.Listo, cel: "conocido" } && bien.llegan is ["mañana, ¿sí?"], $"el cable une los dos equipos: {bien.pc} {bien.cel}");
Si((await Cable(llave, ajena)).pc == Enlace.Estado.SinVincular && (await Cable(llave, null)).pc == Enlace.Estado.SinVincular && (await Cable(null, llave)).pc == Enlace.Estado.SinVincular, "otro celular no entra");
Si((await Cable(llave, llave, copia: true)).pc == Enlace.Estado.SinVincular, "no basta con repetir lo del computador");
// El mismo cálculo se comprueba en la app de Android.
Si(Enlace.Prueba(llave, "celular", "aa", "bb") == "04b8e72d603d8a4edb9c736cc54a070f8398e632ee3a36b57544dc900264f8a3", $"cálculo fijo: {Enlace.Prueba(llave, "celular", "aa", "bb")}");

string[] cosas = ["Steam", "Steam Support Center", "Google Chrome", "Sid Meier's Civilization VI", "Sid Meier's Civilization V", "WhatsApp", "Visual Studio Code", "Excel", "Bloc de notas", "Cotización RYS mayo 2026.pdf", "Claude", "Calculadora", "Calendario", "Discord", "PowerPoint"];
void Halla(string dicho, params string[] espera)
{
    var h = Texto.Elegir(dicho, cosas, x => x);
    Si(h.SequenceEqual(espera), $"buscar «{dicho}»: {string.Join(", ", h)}");
}
Halla("steam", "Steam");
Halla("estim", "Steam");
Halla("chrome", "Google Chrome");
Halla("civilization seis", "Sid Meier's Civilization VI");
Halla("civilización 5", "Sid Meier's Civilization V");
Halla("sivilization", "Sid Meier's Civilization VI", "Sid Meier's Civilization V");
Halla("what sapp", "WhatsApp");
Halla("cotizacion de mayo", "Cotización RYS mayo 2026.pdf");
Halla("clod");
Halla("photoshop");
string[] Pal(string x) => Texto.Palabras(x);
// Lo que se ve en la pantalla: solo valen gestos completos, dentro de la foto y con botones que existen.
Jugada Jugar(string j) => Maniobra.Leer(System.Text.Json.JsonDocument.Parse(j).RootElement, 3, 800, 600);
Si(Jugar("""{"gestos":[{"que":"arrastrar","x":10,"y":500,"x2":10,"y2":400,"delicado":false}],"listo":true,"decir":"","pregunta":""}""") is { Listo: true, Gestos: [{ Que: "arrastrar", X: 10, Y2: 400 }] }, "mueve una pieza");
Si(Jugar("""{"gestos":[{"que":"tocar","n":2,"delicado":true},{"que":"tocar","n":7,"delicado":false},{"que":"tecla","texto":"enter","delicado":false}],"listo":true,"decir":"","pregunta":""}""") is { Listo: false, Gestos: [{ N: 2, Delicado: true }] }, "un botón que no existe corta lo que sigue");
Si(Jugar("""{"gestos":[{"que":"tocar","x":900,"y":5,"delicado":false}],"listo":true}""") is { Listo: false, Gestos.Count: 0 } && Jugar("""{"gestos":[{"que":"ejecutar","texto":"cmd","delicado":false}],"listo":true}""").Gestos.Count == 0, "fuera de la foto o desconocido no vale");
Si(Maniobra.TeclaPermitida("enter") && Maniobra.TeclaPermitida("control+c") && !Maniobra.TeclaPermitida("windows+r") && !Maniobra.TeclaPermitida("alt+f4") && !Maniobra.TeclaPermitida("control+w") && !Maniobra.TeclaPermitida("control+shift+escape"), "teclas que no se usan solas");
Si(Maniobra.Escala(2560, 1440) == 0.5 && Maniobra.Escala(900, 700) == 1, "la foto se achica solo si es grande");

// Lo que se nombra a medias: se juntan los parecidos y Claude elige un número de la lista.
(string n, string c)[] disco = [("Remuneraciones 2026.xlsx", @"D:\Oficina\Personal"), ("Contrato bodega.pdf", @"D:\Oficina\Contratos"), ("IMG_2231.jpg", @"D:\Fotos\Playa enero"), ("Informe.docx", @"D:\Oficina"), ("Manual lavadora.pdf", @"D:\Casa")];
List<string> Posibles(string dicho) => [.. Rastro.Candidatos(dicho, disco, x => Pal(x.n), x => x.c, 3).Select(x => x.n)];
Si(Posibles("el contrato que firmé por la bodega") is ["Contrato bodega.pdf", ..], $"lo nombra a medias: {string.Join(", ", Posibles("el contrato que firmé por la bodega"))}");
Si(Posibles("las fotos de la playa") is ["IMG_2231.jpg"], $"lo encuentra por su carpeta: {string.Join(", ", Posibles("las fotos de la playa"))}");
Si(Posibles("sueldos").Count == 0 && Posibles("sueldos remuneraciones planilla") is ["Remuneraciones 2026.xlsx"], "con otras palabras aparece");
Hallazgo Leido(string j, int n) => Rastro.Leer(System.Text.Json.JsonDocument.Parse(j).RootElement, n);
Si(Leido("""{"elegidos":[9,2,2,0],"seguro":true,"buscar":[]}""", 3) is { Elegidos: [2], Seguro: true }, "un número que no está en la lista no vale");
Si(Leido("""{"elegidos":[],"seguro":true,"buscar":["pago"," "]}""", 3) is { Elegidos.Count: 0, Seguro: false, Buscar: ["pago"] } && Leido("{}", 3).Elegidos.Count == 0, "sin elegidos no hay seguridad");
Si(Rastro.Cambia("la última cotización") && !Rastro.Cambia("la cotización de la viña"), "lo último no se memoriza");
var muchos = Enumerable.Range(0, 200_000).Select(i => $"Cotización {i} cliente Viña San {(char)('a' + i % 26)}{i % 977}.pdf").Append("Contrato de arriendo bodega.pdf").Select(x => (x, p: Pal(x))).ToList();
var reloj = System.Diagnostics.Stopwatch.StartNew();
Si(Texto.Elegir("contrato de arriendo", muchos, x => x.p, minimo: 0.8) is [("Contrato de arriendo bodega.pdf", _)], "buscar entre muchos");
Console.WriteLine($"Buscar entre {muchos.Count}: {reloj.ElapsedMilliseconds} ms");
// Leer de corrido: los silencios de los bordes se van y adentro solo quedan los que pide un signo.
float[] Suena(params double[] tramos)
{
    // Un tramo positivo es voz y uno negativo es silencio, en segundos.
    var x = new List<float>();
    foreach (var s in tramos) for (var i = 0; i < (int)(Math.Abs(s) * 16000); i++) x.Add(s > 0 ? 0.3f * MathF.Sin(i * 0.2f) : 0);
    return [.. x];
}
double Dura(string parte, params double[] tramos) => Math.Round(Corrido.Limpiar(Suena(tramos), 16000, parte).Length / 16000.0, 2);
Si(Dura("Hola a todos", -0.5, 2, -0.6) is >= 2.05 and <= 2.12, $"sin silencio en los bordes: {Dura("Hola a todos", -0.5, 2, -0.6)}");
Si(Dura("El dólar bajó hoy", -0.5, 1, -0.3, 1, -0.5) is >= 2.12 and <= 2.18, $"una pausa sin signo se acorta: {Dura("El dólar bajó hoy", -0.5, 1, -0.3, 1, -0.5)}");
Si(Dura("Bajó hoy, subió ayer", -0.5, 1, -0.3, 1, -0.5) is >= 2.36 and <= 2.42, $"la de una coma se respeta: {Dura("Bajó hoy, subió ayer", -0.5, 1, -0.3, 1, -0.5)}");
Si(Dura("Uno, dos y tres cuatro cinco seis siete ocho", 0.5, -0.3, 2, -0.3, 1.5) is >= 4.3 and <= 4.4, $"con una coma queda solo la suya: {Dura("Uno, dos y tres cuatro cinco seis siete ocho", 0.5, -0.3, 2, -0.3, 1.5)}");
Si(Corrido.Limpiar([], 16000, "a").Length == 0 && Corrido.Limpiar(new float[16000], 16000, "a").Length == 16000, "un audio vacío no falla");
Si(Corrido.Partes("Hola, jefe. Hoy tienes dos visitas en la mañana. La primera es a las nueve.") is ["Hola, jefe. Hoy tienes dos visitas en la mañana.", "La primera es a las nueve."], "lo corto va con lo que sigue");
Si(Corrido.Partes("La primera visita es a las nueve, en San Fernando, y queda a cuarenta minutos de tu casa por la ruta.") is ["La primera visita es a las nueve, en San Fernando,", _], "una primera frase larga parte antes");
Si(Corrido.Partes("Vale 3.500 pesos").Count == 1 && Corrido.Partes("  ").Count == 0, "un número no se corta");
Si(Corrido.Pausa("Hola,") < Corrido.Pausa("Hola.") && Corrido.Pausa("") == 0, "la coma se calla menos que el punto");
// Las capacidades nuevas
Es("qué hora es en Madrid", "cuenta:qué hora es en Madrid::"); Es("cuántos días faltan para año nuevo", "cuenta:cuántos días faltan para año nuevo::"); Es("lanza un dado", "cuenta:lanza un dado::");
foreach (var (dicho, hace) in new[] { ("repite", "repetir:::"), ("qué dijiste", "repetir:::"), ("hazlo de nuevo", "de-nuevo:::"), ("habla más lento", "ritmo:lento::"), ("modo breve", "breve:si::"), ("quita el modo seguido", "seguido:no::"), ("crea una rutina", "crear-rutina:::"), ("qué rutinas tengo", "rutinas:::"), ("olvida la rutina a trabajar", "olvidar-rutina:a trabajar::"), ("cancela el apagado", "cancelar-apagado:::"),
    ("sube el brillo", "brillo:sube::"), ("brillo al cincuenta", "brillo:poner::50"), ("pon el modo oscuro", "tema:oscuro::"), ("vacía la papelera", "vaciar-papelera:::"), ("qué programas tengo abiertos", "abiertos:::"), ("abre la configuración de sonido", "configuracion:sound::"), ("apaga el wifi", "configuracion:network-wifi::"), ("lee lo que copié", "leer-copiado:::"), ("lee lo que tengo seleccionado", "leer-marcado:::"), ("cierra todo", "cerrar-todo:::"), ("abre la última descarga", "ultima-descarga:::"), ("divide la pantalla con Word y Chrome", "dividir:word:chrome:"), ("pon a Bruno Mars", "youtube:bruno mars canciones::"),
    ("cuando diga a trabajar, abre Chrome y dime mis tareas", "ensenar:a trabajar:abre Chrome y dime mis tareas:"), ("abre la configuración", "abrir:configuracion::"), ("cierra Chrome", "cerrar:chrome::"), ("pon a cargar el celular", null!) })
    if (hace == null) Si(Ordenes.Entender(dicho).All(o => o.Hacer != "youtube"), dicho); else Es(dicho, hace);
var lunes = new DateTime(2026, 12, 28, 21, 0, 0);
string Cuenta(string x) => Cuentas.Responder(x, lunes, d => $"{d:HH:mm}") ?? "nada";
Si(Cuenta("cuánto son diez pulgadas en centímetros") == "10 pulgadas son 25,4 centímetros." && Cuenta("cuántos gramos tiene un kilo") == "1 kilo es 1.000 gramos.", $"medidas: {Cuenta("cuánto son diez pulgadas en centímetros")} {Cuenta("cuántos gramos tiene un kilo")}");
Si(Cuenta("cuánto son 2,5 metros en centímetros") == "2,5 metros son 250 centímetros." && Cuenta("cuánto son 1.500 metros en kilómetros") == "1.500 metros son 1,5 kilómetros." && Cuenta("cuánto son mil quinientos metros en kilómetros") == "1.500 metros son 1,5 kilómetros.", $"decimales y miles: {Cuenta("cuánto son 2,5 metros en centímetros")} {Cuenta("cuánto son 1.500 metros en kilómetros")}");
Si(Cuenta("cuánto son 100 grados fahrenheit en celsius") == "100 grados Fahrenheit son 37,78 grados Celsius." && Cuenta("cuánto son diez kilos en metros") == "nada", $"temperatura, y no mezcla medidas: {Cuenta("cuánto son 100 grados fahrenheit en celsius")}");
Si(Cuenta("cuántos días faltan para año nuevo").StartsWith("Faltan 4 días") && Cuenta("cuánto falta para el dieciocho de septiembre").StartsWith("Faltan 264 días") && Cuenta("en qué fecha cae el lunes") == "Cae lunes 4 de enero.", $"fechas: {Cuenta("cuántos días faltan para año nuevo")} {Cuenta("cuánto falta para el dieciocho de septiembre")} {Cuenta("en qué fecha cae el lunes")}");
Si(Cuenta("cuánto falta para llegar") == "nada" && Cuenta("qué hora es en la cocina") == "nada", "lo que no es una cuenta no la inventa");
// Hacer algo a una hora
string Prog(string x) => Flujo.Programar(x, lunes) is { } p ? $"{p.Haz}|{string.Join(",", p.Cuando.Horas)}|{p.Cuando.Dias.Count}|{p.Cuando.Fecha:MM-dd}" : "nada";
string H(int h, int m = 0) => $"{new TimeOnly(h, m)}";
foreach (var (x, y) in new[] {
    ("todos los días a las ocho de la mañana dime las noticias", $"dime las noticias|{H(8)}|7|"), ("de lunes a viernes a las siete y media de la tarde pon salsa", $"pon salsa|{H(19, 30)}|5|"), ("dime el clima todos los días a las siete", $"dime el clima|{H(7)}|7|"),
    ("apaga el computador en una hora", $"apaga el computador|{H(22)}|0|12-28"), ("para la música en veinte minutos", $"para la música|{H(21, 20)}|0|12-28"), ("apaga el computador a las diez", $"apaga el computador|{H(22)}|0|12-28"), ("apaga el computador a las diez de la mañana", $"apaga el computador|{H(10)}|0|12-29"),
    ("recuérdame todos los días a las nueve de la noche tomar la pastilla", $"recuérdame tomar la pastilla|{H(21)}|7|"),
    ("avísame en veinte minutos", "nada"), ("recuérdame a las seis llamar a Pedro", "nada"), ("despiértame todos los días a las siete", "nada"), ("pon una alarma en una hora", "nada"), ("escribe nos vemos a las ocho", "nada"), ("agéndame una reunión a las cinco", "nada"), ("en el celular, pon salsa en una hora", "nada"), ("abre el archivo de las ocho", "nada") })
    Si(Prog(x) == y, $"programar «{x}»: {Prog(x)}");
var rutinaDiaria = Flujo.Programar("todos los días a las ocho de la mañana dime las noticias", lunes)!;
Si(Flujo.Toca([rutinaDiaria], lunes.Date.AddHours(8).AddSeconds(-3), lunes.Date.AddHours(8).AddSeconds(2)).Count == 1 && Flujo.Toca([rutinaDiaria], lunes.Date.AddHours(8).AddSeconds(2), lunes.Date.AddHours(9)).Count == 0, "la tarea se hace una sola vez, a su hora");
Si(Flujo.Vencida(Flujo.Programar("apaga el computador en una hora", lunes)!, lunes.AddHours(2)) && !Flujo.Vencida(rutinaDiaria, lunes.AddDays(9)), "lo de una vez vence");
Si(!Flujo.SePrograma(Ordenes.Entender("borra el archivo")) && !Flujo.SePrograma(Ordenes.Entender("vacía la papelera")) && !Flujo.SePrograma(Ordenes.Entender("cierra todo")) && Flujo.SePrograma(Ordenes.Entender("apaga el computador")), "lo que borra no se deja programado");
// Varias cosas en una frase
Si(Flujo.Trozos("abre Steam y dime el clima") is ["abre Steam", "dime el clima"] && Flujo.Trozos("dime el clima, luego léeme mis correos y abre Excel").Count == 3, "varias cosas en una frase");
Si(Flujo.Trozos("dime qué hora es y mis tareas").Count == 2 && Flujo.Trozos("dime el clima y las noticias").Count == 2, "la segunda cosa puede venir sin verbo");
Si(Flujo.Trozos("abre Excel y Word").Count == 0 && Flujo.Trozos("escribe hola y dime cómo estás").Count == 0 && Flujo.Trozos("pan y leche").Count == 0, "lo que es una sola cosa no se parte");
// Sin nombrarlo
Si(new[] { "sube el volumen", "abre Excel", "qué hora es", "pon salsa" }.All(x => Flujo.Inofensiva(Ordenes.Entender(x))) && !new[] { "apaga el computador", "cierra Chrome", "cierra todo", "escribe hola", "borra el archivo", "vacía la papelera", "haz clic", "aprieta enter", "apaga los monitores", "en el celular, pon salsa" }.Any(x => Flujo.Inofensiva(Ordenes.Entender(x))), "sin su nombre solo hace lo que no daña nada");
foreach (var d in new[] { "háblame de los volcanes de Chile", "explícame cómo vuela un avión", "quién inventó el cierre", "qué es la inflación" }) Si(Flujo.Abierta(d), $"«{d}» va a Claude");
foreach (var d in new[] { "háblame de mis clientes", "qué es esto", "explícame esta ventana", "cuéntame un chiste", "abre Steam", "cómo está el clima" }) Si(!Flujo.Abierta(d), $"«{d}» no va a Claude");
Si(!Flujo.DeSeguido("talk", "x") && !Flujo.DeSeguido("clearList", "x") && !Flujo.DeSeguido("note", "x") && Flujo.DeSeguido("weather", "x"), "sin su nombre no se mete en otra conversación ni borra");
// Lo recién dicho: qué falta, qué corrige y qué se aprende
Es("escríbele que voy atrasado"); Es("escríbele a Juan que llego tarde"); Es("escribe que voy atrasado", "escribir:que voy atrasado::");
string Falta(string x, string antes, string abierto = "") => Contexto.Seguir(x, Ordenes.Entender(antes), abierto) is { } f ? $"{f.Hacer}:{f.Que}" : "nada";
foreach (var (x, antes, y) in new[] { ("un poco más", "sube el volumen", "volumen:sube"), ("más", "baja el brillo", "brillo:baja"), ("no tanto", "sube el volumen", "volumen:baja"), ("otro poco", "sube el volumen", "volumen:sube"), ("un poco más", "abre Excel", "nada"), ("más", "volumen al cincuenta", "nada"), ("abre Word", "sube el volumen", "nada") })
    Si(Falta(x, antes) == y, $"tras «{antes}», «{x}»: {Falta(x, antes)}");
Si(Falta("ábrelo de nuevo", "cierra Excel", "Excel") == "abrir:Excel" && Falta("vuelve a abrirlo", "qué hora es", "Steam") == "abrir:Steam" && Falta("ábrelo de nuevo", "qué hora es") == "nada", "reabre lo último");
foreach (var (x, y) in new[] { ("no, quería decir las noticias", "las noticias"), ("Eso no, abre Excel.", "abre Excel"), ("no te pedí eso, te pedí el clima", "el clima"), ("me refería a la carpeta de facturas", "la carpeta de facturas"), ("no", ""), ("no quiero", ""), ("abre Word", ""), ("no me avises de los correos", "") })
    Si(Contexto.Corregida(x) == y, $"corrige «{x}»: «{Contexto.Corregida(x)}»");
bool Sirve(string p) => Flujo.Inofensiva(Ordenes.Entender(p));
Si(Contexto.SeAprende("ponle color al ambiente", ["pon salsa"], Sirve) && Contexto.SeAprende("prepara la oficina", ["abre Excel", "pon salsa"], Sirve), "aprende lo que no hace daño");
Si(!Contexto.SeAprende("limpia el escritorio", ["cierra todo"], Sirve) && !Contexto.SeAprende("haz eso de nuevo", ["pon salsa"], Sirve) && !Contexto.SeAprende("ponlo", ["pon salsa"], Sirve) && !Contexto.SeAprende("deja la otra", ["pon salsa"], Sirve) && !Contexto.SeAprende("termina el día", ["abre Excel", "apaga el computador"], Sirve) && !Contexto.SeAprende("prepara la oficina", [], Sirve), "no aprende lo delicado ni lo que dependía del momento");
// Cuánto espera
Si(Turno.Espera("¿Cuál es la capital de Australia?") <= 1000 && Turno.Espera("quiero que me digas la hora de") == 5000 && Turno.AMedias("dime el clima y") && !Turno.AMedias("dime el clima"), "una pregunta completa no se hace esperar, y una a medias sí se espera");
Si(!Flujo.Completa("note", "anota pan") && !Flujo.Completa("plan", "x") && !Flujo.Completa("addTask", "x") && Flujo.Completa("weather", "x") && Flujo.Completa("timer", "pon un temporizador de diez minutos") && !Flujo.Completa("timer", "avísame en diez minutos"), "lo que se dicta no se corta");
Si(Flujo.Pregunta("quién fue Gabriela Mistral") && !Flujo.Pregunta("cómo estás tú hoy") && !Flujo.Pregunta("abre el informe"), "ofrece buscar solo lo que se busca");
Si(Flujo.NoEntendi() != Flujo.NoEntendi(), "no repite siempre la misma disculpa");
Es("habla más bajo", "volumen:baja::"); Es("habla más fuerte", "volumen:sube::"); Es("habla más despacio", "ritmo:lento::");
PruebaAgentes.Correr(Es, Si);
PruebaTimbre.Correr(Es, Si);
// Muchas formas de pedir lo mismo, y las que se parecen a una orden y no lo son (sin nada a la derecha)
using (var habla = new StreamReader(System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("habla.tsv")!))
    while (habla.ReadLine() is { } linea) { var p = linea.Split('\t'); Es(p[0], p[1].Length > 0 ? [p[1]] : []); }
Si(Habla.Enmendar("abre Word, no, perdón, Excel") == "abre Excel" && Habla.Enmendar("abre porfa la calculadora") == "abre la calculadora", "vale lo último que dijo");
Si(Libros.Cotidiano("muchas gracias por todo, crack")?.Di.Contains("gracias") == true && Libros.Cotidiano("abre Steam") == null, "el libro reconoce lo mismo con otras palabras");
var maneras = Enumerable.Range(0, 4).Select(_ => Variado.De("Listo, abrí Steam.")).ToHashSet();
Si(maneras.Count == 4 && maneras.All(x => x.EndsWith(", abrí Steam.")) && Variado.De("Son las ocho.") == "Son las ocho.", "varía la forma y nunca el dato");
Console.WriteLine($"{total - malas} de {total} bien");
return malas == 0 ? 0 : 1;

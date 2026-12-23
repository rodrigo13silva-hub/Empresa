// Frases de ejemplo y lo que Nexus tiene que entender. Se corre con: dotnet run --project Pruebas
using Nexus;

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

Si(Ordenes.TrasNombre("Oye, Nexus, abre Steam.") == "abre Steam.", "nombre con comas");
Es("abres Team y en Biblioteca reproduce el juego civilización.", "abrir:steam::", "abrir:civilizacion:juego:");
Es("abre Cloud y escribe lo siguiente, necesito una planilla de gastos.", "abrir:claude::", "escribir:necesito una planilla de gastos.:claude:");
Es("cambia la pantalla número 2.", "ir-a-pantalla:::2");
Si(Ordenes.TrasNombre("Hoy en Nexus, abre Steam") == "abre Steam" && Ordenes.TrasNombre("O en Exus sube el volumen.") == "sube el volumen.", "nombre mal oído");
Si(Ordenes.TrasNombre("Hoy enxus. Abre Cloud") == "Abre Cloud", "enxus");
Es("¿qué ahora es?", "hora:::");
Si(Ordenes.TrasNombre("Hoy fui al centro") == null, "hoy");
Si(Ordenes.TrasNombre("Nexus abre Steam") == "abre Steam", "nombre solo");
Si(Ordenes.TrasNombre("Oye Nexo.") == "", "solo llamada");
Si(Ordenes.TrasNombre("El nexus de la película") == null, "mención de paso");
Si(Ordenes.TrasNombre("Hay un nexo entre ellos") == null, "nexo de paso");
Si(Ordenes.TrasNombre("no sé, oye Nexus qué hora es") == "qué hora es", "llamada a mitad de frase");
Si(Ordenes.EsAlto("para") && Ordenes.EsAlto("Cancela.") && !Ordenes.EsAlto("para mañana"), "alto");
Si(Ordenes.EnDictado("Nueva línea.")?.Que == "shift+enter" && Ordenes.EnDictado("Envía saludos a todos") == null, "dictado");
Si(Ordenes.Delicado("Pagar ahora") && Ordenes.Delicado("Eliminar") && !Ordenes.Delicado("Guardar"), "delicado");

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
var muchos = Enumerable.Range(0, 200_000).Select(i => $"Cotización {i} cliente Viña San {(char)('a' + i % 26)}{i % 977}.pdf").Append("Contrato de arriendo bodega.pdf").Select(x => (x, p: Pal(x))).ToList();
var reloj = System.Diagnostics.Stopwatch.StartNew();
Si(Texto.Elegir("contrato de arriendo", muchos, x => x.p, minimo: 0.8) is [("Contrato de arriendo bodega.pdf", _)], "buscar entre muchos");
Console.WriteLine($"Buscar entre {muchos.Count}: {reloj.ElapsedMilliseconds} ms");
Console.WriteLine($"{total - malas} de {total} bien");
return malas == 0 ? 0 : 1;

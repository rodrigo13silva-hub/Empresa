using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Nexus;

/// <summary>El equipo de agentes: cómo se les pide, qué se les manda, la fila y la pantalla.</summary>
static class PruebaAgentes
{
    public static void Correr(Action<string, string[]> es, Action<bool, string> si)
    {
        void Es(string dicho, params string[] espera) => es(dicho, espera);
        // A cada uno por su nombre
        Es("pídele al investigador un informe sobre las telas ignífugas", "agente:un informe sobre las telas ignífugas:investigador:");
        Es("Pídele al investigador que averigüe qué normas piden los zapatos de seguridad y cuánto duran.", "agente:averigüe qué normas piden los zapatos de seguridad y cuánto duran:investigador:");
        Es("dile al redactor que me escriba un correo para el banco", "agente:escriba un correo para el banco:redactor:");
        Es("Redactor, escribe una carta de renuncia", "agente:escribe una carta de renuncia:redactor:");
        Es("necesito que el comprador busque una impresora", "agente:busque una impresora:comprador:");
        Es("pídele al vigía que vigile el dólar", "agente:el dólar:vigia:");
        Es("pídele al investigador", "agente::investigador:");
        // Sin nombrarlos
        Es("hazme un informe sobre el mercado de la ropa de trabajo", "agente:el mercado de la ropa de trabajo:investigador:");
        Es("compara precios de un taladro inalámbrico", "agente:un taladro inalámbrico:comprador:");
        Es("búscame el mejor precio de una silla de oficina", "agente:una silla de oficina:comprador:");
        Es("redáctame un correo para pedir plazo en una factura", "agente:redáctame un correo para pedir plazo en una factura:redactor:");
        Es("escríbeme un correo para el arrendador pidiendo la llave", "agente:un correo para el arrendador pidiendo la llave:redactor:");
        Es("hazme un plan para ordenar la bodega", "agente:ordenar la bodega:planificador:");
        Es("hazme un plan de video sobre cómo elegir zapatos de seguridad", "agente:cómo elegir zapatos de seguridad:guionista:");
        Es("escríbeme un guion para un video de las parkas nuevas", "agente:las parkas nuevas:guionista:");
        Es("dame una idea de video para mostrar los bordados", "agente:mostrar los bordados:guionista:");
        Es("planifica un video sobre la temporada de cosecha", "agente:la temporada de cosecha:guionista:");
        Es("pídele al guionista un video corto de los overoles", "agente:un video corto de los overoles:guionista:");
        Es("prepárame una propuesta para una viña que necesita ropa para la temporada", "agente:una viña que necesita ropa para la temporada:vendedor:");
        Es("hazme una propuesta comercial para la constructora de Rancagua", "agente:la constructora de Rancagua:vendedor:");
        Es("dile al vendedor que prepare una oferta para un colegio", "agente:prepare una oferta para un colegio:vendedor:");
        Es("copia lo del vendedor", "agentes-cambia:vendedor:copiar:"); Es("qué hizo el guionista", "agentes:guionista:contar:");
        Es("vigila el precio del algodón", "agente:el precio del algodón:vigia:");
        Es("avísame si baja el precio del diésel", "agente:baja el precio del diésel:vigia:");
        Es("ordena mis descargas", "agente:descargas:archivero:");
        Es("resúmeme el contrato de arriendo y dime cuándo vence", "agente:el contrato de arriendo y dime cuándo vence:lector:");
        // Entre todos
        Es("encárgate de encontrar una imprenta barata y escribirle un correo", "agente:encontrar una imprenta barata y escribirle un correo:equipo:");
        Es("pídele al equipo que prepare la llegada del invierno", "agente:prepare la llegada del invierno:equipo:");
        // Cómo van
        Es("cómo van los agentes", "agentes::estado:"); Es("¿qué está haciendo el equipo?", "agentes::estado:"); Es("muéstrame el equipo", "agentes::ver:"); Es("muéstrame los agentes", "agentes::ver:"); Es("muéstrame el mundo de agentes", "agentes::ver:");
        Es("qué agentes tienes", "agentes::quienes:"); Es("quiénes son los agentes", "agentes::quienes:");
        Es("qué hizo el investigador", "agentes:investigador:contar:"); Es("qué encontró el comprador", "agentes:comprador:contar:"); Es("léeme lo del redactor", "agentes:redactor:leer:"); Es("léeme el informe del investigador", "agentes:investigador:leer:"); Es("qué estás vigilando", "agentes::vigilados:");
        Es("copia lo del redactor", "agentes-cambia:redactor:copiar:"); Es("copia el borrador", "agentes-cambia::copiar:"); Es("cancela lo del investigador", "agentes-cambia:investigador:cancelar:"); Es("pasa el plan a mis tareas", "agentes-cambia::tareas:");
        Es("deja de vigilar el dólar", "agentes-cambia:el dólar:no-vigilar:"); Es("deshaz el orden de las descargas", "agentes-cambia::deshacer:");
        // Lo que no es para ellos queda igual que antes
        Es("averigua cuánto cuesta el algodón", "averiguar:cuánto cuesta el algodón::");
        Es("busca clientes de construcción en Rengo", "clientes:construcción:Rengo:");
        Es("abre la carpeta de descargas", "abrir:descargas:carpeta:");
        Es("haz un informe de la semana", "informe:::");
        Es("copia", "teclas:control+c::");
        foreach (var x in new[] { "hazme un plan de ruta", "hazme un plan para mañana", "pon un video de cocina", "busca videos de pesca", "revisa el correo", "lee la prensa", "mi equipo ganó ayer", "cómo va el equipo de la U", "el vigía del faro", "necesito un lector de tarjetas", "avísame cuando sean las ocho", "resúmeme las noticias" })
            si(!Ordenes.Entender(x).Any(o => o.Hacer.StartsWith("agente")), $"«{x}» no es para los agentes: {string.Join("|", Ordenes.Entender(x))}");
        // Con hora: se repite lo que se manda, pero una hora dentro del texto es parte del encargo.
        var ahora = new DateTime(2027, 1, 5, 10, 0, 0);
        si(Flujo.Programar("todos los lunes a las ocho de la mañana pídele al investigador un informe del dólar", ahora) is { Haz: "pídele al investigador un informe del dólar" } p && Flujo.SePrograma(Ordenes.Simple(p.Haz)), "se le puede dejar un trabajo todas las semanas");
        si(Flujo.Programar("redáctame un aviso que diga que abrimos todos los días a las ocho", ahora) == null, "la hora dentro de un texto no lo programa");
        si(Flujo.Inofensiva(Ordenes.Entender("cómo van los agentes")) && !Flujo.Inofensiva(Ordenes.Entender("cancela lo del redactor")) && !Flujo.Inofensiva(Ordenes.Entender("vigila el dólar")), "sin nombrarlo se puede preguntar, no encargar ni cancelar");

        si(Agentes.Documento("el contrato de arriendo y dime cuándo vence") == ("contrato de arriendo", "dime cuándo vence") && Agentes.Documento("el archivo bases técnicas") == ("bases técnicas", "") && Agentes.Documento("lea el pdf de la patente") == ("patente", ""), $"separa el archivo de la pregunta: {Agentes.Documento("el contrato de arriendo y dime cuándo vence")} {Agentes.Documento("lea el pdf de la patente")}");

        // Lo que se manda y lo que vuelve
        foreach (var f in new[] { Agentes.FormaTrabajo, Agentes.FormaReparto }) using (JsonDocument.Parse(f)) { }
        var pedido = Agentes.Pedido(new() { Agente = "redactor", Que = "un correo" }, ahora, "investigador: dato", "", "");
        si(pedido.Contains("Encargo: un correo") && pedido.Contains("compañeros:\ninvestigador: dato") && pedido.Contains("no lo envías") && pedido.Contains("2027-01-05"), "el pedido lleva todo");
        static Trabajo? L(string j) { using var d = JsonDocument.Parse(j); return Agentes.Leer(d.RootElement); }
        var t = L("""{"titulo":"T","resumen":"**Conviene** el primero https://x.cl/a","secciones":[{"titulo":"<b>A</b>","texto":"uno\ndos <script>x</script>"}],"pasos":["1. Medir","2) Pintar"],"fuentes":[{"nombre":"Mala","url":"javascript:alert(1)"},{"nombre":"Buena","url":"https://x.cl/\"><b>"}]}""");
        si(t is { Resumen: "Conviene el primero", Pasos: ["Medir", "Pintar"], Fuentes: [{ Nombre: "Buena" }] }, $"limpia lo que se dice y bota enlaces raros: {t?.Resumen}");
        si(L("""{"titulo":"T","resumen":"","secciones":[]}""") == null && L("""{"titulo":5,"resumen":"x","secciones":[]}""") == null && L("""{"titulo":null,"resumen":"x","secciones":null}""") != null, "lo vacío o mal hecho no pasa");
        using (var r = JsonDocument.Parse("""{"partes":[{"agente":"investigador","encargo":"a"},{"agente":"archivero","encargo":"b"},{"agente":"redactor","encargo":"c"}]}""")) si(Agentes.LeerReparto(r.RootElement).Count == 2, "al repartir, los que tocan archivos quedan fuera");
        si(Agentes.Llano(new() { Titulo = "T", Resumen = "Listo el correo", Texto = "Asunto: Plazo\nHola" }) == "Asunto: Plazo\nHola", "lo redactado se copia sin comentarios");

        // La fila
        var q = new Equipo();
        var a = Agentes.Sumar(q, "investigador", "uno", ahora, 1);
        var b = Agentes.Sumar(q, "redactor", "dos", ahora, 1);
        var c = Agentes.Sumar(q, "comprador", "tres", ahora);
        si(Agentes.Siguiente(q) == a, "parte el primero");
        a.Estado = "trabaja";
        si(Agentes.Siguiente(q) == c, "el que depende de otro espera, y los demás avanzan");
        a.Estado = "listo";
        si(Agentes.Siguiente(q) == b, "con el anterior listo, sigue el del grupo");
        (a.Estado, a.Intentos) = ("trabaja", 1); Agentes.Retomar(q, ahora);
        si(a.Estado == "espera", "si se apagó el computador, lo retoma");
        (a.Estado, a.Intentos) = ("trabaja", 2); Agentes.Retomar(q, ahora);
        si(a.Estado == "fallo" && b.Estado == "cancelado" && c.Estado == "espera", "a la segunda se rinde, y suelta solo a los que dependían de él");
        for (var i = 0; i < 100; i++) Agentes.Sumar(q, "comprador", $"n{i}", ahora).Estado = "listo";
        si(q.Encargos.Count == Agentes.MaximoGuardados && q.Encargos.Contains(c), "olvida lo viejo, nunca lo pendiente");
        var v = new Equipo { Vigilados = [new() { Que = "dólar", Visto = ahora.AddDays(-1) }, new() { Que = "cobre", Visto = ahora }] };
        si(Agentes.PorMirar(v, ahora) is [{ Que: "dólar" }] && Agentes.PorMirar(v, ahora.Date.AddHours(23)).Count == 0, "mira una vez al día y no de noche");
        Agentes.Sumar(v, "vigia", "dólar", ahora);
        si(Agentes.PorMirar(v, ahora).Count == 0, "no lo pone dos veces en la fila");

        // El archivero
        var ayer = ahora.AddDays(-1);
        var orden = Agentes.Ordenar([("a.PDF", ayer), ("b.xlsx", ayer), ("hoy.pdf", ahora), ("c.crdownload", ayer), ("raro.xyz", ayer), (".oculto.pdf", ayer), ("setup.exe", ayer)], ahora);
        si(orden.SequenceEqual([("a.PDF", "PDF"), ("b.xlsx", "Planillas"), ("setup.exe", "Instaladores")]), $"ordena solo lo que conoce y no es de hoy: {string.Join(", ", orden)}");
        si(Agentes.Libre("/x/a.pdf", r => r.Replace('\\', '/') is "/x/a.pdf" or "/x/a (2).pdf").Replace('\\', '/') == "/x/a (3).pdf", "nunca pisa otro archivo");

        // El lector
        var dir = Directory.CreateTempSubdirectory("lector").FullName;
        void Zip(string n, params (string, string)[] partes) { using var z = ZipFile.Open(Path.Combine(dir, n), ZipArchiveMode.Create); foreach (var (r, x) in partes) using (var w = new StreamWriter(z.CreateEntry(r).Open())) w.Write(x); }
        Zip("a.docx", ("word/document.xml", """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Vence el </w:t></w:r><w:r><w:t>3 de mayo</w:t></w:r></w:p><w:p><w:r><w:t>Fin</w:t></w:r></w:p></w:body></w:document>"""));
        si(Papeles.Leer(Path.Combine(dir, "a.docx")) == "Vence el 3 de mayo\nFin", $"lee Word: {Papeles.Leer(Path.Combine(dir, "a.docx"))}");
        const string S = "xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"";
        Zip("b.xlsx", ("xl/sharedStrings.xml", $"<sst {S}><si><t>Polera</t></si><si><t>Total</t></si></sst>"), ("xl/worksheets/sheet1.xml", $"<worksheet {S}><sheetData><row><c t=\"s\"><v>0</v></c><c><v>4500</v></c></row><row><c t=\"s\"><v>1</v></c><c><f>B1*2</f><v>9000</v></c></row></sheetData></worksheet>"));
        si(Papeles.Leer(Path.Combine(dir, "b.xlsx")) == "Polera\t4500\nTotal\t9000", $"lee Excel: {Papeles.Leer(Path.Combine(dir, "b.xlsx"))}");
        File.WriteAllBytes(Path.Combine(dir, "c.txt"), Encoding.Latin1.GetBytes("Año nuevo"));
        si(Papeles.Leer(Path.Combine(dir, "c.txt")) == "Año nuevo", "lee textos antiguos con sus tildes");
        File.WriteAllBytes(Path.Combine(dir, "d.pdf"), Pdf("Vence el 3 de mayo"));
        si(Papeles.Leer(Path.Combine(dir, "d.pdf")).Contains("Vence el 3 de mayo"), $"lee PDF: {Papeles.Leer(Path.Combine(dir, "d.pdf"))}");
        Directory.Delete(dir, true);

        // La pantalla
        var w = new Equipo();
        Agentes.Sumar(w, "investigador", "<img src=x onerror=1>", ahora).Estado = "trabaja";
        var x1 = Agentes.Sumar(w, "comprador", "taladro", ahora); (x1.Estado, x1.Hecho) = ("listo", t);
        var html = Agentes.Pagina(w, ahora);
        si(!html.Contains("<img") && !html.Contains("<script") && !html.Contains("\"><b>") && html.Contains("refresh") && html.Contains("https://x.cl/"), "la pantalla no deja pasar código");
        si(!Agentes.Pagina(new(), ahora).Contains("refresh"), "sin trabajo, la pantalla queda quieta");
    }

    public static byte[] Pdf(string texto)
    {
        var va = $"BT /F1 24 Tf 72 700 Td ({texto}) Tj ET";
        string[] o = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", $"<</Length {va.Length}>>stream\n{va}\nendstream", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
        var s = new StringBuilder("%PDF-1.4\n");
        var en = new List<int>();
        for (var i = 0; i < o.Length; i++) { en.Add(s.Length); s.Append($"{i + 1} 0 obj{o[i]} endobj\n"); }
        var x = s.Length;
        s.Append($"xref\n0 6\n0000000000 65535 f \n{string.Concat(en.Select(n => $"{n:D10} 00000 n \n"))}trailer<</Size 6/Root 1 0 R>>\nstartxref\n{x}\n%%EOF");
        return Encoding.ASCII.GetBytes(s.ToString());
    }
}

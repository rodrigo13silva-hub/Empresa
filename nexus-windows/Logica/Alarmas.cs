using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Una alarma guardada: las horas que suena, y qué días. Sin días, suena una sola vez, en Fecha.</summary>
public sealed record Alarma(List<TimeOnly> Horas, List<DayOfWeek> Dias, DateOnly? Fecha, bool Despertar)
{
    /// <summary>Todas las veces que suena la serie que empieza ese día. Vacío si ese día no toca.</summary>
    public List<DateTime> Serie(DateOnly dia)
    {
        if (Fecha is { } f ? f != dia : !Dias.Contains(dia.DayOfWeek)) return [];
        // Una serie puede cruzar la medianoche: 23:50 y 00:10.
        return [.. Horas.Select(h => (h < Horas[0] ? dia.AddDays(1) : dia).ToDateTime(h))];
    }
    /// <summary>La próxima serie que todavía no termina.</summary>
    public List<DateTime> Proxima(DateTime ahora)
    {
        for (var i = -1; i <= 7; i++) if (Serie(DateOnly.FromDateTime(ahora).AddDays(i)) is { Count: > 0 } s && s[^1] > ahora) return s;
        return Fecha is { } f && Serie(f) is { Count: > 0 } una && una[^1] > ahora ? una : [];
    }
}

/// <summary>Entiende lo que se pide sobre alarmas. «Avísame en 20 minutos», sin nombrar una alarma, queda para los avisos de la página.</summary>
public static class Alarmas
{
    public enum Que { Poner, FaltaHora, Ver, Borrar, Desperte, Posponer }
    public record Pedido(Que Que, Alarma? Alarma = null, int Minutos = 0);

    static readonly string[] Dias = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

    public static Pedido? Entender(string dicho, DateTime ahora)
    {
        var t = Cifras(Texto.Plano(dicho));
        if (Regex.IsMatch(t, @"^(?:ya )?(?:me )?(?:desperte|levante)\b|^ya estoy (?:despiert[oa]|en pie|levantad[oa]|arriba)|^estoy despiert[oa]|^(?:apaga|corta|para|deten)(?:la| la alarma| esa alarma)$")) return new(Que.Desperte);
        if (Regex.Match(t, @"^(?:(?:dame|dejame|espera) )?(?:(\d+) )?minuti?t?os? mas\b|^(?:pospon|posponla|aplaza|aplazala)\b(?:.*?(\d+))?|^(?:un|otro) (?:rato|ratito) mas$") is { Success: true } p)
            return new(Que.Posponer, Minutos: Math.Clamp(int.TryParse(p.Groups[1].Success ? p.Groups[1].Value : p.Groups[2].Value, out var m) ? m : 5, 1, 60));
        var nombra = Regex.IsMatch(t, @"\balarmas?\b");
        if (nombra && Regex.IsMatch(t, "^(?:borra|elimina|quita|quitame|cancela|saca|sacame|desactiva|anula)")) return new(Que.Borrar);
        var despierta = Regex.IsMatch(t, @"^(?:(?:quiero|necesito) )?(?:que )?(?:me )?(?:despiert[ae]s?|levant[ae]s?|despiertame|levantame|despertarme|despertar)\b");
        if (nombra && Regex.IsMatch(t, @"^(?:que|cuales|cuantas|cuanto|tengo|hay|dime|mis|las|muestrame|revisa|a que hora)\b") && !Regex.IsMatch(t, @"\ba las? \d")) return new(Que.Ver);
        var pone = nombra && Regex.IsMatch(t, @"^(?:(?:quiero|necesito|me gustaria)\b.*|(?:me )?(?:pon|pongas?|agreg|crea|cree|program|configur|dej|activ|anad|sum|fij|haz|coloc|prende)\w*\b.*|(?:una |\d )?alarmas? .*)");
        if (!pone && !despierta) return null;
        // «En 20 minutos», «en media hora», «en una hora y media»: se cuenta desde ahora.
        if (!Regex.IsMatch(t, @"\blas? \d") && Regex.Match(t, @"\b(?:en|dentro de) (?:(?<h>\d+|una) horas?(?: (?:y |con )?(?:(?<m>\d+)(?: minutos?)?|(?<f>media|cuarto)))?|(?<m>\d+|un) minuti?t?os?|(?<f>media) hora|(?<f>1 cuarto|un cuarto|cuarto) de hora|(?<r>un rat(?:o|ito)))\b") is { Success: true } r)
        {
            int N(string g) => r.Groups[g].Value is "" ? 0 : int.TryParse(r.Groups[g].Value, out var x) ? x : 1;
            var falta = N("h") * 60 + N("m") + (r.Groups["f"].Value == "media" ? 30 : r.Groups["f"].Success ? 15 : 0) + (r.Groups["r"].Success ? 15 : 0);
            if (falta is < 1 or > 24 * 60) return new(Que.FaltaHora);
            var a = ahora.AddMinutes(falta);
            var suena = new TimeOnly(a.Hour, a.Minute, a.Second);
            // «Despiértame» insiste, como las de la mañana. Una alarma para sacar algo del horno, no.
            return new(Que.Poner, new(despierta ? [suena, suena.AddMinutes(5), suena.AddMinutes(10)] : [suena], [], DateOnly.FromDateTime(a), despierta));
        }

        var horas = Horas(t, ahora, out var periodo);
        if (horas.Count == 0) return new(Que.FaltaHora);
        var manana = despierta || horas[0].Hour is >= 4 and < 12;
        var cuantas = Regex.Match(t, @"\b(\d+) (?:alarmas|veces)\b") is { Success: true } c ? int.Parse(c.Groups[1].Value) : 0;
        var cada = Regex.Match(t, @"\bcada (\d+) minutos") is { Success: true } k ? int.Parse(k.Groups[1].Value) : 0;
        // Para despertar, una hora sola suena tres veces, salvo que pida una única alarma.
        if (horas.Count == 1 && (cuantas > 1 || cada > 0 || cuantas == 0 && manana && !Regex.IsMatch(t, @"\b(?:solo una|una sola|1 sola|solo 1|unica)\b")))
            for (var i = 1; i < Math.Clamp(cuantas > 0 ? cuantas : 3, 1, 6); i++) horas.Add(horas[0].AddMinutes(i * Math.Clamp(cada > 0 ? cada : 5, 1, 60)));
        var dias = DiasDe(t);
        if (dias.Count > 0 && !Regex.IsMatch(t, @"\b(?:este|proximo)\b") && (Regex.IsMatch(t, @"\b(?:todos|todas|cada (?!\d)|los|siempre|fin(?:es)? de semana)\b|\bde lunes a\b") || dias.Count > 1)) return new(Que.Poner, new(horas, dias, null, manana));
        // Una vez: la próxima vez que el reloj marque esa hora, o el día que nombró.
        var hoy = DateOnly.FromDateTime(ahora);
        var dia = hoy;
        if (dias.Count == 1) while (dia.DayOfWeek != dias[0] || dia.ToDateTime(horas[0]) <= ahora) dia = dia.AddDays(1);
        // «Mañana», dicho de madrugada, es el día que ya empezó.
        else if (Regex.IsMatch(t, @"\bpasado manana\b")) dia = hoy.AddDays(2);
        else if (Regex.IsMatch(Regex.Replace(t, @"\b(?:de|en|por) la manana\b", ""), @"\bmanana\b") && ahora.Hour >= 5) dia = hoy.AddDays(1);
        if (dia.ToDateTime(horas[0]) <= ahora) dia = dia.AddDays(1);
        return new(Que.Poner, new(horas, [], dia, manana));
    }

    /// <summary>Solo una hora, como respuesta a «¿a qué hora?».</summary>
    public static Pedido? Respuesta(string dicho, DateTime ahora) => Entender("pon una alarma a las " + Regex.Replace(Texto.Plano(dicho), "^(?:a )?(?:las? )?", ""), ahora);

    static List<DayOfWeek> DiasDe(string t)
    {
        if (Regex.IsMatch(t, @"\b(?:todos los dias|cada dia|todas las mananas|siempre)\b")) return [.. Enum.GetValues<DayOfWeek>()];
        if (Regex.IsMatch(t, @"\bfin(?:es)? de semana\b")) return [DayOfWeek.Saturday, DayOfWeek.Sunday];
        if (Regex.IsMatch(t, @"\bdias? (?:de semana|habil|habiles)\b")) return [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday];
        var nombre = string.Join('|', Dias);
        if (Regex.Match(t, $@"\b(?:de )?({nombre}) a ({nombre})\b") is { Success: true } r)
        {
            var (a, b) = (Array.IndexOf(Dias, r.Groups[1].Value), Array.IndexOf(Dias, r.Groups[2].Value));
            var salida = new List<DayOfWeek>();
            for (var i = a; ; i = (i + 1) % 7) { salida.Add((DayOfWeek)i); if (i == b) return salida; }
        }
        return [.. Regex.Matches(t, $@"\b({nombre})s?\b").Select(x => (DayOfWeek)Array.IndexOf(Dias, x.Groups[1].Value)).Distinct()];
    }

    static List<TimeOnly> Horas(string t, DateTime ahora, out string periodo)
    {
        // Fuera lo que trae números y no es una hora.
        t = Regex.Replace(t, @"\b\d+ (?:alarmas?|veces)\b|\bcada \d+ minutos?\b|\b\d+ minuti?t?os? (?:despues|antes|mas)\b", " ");
        // Una hora empieza con «a las», y las que siguen se cuelgan de ella.
        var inicio = Regex.Match(t, @"\b(?:(?:\d{1,2}|cuarto) (?:minutos )?para )?las? \d{1,2}\b");
        periodo = "";
        if (!inicio.Success) return [];
        const string Parte = @"(?: (?:de|en|por) la (?<p>manana|madrugada|tarde|noche)| (?<p>am|pm)\b| (?<p>[ap]) m\b)?";
        var halladas = Regex.Matches(t[inicio.Index..], $@"(?:(?<f>\d{{1,2}}|cuarto) (?:minutos )?para las? (?<h>\d{{1,2}})|(?<h>\d{{1,2}})(?: (?:y |con )?(?<m>media|cuarto|[0-5]\d)(?!\d)| y (?<m>5)(?! (?:de|para|y \d))(?=\b))?){Parte}");
        var lista = new List<(int h, int m, string p)>();
        foreach (Match x in halladas)
        {
            var h = int.Parse(x.Groups["h"].Value);
            var mm = x.Groups["m"].Value;
            var m = mm switch { "" => 0, "media" => 30, "cuarto" => 15, _ => int.Parse(mm) };
            if (h > 23) continue;
            // «7 y 11» son dos horas; «7 y 10», una con minutos.
            if (mm is "11" or "12" && x.Value.Contains(" y ")) { lista.Add((h, 0, x.Groups["p"].Value)); lista.Add((m, 0, x.Groups["p"].Value)); continue; }
            if (x.Groups["f"].Success) { var faltan = x.Groups["f"].Value == "cuarto" ? 15 : int.Parse(x.Groups["f"].Value); (h, m) = ((h + 23) % 24, 60 - faltan); }
            lista.Add((h, m, x.Groups["p"].Value));
        }
        var salida = new List<TimeOnly>();
        for (var i = 0; i < lista.Count; i++)
        {
            var (h, m, p) = lista[i];
            // «A las 7, 7:10 y 7:20 de la mañana»: lo que se dice al final vale para todas.
            if (p == "") p = lista.Skip(i).Select(x => x.p).FirstOrDefault(x => x != "") ?? lista.Take(i).Select(x => x.p).LastOrDefault(x => x != "") ?? "";
            var tarde = p is "tarde" or "pm" or "p" || p == "noche" && h != 12 || p == "" && h is >= 1 and <= 3;
            if (h < 12 && tarde) h += 12;
            else if (h == 12 && p is "noche" or "madrugada" or "am" or "a") h = h == 12 ? 0 : h;
            var hora = new TimeOnly(h, m);
            if (!salida.Contains(hora)) salida.Add(hora);
        }
        return [.. salida.Take(8)];
    }

    /// <summary>Los números en palabras pasan a cifras, uno por uno: «siete y diez» queda «7 y 10».</summary>
    static string Cifras(string t)
    {
        var p = t.Split(' ');
        for (var i = 0; i < p.Length; i++)
            if (p[i] is not ("un" or "cuarto" or "cuarta" or "segundo" or "primero" or "primer" or "primera" or "segunda") && Texto.SoloNumero(p[i]) is { } n) p[i] = p[i] == "una" && !(i > 0 && p[i - 1] == "la") ? p[i] : $"{n}";
        // «Cuarenta y cinco» quedó «40 y 5».
        return Regex.Replace(string.Join(' ', p), @"\b([2-5])0 y ([1-9])\b", "$1$2");
    }
}

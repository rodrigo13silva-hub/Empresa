using System.Globalization;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Lo que se contesta al instante con una cuenta: medidas, fechas, la hora en otra ciudad y el azar. Sin internet.</summary>
public static class Cuentas
{
    static readonly CultureInfo Chile = CultureInfo.GetCultureInfo("es-CL");
    // Cuánto vale cada medida en la base de su grupo, y cómo se dice.
    static readonly (string forma, string grupo, double vale, string una, string varias)[] Medidas =
    [
        ("milimetros?|mm", "largo", 0.001, "milímetro", "milímetros"), ("centimetros?|cm", "largo", 0.01, "centímetro", "centímetros"), ("metros?", "largo", 1, "metro", "metros"), ("kilometros?|km", "largo", 1000, "kilómetro", "kilómetros"),
        ("pulgadas?", "largo", 0.0254, "pulgada", "pulgadas"), ("pies?", "largo", 0.3048, "pie", "pies"), ("yardas?", "largo", 0.9144, "yarda", "yardas"), ("millas?", "largo", 1609.344, "milla", "millas"),
        ("gramos?", "peso", 1, "gramo", "gramos"), ("kilos?|kilogramos?|kg", "peso", 1000, "kilo", "kilos"), ("toneladas?", "peso", 1e6, "tonelada", "toneladas"), ("libras?", "peso", 453.59237, "libra", "libras"), ("onzas?", "peso", 28.349523125, "onza", "onzas"),
        ("mililitros?|cc", "volumen", 0.001, "mililitro", "mililitros"), ("litros?", "volumen", 1, "litro", "litros"), ("metros? cubicos?", "volumen", 1000, "metro cúbico", "metros cúbicos"), ("galon(?:es)?", "volumen", 3.785411784, "galón", "galones"),
        ("metros? cuadrados?", "superficie", 1, "metro cuadrado", "metros cuadrados"), ("hectareas?", "superficie", 10000, "hectárea", "hectáreas"),
        ("segundos?", "tiempo", 1, "segundo", "segundos"), ("minutos?", "tiempo", 60, "minuto", "minutos"), ("horas?", "tiempo", 3600, "hora", "horas"), ("dias?", "tiempo", 86400, "día", "días"), ("semanas?", "tiempo", 604800, "semana", "semanas"),
        ("grados? (?:celsius|centigrados?)|celsius", "calor", 0, "grado Celsius", "grados Celsius"), ("(?:grados? )?fahrenheit", "calor", 1, "grado Fahrenheit", "grados Fahrenheit"),
    ];
    // Las formas largas primero: «metros cuadrados» antes que «metros».
    static readonly string Una = string.Join('|', Medidas.Select(m => m.forma).OrderByDescending(f => f.Contains(' ')).Select(f => $"(?:{f})"));
    static (string grupo, double vale, string una, string varias)? Medida(string t) => Medidas.Where(m => Regex.IsMatch(t, $"^(?:{m.forma})$")).Select(m => ((string, double, string, string)?)(m.grupo, m.vale, m.una, m.varias)).FirstOrDefault();

    static readonly (string forma, string zona, string nombre)[] Ciudades =
    [
        ("madrid|espana|barcelona", "Europe/Madrid", "España"), ("londres|inglaterra", "Europe/London", "Inglaterra"), ("paris|francia", "Europe/Paris", "Francia"), ("roma|italia|milan", "Europe/Rome", "Italia"), ("berlin|alemania", "Europe/Berlin", "Alemania"),
        ("nueva york|miami|washington", "America/New_York", "la costa este de Estados Unidos"), ("los angeles|california|san francisco", "America/Los_Angeles", "California"), ("ciudad de mexico|mexico", "America/Mexico_City", "Ciudad de México"),
        ("buenos aires|argentina", "America/Argentina/Buenos_Aires", "Argentina"), ("lima|peru", "America/Lima", "Perú"), ("bogota|colombia", "America/Bogota", "Colombia"), ("sao paulo|san pablo|rio de janeiro", "America/Sao_Paulo", "São Paulo"),
        ("china|pekin|beijing|shanghai", "Asia/Shanghai", "China"), ("tokio|japon", "Asia/Tokyo", "Japón"), ("india|nueva delhi", "Asia/Kolkata", "India"), ("dubai", "Asia/Dubai", "Dubái"), ("sidney|sydney", "Australia/Sydney", "Sídney"),
        ("isla de pascua|rapa nui", "Pacific/Easter", "Isla de Pascua"),
    ];
    static readonly string[] Meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    static readonly string[] Semana = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

    /// <summary>La respuesta, o null si no era una de estas cuentas.</summary>
    public static string? Responder(string dicho, DateTime ahora, Func<DateTime, string> hora)
    {
        var t = Texto.Plano(Regex.Replace(dicho, @"(?<=\d)[.](?=\d{3}\b)", "")); // «1.500» es mil quinientos.
        var con = Regex.Match(dicho, @"\d+[.,]\d{1,2}(?!\d)");
        return Convertir(con.Success ? Regex.Replace(t, @"\d+ \d{1,2}(?!\d)", "#", RegexOptions.None, TimeSpan.FromSeconds(1)) : t, con.Success ? double.Parse(con.Value.Replace(',', '.'), CultureInfo.InvariantCulture) : null)
            ?? EnOtraParte(t, ahora, hora) ?? Faltan(t, ahora) ?? QueFecha(t, ahora) ?? Azar(t);
    }

    static string? Convertir(string t, double? decimales)
    {
        var m = Regex.Match(t, $@"^(?:(?:dime )?(?:cuant[oa]s? (?:es|son|seria|serian)|convierte|pasa|a cuanto equivalen?)) (?<n>.+?) (?<a>{Una}) (?:en|a) (?<b>{Una})$");
        if (!m.Success) m = Regex.Match(t, $@"^(?:dime )?cuant[oa]s (?<b>{Una}) (?:son|hay en|tiene|tienen|equivalen a|es|trae) (?<n>.+?) (?<a>{Una})$");
        if (!m.Success || Medida(m.Groups["a"].Value) is not { } a || Medida(m.Groups["b"].Value) is not { } b || a.grupo != b.grupo) return null;
        var dicha = m.Groups["n"].Value;
        double? n = dicha == "#" ? decimales : dicha == "media" ? 0.5 : dicha is "un" or "una" ? 1 : Cantidad(dicha);
        if (n is not { } x) return null;
        var r = a.grupo == "calor" ? (a.vale == b.vale ? x : b.vale == 1 ? x * 9 / 5 + 32 : (x - 32) * 5 / 9) : x * a.vale / b.vale;
        return $"{Di(x)} {(x == 1 ? a.una : a.varias)} {(x == 1 ? "es" : "son")} {Di(r)} {(Math.Round(r, 2) == 1 ? b.una : b.varias)}.";
    }
    static double? Cantidad(string t)
    {
        var m = Regex.Match(t, "^(?:(.+) )?mil(?: (.+))?$");
        if (!m.Success) return Centenas(t);
        return (m.Groups[1].Success ? Centenas(m.Groups[1].Value) : 1) * 1000 + (m.Groups[2].Success ? Centenas(m.Groups[2].Value) : 0);
    }
    static readonly string[] Cientos = ["", "cien", "doscient", "trescient", "cuatrocient", "quinient", "seiscient", "setecient", "ochocient", "novecient"];
    static int? Centenas(string t)
    {
        var p = t.Split(' ', 2);
        var c = Array.FindIndex(Cientos, x => x.Length > 0 && Regex.IsMatch(p[0], $"^{x}(?:o|to|os|as)?$"));
        return c < 1 ? Texto.SoloNumero(t) : p.Length == 1 ? c * 100 : c * 100 + Texto.SoloNumero(p[1]);
    }
    static string Di(double x) => Math.Round(x, Math.Abs(x) >= 100 ? 0 : Math.Abs(x) >= 0.1 ? 2 : 5).ToString("#,0.#####", Chile);

    static string? EnOtraParte(string t, DateTime ahora, Func<DateTime, string> hora)
    {
        var m = Regex.Match(t, "^(?:dime )?que hora (?:es|son|sera|tienen)(?: ahora)? en (.+?)(?: ahora)?$");
        if (!m.Success) return null;
        foreach (var (forma, zona, nombre) in Ciudades)
            if (Regex.IsMatch(m.Groups[1].Value, $"^(?:{forma})$"))
            {
                var alla = TimeZoneInfo.ConvertTime(new DateTimeOffset(ahora, TimeZoneInfo.Local.GetUtcOffset(ahora)), TimeZoneInfo.FindSystemTimeZoneById(zona)).DateTime;
                return $"En {nombre} {char.ToLower(hora(alla)[0])}{hora(alla)[1..].TrimEnd('.')}{(alla.Date > ahora.Date ? ", y ya es mañana" : alla.Date < ahora.Date ? ", y todavía es ayer" : "")}.";
            }
        return null;
    }

    static DateOnly? Fecha(string t, DateOnly hoy)
    {
        DateOnly Que(int mes, int dia) => new DateOnly(hoy.Year, mes, dia) is var d && d >= hoy ? d : d.AddYears(1);
        t = Regex.Replace(t, "^(?:el|la|las|los) ", "");
        if (Regex.IsMatch(t, "^(?:ano nuevo|fin de ano|proximo ano)$")) return Que(1, 1);
        if (t is "navidad") return Que(12, 25);
        if (t is "18" or "18 de septiembre" or "dieciocho" or "dieciocho de septiembre" or "fiestas patrias") return Que(9, 18);
        if (t is "fin de semana") t = "sabado";
        if (Array.IndexOf(Semana, Regex.Replace(t, "^proximo ", "")) is >= 0 and var s) return hoy.AddDays((s - (int)hoy.DayOfWeek + 6) % 7 + 1);
        var m = Regex.Match(t, $"^(.+?) de ({string.Join('|', Meses)})$");
        if (!m.Success || (m.Groups[1].Value == "primero" ? 1 : Texto.SoloNumero(m.Groups[1].Value)) is not { } dia) return null;
        var mes = Array.IndexOf(Meses, m.Groups[2].Value) + 1;
        return dia >= 1 && dia <= DateTime.DaysInMonth(hoy.Year, mes) ? Que(mes, dia) : null;
    }
    static string? Faltan(string t, DateTime ahora)
    {
        var m = Regex.Match(t, "^(?:dime )?(?:cuant[oa]s? dias? |cuanto )(?:faltan?|quedan?) (?:para|hasta) (.+)$");
        var hoy = DateOnly.FromDateTime(ahora);
        if (!m.Success || Fecha(m.Groups[1].Value, hoy) is not { } d) return null;
        var n = d.DayNumber - hoy.DayNumber;
        return n == 0 ? "Es hoy." : n == 1 ? "Falta un día. Es mañana." : $"Faltan {n} días. Cae {d.ToString("dddd d 'de' MMMM", Chile)}.";
    }
    static string? QueFecha(string t, DateTime ahora)
    {
        var m = Regex.Match(t, "^(?:dime )?(?:(?:en )?que (?:fecha|dia) (?:cae|es|sera|caen)) (.+)$");
        if (!m.Success || Fecha(m.Groups[1].Value, DateOnly.FromDateTime(ahora)) is not { } d) return null;
        return $"Cae {d.ToString("dddd d 'de' MMMM", Chile)}.";
    }
    static string? Azar(string t)
    {
        if (Regex.IsMatch(t, "^(?:tira|lanza|echa)(?:me)? (?:una |la )?moneda(?: al aire)?$|^cara o sello$")) return Random.Shared.Next(2) == 0 ? "Cara." : "Sello.";
        if (Regex.Match(t, "^(?:tira|lanza|echa)(?:me)? (?:(un|el|dos|los) )?dados?$") is { Success: true } d)
            return d.Groups[1].Value is "dos" or "los" ? $"Salió {Random.Shared.Next(1, 7)} y {Random.Shared.Next(1, 7)}." : $"Salió {Random.Shared.Next(1, 7)}.";
        var m = Regex.Match(t, "^(?:dime|elige|dame|piensa) un numero(?: (?:del?|entre)(?: el)? (.+?) (?:al?|y)(?: el)? (.+))?$");
        if (!m.Success) return null;
        var (a, b) = m.Groups[1].Success ? (Texto.SoloNumero(m.Groups[1].Value), Texto.SoloNumero(m.Groups[2].Value)) : (1, 10);
        return a is { } x && b is { } y && x < y ? $"El {Random.Shared.Next(x, y + 1)}." : null;
    }
}

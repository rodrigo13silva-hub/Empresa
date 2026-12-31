using System.Text.Encodings.Web;
using System.Text.Json;

namespace Nexus;

/// <summary>Solo: lo aprendió Nexus al entender la frase, no es una rutina que la persona haya creado.</summary>
record Atajo(List<string> Di, string Haz, bool Solo = false);
class Aprendido { public List<Atajo> Atajos { get; set; } = []; public List<Vista> Vistas { get; set; } = []; public List<Pagina> Respuestas { get; set; } = []; }
class Preferencias
{
    public string Nombre { get; set; } = "";
    /// <summary>Cómo quiere que le digan. Vacío: sin nombre.</summary>
    public string Trato { get; set; } = "jefe";
    public int Voz { get; set; } = 9;
    public float Ritmo { get; set; } = 1.05f;
    public bool InicioPreguntado { get; set; }
    public bool Panel { get; set; } = true;
    /// <summary>El Guardián a la vista, y dónde lo dejó la persona.</summary>
    public bool Monito { get; set; } = true;
    public int? MonitoX { get; set; }
    public int? MonitoY { get; set; }
    /// <summary>«auto» elige según la memoria. También «grande», «chica» o «no».</summary>
    public string Mente { get; set; } = "auto";
    /// <summary>Cuánto espera antes de dar por terminada una frase. 1 es lo normal, 2 es el doble.</summary>
    public double Paciencia { get; set; } = 1;
    /// <summary>Después de cada orden escucha ocho segundos más sin que lo llamen.</summary>
    public bool Seguido { get; set; } = true;
    /// <summary>Un tono en vez de «listo».</summary>
    public bool Breve { get; set; }
    public bool AlarmaExplicada { get; set; }
    /// <summary>El celular conectado por cable escucha y habla por el computador.</summary>
    public bool Celular { get; set; }
    public string CelularSerie { get; set; } = "";
    /// <summary>La persona aceptó que Claude vea una foto de la ventana cuando pide algo sobre ella.</summary>
    public bool VePantalla { get; set; }
    /// <summary>Dónde está adb, si ya se encontró.</summary>
    public string Adb { get; set; } = "";
}

/// <summary>Lo que Nexus guarda en el computador, junto al programa. Nada de esto sale de aquí por su cuenta.</summary>
static class Datos
{
    public static readonly string Raiz = AppContext.BaseDirectory;
    public static readonly string Carpeta = Directory.CreateDirectory(Path.Combine(Raiz, "..", "datos")).FullName;
    static readonly JsonSerializerOptions Json = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase, PropertyNameCaseInsensitive = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    static readonly JsonSerializerOptions Linea = new(Json) { WriteIndented = false };
    static readonly Lock Llave = new();
    static string En(string n) => Path.Combine(Carpeta, n);

    static T Leer<T>(string archivo) where T : new()
    {
        try { return JsonSerializer.Deserialize<T>(File.ReadAllText(En(archivo)), Json) ?? new(); }
        catch (FileNotFoundException) { return new(); }
        catch (Exception e) when (e is JsonException or IOException) { Registro($"No se pudo leer {archivo}: {e.Message}"); return new(); }
    }
    static void Guardar(string archivo, object v)
    {
        var t = En(archivo + ".nuevo");
        File.WriteAllText(t, JsonSerializer.Serialize(v, Json));
        File.Move(t, En(archivo), true);
    }

    public static readonly Preferencias Ajustes = Leer<Preferencias>("ajustes.json");
    public static void GuardarAjustes() { lock (Llave) Guardar("ajustes.json", Ajustes); }
    public static Equipo LeerEquipo() => Leer<Equipo>("equipo.json");
    public static void GuardarEquipo(Equipo q) { lock (Llave) Guardar("equipo.json", q); }
    public static List<Alarma> LeerAlarmas() => Leer<List<Alarma>>("alarmas.json");
    public static List<Programada> LeerProgramadas() => Leer<List<Programada>>("programadas.json");
    public static void GuardarProgramadas(List<Programada> p) { lock (Llave) Guardar("programadas.json", p); }
    public static HashSet<DateTime> LeerCalladas() => Leer<HashSet<DateTime>>("calladas.json");
    public static void GuardarCalladas(HashSet<DateTime> c) { lock (Llave) Guardar("calladas.json", c); }
    public static void GuardarAlarmas(List<Alarma> a) { lock (Llave) Guardar("alarmas.json", a); }

    /// <summary>El resumen diario, si Claude lo dejó aquí, y la clave con que se abre el publicado. Los lee la página de Nexus.</summary>
    public static object Boletin()
    {
        string clave = ""; JsonElement? edicion = null;
        try { if (File.Exists(En("boletin.clave"))) clave = File.ReadAllText(En("boletin.clave")).Trim(); } catch (IOException e) { Registro($"Boletín: {e.Message}"); }
        try { if (File.Exists(En("boletin.json"))) { using var d = JsonDocument.Parse(File.ReadAllText(En("boletin.json"))); edicion = d.RootElement.Clone(); } }
        catch (Exception e) when (e is IOException or JsonException) { Registro($"Boletín: {e.Message}"); }
        return new { clave, edicion };
    }

    // Lo aprendido se vuelve a leer si cambia el archivo: así una mejora llega sin reinstalar ni reiniciar.
    static Aprendido aprendido = new();
    static DateTime leido;
    public static Aprendido Sabe()
    {
        lock (Llave)
        {
            var f = File.GetLastWriteTimeUtc(En("aprendido.json"));
            if (f != leido) { aprendido = Leer<Aprendido>("aprendido.json"); leido = f; }
            return aprendido;
        }
    }
    public static void Ensenar(string di, string haz, bool solo = false)
    {
        var s = Sabe();
        lock (Llave)
        {
            s.Atajos.RemoveAll(a => a.Di.Any(d => Texto.Plano(d) == Texto.Plano(di)));
            s.Atajos.Add(new([di], haz, solo));
            Guardar("aprendido.json", s);
        }
    }

    /// <summary>Claude tradujo esta frase. La segunda vez que da lo mismo, queda aprendida.</summary>
    public static bool Vio(string di, string haz)
    {
        var s = Sabe();
        var veces = 1;
        lock (Llave)
        {
            var antes = s.Vistas.FirstOrDefault(v => Texto.Plano(v.Di) == Texto.Plano(di));
            if (antes != null) s.Vistas.Remove(antes);
            if (antes?.Haz == haz) veces = antes.Veces + 1;
            if (veces < 2) { s.Vistas.Add(new(di, haz, veces)); if (s.Vistas.Count > 200) s.Vistas.RemoveAt(0); }
            Guardar("aprendido.json", s);
        }
        if (veces < 2) return false;
        Ensenar(di, haz, true);
        return true;
    }
    /// <summary>La persona corrigió: lo que se había aprendido solo de esa frase ya no vale.</summary>
    public static void Desaprender(string di)
    {
        var s = Sabe();
        lock (Llave) if (s.Atajos.RemoveAll(a => a.Solo && a.Di.Any(d => Texto.Plano(d) == Texto.Plano(di))) + s.Vistas.RemoveAll(v => Texto.Plano(v.Di) == Texto.Plano(di)) > 0) Guardar("aprendido.json", s);
    }
    public static void Olvidar(Atajo a) { var s = Sabe(); lock (Llave) { s.Atajos.Remove(a); Guardar("aprendido.json", s); } }

    // Dónde estaba lo que hubo que buscar con ayuda: la próxima vez se abre al instante.
    static Dictionary<string, string>? rutas;
    static Dictionary<string, string> Rutas => rutas ??= Leer<Dictionary<string, string>>("rutas.json");
    public static string? Ruta(string clave) { lock (Llave) return Rutas.GetValueOrDefault(clave); }
    public static void GuardarRuta(string clave, string? destino)
    {
        lock (Llave)
        {
            if (destino == null ? !Rutas.Remove(clave) : Rutas.GetValueOrDefault(clave) == destino) return;
            if (destino != null) Rutas[clave] = destino;
            Guardar("rutas.json", Rutas);
        }
    }

    // El libro de lo conversado. Vive solo en este computador, con las últimas dos mil.
    static List<Charla>? conversado;
    public static IReadOnlyList<Charla> Conversado()
    {
        lock (Llave)
        {
            if (conversado != null) return [.. conversado];
            conversado = [];
            try
            {
                foreach (var l in File.Exists(En("conversado.jsonl")) ? File.ReadAllLines(En("conversado.jsonl")) : [])
                    try { if (JsonSerializer.Deserialize<Charla>(l) is { Dijo: not null, Hizo: not null } c) conversado.Add(c); } catch (JsonException) { /* una línea cortada */ }
            }
            catch (IOException e) { Registro($"Libro: {e.Message}"); }
            if (conversado.Count > 2000)
            {
                conversado = conversado[^2000..];
                try { File.WriteAllLines(En("conversado.jsonl"), conversado.Select(c => JsonSerializer.Serialize(c))); } catch (IOException e) { Registro($"Libro: {e.Message}"); }
            }
            return [.. conversado];
        }
    }
    public static void Conversar(string dijo, string hizo)
    {
        Conversado();
        var c = new Charla(DateTime.Now, dijo, hizo);
        lock (Llave)
        {
            conversado!.Add(c);
            try { File.AppendAllText(En("conversado.jsonl"), JsonSerializer.Serialize(c) + "\n"); } catch (IOException e) { Registro($"Libro: {e.Message}"); }
        }
    }

    /// <summary>Lo que se le pidió a Nexus y no pudo hacer. Es la base de la revisión diaria.</summary>
    public static void NoPudo(string frase, string motivo, string donde = "computador", DateTime? cuando = null, int veces = 1)
    {
        lock (Llave) File.AppendAllText(En("no-pudo.jsonl"), JsonSerializer.Serialize(new { cuando = (cuando ?? DateTime.Now).ToString("s"), llego = DateTime.Now.ToString("s"), frase, motivo, donde, veces, programa = donde == "computador" ? Win.Programa(Win.GetForegroundWindow()) : "" }, Linea) + "\n");
    }
    /// <summary>Lo último que se le dijo a Nexus, tal como lo oyó, para saber si falló el oído o la comprensión. Solo en este computador, y solo las últimas 300.</summary>
    public static void Oido(string frase, string que, float fuerza, int trozos = 1, string? crudo = null, double? demora = null, double? llego = null, Voz voz = default)
    {
        try
        {
            lock (Llave)
            {
                var ruta = En("oido.jsonl");
                File.AppendAllText(ruta, JsonSerializer.Serialize(new { cuando = DateTime.Now.ToString("s"), frase, que, fuerza = Math.Round(fuerza, 4), trozos, crudo, demora = demora is { } s ? Math.Round(s, 1) : (double?)null, llego = llego is { } y ? Math.Round(y, 1) : (double?)null, voz = voz.Nota > 0 ? $"{voz.Quien} {voz.Nota:0.00}" : null }, Linea) + "\n");
                if (++oidas % 50 == 1 && File.ReadAllLines(ruta) is { Length: > 300 } l) File.WriteAllLines(ruta, l[^300..]);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
    static int oidas;
    public static List<(string frase, string motivo)> NoPudoSemana()
    {
        var desde = DateTime.Now.AddDays(-7);
        lock (Llave)
        {
            if (!File.Exists(En("no-pudo.jsonl"))) return [];
            var salida = new List<(string, string)>();
            foreach (var l in File.ReadLines(En("no-pudo.jsonl")))
            {
                try
                {
                    var j = JsonDocument.Parse(l).RootElement;
                    if (DateTime.Parse(j.GetProperty("cuando").GetString()!) >= desde) salida.Add((j.GetProperty("frase").GetString()!, j.GetProperty("motivo").GetString()!));
                }
                catch (Exception e) when (e is JsonException or FormatException or KeyNotFoundException) { }
            }
            return salida;
        }
    }

    // La huella de la voz: números, no una grabación. Cifrada por Windows para esta cuenta, y una por micrófono, porque cada uno suena distinto.
    static string ArchivoVoz(bool celular) => En(celular ? "mi-voz-celular.huella" : "mi-voz-computador.huella");
    /// <summary>La de ese micrófono. Si falta, la del otro: se parece menos, pero ayuda.</summary>
    public static float[]? LeerVoz(bool celular)
    {
        foreach (var f in new[] { ArchivoVoz(celular), ArchivoVoz(!celular) })
            try { return System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(System.Security.Cryptography.ProtectedData.Unprotect(File.ReadAllBytes(f), null, System.Security.Cryptography.DataProtectionScope.CurrentUser)).ToArray(); }
            catch (Exception e) when (e is IOException or System.Security.Cryptography.CryptographicException) { }
        return null;
    }
    public static void GuardarVoz(bool celular, float[] huella) =>
        File.WriteAllBytes(ArchivoVoz(celular), System.Security.Cryptography.ProtectedData.Protect(System.Runtime.InteropServices.MemoryMarshal.AsBytes<float>(huella).ToArray(), null, System.Security.Cryptography.DataProtectionScope.CurrentUser));
    public static void OlvidarVoz() { File.Delete(ArchivoVoz(true)); File.Delete(ArchivoVoz(false)); }

    public static void Registro(string que)
    {
        try
        {
            var f = En("registro.txt");
            if (File.Exists(f) && new FileInfo(f).Length > 500_000) File.Move(f, En("registro-anterior.txt"), true);
            File.AppendAllText(f, $"{DateTime.Now:s} {que}\n");
        }
        catch (IOException) { }
    }
}

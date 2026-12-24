using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Nexus;

enum Clase { Programa, Juego, Carpeta, Archivo }
/// <summary>Algo que se puede abrir. Destino: ruta, o dirección que entiende Windows.</summary>
record Cosa(string Nombre, string Destino, Clase Tipo)
{
    public string[] Palabras { get; } = Texto.Palabras(Tipo == Clase.Archivo ? Path.GetFileNameWithoutExtension(Nombre) : Nombre);
}

/// <summary>Los nombres de lo que hay en el computador: programas, juegos, carpetas y archivos. Vive solo en la memoria.</summary>
static class Indice
{
    static volatile List<Cosa> programas = [];
    static volatile List<Cosa> archivos = [];
    public static int Programas => programas.Count;
    public static int Archivos => archivos.Count;

    public static Task Leer() => Task.Run(() =>
    {
        Thread.CurrentThread.Priority = ThreadPriority.BelowNormal;
        try
        {
            // El menú Inicio se lee en un hilo propio porque la consola de Windows lo exige así.
            var lista = new List<Cosa>();
            var h = new Thread(() => { try { lista.AddRange(DelMenu()); } catch (Exception e) { Datos.Registro($"Menú Inicio: {e.Message}"); } });
            h.SetApartmentState(ApartmentState.STA);
            h.Start();
            h.Join();
            foreach (var f in new Func<IEnumerable<Cosa>>[] { DeSteam, DeEpic }) try { lista.AddRange(f()); } catch (Exception e) { Datos.Registro($"Juegos: {e.Message}"); }
            // Un juego de Steam también puede estar en el menú: queda una sola vez, como juego.
            programas = [.. lista.GroupBy(c => Texto.Plano(c.Nombre)).Select(g => g.OrderByDescending(c => c.Tipo == Clase.Juego).First())];
            archivos = DelDisco();
            Datos.Registro($"Índice: {programas.Count} programas y juegos, {archivos.Count} archivos y carpetas");
        }
        finally { Thread.CurrentThread.Priority = ThreadPriority.Normal; }
    });

    static List<Cosa> DelMenu()
    {
        dynamic consola = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")!)!;
        var salida = new List<Cosa>();
        foreach (var x in consola.NameSpace("shell:AppsFolder").Items())
        {
            string nombre = x.Name, id = x.Path;
            if (Regex.IsMatch(Texto.Plano(nombre), @"\b(?:uninstall|desinstalar|readme|license|release notes|manual|website|homepage|faqs?|support center)\b") || Regex.IsMatch(id, @"^https?:|\.(?:txt|url|html?|pdf|chm)$", RegexOptions.IgnoreCase)) continue;
            salida.Add(id.StartsWith("steam://") ? new(nombre, id, Clase.Juego) : new(nombre, "shell:AppsFolder\\" + id, Clase.Programa));
        }
        return salida;
    }

    static IEnumerable<Cosa> DeSteam()
    {
        if (Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) is not string raiz) return [];
        return JuegosDeSteam(raiz);
    }
    public static IEnumerable<Cosa> JuegosDeSteam(string raiz)
    {
        var carpetas = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { Path.GetFullPath(raiz) };
        var lista = Path.Combine(raiz, "steamapps", "libraryfolders.vdf");
        if (File.Exists(lista)) foreach (Match m in Regex.Matches(File.ReadAllText(lista), "\"path\"\\s+\"([^\"]+)\"")) carpetas.Add(Path.GetFullPath(m.Groups[1].Value.Replace(@"\\", @"\")));
        foreach (var c in carpetas.Select(c => Path.Combine(c, "steamapps")).Where(Directory.Exists))
            foreach (var f in Directory.EnumerateFiles(c, "appmanifest_*.acf"))
            {
                var t = File.ReadAllText(f);
                var (id, nombre) = (Regex.Match(t, "\"appid\"\\s+\"(\\d+)\""), Regex.Match(t, "\"name\"\\s+\"([^\"]+)\""));
                if (id.Success && nombre.Success && !Regex.IsMatch(nombre.Groups[1].Value, "Redistributable|Proton|Steam Linux Runtime")) yield return new(nombre.Groups[1].Value, $"steam://rungameid/{id.Groups[1].Value}", Clase.Juego);
            }
    }
    static IEnumerable<Cosa> DeEpic()
    {
        var c = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), @"Epic\EpicGamesLauncher\Data\Manifests");
        if (!Directory.Exists(c)) yield break;
        foreach (var f in Directory.EnumerateFiles(c, "*.item"))
        {
            var j = JsonDocument.Parse(File.ReadAllText(f)).RootElement;
            if (j.TryGetProperty("DisplayName", out var n) && j.TryGetProperty("AppName", out var a)) yield return new(n.GetString()!, $"com.epicgames.launcher://apps/{Uri.EscapeDataString(a.GetString()!)}?action=launch&silent=true", Clase.Juego);
        }
    }

    static readonly HashSet<string> Saltar = new(StringComparer.OrdinalIgnoreCase) { "Windows", "Program Files", "Program Files (x86)", "ProgramData", "AppData", "$Recycle.Bin", "System Volume Information", "node_modules", "Recovery", "PerfLogs", "steamapps", "SteamLibrary", "__pycache__", "venv", "site-packages", "Intel", "AMD", "NVIDIA", "Epic Games", "XboxGames", "WindowsApps", "motores" };
    // Los programas se abren por el menú Inicio. Un ejecutable o un script suelto no: una palabra mal oída no debe correr cualquier cosa.
    static readonly HashSet<string> Ejecutables = new(StringComparer.OrdinalIgnoreCase) { ".exe", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".js", ".jse", ".msi", ".msix", ".appx", ".scr", ".com", ".reg", ".hta", ".wsf", ".jar", ".pif", ".cpl", ".lnk", ".url", ".dll", ".sys", ".tmp", ".ini", ".db", ".dat", ".log", ".pyc", ".py" };
    public static bool SeAbre(string ruta) => !Ejecutables.Contains(Path.GetExtension(ruta));

    static List<Cosa> DelDisco()
    {
        const int Tope = 250_000;
        var salida = new List<Cosa>();
        var reglas = new EnumerationOptions { IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint };
        // Primero la carpeta de la persona, después cada disco.
        var fila = new Queue<string>();
        fila.Enqueue(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
        if (Environment.GetEnvironmentVariable("OneDrive") is { Length: > 0 } nube && Directory.Exists(nube)) fila.Enqueue(nube); // Es un enlace especial, que si no se saltaría.
        foreach (var d in DriveInfo.GetDrives().Where(d => d.DriveType is DriveType.Fixed or DriveType.Removable && d.IsReady)) fila.Enqueue(d.RootDirectory.FullName);
        var vistas = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        while (fila.Count > 0 && salida.Count < Tope)
        {
            var c = fila.Dequeue();
            if (!vistas.Add(c)) continue;
            try
            {
                foreach (var x in new DirectoryInfo(c).EnumerateFileSystemInfos("*", reglas))
                {
                    if (x.Name[0] is '.' or '$' or '~') continue;
                    if (x is DirectoryInfo)
                    {
                        if (Saltar.Contains(x.Name)) continue;
                        salida.Add(new(x.Name, x.FullName, Clase.Carpeta));
                        fila.Enqueue(x.FullName);
                    }
                    else if (SeAbre(x.Name)) salida.Add(new(x.Name, x.FullName, Clase.Archivo));
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        return salida;
    }

    static readonly Dictionary<string, string> Conocidas = new()
    {
        ["descargas"] = "shell:Downloads", ["documentos"] = "shell:Personal", ["mis documentos"] = "shell:Personal", ["escritorio"] = "shell:Desktop", ["imagenes"] = "shell:My Pictures", ["fotos"] = "shell:My Pictures",
        ["musica"] = "shell:My Music", ["videos"] = "shell:My Video", ["papelera"] = "shell:RecycleBinFolder", ["papelera de reciclaje"] = "shell:RecycleBinFolder", ["este equipo"] = "shell:MyComputerFolder", ["mi pc"] = "shell:MyComputerFolder", ["mi computador"] = "shell:MyComputerFolder",
        ["configuracion"] = "ms-settings:", ["explorador"] = "shell:MyComputerFolder",
    };

    /// <summary>Lo que se quiso abrir. Una sola cosa si está claro; varias si hay que preguntar.</summary>
    public static List<Cosa> Buscar(string dicho, string tipo)
    {
        var t = Regex.Replace(Texto.Plano(dicho), "^(?:el|la|los|las|mi|mis) ", "");
        if (tipo != "juego" && Conocidas.TryGetValue(t, out var c)) return [new(dicho, c, Clase.Carpeta)];
        if (tipo is "" or "juego")
        {
            var hay = Texto.Elegir(t, programas, x => x.Palabras, x => tipo == "juego" && x.Tipo == Clase.Juego ? 0.1 : 0);
            if (tipo == "juego" && hay.Any(x => x.Tipo == Clase.Juego)) hay.RemoveAll(x => x.Tipo != Clase.Juego);
            if (hay.Count > 0) return hay;
            if (tipo == "juego") return [];
        }
        var quiere = archivos.Where(x => tipo switch { "carpeta" => x.Tipo == Clase.Carpeta, "archivo" => x.Tipo == Clase.Archivo, _ => true });
        return Texto.Elegir(t, quiere, x => x.Palabras, x => x.Tipo == Clase.Carpeta ? 0.02 : 0, 0.8);
    }

    /// <summary>Lo que se le muestra a Claude cuando el nombre no calzó: solo nombres parecidos, nunca el contenido ni la lista completa.</summary>
    public static List<Cosa> Posibles(string dicho, string tipo, int tope = 50)
    {
        List<Cosa> salida = tipo is "" or "juego" ? [.. programas.Where(x => tipo == "" || x.Tipo == Clase.Juego).Take(150)] : [];
        if (tipo != "juego") salida.AddRange(Rastro.Candidatos(dicho, archivos, x => x.Palabras, x => Path.GetDirectoryName(x.Destino) ?? "", tope));
        return salida;
    }
    public static Cosa? En(string destino) => programas.Concat(archivos).FirstOrDefault(x => x.Destino == destino) is { } c && Existe(c) ? c : null;
    public static bool Existe(Cosa c) => c.Tipo switch { Clase.Archivo => File.Exists(c.Destino), Clase.Carpeta => c.Destino.StartsWith("shell:") || Directory.Exists(c.Destino), _ => true };
    static readonly string Casa = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    /// <summary>Una línea de la lista para Claude, sin el nombre de usuario de Windows.</summary>
    public static string Linea(Cosa c, int n)
    {
        if (c.Tipo is Clase.Programa or Clase.Juego) return $"{n}. {(c.Tipo == Clase.Juego ? "juego" : "programa")} «{c.Nombre}»";
        var donde = Path.GetDirectoryName(c.Destino) ?? "";
        if (donde.StartsWith(Casa, StringComparison.OrdinalIgnoreCase)) donde = "~" + donde[Casa.Length..];
        var fecha = "";
        try { fecha = $" ({File.GetLastWriteTime(c.Destino):yyyy-MM-dd})"; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return $"{n}. {(c.Tipo == Clase.Carpeta ? "carpeta" : "archivo")} «{c.Nombre}» en {donde}{fecha}";
    }
    /// <summary>Abre la carpeta donde está, con la cosa ya elegida.</summary>
    public static void Mostrar(Cosa c) => Process.Start("explorer.exe", $"/select,\"{c.Destino}\"")?.Dispose();

    public static void Abrir(string destino)
    {
        if (destino.StartsWith("shell:")) { Process.Start("explorer.exe", destino)?.Dispose(); return; }
        Process.Start(new ProcessStartInfo(destino) { UseShellExecute = true })?.Dispose();
    }
}

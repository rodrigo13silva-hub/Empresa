using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Con qué habla Nexus: el parlante del computador o el celular que lo acompaña.</summary>
interface IVoz
{
    bool Sonando { get; }
    DateTime Termino { get; }
    string Ultimo { get; }
    Task<bool> Decir(string texto, float ritmo = 0);
    /// <summary>Lo que se dirá después, para que empiece sin esperar.</summary>
    void Adelantar(string texto, float ritmo);
    void Callar();
    void Tono(bool sube);
    Task Sonar(float[] x, int hz, CancellationToken fin);
}

/// <summary>
/// El celular antiguo, conectado por cable: escucha, entiende la voz, habla y muestra a Nexus, y el computador solo cumple.
/// El computador busca al celular con adb, la herramienta oficial de Android, así que no se abre nada hacia la red.
/// </summary>
sealed class Celular : IVoz, IDisposable
{
    const string App = "cl.nexus.personal", Mental = "/data/local/tmp/nexus", Carpeta = Mental + "/motores";
    const int Minima = 7; // La primera versión de la app que sabe acompañar al computador.
    const int Actual = 15; // La que viene con este programa: si el celular tiene una anterior, se le instala.
    static string ArchivoClave => Path.Combine(Datos.Carpeta, "celular.clave");

    /// <summary>El celular quedó listo para escuchar y hablar, o dejó de estarlo.</summary>
    public event Action<bool>? Cambio;
    public event Action<string, DateTime, float, Voz>? Frase;
    public event Action<bool, bool>? Hablando;
    /// <summary>La persona tocó «Volver» en el celular.</summary>
    public event Action? Adios;
    public bool EnUso { get; private set; }
    public Mente? Mente { get; private set; }
    /// <summary>Por qué no se pudo unir. Vacío si se logró.</summary>
    public Task<string> Union => union.Task;
    readonly TaskCompletionSource<string> union = new(TaskCreationOptions.RunContinuationsAsynchronously);
    readonly CancellationTokenSource fin = new();
    readonly ConcurrentDictionary<int, TaskCompletionSource<bool>> dichos = new();
    readonly bool vincular;
    string serie = "", adb = "", anotado = "";
    Enlace? enlace;
    Process? motor;
    bool instalado;
    int cuenta;

    /// <summary>vincular: la persona acaba de pedirlo, así que se le puede proponer la clave al celular.</summary>
    public Celular(bool vincular) => this.vincular = vincular;
    public void Partir() => _ = Task.Run(Cuidar);

    async Task Cuidar()
    {
        var espera = 3;
        while (!fin.IsCancellationRequested)
        {
            var motivo = "";
            try { motivo = await Unir(); if (motivo.Length == 0) espera = 3; }
            catch (Exception e) when (!fin.IsCancellationRequested) { motivo = $"No pude hablar con el celular. {e.Message}"; }
            catch (Exception) { }
            Soltar();
            if (motivo.Length > 0) { union.TrySetResult(motivo); if (motivo != anotado) Datos.Registro($"Celular: {motivo}"); anotado = motivo; }
            try { await Task.Delay(espera * 1000, fin.Token); } catch (OperationCanceledException) { }
            espera = Math.Min(espera * 2, 30);
        }
    }

    /// <summary>Une los dos equipos y se queda hasta que se corte. Devuelve qué faltó, o vacío si alcanzó a unirse.</summary>
    async Task<string> Unir()
    {
        adb = BuscarAdb() ?? "";
        if (adb.Length == 0) return "Me falta adb, la herramienta de Android, en este computador.";
        var (_, lista) = await Adb(20, "devices");
        var filas = lista.Split('\n').Select(l => l.Trim().Split('\t')).Where(p => p.Length == 2).ToList();
        var listos = filas.Where(p => p[1] == "device").Select(p => p[0]).ToList();
        if (listos.Count == 0) return filas.Any(p => p[1] == "unauthorized") ? "El celular pregunta si confía en este computador. Toca Permitir." : "No veo el celular en el cable.";
        // Una vez vinculado se usa siempre el mismo, aunque haya otro conectado.
        var suya = Datos.Ajustes.CelularSerie;
        if (suya.Length > 0 && !vincular) listos = [.. listos.Where(s => s == suya)];
        serie = "";
        foreach (var s in listos) { serie = s; if (await Version() >= 0) break; serie = ""; }
        if (serie.Length == 0) return suya.Length > 0 ? "El celular conectado no es el que vinculaste." : "Ese celular no tiene Nexus.";
        if (await Version() < Actual)
        {
            var apk = Path.Combine(Datos.Raiz, "..", "celular", "nexus.apk");
            if (!instalado && File.Exists(apk)) { instalado = true; await De(180, "install", "-r", apk); }
            if (await Version() < Minima) return "El Nexus del celular es antiguo y hay que actualizarlo.";
        }
        await De(20, "shell", "am", "start", "-n", $"{App}/.MandoActivity");
        var (_, puerto) = await De(20, "forward", "tcp:0", $"localabstract:{App}.mando");
        if (!int.TryParse(puerto.Trim(), out var n)) return "No pude abrir el paso por el cable.";
        try { return await Conversar(n); }
        finally { await De(10, "forward", "--remove", $"tcp:{n}"); }
    }

    async Task<string> Conversar(int puerto)
    {
        var clave = LeerClave();
        var (e, estado) = await Llamar(puerto, clave);
        if (estado == Enlace.Estado.SinVincular && vincular)
        {
            using (e)
            {
                clave = RandomNumberGenerator.GetBytes(32);
                using var tope = CancellationTokenSource.CreateLinkedTokenSource(fin.Token);
                tope.CancelAfter(TimeSpan.FromMinutes(2));
                if (!await e.Vincular(clave, tope.Token)) return "En el celular no se aceptó la unión.";
            }
            File.WriteAllBytes(ArchivoClave, ProtectedData.Protect(clave, null, DataProtectionScope.CurrentUser));
            Datos.Ajustes.CelularSerie = serie;
            Datos.GuardarAjustes();
            (e, estado) = await Llamar(puerto, clave);
        }
        if (estado != Enlace.Estado.Listo) { e.Dispose(); return estado == Enlace.Estado.SinVincular ? "Este celular todavía no está vinculado conmigo." : "El celular no contestó."; }
        enlace = e;
        union.TrySetResult("");
        anotado = "";
        Datos.Registro("Celular: unido");
        var preparar = Preparar();
        await e.Atender(Llega, TimeSpan.FromSeconds(16));
        Datos.Registro("Celular: se cortó");
        return "";
    }

    async Task<(Enlace, Enlace.Estado)> Llamar(int puerto, byte[]? clave)
    {
        // La app puede demorar en abrir: adb acepta la conexión igual, y la corta si nadie atiende.
        for (var i = 0; ; i++)
        {
            var c = new TcpClient { NoDelay = true };
            await c.ConnectAsync("127.0.0.1", puerto, fin.Token);
            var e = new Enlace(c.GetStream());
            using var tope = CancellationTokenSource.CreateLinkedTokenSource(fin.Token);
            tope.CancelAfter(8000);
            var r = Enlace.Estado.Rechazado;
            try { r = await e.Saludar(clave, tope.Token); } catch (Exception x) when (x is IOException or OperationCanceledException && !fin.IsCancellationRequested) { }
            if (r != Enlace.Estado.Rechazado || i >= 14) return (e, r);
            e.Dispose();
            await Task.Delay(1000, fin.Token);
        }
    }

    static byte[]? LeerClave()
    {
        try { return ProtectedData.Unprotect(File.ReadAllBytes(ArchivoClave), null, DataProtectionScope.CurrentUser); }
        catch (Exception e) when (e is IOException or CryptographicException) { return null; }
    }

    // Desde diciembre de 2026 el oído trae sus pesos en un archivo aparte. Un computador que lo bajó antes no lo tiene.
    static string[] Pesos() => File.Exists(Modelos.Ruta("oido/encoder.int8.weights")) ? ["oido/encoder.int8.weights"] : [];

    /// <summary>Le pasa por el cable los motores que ya están en este computador: así no gasta internet.</summary>
    async Task Preparar()
    {
        try
        {
            // Si cambian los motores, cambia la marca y se vuelven a copiar.
            string[] piezas = ["silencio.onnx", "oido/encoder.int8.onnx", "oido/decoder.int8.onnx", "oido/joiner.int8.onnx", "oido/tokens.txt", .. Pesos(), .. Directory.GetFiles(Modelos.Ruta("voz")).Select(f => "voz/" + Path.GetFileName(f)).Where(f => f.EndsWith(".onnx") || f.EndsWith(".bin") || f.EndsWith(".json"))];
            var marca = string.Join("-", piezas.Sum(p => new FileInfo(Modelos.Ruta(p)).Length), piezas.Length);
            var (_, esta) = await De(20, "shell", $"cat {Carpeta}/listo 2>/dev/null");
            if (esta.Trim() != marca)
            {
                await De(30, "shell", $"rm -f {Carpeta}/listo; mkdir -p {Carpeta}/oido {Carpeta}/voz");
                for (var i = 0; i < piezas.Length; i++)
                {
                    Mostrar("Preparándome", $"Recibo del computador mi oído y mi voz. {i * 100 / piezas.Length} %", 2);
                    var (c, dijo) = await De(900, "push", Modelos.Ruta(piezas[i]), $"{Carpeta}/{piezas[i]}");
                    if (c != 0) { Datos.Registro($"Celular: no pude pasar {piezas[i]}. {dijo}"); Mostrar("No pude prepararme", "Revisa que quede espacio en el celular", 1); return; }
                }
                await De(20, "shell", $"chmod -R a+rX {Mental} && echo {marca} > {Carpeta}/listo");
            }
            Mostrar("Preparándome", "Cargo el oído y la voz", 2);
            await PasarTimbre();
            await Enviar(new() { ["t"] = "motores" });
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or OperationCanceledException) { Datos.Registro($"Celular: {e.Message}"); }
    }

    /// <summary>Lo que distingue la voz de la persona. Va aparte de los otros motores, para no volver a copiarlos todos.</summary>
    async Task PasarTimbre()
    {
        var de = Modelos.Ruta(Modelos.Timbre);
        if (!File.Exists(de)) return;
        var (_, hay) = await De(20, "shell", $"stat -c %s {Carpeta}/{Modelos.Timbre} 2>/dev/null");
        if (hay.Trim() != $"{new FileInfo(de).Length}")
        {
            if ((await De(300, "push", de, $"{Carpeta}/{Modelos.Timbre}")).codigo != 0) { Datos.Registro("Celular: no pude pasar lo que distingue la voz"); return; }
            await De(20, "shell", $"chmod a+r {Carpeta}/{Modelos.Timbre}");
        }
        await Enviar(new() { ["t"] = "voz", ["huella"] = Lista(Datos.LeerVoz(true)) });
    }
    static JsonArray Lista(float[]? h) => new([.. (h ?? []).Select(v => (JsonNode)Math.Round((double)v, 5))]);
    /// <summary>Le cambia la huella de la voz de la persona. Vacía: deja de distinguirla. aprende: que mande la de cada frase.</summary>
    public async Task Voz(float[]? huella, bool aprende)
    {
        if (EnUso) await PasarTimbre(); // Pudo bajarse después de unirse.
        await Enviar(new() { ["t"] = "voz", ["huella"] = Lista(huella), ["aprende"] = aprende });
    }

    void Llega(JsonObject m)
    {
        try
        {
            switch ((string?)m["t"])
            {
                case "frase": Frase?.Invoke((string)m["texto"]!, DateTime.UtcNow.AddMilliseconds(-(double)m["hace"]!), (float)(double)m["fuerza"]!, new((string?)m["quien"] switch { "suya" => Quien.Suya, "otra" => Quien.Otra, _ => Quien.NoSe }, (float)((double?)m["nota"] ?? 0), m["huella"] is JsonArray h ? [.. h.Select(v => (float)(double)v!)] : null)); break;
                case "hablando": Hablando?.Invoke((bool)m["si"]!, (bool?)m["ajena"] == true); break;
                case "hablado": if (dichos.TryRemove((int)m["id"]!, out var d)) d.TrySetResult((bool)m["bien"]!); break;
                case "puede":
                    var si = (bool)m["si"]!;
                    if (si != EnUso) { EnUso = si; Datos.Registro(si ? $"Celular: escucha y habla por mí. {m["mide"]}" : "Celular: no puede escuchar"); Cambio?.Invoke(si); }
                    break;
                case "adios": Adios?.Invoke(); break;
                case "toque": Toque?.Invoke(); break;
                case "pulso": if (m["bateria"] is { } b) Bateria((int)b, (bool?)m["carga"] == true); break;
                case "registro": Datos.Registro($"Celular: {m["texto"]}"); break;
            }
        }
        catch (Exception e) when (e is InvalidOperationException or FormatException or NullReferenceException or ArgumentNullException) { Datos.Registro($"Celular, mensaje raro: {e.Message}"); }
    }

    /// <summary>Alguien tocó la pantalla del celular.</summary>
    public event Action? Toque;
    int nivel = -1;
    DateTime anotada;
    /// <summary>Por el cable del computador puede entrar menos corriente de la que gasta: queda anotado, para saber si aguanta la noche.</summary>
    void Bateria(int va, bool carga)
    {
        var baja = va <= 20 && (nivel > 20 || nivel < 0);
        nivel = va;
        if (!baja && DateTime.UtcNow - anotada < TimeSpan.FromMinutes(30)) return;
        anotada = DateTime.UtcNow;
        Datos.Registro($"Celular: batería {va} %{(carga ? "" : ", sin cargar")}");
        if (baja) Mostrar("Me queda poca batería", $"{va} %. Enchúfame a un puerto con más corriente", 1);
    }

    void Soltar()
    {
        enlace?.Dispose();
        enlace = null;
        PararMente();
        foreach (var k in dichos.Keys) if (dichos.TryRemove(k, out var d)) d.TrySetResult(false);
        if (EnUso) { EnUso = false; Cambio?.Invoke(false); }
    }

    async Task<bool> Enviar(JsonObject m)
    {
        if (enlace is not { } e) return false;
        try { await e.Enviar(m); return true; }
        catch (Exception x) when (x is IOException or ObjectDisposedException) { return false; }
    }

    // --- Hablar y mostrar ---
    public bool Sonando => !dichos.IsEmpty;
    public DateTime Termino { get; private set; }
    public string Ultimo { get; private set; } = "";

    async Task<bool> Pide(JsonObject m, TimeSpan tope, CancellationToken corte = default)
    {
        var id = Interlocked.Increment(ref cuenta);
        var listo = dichos[id] = new(TaskCreationOptions.RunContinuationsAsynchronously);
        m["id"] = id;
        try
        {
            if (!await Enviar(m)) return false;
            using (corte.Register(() => { listo.TrySetResult(false); Callar(); }))
                return await Task.WhenAny(listo.Task, Task.Delay(tope)) == listo.Task && await listo.Task;
        }
        finally { dichos.TryRemove(id, out _); Termino = DateTime.UtcNow; }
    }
    public async Task<bool> Decir(string texto, float ritmo = 0)
    {
        if (string.IsNullOrWhiteSpace(texto)) return true;
        Ultimo = texto;
        // Unas quince letras por segundo, con holgura para calcular la voz.
        return await Pide(new() { ["t"] = "decir", ["texto"] = texto, ["voz"] = Datos.Ajustes.Voz, ["ritmo"] = ritmo > 0 ? ritmo : Datos.Ajustes.Ritmo }, TimeSpan.FromSeconds(20 + texto.Length / 6.0));
    }
    public void Adelantar(string texto, float ritmo) => _ = Enviar(new() { ["t"] = "adelanta", ["texto"] = texto, ["voz"] = Datos.Ajustes.Voz, ["ritmo"] = ritmo });
    public void Callar()
    {
        _ = Enviar(new() { ["t"] = "callar" });
        foreach (var k in dichos.Keys) if (dichos.TryRemove(k, out var d)) d.TrySetResult(false);
    }
    /// <summary>Deja frases ya dichas en el celular, para que después suenen sin esperar.</summary>
    public void Guardar(params string[] frases) => _ = Enviar(new() { ["t"] = "guarda", ["frases"] = new JsonArray([.. frases.Select(f => (JsonNode)f)]), ["voz"] = Datos.Ajustes.Voz, ["ritmo"] = Datos.Ajustes.Ritmo });
    public void Tono(bool sube) => _ = Enviar(new() { ["t"] = "tono", ["sube"] = sube });
    public async Task Sonar(float[] x, int hz, CancellationToken fin)
    {
        var b = new byte[x.Length * 2];
        for (var i = 0; i < x.Length; i++) BitConverter.TryWriteBytes(b.AsSpan(i * 2), (short)(Math.Clamp(x[i], -1, 1) * 32767));
        // Una alarma no puede perderse: si el celular no la tocó, suena en el computador.
        if (!await Pide(new() { ["t"] = "sonido", ["hz"] = hz, ["datos"] = Convert.ToBase64String(b) }, TimeSpan.FromSeconds(6 + x.Length / hz), fin) && !fin.IsCancellationRequested) await Boca.Sonar(x, hz, fin);
    }

    /// <summary>luz: 0 en calma, 1 problema, 2 atento, 3 trabajando.</summary>
    public void Mostrar(string estado, string texto, int luz, List<string>? opciones = null) =>
        _ = Enviar(new() { ["t"] = "muestra", ["estado"] = estado, ["texto"] = texto, ["luz"] = luz, ["opciones"] = new JsonArray([.. (opciones ?? []).Select(o => JsonValue.Create(o))]) });
    public void Reposo(bool descansa) => _ = Enviar(new() { ["t"] = "reposo", ["descansa"] = descansa });

    // --- Pensar ---
    readonly HttpClient web = new() { Timeout = TimeSpan.FromSeconds(60) };
    /// <summary>Corre el modelo chico en el celular, si le alcanza la memoria y contesta a tiempo. Sin él, Nexus sigue con las órdenes que conoce.</summary>
    public async Task PrepararMente()
    {
        try
        {
            if (Datos.Ajustes.Mente == "no") return;
            var (_, dijo) = await De(20, "shell", $"grep MemTotal /proc/meminfo; df -k /data/local/tmp | tail -1; ls {Mental}/listo 2>/dev/null");
            var memoria = Regex.Match(dijo, @"MemTotal:\s+(\d+)") is { Success: true } m ? long.Parse(m.Groups[1].Value) / 1048576.0 : 0;
            var libre = Regex.Match(dijo, @"(\d+)\s+(\d+)\s+(\d+)\s+\d+%") is { Success: true } l ? long.Parse(l.Groups[3].Value) / 1048576.0 : 0;
            var esta = dijo.Contains($"{Mental}/listo");
            Datos.Registro($"Celular: {memoria:0.0} GB de memoria, {libre:0.0} GB libres");
            if (memoria < 5 || !esta && libre < 4.5) return;
            await Modelos.PrepararMenteCelular(_ => { });
            if (!esta)
            {
                await De(30, "shell", $"mkdir -p {Mental}/motor");
                if ((await De(300, "push", Modelos.Ruta("mente-celular") + "/.", $"{Mental}/motor")).codigo != 0) return;
                if ((await De(1800, "push", Modelos.Ruta(Modelos.Chica), $"{Mental}/mente.gguf")).codigo != 0) return;
                await De(20, "shell", $"chmod 755 {Mental}/motor/llama-server; touch {Mental}/listo");
            }
            if (enlace == null) return;
            // Solo atiende dentro del celular, y con una clave distinta en cada partida. Va por la entrada y no por los argumentos, que otros pueden ver.
            var clave = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
            const int puerto = 47813;
            var i = Orden("-s", serie, "shell");
            i.RedirectStandardInput = true;
            var p = motor = Process.Start(i)!;
            var salida = new Queue<string>();
            void Oye(object _, DataReceivedEventArgs e) { if (e.Data is { Length: > 0 } t) lock (salida) { salida.Enqueue(t); if (salida.Count > 60) salida.Dequeue(); } }
            p.OutputDataReceived += Oye;
            p.ErrorDataReceived += Oye;
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            // Al soltar el cable se cierra la entrada, y con ella el modelo: no queda gastando batería.
            await p.StandardInput.WriteAsync($"pkill -f {Mental}/motor/llama-server; cd {Mental}; export LLAMA_API_KEY={clave} LD_LIBRARY_PATH={Mental}/motor; {Mental}/motor/llama-server -m mente.gguf --host 127.0.0.1 --port {puerto} -c 6144 --parallel 1 --jinja --reasoning-budget 0 --no-webui -t 4 --no-warmup < /dev/null & M=$!; cat > /dev/null; kill $M; exit\n");
            await p.StandardInput.FlushAsync();
            var (_, paso) = await De(20, "forward", "tcp:0", $"tcp:{puerto}");
            web.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", clave);
            var url = $"http://127.0.0.1:{paso.Trim()}";
            var r = Stopwatch.StartNew();
            var listo = false;
            while (!listo && r.Elapsed < TimeSpan.FromMinutes(6) && !p.HasExited && enlace != null)
            {
                try { listo = (await web.GetAsync(url + "/health")).IsSuccessStatusCode; } catch (HttpRequestException) { }
                if (!listo) await Task.Delay(1000);
            }
            if (!listo) { lock (salida) File.WriteAllLines(Path.Combine(Datos.Carpeta, "mente-celular.log"), salida); Datos.Registro("Celular: el modelo no partió"); PararMente(); return; }
            var carga = r.ElapsedMilliseconds;
            var mente = new Mente(web, url);
            // La primera vez lee todas las instrucciones, y después solo lo nuevo. Lo que importa es la segunda.
            var demora = new List<long>();
            foreach (var frase in new[] { "hola", "está muy fuerte esto", "por qué el cielo es azul" })
            {
                r.Restart();
                var bien = true;
                try { using var tope = new CancellationTokenSource(TimeSpan.FromMinutes(4)); await mente.Pensar(frase, "", tope.Token); } catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { bien = false; }
                demora.Add(bien ? r.ElapsedMilliseconds : 999999); // Fallar al tiro no es ser rápido.
            }
            var sirve = demora[1] < 15000;
            Datos.Registro($"Celular: modelo listo en {carga} ms. Respuestas: {string.Join(", ", demora)} ms. {(sirve ? "Se usa" : "Es muy lento y no se usa")}");
            if (sirve && enlace != null) Mente = mente; else PararMente();
        }
        catch (Exception e) when (e is IOException or HttpRequestException or InvalidDataException or InvalidOperationException or OperationCanceledException or System.ComponentModel.Win32Exception) { Datos.Registro($"Celular, modelo: {e.Message}"); PararMente(); }
    }
    void PararMente()
    {
        Mente = null;
        try { motor?.Kill(); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        motor = null;
    }

    // --- adb ---
    /// <summary>Para las pruebas: qué programa hace de adb.</summary>
    public static string? AdbFijo;
    static string? BuscarAdb()
    {
        if (AdbFijo != null) return AdbFijo;
        if (File.Exists(Datos.Ajustes.Adb)) return Datos.Ajustes.Adb;
        var lugares = new List<string>();
        foreach (var p in Process.GetProcessesByName("adb")) using (p) try { if (p.MainModule?.FileName is { } f) lugares.Add(f); } catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { }
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        foreach (var raiz in new[] { Path.Combine(local, "Android", "Sdk"), Environment.GetEnvironmentVariable("ANDROID_HOME"), Environment.GetEnvironmentVariable("ANDROID_SDK_ROOT"), @"C:\", Path.Combine(Datos.Raiz, ".."), Path.Combine(Datos.Raiz, "..", "celular") })
            if (!string.IsNullOrEmpty(raiz)) lugares.Add(Path.Combine(raiz, "platform-tools", "adb.exe"));
        lugares.AddRange((Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries).Select(d => Path.Combine(d.Trim('"'), "adb.exe")));
        var paquetes = Path.Combine(local, "Microsoft", "WinGet", "Packages");
        if (Directory.Exists(paquetes)) lugares.AddRange(Directory.GetDirectories(paquetes, "Google.PlatformTools*").Select(d => Path.Combine(d, "platform-tools", "adb.exe")));
        if (lugares.FirstOrDefault(File.Exists) is not { } halla) return null;
        Datos.Ajustes.Adb = halla;
        Datos.GuardarAjustes();
        return halla;
    }
    ProcessStartInfo Orden(params string[] a)
    {
        var i = new ProcessStartInfo(adb) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var x in a) i.ArgumentList.Add(x);
        return i;
    }
    Task<(int codigo, string dijo)> De(int segundos, params string[] a) => Adb(segundos, ["-s", serie, .. a]);
    async Task<(int codigo, string dijo)> Adb(int segundos, params string[] a)
    {
        using var p = Process.Start(Orden(a))!;
        using var tope = new CancellationTokenSource(TimeSpan.FromSeconds(segundos));
        // El servicio de adb queda abierto y puede heredar la salida: se espera al programa, no al fin de lo que escribe.
        var dijo = new System.Text.StringBuilder();
        void Oye(object _, DataReceivedEventArgs e) { if (e.Data != null) lock (dijo) dijo.Append(e.Data).Append('\n'); }
        p.OutputDataReceived += Oye;
        p.ErrorDataReceived += Oye;
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        var salio = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        p.EnableRaisingEvents = true;
        p.Exited += (_, _) => salio.TrySetResult();
        if (p.HasExited) salio.TrySetResult();
        if (await Task.WhenAny(salio.Task, Task.Delay(-1, tope.Token)) != salio.Task) { try { p.Kill(); } catch (InvalidOperationException) { } return (-1, "No respondió a tiempo"); }
        await Task.WhenAny(p.WaitForExitAsync(), Task.Delay(500));
        lock (dijo) return (p.ExitCode, dijo.ToString());
    }
    async Task<int> Version()
    {
        var (_, d) = await De(20, "shell", "dumpsys", "package", App);
        return Regex.Match(d, @"versionCode=(\d+)") is { Success: true } m ? int.Parse(m.Groups[1].Value) : -1;
    }

    public void Dispose()
    {
        fin.Cancel();
        _ = Task.Run(async () => { await Enviar(new() { ["t"] = "adios" }); Soltar(); });
    }
}

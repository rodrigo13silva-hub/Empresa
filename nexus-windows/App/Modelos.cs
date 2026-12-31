using System.Net.Http;
using System.Security.Cryptography;
using SharpCompress.Readers;

namespace Nexus;

/// <summary>Los motores de oído y voz: gratis, se bajan una sola vez y después funcionan sin internet.</summary>
static class Modelos
{
    const string Base = "https://github.com/k2-fsa/sherpa-onnx/releases/download/";
    public static readonly string Carpeta = Directory.CreateDirectory(Path.Combine(Datos.Raiz, "..", "motores")).FullName;
    record Pieza(string Nombre, string Url, string Huella);
    static readonly Pieza[] Piezas =
    [
        // Los autores reemplazan este archivo sin cambiarle el nombre (el 24 y el 25 de diciembre de 2026). Antes de poner una huella nueva, comparar que entienda igual.
        new("oido", Base + "asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2", "45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d"),
        new("voz", Base + "tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2", "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427"),
        new("silencio.onnx", Base + "asr-models/silero_vad.onnx", "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6"),
    ];
    // Para saber quién habla: 3D-Speaker CAM++ (Apache 2.0). No hace falta para partir, y por eso va aparte.
    public const string Timbre = "timbre.onnx";
    static readonly Pieza Voces = new(Timbre, Base + "speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx", "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b");
    public static Task PrepararTimbre(Action<string> avisa) => Traer([Voces], avisa);
    // Para entender frases libres. El motor es llama.cpp (MIT) y los modelos son abiertos (Apache 2.0).
    public const string Grande = "mente-grande.gguf", Chica = "mente-chica.gguf";
    static readonly Pieza Motor = new("mente", "https://github.com/ggml-org/llama.cpp/releases/download/b12939/llama-b12939-bin-win-vulkan-x64.zip", "c12b1deb323c3ec7158d6c16184fcd701b7da2ec5ad1c7d929c50931d3c14edf");
    static readonly Pieza MotorCelular = new("mente-celular", "https://github.com/ggml-org/llama.cpp/releases/download/b12939/llama-b12939-bin-android-arm64.tar.gz", "d184c4340da71794fa2a0b3e0dd979ca67816fc1866172a5e5392ad286eaf19d");
    static readonly Pieza[] Mentes = [new(Grande, "https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/resolve/bfc15c382204943c3a8fff0c750b94ae2364d7a3/gemma-4-E4B-it-Q4_K_M.gguf", "85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87"), new(Chica, "https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-Q4_K_M.gguf", "740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8")];
    public static string Ruta(string pieza) => Path.Combine(Carpeta, pieza);
    static bool Suelta(Pieza p) => p.Nombre.EndsWith(".onnx") || p.Nombre.EndsWith(".gguf");
    static bool Esta(Pieza p) => Suelta(p) ? File.Exists(Ruta(p.Nombre)) : Directory.Exists(Ruta(p.Nombre));
    public static bool Listos => Piezas.All(Esta);

    public static Task Preparar(Action<string> avisa) => Traer(Piezas, avisa);
    public static async Task PrepararMente(string modelo, Action<string> avisa)
    {
        Pieza[] faltan = [.. new[] { Motor, Mentes.First(m => m.Nombre == modelo) }.Where(p => !Esta(p))];
        if (faltan.Length == 0) return;
        var libre = new DriveInfo(Path.GetPathRoot(Carpeta)!).AvailableFreeSpace;
        if (libre < 8_000_000_000) throw new IOException($"Faltan {(8_000_000_000 - libre) / 1_000_000_000.0:0.0} GB libres para bajar el modelo");
        await Traer(faltan, avisa);
    }
    /// <summary>El mismo modelo chico, con el motor hecho para Android.</summary>
    public static Task PrepararMenteCelular(Action<string> avisa) => Traer([MotorCelular, Mentes.First(m => m.Nombre == Chica)], avisa);
    static async Task Traer(Pieza[] piezas, Action<string> avisa)
    {
        using var web = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        web.DefaultRequestHeaders.UserAgent.ParseAdd("Nexus/1.0");
        foreach (var p in piezas.Where(p => !Esta(p)))
        {
            var archivo = Ruta(p.Nombre + ".bajando");
            var que = p.Nombre switch { "oido" => "el oído", "voz" => "la voz", Timbre => "lo que distingue tu voz", "mente" or "mente-celular" => "el motor para pensar", Grande or Chica => "el cerebro", _ => "el detector de voz" };
            for (var intento = 1; ; intento++)
            {
                try { await Bajar(web, p, archivo, n => avisa($"Bajando {que}: {n}")); break; }
                catch (Exception e) when (e is HttpRequestException or IOException && intento < 6)
                {
                    Datos.Registro($"Descarga de {p.Nombre}, intento {intento}: {e.Message}");
                    avisa("Se cortó la descarga. Sigo en unos segundos.");
                    await Task.Delay(5000 * intento);
                }
            }
            avisa($"Revisando {que}");
            string huella;
            await using (var f = File.OpenRead(archivo)) huella = Convert.ToHexStringLower(await SHA256.HashDataAsync(f));
            if (huella != p.Huella) { File.Delete(archivo); throw new InvalidDataException($"La descarga de {que} llegó dañada."); }
            if (Suelta(p)) { File.Move(archivo, Ruta(p.Nombre), true); continue; }
            avisa($"Instalando {que}");
            await Task.Run(() => Abrir(archivo, Ruta(p.Nombre)));
            File.Delete(archivo);
        }
    }

    // Retoma donde quedó si se corta.
    static async Task Bajar(HttpClient web, Pieza p, string archivo, Action<string> avisa)
    {
        var desde = File.Exists(archivo) ? new FileInfo(archivo).Length : 0;
        using var pide = new HttpRequestMessage(HttpMethod.Get, p.Url);
        if (desde > 0) pide.Headers.Range = new(desde, null);
        using var r = await web.SendAsync(pide, HttpCompletionOption.ResponseHeadersRead);
        if (desde > 0 && r.StatusCode == System.Net.HttpStatusCode.RequestedRangeNotSatisfiable) return; // Ya estaba completo.
        r.EnsureSuccessStatusCode();
        if (r.StatusCode != System.Net.HttpStatusCode.PartialContent) desde = 0;
        var total = desde + (r.Content.Headers.ContentLength ?? 0);
        await using var de = await r.Content.ReadAsStreamAsync();
        await using var a = new FileStream(archivo, desde > 0 ? FileMode.Append : FileMode.Create);
        var buf = new byte[1 << 17];
        var dicho = -1L;
        while (true)
        {
            using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            int n;
            try { n = await de.ReadAsync(buf, limite.Token); } catch (OperationCanceledException) { throw new IOException("Sin respuesta"); }
            if (n == 0) break;
            await a.WriteAsync(buf.AsMemory(0, n));
            desde += n;
            var pct = total > 0 ? desde * 100 / total : 0;
            if (pct != dicho) { dicho = pct; avisa($"{pct} % de {total / 1_000_000} MB"); }
        }
        if (total > 0 && desde < total) throw new IOException("Se cortó");
    }

    static void Abrir(string archivo, string destino)
    {
        var temporal = destino + ".abriendo";
        if (Directory.Exists(temporal)) Directory.Delete(temporal, true);
        Directory.CreateDirectory(temporal);
        using (var f = File.OpenRead(archivo))
        using (var r = ReaderFactory.OpenReader(f))
        {
            while (r.MoveToNextEntry())
            {
                if (r.Entry.IsDirectory || r.Entry.Key is not { } clave) continue;
                // Solo los archivos del motor, sin carpetas: así ninguna ruta rara puede salir de aquí.
                var nombre = Path.GetFileName(clave.Replace('\\', '/'));
                if (nombre.Length == 0 || clave.Contains("test_wavs")) continue;
                using var salida = File.Create(Path.Combine(temporal, nombre));
                r.WriteEntryTo(salida);
            }
        }
        Directory.Move(temporal, destino);
    }
}

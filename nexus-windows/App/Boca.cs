using System.Collections;
using System.Collections.Concurrent;
using NAudio.Wave;
using SherpaOnnx;

namespace Nexus;

/// <summary>La misma voz natural del celular, calculada en el computador.</summary>
sealed class Boca : IVoz, IDisposable
{
    readonly OfflineTts motor;
    readonly SemaphoreSlim turno = new(1);
    bool suelto;
    CancellationTokenSource corte = new();
    /// <summary>Hasta cuándo puede quedar su propia voz en el aire.</summary>
    public DateTime Termino { get; private set; }
    public bool Sonando { get; private set; }
    public string Ultimo { get; private set; } = "";

    public Boca()
    {
        var c = new OfflineTtsConfig();
        c.Model.Supertonic.DurationPredictor = V("duration_predictor.int8.onnx");
        c.Model.Supertonic.TextEncoder = V("text_encoder.int8.onnx");
        c.Model.Supertonic.VectorEstimator = V("vector_estimator.int8.onnx");
        c.Model.Supertonic.Vocoder = V("vocoder.int8.onnx");
        c.Model.Supertonic.TtsJson = V("tts.json");
        c.Model.Supertonic.UnicodeIndexer = V("unicode_indexer.bin");
        c.Model.Supertonic.VoiceStyle = V("voice.bin");
        c.Model.NumThreads = Math.Clamp(Environment.ProcessorCount / 3, 2, 4);
        motor = new(c);
        static string V(string n) => Modelos.Ruta("voz/" + n);
    }

    public (float[] muestras, int hertz) Calcular(string texto, float ritmo = 0)
    {
        var g = new OfflineTtsGenerationConfig { Sid = Datos.Ajustes.Voz, Speed = ritmo > 0 ? ritmo : Datos.Ajustes.Ritmo, NumSteps = 6, Extra = new Hashtable { ["lang"] = "es" } };
        float[] x;
        int hertz;
        lock (motor) // De a uno: adelantar lo que sigue no puede cruzarse con lo que se dice ahora.
        {
            if (suelto) return ([], 44100);
            var a = motor.GenerateWithConfig(texto, g, null!);
            (x, hertz) = (a.Samples, a.SampleRate);
            a.Dispose();
        }
        // Todas las frases al mismo volumen, sin saturar.
        var tope = Math.Max(1e-4f, x.Length == 0 ? 0 : x.Max(Math.Abs));
        var medio = Math.Max(1e-4f, (float)Math.Sqrt(x.Sum(v => (double)v * v) / Math.Max(1, x.Length)));
        var fuerza = Math.Min(0.95f / tope, 0.13f / medio);
        for (var i = 0; i < x.Length; i++) x[i] *= fuerza;
        return (x, hertz);
    }

    /// <summary>Un trozo listo para ir pegado al siguiente: sin silencio en los bordes y con la pausa que pide su último signo.</summary>
    (float[] muestras, int hertz) Trozo(string parte, float ritmo, bool ultimo)
    {
        var (x, hz) = Calcular(parte, ritmo);
        x = Corrido.Limpiar(x, hz, parte);
        if (!ultimo) Array.Resize(ref x, x.Length + (int)(hz * Corrido.Pausa(parte) / (ritmo > 0 ? ritmo : Datos.Ajustes.Ritmo)));
        return (x, hz);
    }

    // El comienzo de lo que se leerá después, para que tampoco haya silencio entre un párrafo y otro.
    (string texto, float ritmo)? pedido;
    (string texto, float ritmo, Task<(float[], int)> audio)? listo;
    public void Adelantar(string texto, float ritmo)
    {
        pedido = (texto, ritmo);
        if (!Sonando) Preparar();
    }
    void Preparar()
    {
        if (pedido is not { } p || Corrido.Partes(p.texto) is not [var primera, .. var resto]) return;
        pedido = null;
        listo = (p.texto, p.ritmo, Task.Run(() => Trozo(primera, p.ritmo, resto.Count == 0)));
    }

    /// <summary>Calcula el texto por trozos y los va dejando en la fila, siempre adelantado a lo que suena.</summary>
    public async Task Llenar(Fila fila, string texto, float ritmo, CancellationToken fin)
    {
        try
        {
            var partes = Corrido.Partes(texto);
            var antes = listo is { } l && l.texto == texto && l.ritmo == ritmo ? l.audio : null;
            listo = null;
            for (var i = 0; i < partes.Count && !fin.IsCancellationRequested; i++)
            {
                var (parte, ultimo) = (partes[i], i == partes.Count - 1);
                var (x, hz) = i == 0 && antes != null ? await antes : await Task.Run(() => Trozo(parte, ritmo, ultimo));
                fila.Agregar(x, hz);
                while (fila.Esperando >= 3 && !fin.IsCancellationRequested) await Task.Delay(30);
            }
        }
        finally { fila.Cerrar(); }
    }

    public void Callar() { pedido = null; corte.Cancel(); }
    void IVoz.Tono(bool sube) => Tono(sube);
    Task IVoz.Sonar(float[] x, int hz, CancellationToken fin) => Sonar(x, hz, fin);
    /// <summary>Devuelve la memoria del motor cuando otro equipo habla por el computador.</summary>
    public async void Dispose() { Callar(); await turno.WaitAsync(); lock (motor) { suelto = true; motor.Dispose(); } }

    /// <summary>Dice un texto de corrido. Devuelve si alcanzó a terminar.</summary>
    public async Task<bool> Decir(string texto, float ritmo = 0)
    {
        if (string.IsNullOrWhiteSpace(texto)) return true;
        await turno.WaitAsync();
        if (corte.IsCancellationRequested) corte = new();
        var fin = corte.Token;
        var llena = Task.CompletedTask;
        try
        {
            Sonando = true;
            Ultimo = texto;
            var fila = new Fila();
            llena = Llenar(fila, texto, ritmo, fin); // Se espera siempre: el motor no se puede soltar mientras calcula.
            if (await fila.Empezo && !fin.IsCancellationRequested)
            {
                var suena = Tocar(fila, fin);
                await llena;
                if (!fin.IsCancellationRequested) Preparar();
                await suena;
            }
            await llena;
            return !fin.IsCancellationRequested;
        }
        catch (Exception e) { Datos.Registro($"Voz: {e.Message}"); return false; }
        finally { try { await llena; } catch (Exception) { } Sonando = false; Termino = DateTime.UtcNow; turno.Release(); }
    }

    public static Task Sonar(float[] x, int hz, CancellationToken fin)
    {
        if (x.Length == 0) return Task.CompletedTask;
        var fila = new Fila();
        fila.Agregar(x, hz);
        fila.Cerrar();
        return Tocar(fila, fin);
    }
    static async Task Tocar(Fila fila, CancellationToken fin)
    {
        using var parlante = new WaveOutEvent { DesiredLatency = 120 };
        var listo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        parlante.PlaybackStopped += (_, _) => listo.TrySetResult();
        parlante.Init(fila);
        parlante.Play();
        using (fin.Register(() => listo.TrySetResult())) await listo.Task;
        parlante.Stop();
    }

    /// <summary>Un tono corto: agudo cuando escucha, grave cuando termina o no pudo.</summary>
    public static void Tono(bool sube)
    {
        const int hz = 24000;
        var x = new float[(int)(hz * 0.2)];
        for (var i = 0; i < x.Length; i++)
        {
            var f = i < x.Length * 0.45 ? (sube ? 660 : 520) : (sube ? 880 : 390);
            x[i] = 0.14f * MathF.Sin(2 * MathF.PI * f * i / hz) * MathF.Min(1, (x.Length - i) / (hz * 0.06f));
        }
        _ = Task.Run(async () => { try { await Sonar(x, hz, CancellationToken.None); } catch (Exception e) { Datos.Registro($"Tono: {e.Message}"); } });
    }
}

/// <summary>El audio que va sonando sin cortes mientras se calcula lo que sigue. Si el cálculo se atrasa, calla y continúa.</summary>
sealed class Fila : IWaveProvider
{
    readonly ConcurrentQueue<byte[]> trozos = new();
    readonly TaskCompletionSource<bool> empezo = new(TaskCreationOptions.RunContinuationsAsynchronously);
    volatile bool cerrada;
    byte[] actual = [];
    int va;
    public WaveFormat WaveFormat { get; private set; } = new(44100, 16, 1);
    /// <summary>Se cumple con el primer trozo, o con falso si no hubo ninguno.</summary>
    public Task<bool> Empezo => empezo.Task;
    public int Esperando => trozos.Count;

    public void Agregar(float[] x, int hz)
    {
        if (x.Length == 0) return;
        var b = new byte[x.Length * 2];
        for (var i = 0; i < x.Length; i++) BitConverter.TryWriteBytes(b.AsSpan(i * 2), (short)(Math.Clamp(x[i], -1, 1) * 32767));
        if (!empezo.Task.IsCompleted) WaveFormat = new(hz, 16, 1);
        trozos.Enqueue(b);
        empezo.TrySetResult(true);
    }
    public void Cerrar() { cerrada = true; empezo.TrySetResult(false); }

    public int Read(byte[] destino, int desde, int cuantos)
    {
        var puestos = 0;
        while (puestos < cuantos)
        {
            if (va == actual.Length)
            {
                var ultima = cerrada; // Antes de mirar la fila: lo que se agregó justo antes de cerrar también suena.
                if (trozos.TryDequeue(out var otro)) { (actual, va) = (otro, 0); continue; }
                if (ultima) return puestos;
                Array.Clear(destino, desde + puestos, cuantos - puestos);
                return cuantos;
            }
            var n = Math.Min(cuantos - puestos, actual.Length - va);
            Buffer.BlockCopy(actual, va, destino, desde + puestos, n);
            va += n;
            puestos += n;
        }
        return puestos;
    }
}

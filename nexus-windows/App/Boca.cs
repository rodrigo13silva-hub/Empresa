using System.Collections;
using NAudio.Wave;
using SherpaOnnx;

namespace Nexus;

/// <summary>La misma voz natural del celular, calculada en el computador.</summary>
sealed class Boca : IVoz, IDisposable
{
    readonly OfflineTts motor;
    readonly SemaphoreSlim turno = new(1);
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
        var a = motor.GenerateWithConfig(texto, g, null!);
        var x = a.Samples;
        // Todas las frases al mismo volumen, sin saturar.
        var tope = Math.Max(1e-4f, x.Length == 0 ? 0 : x.Max(Math.Abs));
        var medio = Math.Max(1e-4f, (float)Math.Sqrt(x.Sum(v => (double)v * v) / Math.Max(1, x.Length)));
        var fuerza = Math.Min(0.95f / tope, 0.13f / medio);
        for (var i = 0; i < x.Length; i++) x[i] *= fuerza;
        var hertz = a.SampleRate;
        a.Dispose();
        return (x, hertz);
    }

    public void Callar() => corte.Cancel();
    void IVoz.Tono(bool sube) => Tono(sube);
    Task IVoz.Sonar(float[] x, int hz, CancellationToken fin) => Sonar(x, hz, fin);
    /// <summary>Devuelve la memoria del motor cuando otro equipo habla por el computador.</summary>
    public async void Dispose() { Callar(); await turno.WaitAsync(); motor.Dispose(); }

    /// <summary>Dice un texto. Devuelve si alcanzó a terminar.</summary>
    public async Task<bool> Decir(string texto, float ritmo = 0)
    {
        if (string.IsNullOrWhiteSpace(texto)) return true;
        await turno.WaitAsync();
        if (corte.IsCancellationRequested) corte = new();
        var fin = corte.Token;
        Task<(float[], int)> sigue = Task.FromResult((Array.Empty<float>(), 0));
        try
        {
            Sonando = true;
            Ultimo = texto;
            // Por frases, para empezar a hablar antes.
            var partes = System.Text.RegularExpressions.Regex.Split(texto.Trim(), @"(?<=[.!?…])\s+");
            sigue = Task.Run(() => Calcular(partes[0], ritmo)); // Se espera siempre: el motor no se puede soltar mientras calcula.
            for (var i = 0; i < partes.Length; i++)
            {
                var (x, hz) = await sigue;
                if (fin.IsCancellationRequested) return false;
                if (i + 1 < partes.Length) { var otra = partes[i + 1]; sigue = Task.Run(() => Calcular(otra, ritmo)); }
                await Sonar(x, hz, fin);
                if (fin.IsCancellationRequested) return false;
            }
            return true;
        }
        catch (Exception e) { Datos.Registro($"Voz: {e.Message}"); return false; }
        finally { try { await sigue; } catch (Exception) { } Sonando = false; Termino = DateTime.UtcNow; turno.Release(); }
    }

    public static async Task Sonar(float[] x, int hz, CancellationToken fin)
    {
        if (x.Length == 0) return;
        var bytes = new byte[x.Length * 2];
        for (var i = 0; i < x.Length; i++) BitConverter.TryWriteBytes(bytes.AsSpan(i * 2), (short)(Math.Clamp(x[i], -1, 1) * 32767));
        using var fuente = new RawSourceWaveStream(new MemoryStream(bytes), new WaveFormat(hz, 16, 1));
        using var parlante = new WaveOutEvent { DesiredLatency = 120 };
        var listo = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        parlante.PlaybackStopped += (_, _) => listo.TrySetResult();
        parlante.Init(fuente);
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

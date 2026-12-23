using System.Collections.Concurrent;
using NAudio.Wave;
using SherpaOnnx;

namespace Nexus;

/// <summary>Escucha el micrófono sin parar y entrega cada frase como texto. Todo ocurre dentro del computador y el audio no se guarda.</summary>
sealed class Oido : IDisposable
{
    const int Hertz = 16000;
    readonly BlockingCollection<float[]> cola = new(400);
    readonly VoiceActivityDetector vad;
    readonly OfflineRecognizer motor;
    WaveInEvent? mic;
    volatile bool cerrado;
    /// <summary>El texto, cuándo empezó a decirse y con qué fuerza llegó.</summary>
    public event Action<string, DateTime, float>? Frase;
    public event Action<bool>? Hablando;
    public event Action<string>? Problema;

    public Oido()
    {
        var v = new VadModelConfig { SampleRate = Hertz, NumThreads = 1 };
        v.SileroVad.Model = Modelos.Ruta("silencio.onnx");
        v.SileroVad.Threshold = 0.5f;
        v.SileroVad.MinSilenceDuration = 0.65f;
        v.SileroVad.MinSpeechDuration = 0.2f;
        v.SileroVad.MaxSpeechDuration = 25;
        vad = new(v, 60);
        var r = new OfflineRecognizerConfig();
        r.ModelConfig.Transducer.Encoder = Modelos.Ruta("oido/encoder.int8.onnx");
        r.ModelConfig.Transducer.Decoder = Modelos.Ruta("oido/decoder.int8.onnx");
        r.ModelConfig.Transducer.Joiner = Modelos.Ruta("oido/joiner.int8.onnx");
        r.ModelConfig.Tokens = Modelos.Ruta("oido/tokens.txt");
        r.ModelConfig.ModelType = "nemo_transducer";
        r.ModelConfig.NumThreads = Math.Clamp(Environment.ProcessorCount / 3, 2, 4);
        motor = new(r);
        new Thread(Trabajar) { IsBackground = true, Name = "oido" }.Start();
    }

    public string Transcribir(float[] muestras, int hertz = Hertz)
    {
        using var s = motor.CreateStream();
        s.AcceptWaveform(hertz, muestras);
        motor.Decode(s);
        return s.Result.Text.Trim();
    }

    public void AbrirMicrofono()
    {
        if (cerrado) return;
        try
        {
            var m = new WaveInEvent { WaveFormat = new(Hertz, 16, 1), BufferMilliseconds = 40 };
            m.DataAvailable += (_, e) => Recibir(e.Buffer, e.BytesRecorded);
            m.RecordingStopped += (_, e) =>
            {
                m.Dispose();
                if (cerrado || mic != m) return;
                mic = null;
                Problema?.Invoke("Se desconectó el micrófono. Lo busco de nuevo.");
                _ = Reintentar();
            };
            mic = m;
            m.StartRecording();
            Problema?.Invoke("");
        }
        catch (Exception e)
        {
            mic = null;
            Datos.Registro($"Micrófono: {e.Message}");
            Problema?.Invoke("No encuentro el micrófono. Revisa que esté conectado y permitido en Windows.");
            _ = Reintentar();
        }
    }
    async Task Reintentar() { await Task.Delay(4000); if (mic == null) AbrirMicrofono(); }

    public void Recibir(byte[] pcm, int largo)
    {
        var x = new float[largo / 2];
        for (var i = 0; i < x.Length; i++) x[i] = BitConverter.ToInt16(pcm, i * 2) / 32768f;
        cola.TryAdd(x); // Si el computador no alcanza, se pierde audio en vez de acumular atraso.
    }

    void Trabajar()
    {
        var resto = new List<float>();
        var hablaba = false;
        try
        {
            foreach (var trozo in cola.GetConsumingEnumerable())
            {
                resto.AddRange(trozo);
                while (resto.Count >= 512)
                {
                    vad.AcceptWaveform([.. resto.GetRange(0, 512)]);
                    resto.RemoveRange(0, 512);
                }
                var habla = vad.IsSpeechDetected();
                if (habla && !hablaba) { hablaba = true; Hablando?.Invoke(true); }
                while (!vad.IsEmpty())
                {
                    var muestras = vad.Front().Samples;
                    vad.Pop();
                    var empezo = DateTime.UtcNow.AddSeconds(-(double)muestras.Length / Hertz - 0.65);
                    try
                    {
                        var texto = Transcribir(muestras);
                        if (texto.Length > 0) Frase?.Invoke(texto, empezo, Fuerza(muestras));
                    }
                    catch (Exception e) { Datos.Registro($"Oído: {e}"); }
                }
                // El fin se avisa después de entregar el texto: así nadie cree que hubo silencio mientras se transcribe.
                if (!habla && hablaba) { hablaba = false; Hablando?.Invoke(false); }
            }
        }
        catch (ObjectDisposedException) { }
    }

    // La fuerza de los tramos con voz, sin que cuenten las pausas.
    static float Fuerza(float[] x)
    {
        var tramos = x.Chunk(800).Select(c => MathF.Sqrt(c.Sum(v => v * v) / c.Length)).OrderDescending().ToArray();
        return tramos.Length == 0 ? 0 : tramos[tramos.Length / 4];
    }

    public void Dispose()
    {
        cerrado = true;
        mic?.StopRecording();
        cola.CompleteAdding();
    }
}

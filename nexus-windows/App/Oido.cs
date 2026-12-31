using System.Collections.Concurrent;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using SherpaOnnx;

namespace Nexus;

/// <summary>De quién es la voz de una frase y cuánto se parece a la de la persona. Huella: solo mientras la está enseñando.</summary>
readonly record struct Voz(Quien Quien, float Nota = 0, float[]? Huella = null);

/// <summary>Escucha el micrófono sin parar y entrega cada frase como texto. Todo ocurre dentro del computador y el audio no se guarda.</summary>
sealed class Oido : IDisposable
{
    const int Hertz = 16000;
    const float Pausa = 0.6f; // De 70 órdenes suyas, una sola traía una pausa adentro. Si parte una frase, Turno la vuelve a unir.
    const float PausaCorta = 0.25f; // Mientras habla Nexus.
    readonly BlockingCollection<(float[] x, DateTime llego)> cola = new(400);
    readonly VoiceActivityDetector paciente, atento;
    readonly OfflineRecognizer motor;
    IWaveIn? mic;
    int fallas; // Seguidas. Un corte corto se arregla solo y no se muestra.
    volatile bool cerrado;
    /// <summary>El texto, cuándo empezó a decirse, con qué fuerza llegó y de quién es la voz.</summary>
    public event Action<string, DateTime, float, Voz>? Frase;
    /// <summary>
    /// Si Nexus está hablando. Lee de corrido, con pausas cortas, y por los parlantes el micrófono también lo oye a él:
    /// ahí se corta en cada punto, para que «Nexus, alto» no espere a que termine el párrafo.
    /// </summary>
    public Func<bool>? HablaNexus { private get; set; }
    /// <summary>Si suena una voz, y si se nota que no es la de la persona.</summary>
    public event Action<bool, bool>? Hablando;
    public event Action<string>? Problema;

    // Quién habla. Llega después de partir: se baja aparte, y sin él todo sigue como siempre.
    SpeakerEmbeddingExtractor? voces;
    readonly Timbre timbre;
    /// <summary>La persona está enseñando su voz: cada frase sale con su huella.</summary>
    public volatile bool Aprende;
    public float[]? Mia { get => timbre.Mia; set => timbre.Mia = value; }
    public bool Distingue => voces != null;
    public void Distinguir()
    {
        if (voces != null || !File.Exists(Modelos.Ruta(Modelos.Timbre))) return;
        var c = new SpeakerEmbeddingExtractorConfig { Model = Modelos.Ruta(Modelos.Timbre), NumThreads = 1 };
        voces = new(c);
    }
    float[]? Huella(float[] x)
    {
        if (voces is not { } v) return null;
        using var s = v.CreateStream();
        s.AcceptWaveform(Hertz, x);
        s.InputFinished();
        return v.IsReady(s) ? v.Compute(s) : null;
    }

    public Oido()
    {
        timbre = new(Huella);
        var v = new VadModelConfig { SampleRate = Hertz, NumThreads = 1 };
        v.SileroVad.Model = Modelos.Ruta("silencio.onnx");
        v.SileroVad.Threshold = 0.5f;
        v.SileroVad.MinSpeechDuration = 0.2f;
        v.SileroVad.MinSilenceDuration = Pausa;
        v.SileroVad.MaxSpeechDuration = 25;
        paciente = new(v, 60);
        v.SileroVad.MinSilenceDuration = PausaCorta;
        v.SileroVad.MaxSpeechDuration = 7;
        atento = new(v, 60);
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
            // Si una forma de abrirlo falla, la vuelta siguiente prueba con la otra.
            IWaveIn m = fallas % 2 == 0 ? new WaveInEvent { WaveFormat = new(Hertz, 16, 1), BufferMilliseconds = 40 } : new WasapiCapture(WasapiCapture.GetDefaultCaptureDevice(), true, 40) { WaveFormat = new(Hertz, 16, 1) };
            m.DataAvailable += (_, e) => Recibir(e.Buffer, e.BytesRecorded);
            m.RecordingStopped += (_, e) =>
            {
                m.Dispose();
                if (cerrado || mic != m) return;
                mic = null;
                Datos.Registro($"Micrófono: se detuvo. {e.Exception?.Message}");
                _ = Reintentar();
            };
            mic = m;
            m.StartRecording();
            if (fallas >= 3) Problema?.Invoke("");
            if (fallas > 0) Datos.Registro($"Micrófono: listo tras {fallas} intentos.");
            fallas = 0;
        }
        catch (Exception e)
        {
            mic = null;
            if (++fallas <= 2) Datos.Registro($"Micrófono: {e.Message}");
            if (fallas == 3) Problema?.Invoke("No puedo abrir el micrófono. Revisa que esté conectado, permitido en Windows y que otro programa no lo tenga tomado.");
            _ = Reintentar();
        }
    }
    async Task Reintentar() { await Task.Delay(4000); if (mic == null) AbrirMicrofono(); }

    public void Recibir(byte[] pcm, int largo)
    {
        var x = new float[largo / 2];
        for (var i = 0; i < x.Length; i++) x[i] = BitConverter.ToInt16(pcm, i * 2) / 32768f;
        cola.TryAdd((x, DateTime.UtcNow)); // Si el computador no alcanza, se pierde audio en vez de acumular atraso.
    }

    void Trabajar()
    {
        var resto = new List<float>();
        var hablaba = false;
        var ajena = false;
        var vad = paciente;
        var recien = new Queue<float[]>(); // Los últimos 0,3 segundos, por si alguien empezó a hablar justo al cambiar de detector.
        try
        {
            foreach (var (trozo, llego) in cola.GetConsumingEnumerable())
            {
                resto.AddRange(trozo);
                while (resto.Count >= 512)
                {
                    float[] x = [.. resto.GetRange(0, 512)];
                    resto.RemoveRange(0, 512);
                    vad.AcceptWaveform(x);
                    timbre.Oir(x, vad.IsSpeechDetected());
                    recien.Enqueue(x);
                    if (recien.Count > 10) recien.Dequeue();
                }
                var habla = vad.IsSpeechDetected();
                // Con una tele de fondo no hay silencio que marque el final: se corta cuando deja de hablar la persona.
                var corta = habla && timbre.SeFue;
                if (corta) vad.Flush();
                if (habla && (!hablaba || ajena != timbre.Ajeno) && !corta) { hablaba = true; ajena = timbre.Ajeno; Hablando?.Invoke(true, ajena); }
                while (!vad.IsEmpty())
                {
                    var parte = vad.Front();
                    var muestras = parte.Samples;
                    vad.Pop();
                    // Desde que llegó del micrófono, no desde ahora: si venía atrasado transcribiendo, su propia voz parecía dicha después de callarse.
                    var empezo = llego.AddSeconds(-(double)muestras.Length / Hertz - (vad == atento ? PausaCorta : Pausa));
                    try
                    {
                        var j = timbre.Juzgar(muestras, parte.Start);
                        // Si también suena un video, se transcribe solo lo que dijo la persona.
                        if (j.Partes.Count > 0) { empezo = empezo.AddSeconds((double)j.Partes[0].desde / Hertz); muestras = [.. j.Partes.SelectMany(p => muestras[p.desde..p.hasta])]; }
                        var texto = Transcribir(muestras);
                        if (texto.Length > 0) Frase?.Invoke(texto, empezo, Fuerza(muestras), new(j.Quien, j.Nota, Aprende && muestras.Length >= Hertz * 1.5 ? Huella(muestras) : null));
                    }
                    catch (Exception e) { Datos.Registro($"Oído: {e}"); }
                }
                // El fin se avisa después de entregar el texto: así nadie cree que hubo silencio mientras se transcribe.
                if ((!habla || corta) && hablaba) { hablaba = ajena = false; Hablando?.Invoke(false, false); }
                if (corta) { vad.Reset(); timbre.Nuevo(); habla = false; }
                var otro = HablaNexus?.Invoke() == true ? atento : paciente;
                if (habla || otro == vad) continue; // Nunca a mitad de una frase.
                vad = otro;
                vad.Reset();
                timbre.Nuevo();
                foreach (var x in recien) { vad.AcceptWaveform(x); timbre.Oir(x, false); }
            }
        }
        catch (ObjectDisposedException) { }
        if (!cerrado) return;
        paciente.Dispose();
        atento.Dispose();
        motor.Dispose();
        voces?.Dispose();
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
        try { mic?.StopRecording(); } catch (Exception e) { Datos.Registro($"Micrófono: {e.Message}"); }
        cola.CompleteAdding();
    }
}

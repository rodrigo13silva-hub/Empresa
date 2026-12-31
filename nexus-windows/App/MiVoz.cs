using System.Net.Http;

namespace Nexus;

/// <summary>Aprende el timbre de la persona y lo usa para no hacerles caso a los videos, a la música ni a otra gente. Solo cuando ella lo pide.</summary>
sealed partial class Nexus
{
    bool conoce; // A quien lo llamó en esta conversación se le reconoció la voz.
    Voz ultimaVoz; // De la última frase larga, para poder contestar «¿me reconoces?».
    List<float[]>? muestras; // Mientras la persona enseña su voz.
    static bool Ajena(Voz v) => v.Quien == Quien.Otra;
    void Muestrear(Voz v, DateTime cuando)
    {
        if (v.Nota > 0) ultimaVoz = v;
        // Ni su propia voz, que lee la misma frase, ni nada dicho antes de terminar de leerla.
        if (v.Huella != null && espera != null && !boca!.Sonando && cuando > boca.Termino.AddMilliseconds(-200)) muestras?.Add(v.Huella);
    }

    /// <summary>Baja lo que falta sin apurar la partida. Sin esto, Nexus escucha como siempre.</summary>
    async Task Distinguir(Oido o)
    {
        try
        {
            if (Datos.LeerVoz(false) == null) return; // Nadie lo ha pedido: no se baja nada.
            await Modelos.PrepararTimbre(_ => { });
            await Task.Run(o.Distinguir);
            o.Mia = Datos.LeerVoz(false);
        }
        catch (Exception e) { Datos.Registro($"Distinguir la voz: {e.Message}"); }
    }

    public static readonly string[] Lectura =
    [
        "Hoy tengo que visitar tres clientes y volver temprano a la casa.",
        "Quiero escuchar música tranquila mientras manejo hacia la costa.",
        "Anota que mañana hay que llamar al proveedor de las telas.",
        "Me gustaría saber cómo va a estar el clima durante la tarde.",
        "Cuéntame las noticias más importantes que salieron esta mañana.",
    ];

    async Task<bool> AprenderVoz()
    {
        if (!await Confirma($"Voy a aprender tu voz, para no hacerles caso a los videos ni a otras personas. Guardo unos números que describen tu timbre, solo en {(EnCelular ? "tu computador y este celular" : "este computador")}, y no la grabación. Son cinco frases. Apaga antes la música y los videos. ¿Partimos?")) return true;
        var enCelular = EnCelular;
        try
        {
            if (!File.Exists(Modelos.Ruta(Modelos.Timbre))) { await Di("Dame un momento, me falta bajar una pieza."); await Modelos.PrepararTimbre(t => hilo.Post(_ => Muestra("Preparándome", t, Amarillo), null)); }
            if (oido is { } o) await Task.Run(o.Distinguir);
        }
        catch (Exception e) when (e is HttpRequestException or IOException or InvalidDataException) { return await Falla("No pude bajar lo que me falta para distinguir tu voz. Revisa que haya internet y pídemelo de nuevo.", $"Distinguir la voz: {e.Message}"); }
        var todas = muestras = [];
        try
        {
            await PonerVoz(null, true); // Mientras aprende no juzga a nadie.
            for (var i = 0; i < Lectura.Length; i++)
            {
                var antes = todas.Count;
                for (var vez = 0; vez < 2 && todas.Count == antes; vez++)
                {
                    var dijo = await Pregunta($"{(vez > 0 ? "No te oí bien. De nuevo" : i == 0 ? "Repite conmigo, con tu voz de siempre" : i == Lectura.Length - 1 ? "La última" : "Ahora")}. {Lectura[i]}");
                    if (Ordenes.EsAlto(dijo) || Ordenes.EsNo(dijo) || !ReferenceEquals(muestras, todas)) { await PonerVoz(Datos.LeerVoz(enCelular), false); await Di("Lo dejamos hasta aquí. No cambié nada."); return true; }
                    // Si oyó otra cosa, era un video o alguien más: esa muestra no sirve.
                    var palabras = Texto.Plano(Lectura[i]).Split(' ');
                    var oidas = Texto.Plano(dijo).Split(' ').ToHashSet();
                    if (palabras.Count(oidas.Contains) < palabras.Length * 0.5) todas.RemoveRange(antes, todas.Count - antes);
                }
            }
        }
        finally { muestras = null; }
        if (EnCelular != enCelular || Timbre.Unir(todas) is not { } huella)
        {
            await PonerVoz(Datos.LeerVoz(EnCelular), false);
            return await Falla("Las frases no se parecieron lo suficiente entre ellas. Puede haber otra voz sonando, o mucho ruido. Probemos de nuevo en un rato más tranquilo.", $"No pudo aprender la voz: {todas.Count} frases");
        }
        Datos.GuardarVoz(enCelular, huella);
        await PonerVoz(huella, false);
        conoce = true;
        Datos.Registro($"Aprendí la voz de la persona con {todas.Count} frases, en {(enCelular ? "el celular" : "el computador")}");
        await Di("Listo, ya conozco tu voz. Cuando me llames tú, no voy a tomar en cuenta lo que digan los videos. Si estás resfriado o me llama otra persona, igual respondo a mi nombre. Para borrarla, di: olvida mi voz.");
        return true;
    }

    async Task PonerVoz(float[]? huella, bool aprende)
    {
        if (oido is { } o) (o.Mia, o.Aprende) = (huella, aprende);
        if (cel is { } c && EnCelular) await c.Voz(huella, aprende);
    }

    async Task<bool> OlvidarVoz()
    {
        if (Datos.LeerVoz(false) == null) { await Di("No tengo guardada tu voz."); return true; }
        if (!await Confirma("¿Borro lo que sé de tu voz? Después voy a escuchar a cualquiera, como antes.")) return true;
        Datos.OlvidarVoz();
        conoce = false;
        await PonerVoz(null, false);
        await Di("Listo, la borré.");
        return true;
    }

    async Task QuienHabla()
    {
        if (Datos.LeerVoz(EnCelular) == null) await Di("Todavía no conozco tu voz. Si quieres que la aprenda, di: aprende mi voz.");
        else await Di(ultimaVoz.Quien switch
        {
            Quien.Suya => "Sí, eres tú. Te reconozco.",
            Quien.Otra => "No reconozco esta voz, pero igual te ayudo.",
            _ => "No estoy seguro. Háblame un poco más largo, o en un lugar con menos ruido. Si pasa seguido, di: aprende mi voz de nuevo.",
        });
    }
}

using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Otras maneras de decir lo que Nexus repite todo el día. Cada grupo significa lo mismo: nunca cambia un dato ni una pregunta que espera respuesta.</summary>
public static class Variado
{
    static readonly string[][] Iguales =
    [
        ["Aquí estoy.", "Presente.", "Te escucho.", "Dime."],
        ["Sí, te escucho.", "Sí, fuerte y claro.", "Te oigo perfecto.", "Sí, aquí estoy."],
        ["Aquí estoy, dime.", "Dime, te escucho.", "Aquí ando. ¿Qué necesitas?", "Presente. Dime."],
        ["Entonces no lo hago.", "Bien, no lo hago.", "Lo dejo como está.", "Sin problema, no hago nada."],
        ["Dime, yo escribo.", "Te escucho, yo escribo.", "Adelante, voy anotando.", "Dicta tranquilo."],
        ["Perdona, entendí mal. ¿Qué querías?", "Mala mía, entendí otra cosa. ¿Qué querías?", "Me confundí. ¿Me lo dices de nuevo?"],
        ["Volví al computador.", "Ya estoy de vuelta en el computador.", "Listo, de vuelta en el computador."],
        ["Déjame pensarlo.", "Dame un segundo.", "Lo estoy viendo.", "Un momento, lo pienso."],
        ["Le pregunto a Claude.", "Se lo pregunto a Claude.", "Déjame consultarlo con Claude."],
        ["Lo averiguo por dentro y te aviso.", "Me pongo a buscarlo y te cuento.", "Lo investigo mientras sigues en lo tuyo."],
        ["No supe cuál. Pídemelo de nuevo.", "No te seguí con cuál era. Pídemelo otra vez.", "Me quedé sin saber cuál. ¿Me lo pides de nuevo?"],
        ["Hay varios. Dime el número.", "Encontré más de uno. Dime el número.", "Son varios. ¿Qué número?"],
        ["Listo. Nos vemos.", "Nos vemos.", "Me despido. Hasta luego."],
        ["No alcancé a oírte nada. Llámame cuando quieras.", "No te oí. Me llamas cuando quieras.", "Quedó en silencio. Aquí estoy cuando quieras."],
        ["Esta semana pude con todo lo que me pediste.", "Semana limpia: pude con todo lo que me pediste.", "No me quedó nada sin hacer esta semana."],
        ["La papelera ya está vacía.", "La papelera estaba vacía.", "No hay nada en la papelera."],
        ["Vuelvo a revisar tus programas y archivos.", "Reviso de nuevo tus programas y archivos.", "Doy otra vuelta por tus programas y archivos."],
    ];
    static readonly string[] Listo = ["Listo", "Hecho", "Perfecto", "Muy bien"];
    static readonly Dictionary<string, int> dichas = [];
    static string Otra(string clave, string[] de)
    {
        // Va en ronda: así no repite hasta haber usado todas.
        lock (dichas) return de[dichas[clave] = (dichas.TryGetValue(clave, out var n) ? n + 1 : 0) % de.Length];
    }

    /// <summary>Lo mismo, dicho de otra manera si hay con qué.</summary>
    public static string De(string dice)
    {
        if (Iguales.FirstOrDefault(g => g[0] == dice) is { } grupo) return Otra(dice, grupo);
        return Regex.Match(dice, @"^Listo(?=[.,] )") is { Success: true } m ? Otra("Listo", Listo) + dice[m.Length..] : dice;
    }
}

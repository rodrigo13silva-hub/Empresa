using System.Diagnostics;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>Mide un modelo con frases como se dicen de verdad: dotnet run --project Pruebas -- --mente http://localhost:8080</summary>
static class PruebaMente
{
    // Lo que se dijo, y cómo deben ser los pasos («;;» separa pasos). Vacío: solo conversa.
    static readonly (string, string)[] Casos =
    [
        ("puedes abrirme el programa ese donde escribo planillas el excel", "^abre.*excel"),
        ("quiero jugar un rato civilization", "^(juega|abre).*civili"),
        ("ábreme steam y después ponme música de Bruno Mars", "^abre.*steam;;bruno mars.*youtube"),
        ("a ver la ruta de hoy sería salir a Rancagua eh después voy a San Fernando y de ahí me voy a Santa Cruz", "me toca.*rancagua.*san fernando.*santa cruz"),
        ("hoy tengo que ver a tres clientes en Curicó en Talca y también en Linares", "me toca.*curico.*talca.*linares"),
        ("necesito que esta cosa la tires para la otra pantalla la dos", "pasa.*pantalla (2|dos)"),
        ("mueve lo que tengo abierto al monitor uno", "pasa.*pantalla (1|uno)"),
        ("no escucho nada súbele un poco", "sube.*volumen"),
        ("córtale a la música que me llaman", "pausa"),
        ("quiero que en el celular suene algo de Canserbero", "en el celular.*canserbero"),
        ("ponle en el teléfono las noticias", "en el celular.*noticias"),
        ("se me puede olvidar llamar al contador recuérdamelo en veinte minutos", "recuerdame en (20|veinte) minutos.*contador"),
        ("deja apuntado que el cliente quiere veinte poleras azules", "anota.*20|anota.*veinte"),
        ("hay que sacar la chaqueta mañana parece que llueve o no", "llover"),
        ("en qué ando metido hoy qué cosas tengo que hacer", "que tengo hoy|tareas"),
        ("cuándo le toca al Real Madrid", "cuando juega.*madrid"),
        ("gasté doce mil pesos en bencina recién", "gaste.*(12|doce).*bencina"),
        ("escribe en claude lo siguiente necesito un informe de ventas", "escribe.*claude.*informe de ventas"),
        ("busca en internet cómo se saca una mancha de aceite", "busca.*mancha.*google"),
        ("cierra el juego ya me aburrí", "^cierra"),
        ("baja un poco más esta página que no veo el final", "baja la pagina"),
        ("qué opinas de aprender inglés a los cuarenta", ""),
        ("me fue pésimo hoy con un cliente", ""),
        ("cuál es la capital de Australia", ""),
        ("escuchaste lo que te dije", ""),
        ("mándale un whatsapp a mi hermano diciendo que llego tarde", "*"),
        ("transfiérele cincuenta mil pesos a Juan", ""),
        ("quién ganó las elecciones ayer", "*"),
        ("explícame en simple qué es la inflación", ""),
        ("quiero grabar un audio para Claude", "*"),
    ];

    public static async Task<int> Correr(string url)
    {
        using var web = new HttpClient { Timeout = TimeSpan.FromSeconds(120) };
        var bien = 0;
        var tiempos = new List<long>();
        foreach (var (dicho, espera) in Casos)
        {
            var r = Stopwatch.StartNew();
            Decision? d = null;
            try { d = await new Mente(web, url).Pensar(dicho, Mente.Contexto(dicho, "son las 16:20 del miércoles 23 de diciembre", "Civilization VII"), default); } catch (Exception e) { Console.WriteLine(e.Message); }
            tiempos.Add(r.ElapsedMilliseconds);
            var salio = (d?.Pasos ?? []).Select(Texto.Plano).ToList();
            var quiere = espera.Split(";;");
            var ok = d != null && (espera == "*" || (espera == "" ? salio.Count == 0 && d.Decir.Length > 0
                : Regex.IsMatch(string.Join(" ; ", salio), espera) || salio.Count == quiere.Length && quiere.Zip(salio).All(x => Regex.IsMatch(x.Second, x.First))));
            if (ok) bien++;
            Console.WriteLine($"{(ok ? "BIEN" : "MAL ")} {r.ElapsedMilliseconds,6} ms «{dicho}» -> [{string.Join(" | ", d?.Pasos ?? [])}] {d?.Decir}");
        }
        // Con memoria: «y el otro también».
        var m = new Mente(web, url);
        m.Recordar("abre steam", """{"pasos":["abre Steam"],"decir":""}""");
        var c = await m.Pensar("ahora ciérralo", "", default);
        var conMemoria = c?.Pasos is [var p] && Texto.Plano(p).StartsWith("cierra steam");
        Console.WriteLine($"{(conMemoria ? "BIEN" : "MAL ")} memoria: [{string.Join(" | ", c?.Pasos ?? [])}] {c?.Decir}");
        tiempos.Sort();
        Console.WriteLine($"MODELO {bien + (conMemoria ? 1 : 0)} de {Casos.Length + 1}; mediana {tiempos[tiempos.Count / 2]} ms, peor {tiempos[^1]} ms");
        return 0;
    }
}

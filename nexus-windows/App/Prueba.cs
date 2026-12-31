using System.Diagnostics;

namespace Nexus;

/// <summary>Prueba en un Windows real, sin micrófono ni parlante: se corre con --probar y deja el resultado en datos/prueba.txt.</summary>
static partial class Prueba
{
    static int malas;
    static readonly string Salida = Path.Combine(Datos.Carpeta, "prueba.txt");
    static void Anota(string t) => File.AppendAllText(Salida, t + "\n");
    static void Es(bool bien, string que) { if (!bien) malas++; Anota($"{(bien ? "BIEN" : "MAL ")} {que}"); }

    public static int Correr()
    {
        File.WriteAllText(Salida, "");
        SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
        var ventana = new Form { Text = "Prueba de Nexus", Size = new(500, 300), StartPosition = FormStartPosition.Manual, Location = new(40, 40) };
        ventana.Load += async (_, _) =>
        {
            try { await Todo(ventana); } catch (Exception e) { malas++; Anota($"MAL  {e}"); }
            Anota($"FIN {malas} malas");
            Environment.Exit(malas == 0 ? 0 : 1);
        };
        Application.Run(ventana);
        return 1;
    }

    /// <summary>Una voz que no suena y anota lo que diría.</summary>
    sealed class Muda : IVoz
    {
        public readonly List<string> Dijo = [];
        public bool Sonando => false;
        public DateTime Termino { get; private set; } = DateTime.MinValue;
        public string Ultimo { get; private set; } = "";
        public Task<bool> Decir(string texto, float ritmo = 0) { Dijo.Add(texto); Ultimo = texto; return Task.FromResult(true); }
        public void Adelantar(string texto, float ritmo = 0) { }
        public void Callar() { }
        public void Tono(bool sube) { }
        public Task Sonar(float[] x, int hz, CancellationToken fin) => Task.CompletedTask;
    }
    /// <summary>La conversación completa: lo que oye, cuánto se demora y qué contesta.</summary>
    static async Task Conversacion()
    {
        var voz = new Muda();
        var nexus = new Nexus(voz);
        // Lo dicho termina en «llegó»; espera hasta que conteste algo que calce, y devuelve todo lo que dijo.
        Voz de = default;
        async Task<(string dijo, double demora)> Oye(string t, int segundos = 15)
        {
            voz.Dijo.Clear();
            var reloj = Stopwatch.StartNew();
            nexus.Oyo(t, DateTime.UtcNow, 0.1f, de);
            while (voz.Dijo.Count == 0 && reloj.Elapsed.TotalSeconds < segundos) await Task.Delay(20);
            var demora = reloj.Elapsed.TotalSeconds;
            await Task.Delay(700); // Por si dice algo más.
            return (string.Join(" ", voz.Dijo), demora);
        }
        for (var i = 0; i < 20 && !(await nexus.Conoce("mis tareas")); i++) await Task.Delay(1500);
        var (hora, tardo) = await Oye("Oye Nexus, ¿qué hora es?");
        Es(hora.StartsWith("Son las") || hora.StartsWith("Es la"), $"Da la hora en {tardo:0.0} s: {hora}");
        var (disco, _) = await Oye("cuánto espacio me queda en el disco");
        Es(disco.Contains("libres de"), $"Sigue sin que lo llamen: {disco}");
        var (nada, _) = await Oye("cierra todo", 3);
        Es(nada == "", $"Sin su nombre no cierra nada: {nada}");
        var (tele, _) = await Oye("el presidente viajó ayer a la zona norte", 3);
        Es(tele == "", $"Lo que no entiende sin su nombre no era para él: {tele}");
        // Con la voz conocida, lo que dice un video no cuenta aunque se entienda, y a un resfriado igual se le contesta.
        Voz suya = new(Quien.Suya, 0.6f), otra = new(Quien.Otra, 0.1f);
        de = suya; await Oye("Oye Nexus, qué hora es");
        de = otra; var (video, _) = await Oye("qué hora es", 3);
        de = suya; var (ella, _) = await Oye("qué hora es");
        Es(video == "" && ella.Length > 0, $"Después de llamarlo solo le hace caso a ella: «{video}» «{ella}»");
        de = otra; var (resfriada, _) = await Oye("Oye Nexus, qué hora es"); var (sigue, _) = await Oye("qué hora es");
        Es(resfriada.Length > 0 && sigue.Length > 0, $"Si no la reconoce pero lo llama, igual contesta: {resfriada} {sigue}");
        var (ajeno, _) = await Oye("Buenos días", 3);
        Es(ajeno == "", $"El saludo de un video no es para él: {ajeno}");
        de = default;
        await AprendeLaVoz(nexus, voz);
        var (dos, _) = await Oye("Oye Nexus, dime qué hora es y dime cuántos días faltan para navidad");
        Es(dos.Contains("la") && (dos.Contains("Falta") || dos.Contains("hoy")), $"Hace las dos cosas: {dos}");
        var (repite, _) = await Oye("Oye Nexus, repite");
        Es(repite.Length > 0 && dos.EndsWith(repite), $"Repite lo último: {repite}");
        var (tareas, demora) = await Oye("Oye Nexus, mis tareas");
        Es(tareas.Contains("tareas") && demora < 2, $"Lo que la página sabe lo contesta en {demora:0.0} s: {tareas}");
        var (agrega, _) = await Oye("Oye Nexus, agrega pan y leche a la lista de compras");
        var (lista, _) = await Oye("Oye Nexus, qué hay en la lista de compras");
        Es(agrega.Contains("pan y leche") && lista.Contains("pan y leche"), $"Lista de compras: {agrega} {lista}");
        var (corrige, _) = await Oye("Oye Nexus, no, quería decir mis tareas");
        Es(corrige.Contains("tareas"), $"Si lo corrigen, hace lo que era: {corrige}");
        Datos.Vio("cómo viene la cosa", "mis tareas");
        Es(!Datos.Sabe().Atajos.Any(a => a.Solo) && Datos.Vio("cómo viene la cosa", "mis tareas"), "A la segunda vez igual, la aprende");
        var (aprendida, _) = await Oye("Oye Nexus, cómo viene la cosa");
        await Oye("Oye Nexus, no, quería decir qué hay en la lista de compras");
        Es(aprendida.Contains("tareas") && Datos.Sabe().Atajos.Single(a => a.Solo).Haz.Contains("lista"), $"Si la aprendió mal, la corrige: {aprendida}");
        Datos.Desaprender("cómo viene la cosa");
        var (rutina, _) = await Oye("Oye Nexus, crea una rutina");
        await Oye("a trabajar");
        var (aprendio, _) = await Oye("dime qué hora es y mis tareas");
        var (hizo, _) = await Oye("Oye Nexus, a trabajar");
        for (var i = 0; i < 20 && voz.Dijo.Count < 2; i++) await Task.Delay(200);
        hizo = string.Join(" ", voz.Dijo);
        Es(rutina.Contains("frase") && aprendio.StartsWith("Aprendido") && hizo.Contains(" la") && hizo.Contains("tareas"), $"Rutina: {rutina} {aprendio} {hizo}");
        await Oye("Oye Nexus, olvida la rutina a trabajar");
        await Oye("sí");
        Es(!Datos.Sabe().Atajos.Any(a => a.Di.Contains("a trabajar")), "Olvida una rutina si le dicen que sí");
        var (diaria, _) = await Oye("Oye Nexus, todos los días a las ocho de la mañana dime las noticias");
        var (cuales, _) = await Oye("Oye Nexus, qué rutinas tengo");
        Es(diaria.Contains("Todos los días a las ocho de la mañana") && cuales.Contains("noticias"), $"Tarea de todos los días: {diaria} {cuales}");
        var (apaga, _) = await Oye("Oye Nexus, apaga el computador en una hora");
        await Oye("sí");
        var (cancela, _) = await Oye("Oye Nexus, cancela el apagado");
        Es(apaga.Contains("¿Lo dejo así?") && cancela.Contains("ya no lo apago"), $"Apagado con hora: {apaga} {cancela}");
        await Oye("Oye Nexus, en un minuto pon el modo claro");
        await Oye("Oye Nexus, pon el modo oscuro");
        static object? Tema() { using var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"); return k?.GetValue("AppsUseLightTheme"); }
        Es(Tema() is 0, "Pone el modo oscuro");
        for (var i = 0; i < 18 && Tema() is not 1; i++) { await Task.Delay(5000); await nexus.RevisarProgramadas(); }
        Es(Tema() is 1, "Hace a su hora lo que quedó programado");
        Clipboard.SetText("Esto estaba copiado.");
        Es((await Oye("Oye Nexus, lee lo que copié")).dijo == "Esto estaba copiado.", "Lee lo copiado");
        var (memoria, _) = await Oye("Oye Nexus, cuánta memoria estoy usando");
        Es(memoria.Contains("por ciento"), memoria);
        var (busca, _) = await Oye("Oye Nexus, abre zapallito italiano", 30);
        var (deja, _) = await Oye("no", 3);
        Es(busca.Contains("¿Lo busco en internet?") && deja == "", $"Si no lo encuentra, ofrece una salida: {busca}");
        await Oye("Oye Nexus, pon el modo claro");
        await Oye("Oye Nexus, modo breve");
        Es((await Oye("Oye Nexus, pon el modo oscuro", 3)).dijo == "" && Tema() is 0, "En modo breve solo suena un tono");
        await Oye("Oye Nexus, quita el modo breve");
        // El Guardián es la cara de la misma conversación
        await Oye("Oye Nexus, para", 1);
        nexus.Figura.Fuera(false);
        Es(nexus.Figura.Presente, "El Guardián está a la vista");
        voz.Dijo.Clear();
        _ = nexus.Tocado();
        await Task.Delay(300);
        Es(!nexus.Figura.Texto.IsEmpty, "Al tocarlo escucha, con su globo");
        Es((await Oye("qué hora es")).dijo.Contains("la"), "Tocarlo es como llamarlo: contesta sin decir su nombre");
        var (seVa, _) = await Oye("Oye Nexus, escóndete");
        await Task.Delay(1500);
        var ido = !nexus.Figura.Visible;
        var (vuelve, _) = await Oye("Oye Nexus, aparece");
        await Task.Delay(1500);
        Es(seVa.Length > 0 && ido && vuelve.Length > 0 && nexus.Figura.Visible, $"Se esconde y aparece: {seVa} {vuelve}");
        await PonerVideo(Oye);
        nexus.Apagado();
    }

    /// <summary>Enseñarle la voz de principio a fin: pregunta, cinco frases, y después borrarla. Un video metido entremedio no cuenta.</summary>
    static async Task AprendeLaVoz(Nexus nexus, Muda voz)
    {
        var azar = new Random(5);
        float[] Una(float[] de) => [.. de.Select(x => x + (float)(azar.NextDouble() - 0.5) * 0.5f)];
        float[] Nueva() => [.. Enumerable.Range(0, 192).Select(_ => (float)(azar.NextDouble() - 0.5))];
        var ella = Nueva();
        async Task<string> Espera(string que) { for (var i = 0; i < 200 && !(voz.Dijo.LastOrDefault() ?? "").Contains(que); i++) await Task.Delay(50); await Task.Delay(300); return voz.Dijo.LastOrDefault() ?? ""; }
        await Modelos.PrepararTimbre(_ => { });
        voz.Dijo.Clear();
        nexus.Oyo("Oye Nexus, aprende mi voz", DateTime.UtcNow, 0.1f);
        Es((await Espera("¿Partimos?")).Contains("no la grabación"), "Antes de aprender la voz explica qué guarda y pregunta");
        nexus.Oyo("sí", DateTime.UtcNow, 0.1f);
        foreach (var (f, i) in Nexus.Lectura.Select((f, i) => (f, i)))
        {
            await Espera(f);
            if (i == 1) { nexus.Oyo("el ministro anunció una nueva ley de pesca", DateTime.UtcNow, 0.1f, new(Quien.NoSe, 0, Nueva())); await Espera("De nuevo. " + f); }
            nexus.Oyo(f, DateTime.UtcNow, 0.1f, new(Quien.NoSe, 0, Una(ella)));
        }
        var final = await Espera("ya conozco tu voz");
        Es(final.Contains("ya conozco tu voz") && Timbre.Parecido(Datos.LeerVoz(false) ?? [], ella) > 0.85, $"Aprende la voz con cinco frases: {final} {Timbre.Parecido(Datos.LeerVoz(false) ?? [], ella):0.00}");
        Es(!File.ReadAllBytes(Path.Combine(Datos.Carpeta, "mi-voz-computador.huella")).AsSpan().StartsWith(System.Runtime.InteropServices.MemoryMarshal.AsBytes<float>(Datos.LeerVoz(false)!)), "La huella queda cifrada");
        nexus.Oyo("Oye Nexus, olvida mi voz", DateTime.UtcNow, 0.1f);
        await Espera("¿Borro");
        nexus.Oyo("sí", DateTime.UtcNow, 0.1f);
        await Espera("la borré");
        Es(Datos.LeerVoz(false) == null, "Olvida la voz si se lo piden");
        await Task.Delay(9000); // Que se cierre la conversación.
    }

    /// <summary>Con los motores de verdad: aprende una voz calculada y la distingue de otra que habla sin parar.</summary>
    static async Task DistingueLaVoz(Oido oido, Boca boca)
    {
        await Modelos.PrepararTimbre(_ => { });
        oido.Distinguir();
        var antes = Datos.Ajustes.Voz;
        float[] Di(string t, int v)
        {
            Datos.Ajustes.Voz = v;
            var (a, hz) = boca.Calcular(t);
            Datos.Ajustes.Voz = antes;
            return [.. Enumerable.Range(0, (int)((long)a.Length * 16000 / hz)).Select(i => a[(int)((long)i * hz / 16000)])];
        }
        var oidas = new List<(string t, Voz v, double hace)>();
        void Oye(string t, DateTime c, float f, Voz v) { lock (oidas) oidas.Add((t, v, (DateTime.UtcNow - c).TotalSeconds)); }
        oido.Frase += Oye;
        async Task Suena(IEnumerable<float> x) { foreach (var c in x.Chunk(640)) { var b = new byte[c.Length * 2]; for (var i = 0; i < c.Length; i++) BitConverter.TryWriteBytes(b.AsSpan(i * 2), (short)(Math.Clamp(c[i], -1, 1) * 30000)); oido.Recibir(b, b.Length); await Task.Delay(15); } }
        async Task<List<(string t, Voz v, double hace)>> Llegan(int n) { for (var i = 0; i < 150; i++) { lock (oidas) if (oidas.Count >= n) break; await Task.Delay(100); } await Task.Delay(300); lock (oidas) { var r = oidas.ToList(); oidas.Clear(); return r; } }
        var nada = new float[24000];
        (oido.Mia, oido.Aprende) = (null, true);
        foreach (var f in Nexus.Lectura) await Suena([.. Di(f, 7), .. nada]);
        var huella = Timbre.Unir([.. (await Llegan(5)).Where(x => x.v.Huella != null).Select(x => x.v.Huella!)]);
        (oido.Mia, oido.Aprende) = (huella, false);
        Es(huella != null, "Saca la huella de cinco frases");
        await Suena([.. Di("Oye Nexus, abre la carpeta de cotizaciones.", 7), .. nada]);
        var ella = await Llegan(1);
        await Suena([.. Di("El ministro anunció ayer una nueva ley de pesca para el sur del país.", 2), .. nada]);
        var video = await Llegan(1);
        Es(ella.Any(x => x.v.Quien == Quien.Suya) && video.Count > 0 && video.All(x => x.v.Quien != Quien.Suya), $"Distingue la voz: {string.Join(" / ", ella.Concat(video).Select(x => $"{x.v.Quien} {x.v.Nota:0.00} {x.t}"))}");
        // Un video sin pausas y bajito, y la persona pide algo encima: se corta al terminar ella, y solo se transcribe lo suyo.
        var tele = new List<float>();
        while (tele.Count < 16000 * 18) foreach (var f in Nexus.Lectura) tele.AddRange(Di(f, 2).Select(v => v * 0.06f));
        var fondo = tele.Take(16000 * 18).ToArray();
        var pide = Di("Oye Nexus, abre la carpeta de cotizaciones.", 7);
        for (var i = 0; i < pide.Length; i++) fondo[16000 * 5 + i] += pide[i];
        await Suena([.. fondo, .. nada]);
        var mezcla = await Llegan(1);
        Es(mezcla.Any(x => x.v.Quien == Quien.Suya && Texto.Plano(x.t).Contains("carpeta de cotiza")), $"La oye con un video de fondo: {string.Join(" / ", mezcla.Select(x => $"{x.v.Quien} {x.v.Nota:0.00} {x.t}"))}");
        oido.Frase -= Oye;
        oido.Mia = null;
    }

    static async Task Todo(Form v)
    {
        // La búsqueda con Claude, con un programa de mentira que contesta lo que recibió
        Claude.Programa = Path.GetFullPath("Pruebas/bin/Debug/net10.0/Pruebas.exe");
        Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", "de-mentira");
        Es(await Claude.Estado() == "listo", "Sabe si la cuenta de Claude está puesta");
        var (eco, falla) = await Claude.Buscar("Viñas de «Peumo»\nsegunda línea", """{"type":"object"}""");
        Es(falla == "" && eco?.GetProperty("pedido").GetString() == "Viñas de «Peumo»\nsegunda línea" && eco?.GetProperty("forma").GetString() == """{"type":"object"}""", $"Le pasa la búsqueda a Claude y trae la respuesta: {eco} {falla}");
        Es(eco?.GetProperty("herramientas").GetString() == "WebSearch,WebFetch" && eco?.GetProperty("clave").GetString() == "", "Claude solo puede buscar, y no usa una clave pagada");
        Es((await Claude.Buscar("tope", "{}")).error == "limite", "Avisa si el plan llegó a su tope");
        var (charla, _) = await Claude.Conversar("Sé breve", "¿Qué tal?", """{"type":"object"}""", false, TimeSpan.FromSeconds(20));
        Es(charla?.GetProperty("pedido").GetString() == "¿Qué tal?" && charla?.GetProperty("herramientas").GetString() == "" && charla?.GetProperty("clave").GetString() == "", $"Conversa con Claude sin herramientas ni clave pagada: {charla}");
        var (vio, escala, vacia) = Nexus.FotoDe(v.Bounds);
        var (vista, _) = await Claude.Conversar("Mira", "¿Qué ves?", """{"type":"object"}""", false, TimeSpan.FromSeconds(20), vio);
        Es(!vacia && escala is > 0 and <= 1 && vista?.GetProperty("pedido").GetString() == $"¿Qué ves? image/jpeg {vio.Length} sonnet" && vista?.GetProperty("herramientas").GetString() == "", $"Le muestra la ventana a Claude: {vista}");
        Claude.Calentar("Sé breve", "{}", false);
        await Task.Delay(1500);
        Es((await Claude.Conversar("Sé breve", "segunda", "{}", false, TimeSpan.FromSeconds(20))).datos?.GetProperty("pedido").GetString() == "segunda", "Contesta con el que quedó abierto de antes");
        Es((await Claude.Conversar("Sé breve", "espera", "{}", true, TimeSpan.FromSeconds(1))).error == "demora", "No espera a Claude para siempre");
        var larga = Claude.Buscar("espera", "{}");
        for (var i = 0; i < 50 && !larga.IsCompleted; i++) { await Task.Delay(200); Claude.Cancelar(); }
        Es(larga.IsCompleted && (await larga).error == "cancelado", "Se puede cancelar");
        Claude.Programa = null;

        // Oído y voz
        var ultimo = "";
        await Modelos.Preparar(t => { if (t != ultimo && t.EndsWith("00 MB")) Anota(t); ultimo = t; });
        var r = Stopwatch.StartNew();
        using var oido = new Oido();
        var boca = new Boca();
        Anota($"Cargar motores: {r.ElapsedMilliseconds} ms, memoria {Environment.WorkingSet / 1_000_000} MB");
        // La voz de prueba sale distinta cada vez y a veces ni una persona la entendería: se acepta que falle una.
        var falladas = 0;
        foreach (var (dicho, espera) in new (string, string)[]
        {
            ("Oye Nexus, abre Steam y en biblioteca reproduce el juego Civilization.", "abrir:steam|abrir:civilization"), ("Nexus, qué hora es.", "hora:"), ("Oye Nexus, cambia a la pantalla número dos.", "ir-a-pantalla:"),
            ("Oye Nexus, abre Claude y escribe lo siguiente: necesito una planilla de gastos.", "abrir:claude|escribir:"), ("Oye Nexus, reproduce en el celular una canción de YouTube.", "celular:"), ("Nexus, muestra los números.", "numeros:"), ("Oye Nexus, abre la carpeta de descargas.", "abrir:descargas"),
            ("Nexus, haz clic en catorce.", "clic-numero:"), ("Oye Nexus, sube el volumen.", "volumen:sube"),
        })
        {
            // Si la voz salió enredada se dice otra vez, con otra lectura, igual que haría una persona.
            var entendio = false;
            for (var vez = 0; vez < 2 && !entendio; vez++)
            {
                var (x, hz) = boca.Calcular(dicho);
                r.Restart();
                var oyo = oido.Transcribir(x, hz);
                var ms = r.ElapsedMilliseconds;
                var o = Ordenes.TrasNombre(oyo) is { } t ? string.Join("|", Ordenes.Entender(t).Select(z => $"{z.Hacer}:{z.Que}")) : "(no oyó su nombre)";
                var partes = espera.Split('|');
                var son = o.Split('|');
                // El nombre se compara como al abrir: «civilización» encuentra «Civilization».
                var bien = son.Length == partes.Length && partes.Zip(son).All(p => p.First.Split(':') is [var h, var q] && p.Second.Split(':', 2) is [var h2, var q2] && h == h2 && (q == "" || Texto.Parecido(q2, q) >= 0.74));
                entendio = bien;
                Anota($"{(bien ? "BIEN" : "NO  ")} «{dicho}» -> «{oyo}» -> {o} ({ms} ms para {x.Length / hz} s)");
            }
            if (!entendio) falladas++;
        }
        Es(falladas <= 1, $"Entiende lo que se le dice ({falladas} falladas)");
        // La cadena completa: audio corrido, con silencios, como llega del micrófono.
        var frases = new List<string>();
        var tarde = DateTime.MinValue; // El comienzo más reciente que se le atribuyó a una frase.
        oido.Frase += (t, cuando, _, _) => { lock (frases) { frases.Add(t); if (cuando > tarde) tarde = cuando; } };
        var (a, ha) = boca.Calcular("Oye Nexus, abre la calculadora.");
        var pcm = new List<byte>(new byte[32000]);
        for (var i = 0.0; i < a.Length; i += ha / 16000.0) pcm.AddRange(BitConverter.GetBytes((short)(Math.Clamp(a[(int)i], -1, 1) * 30000)));
        pcm.AddRange(new byte[64000]);
        for (var i = 0; i + 1280 <= pcm.Count; i += 1280) { oido.Recibir([.. pcm.GetRange(i, 1280)], 1280); await Task.Delay(5); }
        for (var i = 0; i < 100 && frases.Count == 0; i++) await Task.Delay(100);
        Es(frases.Any(f => Ordenes.TrasNombre(f) != null), $"Audio corrido: {string.Join(" / ", frases)}");
        await DistingueLaVoz(oido, boca);
        // Un párrafo de corrido: ninguna pausa más larga que la de un punto, y cortado en cada uno para poder interrumpirlo.
        const string parrafo = "Buenos días, jefe. Hoy tienes dos visitas en la mañana y una reunión por la tarde. La primera es a las nueve, en San Fernando, y queda a cuarenta minutos de tu casa. Conviene salir temprano porque hay trabajos en la ruta.";
        var fila = new Fila();
        var llena = boca.Llenar(fila, parrafo, 1, CancellationToken.None);
        await fila.Empezo;
        var leido = new List<byte>();
        var bloque = new byte[8820];
        while (true)
        {
            if (fila.Esperando == 0 && !llena.IsCompleted) { await Task.Delay(20); continue; } // Aquí se lee más rápido de lo que suena.
            var leidos = fila.Read(bloque, 0, bloque.Length);
            if (leidos == 0) break;
            leido.AddRange(bloque.AsSpan(0, leidos));
        }
        await llena;
        var hzl = fila.WaveFormat.SampleRate;
        var voz = new float[leido.Count / 2];
        for (var i = 0; i < voz.Length; i++) voz[i] = BitConverter.ToInt16([.. leido.GetRange(i * 2, 2)]) / 32768f;
        var (callado, mayor) = (0, 0);
        foreach (var t in voz.Chunk(hzl / 100)) { callado = t.Max(Math.Abs) < 0.01f ? callado + 1 : 0; mayor = Math.Max(mayor, callado); }
        Es(voz.Length > hzl * 8 && mayor is > 20 and < 65, $"Lee de corrido: {voz.Length / (double)hzl:0.0} s, la pausa mayor es de {mayor * 10} ms");
        lock (frases) frases.Clear();
        oido.HablaNexus = () => true;
        pcm.Clear();
        pcm.AddRange(new byte[32000]);
        for (var i = 0.0; i < voz.Length; i += hzl / 16000.0) pcm.AddRange(BitConverter.GetBytes((short)(voz[(int)i] * 32000)));
        pcm.AddRange(new byte[64000]);
        for (var i = 0; i + 1280 <= pcm.Count; i += 1280) { oido.Recibir([.. pcm.GetRange(i, 1280)], 1280); await Task.Delay(10); }
        var callo = DateTime.UtcNow;
        for (var i = 0; i < 100 && frases.Count < 3; i++) await Task.Delay(100);
        await Task.Delay(1000);
        lock (frases) Es(tarde < callo, $"Aunque transcriba atrasado, su propia voz no parece dicha después de callarse ({(callo - tarde).TotalMilliseconds:0} ms antes)");
        oido.HablaNexus = null;
        oido.Recibir(new byte[1280], 1280);
        Es(frases.Count >= 3, $"Mientras lee, oye por frases: {string.Join(" / ", frases)}");
        // La ruta del día dictada con pausas: llega en pedazos, y tiene que esperar lo que falta.
        lock (frases) frases.Clear();
        var fin = false;
        oido.Hablando += (si, _) => fin = !si;
        pcm.Clear();
        foreach (var parte in new[] { "Oye Nexus, hoy me toca ir a Rancagua", "después a San Fernando y a", "Santa Cruz, y en la tarde a Curicó." })
        {
            var (b, hb) = boca.Calcular(parte);
            pcm.AddRange(new byte[pcm.Count == 0 ? 32000 : 41600]); // 1,3 segundos pensando.
            for (var i = 0.0; i < b.Length; i += hb / 16000.0) pcm.AddRange(BitConverter.GetBytes((short)(Math.Clamp(b[(int)i], -1, 1) * 30000)));
        }
        pcm.AddRange(new byte[64000]);
        for (var i = 0; i + 1280 <= pcm.Count; i += 1280) { oido.Recibir([.. pcm.GetRange(i, 1280)], 1280); await Task.Delay(10); }
        for (var i = 0; i < 150 && !(fin && frases.Count >= 3); i++) await Task.Delay(100);
        List<string> trozos;
        lock (frases) trozos = [.. frases];
        Anota($"Ruta con pausas: {string.Join(" / ", trozos)}");
        var ultima = "";
        var esperas = trozos.Select((_, i) => { ultima = Turno.Unir(trozos.Take(i + 1).Select((x, n) => n == 0 ? Ordenes.TrasNombre(x) ?? x : x)); return Turno.Espera(ultima); }).ToList();
        Es(trozos.Count >= 2 && esperas.Take(trozos.Count - 1).All(e => e >= 1300) && new[] { "rancagua", "fernando", "cruz", "curico" }.All(l => Texto.Plano(ultima).Contains(l)), $"Junta la ruta completa: {ultima} (esperas {string.Join(", ", esperas)} ms)");

        // Programas, juegos y archivos
        var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        var carpeta = Directory.CreateDirectory(Path.Combine(docs, "Cotizaciones de prueba")).FullName;
        File.WriteAllText(Path.Combine(carpeta, "Lista de precios 2026.txt"), "hola");
        File.WriteAllText(Path.Combine(carpeta, "Lista peligrosa.bat"), "echo no");
        r.Restart();
        await Indice.Leer();
        Anota($"Índice: {Indice.Programas} programas, {Indice.Archivos} archivos, {r.ElapsedMilliseconds} ms");
        Es(Indice.Programas > 10, "Lee el menú Inicio");
        Es(Indice.Buscar("cotizaciones de prueba", "carpeta") is [{ Tipo: Clase.Carpeta }], "Encuentra una carpeta");
        Es(Indice.Buscar("lista de precios dos mil veintiséis", "archivo").Count + Indice.Buscar("lista de precios 2026", "archivo").Count >= 1, "Encuentra un archivo");
        Es(Indice.Buscar("lista peligrosa", "archivo").Count == 0, "No ofrece scripts");
        var lista = Indice.Posibles("los precios que tenía en cotizaciones", "archivo").FirstOrDefault(x => x.Nombre == "Lista de precios 2026.txt");
        Es(lista != null && Indice.Linea(lista, 3).StartsWith("3. archivo «Lista de precios 2026.txt» en ") && !Indice.Linea(lista, 3).Contains(Environment.UserName, StringComparison.OrdinalIgnoreCase), $"Junta lo que se nombró a medias, sin el nombre de usuario: {(lista == null ? "" : Indice.Linea(lista, 3))}");
        Es(lista != null && Indice.En(lista.Destino) == lista && Indice.En(@"C:\no\existe.txt") == null, "Vuelve a abrir lo que ya encontró");
        Datos.GuardarRuta("archivo|prueba", "x");
        Es(Datos.Ruta("archivo|prueba") == "x", "Recuerda dónde estaba");
        Datos.GuardarRuta("archivo|prueba", null);
        Es(Datos.Ruta("archivo|prueba") == null, "Olvida lo que no era");
        var steam = Directory.CreateTempSubdirectory().FullName;
        Directory.CreateDirectory(Path.Combine(steam, "steamapps"));
        File.WriteAllText(Path.Combine(steam, "steamapps", "appmanifest_289070.acf"), "\"AppState\"\n{\n\t\"appid\"\t\t\"289070\"\n\t\"name\"\t\t\"Sid Meier's Civilization VI\"\n}");
        Es(Indice.JuegosDeSteam(steam).Single() is { Destino: "steam://rungameid/289070" }, "Lee los juegos de Steam");

        // Teclado, ventanas y botones
        var caja = new TextBox { Multiline = true, Dock = DockStyle.Top, Height = 100 };
        var toco = 0;
        var boton = new Button { Text = "Guardar cambios", Dock = DockStyle.Bottom, Height = 50 };
        boton.Click += (_, _) => toco++;
        v.Controls.AddRange([caja, boton]);
        await Task.Delay(300);
        Es(Win.AlFrente(v.Handle), "Trae una ventana al frente");
        caja.Focus();
        const string texto = "Señor Muñoz: ¿cuánto es el 19 % de $1.500? 😀";
        Win.Escribir(texto);
        await Task.Delay(500);
        Es(caja.Text == texto, $"Escribe con tildes y signos: {caja.Text}");
        Win.Teclas(Win.Vks("control+a"));
        Win.Teclas(Win.Vks("borrar"));
        await Task.Delay(300);
        Es(caja.Text == "", "Combinación de teclas");
        boton.Focus();
        await Numeros.IrAlTexto(v.Handle);
        await Task.Delay(300);
        Es(caja.Focused, "Encuentra el cuadro para escribir");
        Es(!await Numeros.EnClave(), "Un cuadro normal no es una clave");
        var secreta = new TextBox { UseSystemPasswordChar = true, Dock = DockStyle.Top };
        v.Controls.Add(secreta);
        secreta.Focus();
        await Task.Delay(300);
        Es(await Numeros.EnClave(), "Reconoce un cuadro de clave, para no escribir ahí");
        v.Controls.Remove(secreta);
        caja.Focus();
        var marcas = await Numeros.Leer(v.Handle);
        var m = Texto.Elegir("guardar cambios", marcas, x => x.Nombre);
        Es(m.Count == 1, $"Encuentra el botón entre {marcas.Count}");
        if (m.Count == 1)
        {
            Cursor.Position = new(m[0].Donde.X + m[0].Donde.Width / 2, m[0].Donde.Y + m[0].Donde.Height / 2);
            Win.Clic();
            await Task.Delay(300);
            Es(toco == 1, "Hace clic en el botón");
            Es(await Numeros.NombreEn(Cursor.Position) == "Guardar cambios", "Sabe qué botón va a tocar");
        }
        Indice.Abrir(Path.Combine(carpeta, "Lista de precios 2026.txt"));
        nint nota = 0;
        for (var i = 0; i < 40 && nota == 0; i++) { await Task.Delay(500); nota = Win.Ventanas().FirstOrDefault(h => Win.Titulo(h).Contains("Lista de precios")); }
        Es(nota != 0, $"Abre un archivo: {(nota == 0 ? string.Join(" / ", Win.Ventanas().Select(Win.Titulo)) : Win.Titulo(nota))}");
        if (nota != 0) { Es(Win.AlFrente(nota), "Cambia a otro programa"); Win.PostMessage(nota, 0x10, 0, 0); }

        // Lo que se ve encima
        var g = new Cuadricula(Screen.PrimaryScreen!.Bounds);
        g.Show();
        g.Acercar(5);
        var c = Screen.PrimaryScreen.Bounds;
        Es(Math.Abs(g.Centro.X - (c.X + c.Width / 2)) < 4 && Math.Abs(g.Centro.Y - (c.Y + c.Height / 2)) < 4, "La cuadrícula apunta al centro");
        var panel = new Panel();
        panel.Mostrar("Te escucho", "Encontré dos. ¿Cuál abro?", Color.Gold, ["Civilization V", "Civilization VI"]);
        panel.Show();
        var n = new Numeros(SystemInformation.VirtualScreen, await Numeros.Leer(v.Handle));
        n.Show();
        // El Guardián va al botón de la ventana, lo señala y no lo tapa
        var meta = new Button { Text = "Guardar", Bounds = new(300, 180, 110, 36) };
        v.Controls.Add(meta);
        var sitio = v.RectangleToScreen(meta.Bounds);
        var guardian = new Guardian(null) { Habla = () => true };
        guardian.Partir();
        guardian.Dice("Nexus", "Aquí está. Si quieres que lo toque, di: tócalo.", Color.DodgerBlue, null, true);
        guardian.Senala(sitio, 30);
        var otros = new[] { "escucha", "celebra", "brazos" }.Select((g, i) => { var o = new Guardian(new Point(c.Width / 2 + 60 + i * 130, c.Height - 60)); o.Partir(); o.Gesto(g, 60); return o; }).ToArray();
        var vuelta = Stopwatch.StartNew();
        while (guardian.Cuerpo is var b0 && vuelta.Elapsed.TotalSeconds < 5) { await Task.Delay(400); if (guardian.Cuerpo == b0) break; }
        Es(guardian.Presente && !guardian.Cuerpo.IntersectsWith(sitio) && !guardian.Texto.IntersectsWith(sitio) && !guardian.Texto.IsEmpty && Math.Abs(guardian.Cuerpo.X - sitio.X) < 330, $"El Guardián llega al botón en {vuelta.Elapsed.TotalSeconds:0.0} s sin taparlo");
        var suyo = Win.En(new(guardian.Cuerpo.X + guardian.Cuerpo.Width / 2, guardian.Cuerpo.Y + guardian.Cuerpo.Height / 2));
        Es(suyo != guardian.Handle, "Los clics lo atraviesan");
        Cursor.Position = new(guardian.Cuerpo.X + guardian.Cuerpo.Width / 2, guardian.Cuerpo.Y + guardian.Cuerpo.Height / 2);
        await Task.Delay(400);
        Es(Win.En(Cursor.Position) == guardian.Handle, "Con el mouse encima se deja tocar");
        guardian.Traspasa();
        Es(Win.En(Cursor.Position) != guardian.Handle, "Cuando Nexus usa el mouse, no queda en medio");
        Es(Win.GetForegroundWindow() != guardian.Handle, "No quita el foco");
        Es(guardian.Costo < 12, $"Dibujarlo cuesta {guardian.Costo:0.0} ms");
        var juego = new Form { FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual, Bounds = c, BackColor = Color.Navy };
        juego.Show();
        Win.AlFrente(juego.Handle);
        await Task.Delay(1500);
        Es(!guardian.Visible, "En un juego a pantalla completa se esconde");
        juego.Dispose();
        await Task.Delay(1800);
        Es(guardian.Visible, "Al salir del juego vuelve");
        guardian.Senala(sitio, 30);
        await Task.Delay(1200);
        guardian.Fuera(true);
        Es(!guardian.Visible, "Sale para las fotos de la pantalla");
        guardian.Fuera(false);
        await Task.Delay(700);
        using (var foto = new Bitmap(c.Width, c.Height)) { using (var gr = Graphics.FromImage(foto)) gr.CopyFromScreen(c.Location, Point.Empty, c.Size); using var chica = new Bitmap(foto, c.Width * 2 / 3, c.Height * 2 / 3); chica.Save(Path.Combine(Datos.Carpeta, "prueba.jpg"), System.Drawing.Imaging.ImageFormat.Jpeg); }
        foreach (var f in new Form[] { g, panel, n, guardian }.Concat(otros)) f.Dispose();
        var decia = Nexus.Hora(new(2026, 1, 1, 17, 30, 0));
        Es(decia == "Son las cinco y media de la tarde.", decia);

        // La página, con el puente puesto
        await Conversacion();
        await ElEquipo();
        var cerebro = new Cerebro();
        var hablo = "";
        cerebro.Hablar = (t, _) => { hablo += t + " "; return Task.CompletedTask; };
        await cerebro.Partir();
        var tomada = false;
        for (var i = 0; i < 12 && !tomada; i++) { await Task.Delay(2500); tomada = await cerebro.Preguntar("hola"); }
        Es(tomada && hablo.Length > 0, $"La página responde: {hablo}");
        if (tomada) Es(await cerebro.AlCelular("pon Bruno Mars") == "sin-vinculo", "Sin vincular lo dice");
        await cerebro.Preguntar("quiero que sepas que me gusta el café sin azúcar");
        for (var i = 0; i < 20 && cerebro.Persona.Length == 0; i++) await Task.Delay(200);
        Es(cerebro.Persona.Contains("café"), $"Recuerda lo que la persona cuenta de sí: {cerebro.Persona}");
        Es(await cerebro.Conoce("cómo está el clima") == "weather" && await cerebro.Conoce("explícame qué es la inflación") == "" && await cerebro.Conoce("cuándo juega el Real Madrid") == "football" && await cerebro.Conoce("me harías el favor de decirme cómo está el clima") == "weather", "Sabe qué conoce la página");

        var captura = Path.Combine(carpeta, "pantalla.png");
        Nexus.Foto(Screen.PrimaryScreen!, captura);
        Es(new FileInfo(captura).Length > 1000, "Saca un pantallazo");
        // La alarma suena, se apaga al despertar y veinte minutos después llega el informe
        var dijo = new List<string>();
        var informes = 0;
        var d1 = new Despertador(t => { dijo.Add(t); return Task.CompletedTask; }, () => { informes++; return Task.CompletedTask; }, _ => { }) { Ritmo = (2, 300) };
        d1.Borrar();
        var ya = DateTime.Now;
        var hora = TimeOnly.FromDateTime(ya.AddSeconds(2));
        d1.Poner(new([hora, hora.AddMinutes(5), hora.AddMinutes(10)], [], DateOnly.FromDateTime(ya), true));
        Es(d1.Proximo(ya) is { } px && px > ya, "Sabe cuándo suena la próxima alarma");
        d1.Revisar(ya);
        Es(!d1.Suena, "No suena antes de tiempo");
        d1.Revisar(ya.AddSeconds(4));
        Es(d1.Suena, "La alarma suena");
        for (var i = 0; i < 100 && dijo.Count == 0; i++) await Task.Delay(100);
        Es(dijo.Count > 0 && dijo[0].StartsWith("Buenos días."), $"La alarma habla: {string.Join(" / ", dijo)}");
        Es(d1.Desperto(ya.AddSeconds(20)), "Se apaga al decir que despertó");
        await Task.Delay(500);
        d1.Revisar(ya.AddMinutes(6));
        Es(!d1.Suena && informes == 0, "Después de despertar no vuelve a sonar");
        d1.Revisar(ya.AddMinutes(21));
        Es(informes == 1, "El informe llega veinte minutos después");
        Es(Datos.LeerAlarmas().Count == 0, "La alarma de una vez se borra al despertar");
        // La de todos los días queda, pero hoy no vuelve a sonar aunque Nexus se cierre y se abra
        Datos.GuardarCalladas([]);
        Despertador Otro() => new(t => Task.CompletedTask, () => Task.CompletedTask, _ => { }) { Ritmo = (1, 100) };
        var d2 = Otro();
        d2.Poner(new([hora, hora.AddMinutes(5)], [.. Enum.GetValues<DayOfWeek>()], null, true));
        d2.Revisar(ya); d2.Revisar(ya.AddSeconds(4)); d2.Desperto(ya.AddSeconds(20));
        var d3 = Otro();
        d3.Revisar(ya.AddMinutes(4)); d3.Revisar(ya.AddMinutes(6));
        Es(d3.Lista.Count == 1 && !d3.Suena, "Despertar se recuerda aunque Nexus se reinicie");
        Es(d3.Proximo(ya.AddMinutes(20)) is { } otroDia && otroDia > ya.AddHours(12), "La alarma diaria queda para mañana");
        d3.Borrar();

        await ConCelular();

        // El modelo, en este mismo equipo y sin tarjeta gráfica
        Datos.Ajustes.Mente = "chica";
        using var cabeza = new Cabeza();
        await cabeza.Preparar(Anota);
        Es(cabeza.Mente == null && !File.Exists(Path.Combine(Datos.Carpeta, "mente.pid")), "Con Claude, el modelo queda bajado y sin cargar");
        await Task.WhenAll(cabeza.Partir(Anota), cabeza.Partir(Anota)); // Pedirlo dos veces lo parte una.
        Es(cabeza.Mente != null, "El modelo queda andando");
        if (cabeza.Mente is { } mente)
            foreach (var (dicho, clave) in new[] { ("oye fíjate que tengo que pasar a Rancagua primero y de ahí me voy a Rengo hoy", "Rengo"), ("la música está demasiado fuerte me duele la cabeza", "volumen") })
            {
                r.Restart();
                var d = await mente.Pensar(dicho, "", default);
                Es(d?.Pasos.Any(p => p.Contains(clave)) == true, $"Piensa «{dicho}»: {string.Join(" | ", d?.Pasos ?? [])} {d?.Decir} ({r.ElapsedMilliseconds} ms)");
            }
    }

    /// <summary>El celular que escucha y habla por el computador, con un adb y un celular de mentira.</summary>
    static async Task ConCelular()
    {
        using var falso = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        falso.Start();
        Environment.SetEnvironmentVariable("NEXUS_CELULAR_FALSO", $"{((System.Net.IPEndPoint)falso.LocalEndpoint).Port}");
        Celular.AdbFijo = Path.GetFullPath("Pruebas/bin/Debug/net10.0/Pruebas.exe");
        byte[]? clave = null;
        var recibe = new List<string>();
        System.Net.Sockets.TcpClient? ultimo = null;
        _ = Task.Run(async () =>
        {
            while (true)
            {
                var c = ultimo = await falso.AcceptTcpClientAsync();
                try
                {
                    using var lee = new StreamReader(c.GetStream());
                    using var di = new StreamWriter(c.GetStream()) { AutoFlush = true };
                    var mio = Enlace.Nonce();
                    var suyo = "";
                    while (await lee.ReadLineAsync() is { } l)
                    {
                        var m = System.Text.Json.Nodes.JsonNode.Parse(l)!;
                        var t = (string)m["t"]!;
                        lock (recibe) recibe.Add(t);
                        if (t == "hola") { suyo = (string)m["nonce"]!; await di.WriteLineAsync($$"""{"t":"hola","nonce":"{{mio}}","prueba":"{{(clave == null ? "" : Enlace.Prueba(clave, "celular", suyo, mio))}}"}"""); }
                        else if (t == "vincular") { clave = Convert.FromHexString((string)m["clave"]!); await di.WriteLineAsync("""{"t":"vinculado"}"""); }
                        else if (t == "prueba") await di.WriteLineAsync((string)m["valor"]! == Enlace.Prueba(clave!, "computador", suyo, mio) ? """{"t":"listo"}""" : """{"t":"no"}""");
                        else if (t == "motores") await di.WriteLineAsync("""{"t":"puede","si":true,"mide":""}""");
                        else if (t == "decir") { await di.WriteLineAsync($$"""{"t":"hablado","id":{{m["id"]}},"bien":true}"""); await di.WriteLineAsync("""{"t":"frase","texto":"Oye Nexus, abre Steam.","hace":1500,"fuerza":0.05}"""); }
                        else if (t == "pulso") await di.WriteLineAsync("""{"t":"pulso","bateria":15,"carga":false}""");
                    }
                }
                catch (Exception e) when (e is IOException or ObjectDisposedException) { }
            }
        });
        var cambios = new List<bool>();
        string oyo = "";
        async Task<bool> Hasta(Func<bool> si) { for (var i = 0; i < 300 && !si(); i++) await Task.Delay(100); return si(); }
        var cel = new Celular(true);
        cel.Cambio += si => { lock (cambios) cambios.Add(si); };
        cel.Frase += (t, cuando, _, _) => oyo = DateTime.UtcNow - cuando > TimeSpan.FromSeconds(1.4) ? t : "sin la hora";
        cel.Partir();
        Es(await cel.Union == "" && clave != null, $"Se vincula con el celular: {await cel.Union}");
        Es(await Hasta(() => cel.EnUso), "El celular queda escuchando y hablando");
        Es(await cel.Decir("Hola") && await Hasta(() => oyo == "Oye Nexus, abre Steam."), $"Habla y oye por el celular: {oyo}");
        Es(await Hasta(() => File.ReadAllText(Path.Combine(Datos.Carpeta, "registro.txt")).Contains("batería 15 %, sin cargar")), "Anota la batería del celular");
        var toco = false;
        cel.Toque += () => toco = true;
        await ultimo!.GetStream().WriteAsync("{\"t\":\"toque\"}\n"u8.ToArray());
        Es(await Hasta(() => toco), "Nota que tocaron la pantalla del celular");
        ultimo!.Close();
        Es(await Hasta(() => cambios.Contains(false)), "Nota que se soltó el cable");
        Es(await Hasta(() => cambios is [true, false, true]), "Vuelve solo cuando lo conectan");
        lock (recibe) Es(recibe.Count(x => x == "vincular") == 1, "La clave se acuerda una sola vez");
        cel.Dispose();
        await Task.Delay(500);
        clave = new byte[32];
        using var otro = new Celular(false);
        otro.Partir();
        Es((await otro.Union).Contains("no está vinculado"), $"Otro celular no puede: {await otro.Union}");
        Environment.SetEnvironmentVariable("NEXUS_CELULAR_FALSO", null);
    }
}

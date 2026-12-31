using System.Text.Json;
using System.Text.RegularExpressions;

namespace Nexus;

/// <summary>El equipo de agentes trabajando: la fila, uno a la vez, y lo que se cuenta al terminar. Ninguno envía, compra ni borra.</summary>
sealed partial class Nexus
{
    Equipo? guardado;
    Equipo Agencia => guardado ??= CargarEquipo();
    Encargo? enMano; // El que se está haciendo ahora.
    bool enClaude, trabajando, mudo;
    DateTime pausa = DateTime.MinValue; // El plan llegó a su límite: hasta cuándo se espera.
    static string Pizarra => Path.Combine(Datos.Carpeta, "equipo.html");

    static Equipo CargarEquipo() { var q = Datos.LeerEquipo(); Agentes.Retomar(q, DateTime.Now); return q; }
    void GuardarEquipo()
    {
        Datos.GuardarEquipo(Agencia);
        try { File.WriteAllText(Pizarra, Agentes.Pagina(Agencia, DateTime.Now)); } catch (IOException e) { Datos.Registro($"Equipo: {e.Message}"); }
    }

    /// <summary>Cada rato: pone en la fila lo que toca vigilar hoy y retoma lo pendiente.</summary>
    void RevisarEquipo()
    {
        try
        {
            var ahora = DateTime.Now;
            var toca = Agentes.PorMirar(Agencia, ahora);
            foreach (var v in toca) { v.Visto = ahora; Agentes.Sumar(Agencia, "vigia", v.Que, ahora); }
            if (toca.Count > 0) GuardarEquipo();
            _ = Trabajar();
        }
        catch (Exception e) { Datos.Registro($"Equipo: {e}"); }
    }

    // --- Recibir un encargo ---
    async Task<bool> Encargar(string que, string quien)
    {
        if (quien == "archivero") return await OrdenarDescargas();
        if (que.Length == 0) que = await Pregunta(quien switch { "vigia" => "¿Qué quieres que vigile?", "lector" => "¿Qué documento leo?", _ => $"Dime, ¿qué le pido {(quien == "equipo" ? "al equipo" : "al " + quien)}?" });
        if (que.Length == 0 || Ordenes.EsAlto(que)) { await Di("Entonces lo dejamos."); return true; }
        if (!await HayClaude()) return true;
        if (quien == "lector") return await Lector(que);
        if (quien == "vigia") return await Vigilar(que);
        if (quien == "equipo") return await Repartir(que);
        Anotar(quien, que);
        var delante = Agencia.Encargos.Count(e => e.Estado is "espera" or "trabaja") - 1;
        await Di($"Se lo paso {AQuien(quien)}. {(delante > 0 ? $"Tiene {(delante == 1 ? "un trabajo" : $"{Cifra(delante)} trabajos")} por delante. " : "")}Te aviso cuando termine.");
        _ = Trabajar();
        return true;
    }
    static string AQuien(string id) => "al " + (Agentes.De(id)?.Nombre[3..] ?? id);
    static string ElAgente(string id) => Agentes.De(id)?.Nombre ?? "el equipo";
    static string Mayuscula(string t) => t.Length == 0 ? t : char.ToUpper(t[0]) + t[1..];
    Encargo Anotar(string quien, string que, int grupo = 0, string archivo = "") { var e = Agentes.Sumar(Agencia, quien, que, DateTime.Now, grupo, archivo); GuardarEquipo(); return e; }

    async Task<bool> Repartir(string que)
    {
        Muestra("Reparto el trabajo", que, Azul);
        var (datos, error) = await Avisando(Claude.Conversar(Agentes.Reparto, que, Agentes.FormaReparto, false, TimeSpan.FromSeconds(40)), 1500, "Veo a quién se lo doy.");
        var partes = datos is { } d ? Agentes.LeerReparto(d) : [];
        if (partes.Count == 0) return await Falla(error == "limite" ? "Tu plan de Claude llegó a su límite por ahora. Prueba más tarde." : "No supe a quién dárselo. Pídeselo directo a uno, por ejemplo: pídele al investigador.", $"Reparto: {error}");
        var grupo = partes.Count > 1 ? Agencia.Serie + 1 : 0;
        foreach (var (agente, encargo) in partes) Agentes.Sumar(Agencia, agente, encargo, DateTime.Now, grupo);
        GuardarEquipo();
        var nombres = partes.Select(p => ElAgente(p.agente)).Distinct().ToList();
        await Di($"Lo toma{(nombres.Count > 1 ? "n" : "")} {(nombres.Count > 1 ? $"{string.Join(", ", nombres[..^1])} y {nombres[^1]}" : nombres[0])}. Te aviso cuando esté listo.");
        _ = Trabajar();
        return true;
    }

    async Task<bool> Vigilar(string que)
    {
        var plano = Texto.Plano(que);
        if (Agencia.Vigilados.Any(v => Texto.Plano(v.Que) == plano)) { await Di($"Eso ya lo estoy vigilando: {que}."); return true; }
        if (Agencia.Vigilados.Count >= Agentes.MaximoVigilados) { await Di($"Ya vigilo {Cifra(Agentes.MaximoVigilados)} cosas, que es el máximo para no gastar tu plan. Di: deja de vigilar, y cuál."); return true; }
        Agencia.Vigilados.Add(new() { Que = que, Visto = DateTime.Now });
        Anotar("vigia", que);
        await Di("Listo. Lo miro ahora para saber cómo está, y después una vez al día. Solo te hablo si cambia.");
        _ = Trabajar();
        return true;
    }

    async Task<bool> Lector(string dicho)
    {
        var (nombre, pregunta) = Agentes.Documento(dicho);
        var hay = nombre.Length == 0 ? [] : (await Task.Run(() => Indice.Buscar(nombre, "archivo"))).Where(c => Papeles.SeLee(c.Destino) && File.Exists(c.Destino)).Take(3).ToList();
        if (hay.Count == 0) return await Falla($"No encontré un documento que se llame {nombre} y que sepa leer. Leo PDF, Word, Excel, PowerPoint y texto.", "El lector no encontró el documento");
        foreach (var c in hay)
        {
            // Su contenido sale hacia Claude: se confirma cuál, cada vez.
            var dice = await Pregunta($"Encontré {Path.GetFileNameWithoutExtension(c.Nombre)}. ¿Se lo paso a Claude para leerlo? Dime sí o no.");
            if (dice.Length == 0 || Ordenes.EsAlto(dice)) break;
            if (!Ordenes.EsSi(dice)) continue;
            Anotar("lector", pregunta.Length > 0 ? pregunta : $"Resume {Path.GetFileNameWithoutExtension(c.Nombre)}", 0, c.Destino);
            await Di("Lo leo y te cuento.");
            _ = Trabajar();
            return true;
        }
        await Di("Entonces no lo leo.");
        return true;
    }

    // --- Hacer el trabajo ---
    async Task Trabajar()
    {
        if (trabajando) return;
        trabajando = true;
        try
        {
            while (DateTime.UtcNow > pausa && Agentes.Siguiente(Agencia) is { } e)
            {
                enMano = e;
                (e.Estado, e.Intentos) = ("trabaja", e.Intentos + 1);
                GuardarEquipo();
                var error = "";
                try { error = await Hacerlo(e); }
                catch (Exception x) { Datos.Registro($"Agente {e.Agente}: {x}"); error = x is IOException ? x.Message : "nada"; }
                enMano = null;
                if (e.Estado == "cancelado") { GuardarEquipo(); continue; } // Lo cancelaron mientras trabajaba.
                if (error == "ocupado") { (e.Estado, e.Intentos) = ("espera", e.Intentos - 1); GuardarEquipo(); await Task.Delay(15000); continue; }
                if (error == "limite")
                {
                    (e.Estado, e.Intentos) = ("espera", e.Intentos - 1);
                    pausa = DateTime.UtcNow.AddHours(1);
                    GuardarEquipo();
                    Contar("Tu plan de Claude llegó a su límite, así que el equipo queda en pausa. Sigo solo cuando se renueve.");
                    return;
                }
                if (error == "nada" && e.Intentos < 2) { e.Estado = "espera"; GuardarEquipo(); await Task.Delay(5000); continue; }
                if (error.Length > 0) Fallo(e, error); else Termino(e);
            }
        }
        catch (Exception e) { Datos.Registro($"Equipo: {e}"); }
        finally { trabajando = false; enMano = null; }
    }

    /// <summary>Vacío si quedó hecho, o el motivo por el que no.</summary>
    async Task<string> Hacerlo(Encargo e)
    {
        var a = Agentes.De(e.Agente)!;
        var antes = string.Join("\n\n", Agencia.Encargos.Where(x => e.Grupo > 0 && x.Grupo == e.Grupo && x.Id < e.Id && x.Hecho != null).Select(x => $"{x.Agente}: {Agentes.Llano(x.Hecho!, true)}"));
        var documento = "";
        var cortado = false;
        if (e.Archivo.Length > 0)
        {
            documento = await Task.Run(() => Papeles.Leer(e.Archivo));
            if (documento.Length == 0) return "Ese documento es solo una imagen, sin texto que pueda leer.";
            if (cortado = documento.Length > Papeles.Tope) documento = documento[..Papeles.Tope];
        }
        var vigilado = Agencia.Vigilados.FirstOrDefault(v => e.Agente == "vigia" && v.Que == e.Que);
        var situacion = vigilado?.Situacion ?? "";
        enClaude = true;
        JsonElement? datos;
        string error;
        try { (datos, error) = await Claude.Buscar(Agentes.Pedido(e, DateTime.Now, antes, situacion, documento), Agentes.FormaTrabajo, a.Web); }
        finally { enClaude = false; }
        if (error.Length > 0) return error;
        if (datos is not { } d || Agentes.Leer(d) is not { } hecho) return "nada";
        if (cortado) hecho.Falta = $"El documento es largo y leí solo el comienzo. {hecho.Falta}".Trim();
        e.Hecho = hecho;
        if (vigilado != null)
        {
            hecho.Cambio |= situacion.Length == 0;
            if (hecho.Cambio && hecho.Situacion.Length > 0) vigilado.Situacion = hecho.Situacion;
        }
        return "";
    }

    void Termino(Encargo e)
    {
        (e.Estado, e.Termino) = ("listo", DateTime.Now);
        GuardarEquipo();
        Datos.Registro($"Agente {e.Agente}: listo");
        if (e.Grupo > 0 && Agencia.Encargos.Any(x => x.Grupo == e.Grupo && x.Estado == "espera")) return; // Se cuenta cuando termina el último.
        if (e.Agente == "vigia" && !e.Hecho!.Cambio) return;
        var h = e.Hecho!;
        var sigue = e.Agente switch { "redactor" => " Di: léeme lo del redactor, o copia lo del redactor.", "vendedor" => " Di: muéstramelo, o copia lo del vendedor.", "guionista" => " Di: muéstramelo, o pasa el plan a mis tareas.", "planificador" => " Si te sirve, di: pasa el plan a mis tareas.", "vigia" => "", _ => " Si quieres verlo, di: muéstramelo." };
        Contar($"{(e.Agente == "vigia" ? $"Novedades del vigía sobre {e.Que}." : $"{Mayuscula(ElAgente(e.Agente))} terminó.")} {h.Resumen}{(h.Falta.Length > 0 && e.Agente is "redactor" or "vendedor" ? " Le faltan datos que tienes que completar." : "")}{sigue}");
    }
    void Fallo(Encargo e, string error)
    {
        var motivo = error switch { "demora" => "Se demoró demasiado.", "falta" => "Falta instalar el programa de Claude.", "cuenta" => "Hay que entrar de nuevo con tu cuenta de Claude.", "pagado" => "Tu Claude está usando una clave que se paga aparte.", "cancelado" => "Se canceló.", "nada" => "No hubo una respuesta que sirviera.", _ => error };
        Agentes.Fallar(Agencia, e, motivo, DateTime.Now, error == "cancelado" ? "cancelado" : "fallo");
        GuardarEquipo();
        if (error == "cancelado") return;
        Datos.NoPudo($"{e.Agente}: {e.Que}", motivo);
        Contar($"{Mayuscula(ElAgente(e.Agente))} no pudo terminar. {motivo}");
    }
    /// <summary>Lo dice cuando no moleste: ni descansando, ni en una llamada, ni mientras la persona habla.</summary>
    void Contar(string t) => _ = Despues(async () => { while (descansa || Energia.OtroOye()) await Task.Delay(2000); return t; });

    // --- Preguntar por ellos ---
    Encargo? Ultimo(string quien) => Agencia.Encargos.LastOrDefault(e => e.Estado == "listo" && e.Hecho != null && (quien.Length == 0 || e.Agente == quien));
    async Task<bool> SobreAgentes(string quien, string accion)
    {
        switch (accion)
        {
            case "quienes":
                VerEquipo();
                await Di($"Son {Cifra(Agentes.Todos.Length)}. {string.Join(" ", Agentes.Todos.Select(a => $"{Mayuscula(a.Nombre)}: {char.ToLower(a.Hace[0]) + a.Hace[1..]}"))} Te los dejo en la pantalla.");
                return true;
            case "ver": VerEquipo(); return true;
            case "estado":
                var anda = Agencia.Encargos.FirstOrDefault(e => e.Estado == "trabaja" && (quien.Length == 0 || e.Agente == quien));
                var fila = Agencia.Encargos.Count(e => e.Estado == "espera" && (quien.Length == 0 || e.Agente == quien));
                var pausado = DateTime.UtcNow < pausa && fila > 0 ? " Está en pausa hasta que se renueve tu plan de Claude." : "";
                var dice = $"{(anda != null ? $"{Mayuscula(ElAgente(anda.Agente))} está con esto: {anda.Que.TrimEnd('.')}." : "")}{(fila > 0 ? $" Hay {(fila == 1 ? "un trabajo" : $"{Cifra(fila)} trabajos")} en espera." : "")}{pausado}".Trim();
                await Di(dice.Length > 0 ? dice : Ultimo(quien) is { } u ? $"No hay nada pendiente. Lo último lo hizo {ElAgente(u.Agente)}: {(u.Hecho!.Titulo.Length > 0 ? u.Hecho.Titulo : u.Que).TrimEnd('.')}." : "No hay nada pendiente. Pídeles algo cuando quieras.");
                return true;
            case "vigilados":
                await Di(Agencia.Vigilados.Count == 0 ? "No estoy vigilando nada. Di: vigila, y qué." : $"Estoy vigilando {string.Join("; ", Agencia.Vigilados.Select(v => v.Que))}.");
                return true;
            case "contar" or "leer":
                if (Ultimo(quien) is not { } e1) { await Di(quien.Length > 0 ? $"{Mayuscula(ElAgente(quien))} todavía no ha terminado nada." : "Todavía no hay nada terminado."); return true; }
                if (accion == "contar") { await Di($"{e1.Hecho!.Resumen}"); return true; }
                var todo = Agentes.Llano(e1.Hecho!);
                // Leer más de dos minutos seguidos cansa: el resto se ve.
                if (todo.Length > 1800) { var fin = todo.LastIndexOfAny(['.', '\n'], 1800); todo = todo[..(fin > 600 ? fin + 1 : 1800)] + " El resto lo dejé en la pantalla."; VerEquipo(); }
                await Di(todo);
                return true;
        }
        return true;
    }
    void VerEquipo() { GuardarEquipo(); Indice.Abrir(Pizarra); }

    async Task<bool> CambiarAgentes(string que, string accion)
    {
        switch (accion)
        {
            case "copiar":
                if (Ultimo(que.Length > 0 ? que : "redactor") is not { } e) { await Di("Todavía no hay nada que copiar."); return true; }
                Clipboard.SetText(Agentes.Llano(e.Hecho!, true));
                await Di("Copiado. Di pega, donde lo quieras.");
                return true;
            case "cancelar":
                var van = Agencia.Encargos.Where(x => x.Estado is "espera" or "trabaja" && (que.Length == 0 || x.Agente == que)).ToList();
                if (van.Count == 0) { await Di("No hay nada que cancelar."); return true; }
                foreach (var x in van.Where(x => x.Estado is "espera" or "trabaja")) Agentes.Fallar(Agencia, x, "Lo cancelaste.", DateTime.Now, "cancelado");
                if (enClaude && enMano is { Estado: "cancelado" }) Claude.Cancelar();
                GuardarEquipo();
                await Di(van.Count == 1 ? "Listo, lo cancelé." : $"Listo, cancelé {Cifra(van.Count)} trabajos.");
                return true;
            case "no-vigilar":
                var lista = Agencia.Vigilados;
                var v = que.Length == 0 ? lista.Count == 1 ? lista[0] : null : Texto.Elegir(que, lista, x => x.Que, null, 0.6).FirstOrDefault();
                if (v == null) { await Di(lista.Count == 0 ? "No estoy vigilando nada." : $"¿Cuál? Estoy vigilando {string.Join("; ", lista.Select(x => x.Que))}. Di: deja de vigilar, y cuál."); return true; }
                lista.Remove(v);
                GuardarEquipo();
                await Di($"Listo, ya no vigilo {v.Que}.");
                return true;
            case "tareas": return await PasarATareas();
            case "deshacer": return await DeshacerOrden();
        }
        return true;
    }

    async Task<bool> PasarATareas()
    {
        if (Agencia.Encargos.LastOrDefault(e => e.Estado == "listo" && e.Hecho?.Pasos.Count > 0) is not { } e) { await Di("Todavía no hay un plan. Di: hazme un plan para, y qué quieres lograr."); return true; }
        var van = 0;
        mudo = true; // La página avisa cada tarea; aquí se dice una sola vez, al final.
        try { foreach (var p in e.Hecho!.Pasos) if (await cerebro.Preguntar($"agrega la tarea {p.TrimEnd('.')}") && cerebro.Duda.Length == 0) van++; }
        finally { mudo = false; }
        if (van == 0) return await Falla("No pude pasar el plan a tus tareas.", "La página no recibió las tareas");
        await Di($"Listo, {(van == 1 ? "quedó una tarea nueva" : $"quedaron {Cifra(van)} tareas nuevas")}.");
        return true;
    }

    // --- El archivero ---
    /// <summary>La prueba usa otra carpeta.</summary>
    public static string? Descargas;
    static string CarpetaDescargas => Descargas ?? Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders", "{374DE290-123F-4565-9164-39C4925E467B}", null) as string ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");

    async Task<bool> OrdenarDescargas()
    {
        var c = CarpetaDescargas;
        if (!Directory.Exists(c)) return await Falla("No encontré tu carpeta de descargas.", "Sin carpeta de descargas");
        var plan = Agentes.Ordenar(new DirectoryInfo(c).EnumerateFiles().Where(f => (f.Attributes & (FileAttributes.Hidden | FileAttributes.System)) == 0).Select(f => (f.Name, f.LastWriteTime > f.CreationTime ? f.LastWriteTime : f.CreationTime)), DateTime.Now);
        if (plan.Count == 0) { await Di("Tus descargas ya están ordenadas. Lo de hoy no lo toco."); return true; }
        var grupos = plan.GroupBy(p => p.carpeta).OrderByDescending(g => g.Count()).Take(3).Select(g => $"{Cifra(g.Count())} en {g.Key}");
        if (!await Confirma($"Hay {(plan.Count == 1 ? "un archivo suelto" : $"{Cifra(plan.Count)} archivos sueltos")}: {string.Join(", ", grupos)}. ¿Los paso a carpetas por tipo? No borro nada y se puede deshacer.")) return true;
        var movidos = await Task.Run(() => Mover(plan.Select(p => new Movido(Path.Combine(c, p.nombre), Path.Combine(c, p.carpeta, p.nombre)))));
        if (movidos.Count == 0) return await Falla("No pude mover ninguno. Puede que estén abiertos.", "El archivero no movió nada");
        Agencia.Movidos = movidos;
        var e = Agentes.Sumar(Agencia, "archivero", "Ordenar las descargas", DateTime.Now);
        (e.Estado, e.Termino, e.Hecho) = ("listo", DateTime.Now, new() { Titulo = "Descargas ordenadas", Resumen = $"Pasé {movidos.Count} archivos a carpetas por tipo.", Secciones = [.. movidos.GroupBy(m => Path.GetFileName(Path.GetDirectoryName(m.A))!).Select(g => new Seccion(g.Key, string.Join("\n", g.Select(m => Path.GetFileName(m.A)))))] });
        GuardarEquipo();
        _ = Indice.Leer();
        await Di($"Listo, ordené {(movidos.Count == 1 ? "un archivo" : $"{Cifra(movidos.Count)} archivos")}{(movidos.Count < plan.Count ? ". Los demás estaban en uso" : "")}. Si no te gusta, di: deja las descargas como estaban.");
        return true;
    }
    async Task<bool> DeshacerOrden()
    {
        if (Agencia.Movidos.Count == 0) { await Di("No hay nada que deshacer."); return true; }
        var eran = Agencia.Movidos;
        var vueltos = await Task.Run(() => Mover(eran.Select(m => new Movido(m.A, m.De))));
        Agencia.Movidos = [];
        GuardarEquipo();
        _ = Indice.Leer();
        await Di($"Listo, {(vueltos.Count == eran.Count ? "todo volvió a su lugar" : $"volvieron {Cifra(vueltos.Count)} de {Cifra(eran.Count)}. Los demás ya no estaban")}.");
        return true;
    }
    static List<Movido> Mover(IEnumerable<Movido> lista)
    {
        var hechos = new List<Movido>();
        foreach (var m in lista)
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(m.A)!);
                var a = Agentes.Libre(m.A, File.Exists);
                File.Move(m.De, a);
                hechos.Add(new(m.De, a));
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Datos.Registro($"Archivero: {e.Message}"); }
        return hechos;
    }
}

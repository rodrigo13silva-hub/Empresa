namespace Nexus;

static partial class Prueba
{
    /// <summary>El equipo de agentes de punta a punta, con el Claude de mentira y una carpeta de descargas de prueba.</summary>
    static async Task ElEquipo()
    {
        Claude.Programa = Path.GetFullPath("Pruebas/bin/Debug/net10.0/Pruebas.exe");
        var dir = Directory.CreateTempSubdirectory("descargas").FullName;
        Nexus.Descargas = dir;
        var voz = new Muda();
        var nexus = new Nexus(voz);
        async Task<string> Oye(string t, string espera, int segundos = 25)
        {
            voz.Dijo.Clear();
            nexus.Oyo(t, DateTime.UtcNow, 0.1f);
            for (var i = 0; i < segundos * 10 && !voz.Dijo.Any(d => d.Contains(espera)); i++) await Task.Delay(100);
            await Task.Delay(300);
            return string.Join(" ", voz.Dijo);
        }
        async Task Va(string t, string espera) { var dijo = await Oye(t, espera); Es(dijo.Contains(espera), $"Equipo: «{t}» -> {dijo}"); }
        for (var i = 0; i < 20 && !await nexus.Conoce("mis tareas"); i++) await Task.Delay(1500);

        await Va("Oye Nexus, pídele al investigador un informe sobre las telas ignífugas", "El investigador terminó. Hecho con WebSearch,WebFetch.");
        await Va("Oye Nexus, redáctame un correo para el banco", "El redactor terminó. Hecho con nada.");
        await Va("Oye Nexus, copia lo del redactor", "Copiado");
        Es(Clipboard.GetText() == "Asunto: Prueba", $"Copia el borrador: {Clipboard.GetText()}");
        await Va("Oye Nexus, hazme un plan para ordenar la bodega", "El planificador terminó.");
        await Va("Oye Nexus, pasa el plan a mis tareas", "quedaron dos tareas nuevas");
        await Va("Oye Nexus, mis tareas", "Pintar la bodega");
        await Va("Oye Nexus, hazme un plan de video sobre las parkas nuevas", "El guionista terminó. Hecho con nada.");
        await Va("Oye Nexus, prepárame una propuesta para una viña de Rancagua", "El vendedor terminó. Hecho con nada.");
        await Va("Oye Nexus, copia lo del vendedor", "Copiado");
        await Va("Oye Nexus, encárgate de repartir esto", "El redactor terminó. Hecho con nada. Vi lo anterior.");
        await Va("Oye Nexus, vigila el dólar", "Novedades del vigía sobre el dólar");
        await Va("Oye Nexus, qué estás vigilando", "Estoy vigilando el dólar");
        await Va("Oye Nexus, deja de vigilar el dólar", "ya no vigilo");
        await Va("Oye Nexus, cómo van los agentes", "No hay nada pendiente");

        foreach (var (n, dias) in new[] { ("viejo.pdf", 3), ("cuentas.xlsx", 3), ("hoy.pdf", 0) })
        {
            File.WriteAllText(Path.Combine(dir, n), n);
            File.SetCreationTime(Path.Combine(dir, n), DateTime.Now.AddDays(-dias));
            File.SetLastWriteTime(Path.Combine(dir, n), DateTime.Now.AddDays(-dias));
        }
        await Va("Oye Nexus, ordena mis descargas", "¿Los paso a carpetas");
        await Va("sí", "ordené dos archivos");
        Es(File.Exists(Path.Combine(dir, "PDF", "viejo.pdf")) && File.Exists(Path.Combine(dir, "Planillas", "cuentas.xlsx")) && File.Exists(Path.Combine(dir, "hoy.pdf")), "Ordena las descargas y deja lo de hoy");
        await Va("Oye Nexus, deja las descargas como estaban", "todo volvió a su lugar");
        Es(File.Exists(Path.Combine(dir, "viejo.pdf")) && File.Exists(Path.Combine(dir, "cuentas.xlsx")), "Se puede deshacer");
        var hoja = File.ReadAllText(Path.Combine(Datos.Carpeta, "equipo.html"));
        Es(hoja.Contains("Trabajo de prueba") && Datos.LeerEquipo().Encargos.Count >= 5, "Queda guardado lo que hizo el equipo");
        nexus.Apagado();
        Claude.Programa = null;
        Nexus.Descargas = null;
        Directory.Delete(dir, true);
    }
}

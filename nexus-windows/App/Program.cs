namespace Nexus;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args is ["--probar", var pagina]) { Cerebro.Pagina = pagina; return Prueba.Correr(); }
        if (args is ["--espera", ..]) Thread.Sleep(2500);
        using var uno = new Mutex(true, "Nexus-manos-libres", out var primero);
        if (!primero) return 0;
        Application.ThreadException += (_, e) => Datos.Registro($"Error: {e.Exception}");
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Datos.Registro($"Error grave: {e.ExceptionObject}");
        SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
        Application.Run(new Nexus());
        return 0;
    }
}

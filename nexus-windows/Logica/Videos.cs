namespace Nexus;

/// <summary>Un enlace que se ve en la página, con el alto que ocupa.</summary>
public sealed record Enlazado(string Nombre, string Url, int Arriba, int Abajo);

/// <summary>Qué video de una página de resultados es el que se pidió.</summary>
public static class Videos
{
    /// <summary>El código del video, si el enlace lleva a uno. Los cortos y los canales no cuentan.</summary>
    public static string? Codigo(string url, string sitio)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || !Uri.TryCreate(sitio, UriKind.Absolute, out var s) || u.Scheme != s.Scheme || u.Authority != s.Authority || u.AbsolutePath != "/watch") return null;
        return u.Query.TrimStart('?').Split('&').FirstOrDefault(p => p.StartsWith("v="))?[2..] is { Length: 11 } v ? v : null;
    }

    public static bool EsAviso(string texto) => Texto.Plano(texto) is "patrocinado" or "anuncio" or "sponsored" or "ad" or "publicidad";

    /// <summary>El primer resultado que no es un aviso pagado, en el orden de la página. Null si no hay ninguno.</summary>
    public static Enlazado? Elegir(IEnumerable<Enlazado> enlaces, IReadOnlyCollection<(int Arriba, int Abajo)> avisos, string sitio) =>
        // La foto y el título de un mismo video son enlaces distintos: basta que uno esté junto al aviso para descartarlo.
        enlaces.Where(e => Codigo(e.Url, sitio) != null).GroupBy(e => Codigo(e.Url, sitio))
            .Where(g => !g.Any(e => EsAviso(e.Nombre)) && !avisos.Any(a => g.Any(e => e.Abajo > e.Arriba && a.Arriba < e.Abajo && a.Abajo > e.Arriba)))
            .Select(g => g.MaxBy(e => e.Nombre.Length)).FirstOrDefault();
}

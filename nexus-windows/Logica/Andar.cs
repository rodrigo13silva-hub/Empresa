using System.Drawing;

namespace Nexus;

/// <summary>Dónde se para el Guardián y dónde va su globo. Nunca encima de lo que señala. Los pies son el punto; «e» es cuántos píxeles mide cada unidad del dibujo.</summary>
public static class Andar
{
    public const int Medio = 46, Alto = 214, Alcance = 100;
    public static Rectangle Cuerpo(Point pies, float e) => Rectangle.FromLTRB(pies.X - (int)(Medio * e), pies.Y - (int)(Alto * e), pies.X + (int)(Medio * e), pies.Y);

    /// <summary>El lugar más cercano que cabe entero en la pantalla.</summary>
    public static Point Cabe(Point pies, Rectangle area, float e) => new(
        Math.Clamp(pies.X, area.Left + (int)(Medio * e), Math.Max(area.Left + (int)(Medio * e), area.Right - (int)(Medio * e))),
        Math.Clamp(pies.Y, Math.Min(area.Bottom, area.Top + (int)(Alto * e)), area.Bottom));

    /// <summary>Al lado de una cosa, con la mano llegando a ella: el costado más cerca de donde está. Si es tan ancha que no cabe, debajo o encima.</summary>
    public static Point Junto(Rectangle cosa, Rectangle area, Point desde, float e)
    {
        var y = cosa.Top + cosa.Height / 2 + (int)(112 * e);
        Point[] sitios = [new(cosa.Left - (int)(Alcance * e), y), new(cosa.Right + (int)(Alcance * e), y)];
        var buenos = sitios.Select(p => (de: p, es: Cabe(p, area, e))).Where(p => p.de.X == p.es.X && !Cuerpo(p.es, e).IntersectsWith(cosa)).Select(p => p.es).ToList();
        if (buenos.Count > 0) return buenos.MinBy(p => Math.Abs(p.X - desde.X));
        var medio = Math.Clamp(desde.X, cosa.Left, Math.Max(cosa.Left, cosa.Right));
        var debajo = Cabe(new(medio, cosa.Bottom + (int)((Alto + 14) * e)), area, e);
        if (!Cuerpo(debajo, e).IntersectsWith(cosa)) return debajo;
        var encima = Cabe(new(medio, cosa.Top - (int)(8 * e)), area, e);
        if (!Cuerpo(encima, e).IntersectsWith(cosa)) return encima;
        // Llena la pantalla: se queda en el suelo, en la esquina.
        return Cabe(new(area.Right, area.Bottom), area, e);
    }

    /// <summary>El globo: sobre la cabeza o a un lado, dentro de la pantalla, sin tapar al Guardián ni lo que señala.</summary>
    public static Point Globo(Size globo, Point pies, Rectangle area, Rectangle cosa, float e)
    {
        var c = Cuerpo(pies, e);
        var aire = (int)(6 * e);
        int X(int x) => Math.Clamp(x, area.Left + aire, Math.Max(area.Left + aire, area.Right - globo.Width - aire));
        int Y(int y) => Math.Clamp(y, area.Top + aire, Math.Max(area.Top + aire, area.Bottom - globo.Height - aire));
        var derecha = pies.X < area.Left + area.Width / 2;
        Point der = new(c.Right + aire, Y(c.Top + (int)(30 * e) - globo.Height / 2)), izq = new(c.Left - aire - globo.Width, der.Y);
        Point[] sitios = [new(X(derecha ? c.Left : c.Right - globo.Width), c.Top - aire - globo.Height), derecha ? der : izq, derecha ? izq : der, new(X(pies.X - globo.Width / 2), Y(c.Bottom + aire))];
        foreach (var s in sitios)
        {
            var r = new Rectangle(s, globo);
            if (area.Contains(r) && !r.IntersectsWith(c) && !r.IntersectsWith(cosa)) return s;
        }
        return new(X(sitios[0].X), Y(sitios[0].Y));
    }
}

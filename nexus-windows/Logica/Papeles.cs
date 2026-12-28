using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using UglyToad.PdfPig;

namespace Nexus;

/// <summary>Saca el texto de un documento en este mismo computador, para el lector. Las fórmulas y las macros no se ejecutan.</summary>
public static class Papeles
{
    /// <summary>Lo que se le pasa a Claude como máximo: unas treinta páginas.</summary>
    public const int Tope = 60_000;
    static readonly string[] Conocidos = [".pdf", ".docx", ".xlsx", ".xlsm", ".pptx", ".txt", ".md", ".csv"];
    public static bool SeLee(string ruta) => Conocidos.Contains(Path.GetExtension(ruta).ToLowerInvariant());

    /// <summary>El texto, vacío si no trae: un PDF escaneado es solo una imagen.</summary>
    public static string Leer(string ruta)
    {
        try
        {
            return (Path.GetExtension(ruta).ToLowerInvariant() switch
            {
                ".pdf" => DePdf(ruta),
                ".docx" => DeZip(ruta, @"^word/document\.xml$", "p", "t", ""),
                ".pptx" => DeZip(ruta, @"^ppt/slides/slide\d+\.xml$", "p", "t", ""),
                ".xlsx" or ".xlsm" => DeExcel(ruta),
                _ => Texto(ruta),
            }).Trim();
        }
        // Un documento con clave o dañado, sea del tipo que sea, no puede botar a Nexus.
        catch (Exception e) when (e is not OutOfMemoryException) { throw new IOException($"No pude leer el documento: {e.Message}", e); }
    }

    static string DePdf(string ruta)
    {
        using var d = PdfDocument.Open(ruta);
        var s = new StringBuilder();
        foreach (var p in d.GetPages())
        {
            s.AppendLine(string.Join(' ', p.GetWords().Select(w => w.Text)));
            if (s.Length > Tope) break;
        }
        return s.ToString();
    }

    static XDocument Abrir(ZipArchiveEntry e)
    {
        using var f = e.Open();
        using var x = XmlReader.Create(f, new() { DtdProcessing = DtdProcessing.Prohibit, MaxCharactersInDocument = 80_000_000 });
        return XDocument.Load(x);
    }
    static int Numero(string n) => int.TryParse(Regex.Match(n, @"\d+").Value, out var i) ? i : 0;

    static string DeZip(string ruta, string partes, string parrafo, string texto, string entre)
    {
        using var z = ZipFile.OpenRead(ruta);
        return string.Join("\n", z.Entries.Where(e => Regex.IsMatch(e.FullName, partes)).OrderBy(e => Numero(e.Name))
            .SelectMany(e => Abrir(e).Descendants().Where(x => x.Name.LocalName == parrafo))
            .Select(p => string.Join(entre, p.Descendants().Where(x => x.Name.LocalName == texto).Select(x => x.Value))).Where(l => l.Length > 0));
    }

    static string DeExcel(string ruta)
    {
        using var z = ZipFile.OpenRead(ruta);
        static string Junto(XElement x) => string.Concat(x.Descendants().Where(y => y.Name.LocalName == "t").Select(y => y.Value));
        List<string> comunes = z.GetEntry("xl/sharedStrings.xml") is { } c ? [.. Abrir(c).Root!.Elements().Select(Junto)] : [];
        var s = new StringBuilder();
        foreach (var hoja in z.Entries.Where(e => Regex.IsMatch(e.FullName, @"^xl/worksheets/sheet\d+\.xml$")).OrderBy(e => Numero(e.Name)))
            foreach (var fila in Abrir(hoja).Descendants().Where(x => x.Name.LocalName == "row"))
            {
                var celdas = fila.Elements().Where(x => x.Name.LocalName == "c").Select(x =>
                {
                    var v = x.Elements().FirstOrDefault(y => y.Name.LocalName == "v")?.Value ?? "";
                    return (string?)x.Attribute("t") switch { "s" => int.TryParse(v, out var i) && i < comunes.Count ? comunes[i] : "", "inlineStr" => Junto(x), _ => v };
                });
                if (string.Join('\t', celdas).TrimEnd() is { Length: > 0 } l) s.Append(l).Append('\n');
                if (s.Length > Tope) return s.ToString();
            }
        return s.ToString();
    }

    static string Texto(string ruta)
    {
        using var f = File.OpenRead(ruta);
        var b = new byte[Math.Min(f.Length, Tope * 2)];
        f.ReadExactly(b);
        // Si se corta en medio de una letra, el final no decide cómo está escrito.
        try { var c = new char[b.Length + 1]; return new string(c, 0, new UTF8Encoding(false, true).GetDecoder().GetChars(b, 0, b.Length, c, 0, false)).TrimStart('\uFEFF'); }
        catch (DecoderFallbackException) { return Encoding.Latin1.GetString(b); }
    }
}

using PdfSharp.Drawing;
using PdfSharp.Fonts;
using PdfSharp.Pdf;

namespace Everfield.Api.Modules.Agriculture;

internal static class ReportPdf
{
    private sealed class ReportFonts : IFontResolver
    {
        public FontResolverInfo ResolveTypeface(string familyName, bool isBold, bool isItalic) =>
            new(isBold ? "bold" : "regular");

        public byte[] GetFont(string faceName)
        {
            var bold = faceName == "bold";
            var paths = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Fonts), bold ? "arialbd.ttf" : "arial.ttf"),
                "/usr/share/fonts/truetype/dejavu/DejaVuSans" + (bold ? "-Bold" : "") + ".ttf",
                "/usr/share/fonts/truetype/liberation2/LiberationSans-" + (bold ? "Bold" : "Regular") + ".ttf",
                "/System/Library/Fonts/Supplemental/Arial" + (bold ? " Bold" : "") + ".ttf"
            };
            return File.ReadAllBytes(paths.First(File.Exists));
        }
    }

    static ReportPdf() => GlobalFontSettings.FontResolver = new ReportFonts();

    internal static byte[] Render(ReportDownload.Table[] tables, string type)
    {
        using var doc = new PdfDocument();
        var caption = type switch
        {
            "production" => "Producción", "inputs" => "Insumos", "inventory" => "Inventario",
            "costs" => "Costos", "sales" => "Ventas", "cycles" => "Ciclos", _ => "Historial"
        };
        doc.Info.Title = $"Everfield · {caption} ({type})";
        var title = new XFont("Arial", 15, XFontStyleEx.Bold);
        var label = new XFont("Arial", 9, XFontStyleEx.Bold);
        var body = new XFont("Arial", 9);
        var green = new XSolidBrush(XColor.FromArgb(19, 89, 66));
        XGraphics? graphics = null;
        double y = 0;
        void Page()
        {
            graphics?.Dispose();
            var page = doc.AddPage();
            page.Size = PdfSharp.PageSize.A4;
            graphics = XGraphics.FromPdfPage(page);
            graphics.DrawString("Everfield  /  " + caption, title, green, 36, 42);
            graphics.DrawString($"Página {doc.PageCount}", label, green, 485, 42);
            graphics.DrawLine(XPens.DarkGreen, 36, 54, 558, 54);
            y = 78;
        }

        Page();
        foreach (var table in tables)
        {
            if (table.Rows.Length == 0)
            {
                if (y > 780) Page();
                graphics!.DrawString(table.Title + " · Sin registros", label, green, 36, y);
                y += 22;
            }
            for (var i = 0; i < table.Rows.Length; i++)
            {
                var heading = $"{table.Title}   {i + 1} / {table.Rows.Length}";
                var minimumHeight = 16 + 14 * table.Rows[i].Count(v => v != null);
                if (y + minimumHeight > 795) Page();
                graphics!.DrawString(heading, label, green, 36, y);
                y += 16;
                for (var j = 0; j < table.Columns.Length; j++)
                {
                    var value = ReportDownload.Display(table.Rows[i][j]).ReplaceLineEndings(" ");
                    while (value.Length > 0)
                    {
                        if (y > 795)
                        {
                            Page();
                            graphics!.DrawString(heading + " (continuación)", label, green, 36, y);
                            y += 16;
                        }
                        var length = Math.Min(value.Length, 90);
                        while (length > 1 && graphics!.MeasureString(value[..length], body).Width > 355) length--;
                        graphics!.DrawString(table.Columns[j], label, XBrushes.DarkSlateGray, 40, y);
                        graphics.DrawString(value[..length], body, XBrushes.Black, 196, y);
                        value = value[length..];
                        y += 14;
                    }
                }
                y += 9;
            }
        }
        graphics?.Dispose();
        using var stream = new MemoryStream();
        doc.Save(stream, false);
        return stream.ToArray();
    }
}

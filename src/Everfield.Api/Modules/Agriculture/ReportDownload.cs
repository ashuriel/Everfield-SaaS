using System.Globalization;
using System.Text;
using System.Text.Json;
using ClosedXML.Excel;

namespace Everfield.Api.Modules.Agriculture;

// Only detached, authorized values reach the renderers. Never pass the session or store.
internal sealed class ReportDownload(AgriculturalReport report, string format) : IResult
{
    internal const string Excel = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    internal sealed record Table(string Title, string[] Columns, object?[][] Rows);

    private static readonly Dictionary<string, string> Labels = new()
    {
        ["Source"] = "Fuente", ["SourceId"] = "ID de origen", ["State"] = "Estado", ["At"] = "Registro",
        ["ActorId"] = "Autor", ["BusinessDate"] = "Fecha de operación", ["FarmId"] = "Finca",
        ["UnitId"] = "Unidad productiva", ["CycleId"] = "Ciclo", ["Name"] = "Nombre",
        ["Category"] = "Categoría", ["ItemId"] = "Artículo", ["LotId"] = "ID de lote",
        ["LotCode"] = "Lote", ["CropId"] = "Cultivo", ["ReferenceId"] = "Referencia",
        ["LineId"] = "Línea", ["MovementId"] = "Movimiento", ["Reason"] = "Motivo",
        ["Measure"] = "Medida", ["Quantity"] = "Cantidad", ["Marketable"] = "Comercializable",
        ["Rejected"] = "Rechazo", ["Waste"] = "Merma", ["Opening"] = "Saldo inicial",
        ["Incoming"] = "Entradas", ["Outgoing"] = "Salidas", ["Closing"] = "Saldo final",
        ["Currency"] = "Moneda", ["Amount"] = "Importe", ["BuyerId"] = "ID de comprador",
        ["Buyer"] = "Comprador", ["UnitPrice"] = "Precio unitario", ["LineDiscount"] = "Descuento de línea",
        ["HeaderDiscount"] = "Descuento general asignado", ["Code"] = "Indicador", ["Value"] = "Valor",
        ["Unit"] = "Unidad", ["Formula"] = "Fórmula", ["SourceIds"] = "Orígenes", ["Missing"] = "Dato faltante",
        ["From"] = "Desde", ["To"] = "Hasta"
    };

    private static object? Cell(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Null => null,
        JsonValueKind.Number => value.GetDecimal(),
        JsonValueKind.Array => string.Join(", ", value.EnumerateArray().Select(x => x.GetString())),
        _ => value.GetString()
    };

    private static Table Project<T>(string title, T[] records)
    {
        var values = JsonSerializer.SerializeToElement(records).EnumerateArray().ToArray();
        var keys = values.SelectMany(row => row.EnumerateObject()).Where(p => p.Value.ValueKind != JsonValueKind.Null)
            .Select(p => p.Name).Distinct().ToArray();
        return new(title, keys.Select(k => Labels[k]).ToArray(),
            values.Select(v => keys.Select(k => v.TryGetProperty(k, out var x) ? Cell(x) : null).ToArray()).ToArray());
    }

    private Table[] Tables()
    {
        var summary = new List<object?[]>
        {
            new[] { "Reporte", report.ReportType }, new[] { "Versión", report.SchemaVersion },
            new[] { "Organización", report.OrganizationId }, new[] { "Generado", report.GeneratedAt.ToString("O") },
            new[] { "Zona horaria", report.TimeZone }, new[] { "Desde", report.Filters.From?.ToString("yyyy-MM-dd") ?? "Inicio" }
        };
        foreach (var p in JsonSerializer.SerializeToElement(report.Filters).EnumerateObject())
            if (p.Name != "From" && p.Value.ValueKind != JsonValueKind.Null)
                summary.Add([Labels[p.Name], Cell(p.Value)]);
        foreach (var warning in report.Warnings) summary.Add(["Aviso", warning]);
        return [new("Resumen", ["Campo", "Valor"], summary.ToArray()),
            Project("Totales", report.Totals), Project("Datos", report.Rows)];
    }

    public Task ExecuteAsync(HttpContext httpContext)
    {
        var tables = Tables();
        var (bytes, mime) = format switch
        {
            "xlsx" => (Workbook(tables), Excel),
            "pdf" => (ReportPdf.Render(tables, report.ReportType), "application/pdf"),
            _ => (Csv(tables), "text/csv; charset=utf-8")
        };
        return Results.File(bytes, mime, $"everfield-{report.ReportType}-{report.Filters.To:yyyyMMdd}.{format}")
            .ExecuteAsync(httpContext);
    }

    internal static string Display(object? value) => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";

    private static string Escape(object? value)
    {
        var text = Display(value);
        if (value is decimal) return text;
        if (text.TrimStart().FirstOrDefault() is '=' or '+' or '-' or '@' ||
            text.FirstOrDefault() is '\t' or '\r' or '\n') text = "'" + text;
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }

    private static byte[] Csv(Table[] tables)
    {
        // One rectangular CSV with a discriminator and a stable header for this projection.
        var columns = tables.SelectMany(t => t.Columns).Distinct().ToArray();
        var csv = new StringBuilder("\uFEFF");
        csv.AppendLine(string.Join(",", columns.Prepend("Sección").Select(Escape)));
        foreach (var table in tables)
        foreach (var row in table.Rows)
        {
            csv.Append(Escape(table.Title));
            foreach (var column in columns)
            {
                var index = Array.IndexOf(table.Columns, column);
                csv.Append(',').Append(Escape(index < 0 ? null : row[index]));
            }
            csv.AppendLine();
        }
        return Encoding.UTF8.GetBytes(csv.ToString());
    }

    private static byte[] Workbook(Table[] tables)
    {
        using var book = new XLWorkbook();
        foreach (var table in tables)
        {
            var sheet = book.AddWorksheet(table.Title);
            sheet.SheetView.FreezeRows(1);
            for (var col = 0; col < table.Columns.Length; col++)
            {
                var header = sheet.Cell(1, col + 1);
                header.Value = table.Columns[col];
                header.Style.Font.Bold = true;
                header.Style.Font.FontColor = XLColor.White;
                header.Style.Fill.BackgroundColor = XLColor.DarkGreen;
                sheet.Column(col + 1).Width = 38;
                for (var i = 0; i < table.Rows.Length; i++)
                {
                    var cell = sheet.Cell(i + 2, col + 1);
                    var value = table.Rows[i][col];
                    if (value is decimal number) cell.Value = number;
                    else if (value != null) cell.Value = Display(value);
                }
            }
        }
        using var stream = new MemoryStream();
        book.SaveAs(stream);
        return stream.ToArray();
    }
}

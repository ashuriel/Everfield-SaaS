using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.OpenApi;

namespace Everfield.Api.Modules.Agriculture;

internal sealed record ReportFilters(
    [FromQuery(Name = "from")] DateOnly? From,
    [FromQuery(Name = "to")] DateOnly? To,
    [FromQuery(Name = "farmId")] Guid? FarmId,
    [FromQuery(Name = "unitId")] Guid? UnitId,
    [FromQuery(Name = "cycleId")] Guid? CycleId,
    [FromQuery(Name = "itemId")] Guid? ItemId,
    [FromQuery(Name = "buyerId")][property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? BuyerId,
    [FromQuery(Name = "currency")] string? Currency)
{
    internal bool Matches(Guid? farm, Guid? unit, Guid? cycle) =>
        (FarmId == null || FarmId == farm) && (UnitId == null || UnitId == unit) &&
        (CycleId == null || CycleId == cycle);

    internal bool Includes(DateTimeOffset at) => Through(at) && !Before(at);
    internal bool Through(DateTimeOffset at) => AgriculturalOperations.LocalDay(at) <= To!.Value;
    internal bool Before(DateTimeOffset at) => From.HasValue && AgriculturalOperations.LocalDay(at) < From;
}

internal sealed record ReportRow(string Source, Guid SourceId, string State, DateTimeOffset? At = null,
    string? ActorId = null, DateTimeOffset? BusinessDate = null, Guid? FarmId = null,
    Guid? UnitId = null, Guid? CycleId = null, string? Name = null, string? Category = null,
    Guid? ItemId = null, Guid? LotId = null, string? LotCode = null, Guid? CropId = null,
    Guid? ReferenceId = null, Guid? LineId = null, Guid? MovementId = null, string? Reason = null,
    string? Measure = null, decimal? Quantity = null, decimal? Marketable = null,
    decimal? Rejected = null, decimal? Waste = null, decimal? Opening = null,
    decimal? Incoming = null, decimal? Outgoing = null, decimal? Closing = null,
    string? Currency = null, decimal? Amount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? BuyerId = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Buyer = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? UnitPrice = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? LineDiscount = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] decimal? HeaderDiscount = null);

internal sealed record Indicator(string Code, decimal? Value, string Unit, string Formula,
    Guid[] SourceIds, string? Missing = null, Guid? CycleId = null, Guid? ItemId = null,
    string? Category = null);

internal sealed record AgriculturalReport(string SchemaVersion, string ReportType, string OrganizationId,
    DateTimeOffset GeneratedAt, string TimeZone, ReportFilters Filters, ReportRow[] Rows,
    Indicator[] Totals, string[] Warnings, SetupProgress? Setup);

internal static partial class AgricultureEndpoints
{
    private static void MapReporting(RouteGroupBuilder group)
    {
        const string period = "Fechas inclusivas en America/Santo_Domingo, desde el inicio hasta hoy por defecto. " +
            "Estados y saldos al cierre. Flujos por fecha de confirmación o compensación. ";
        const string types = "cycles, production, inputs, inventory, costs, sales o history. " +
            "itemId en production, inputs, inventory y sales. buyerId solo en sales. " +
            "currency en costs y sales. Solo administración consulta ventas.";
        group.MapGet("/dashboard", (HttpContext h, string organizationId, [AsParameters] ReportFilters filters) =>
            Run(h, organizationId, s => s.Report(organizationId, "dashboard", filters)))
            .Read<AgriculturalReport>("getAgriculturalDashboard").ProducesValidationProblem()
            .AddOpenApiOperationTransformer((operation, _, _) =>
            {
                // These filters belong to individual reports, never to the dashboard.
                operation.Parameters = operation.Parameters?.Where(p => p.Name is not ("itemId" or "buyerId")).ToList();
                return Task.CompletedTask;
            })
            .WithDescription(period + "Indicadores por finca, unidad productiva, ciclo y moneda. Ventas solo para administración.");
        group.MapGet("/reports/{reportType}", (HttpContext h, string organizationId, string reportType,
            [AsParameters] ReportFilters filters) =>
            Run(h, organizationId, s => s.Report(organizationId, reportType, filters, false)))
            .Read<AgriculturalReport>("getAgriculturalReport").ProducesValidationProblem()
            .WithDescription(period + types);
        group.MapGet("/reports/{reportType}/export", (HttpContext h, string organizationId, string reportType,
            [AsParameters] ReportFilters filters, string format) =>
            Run(h, organizationId, s => s.Report(organizationId, reportType, filters, false, format)))
            .WithName("exportAgriculturalReport")
            .Produces(200, typeof(byte[]), "text/csv", ReportDownload.Excel, "application/pdf")
            .AddOpenApiOperationTransformer((operation, _, _) =>
            {
                foreach (var media in operation.Responses!["200"].Content!.Values)
                    media.Schema = new OpenApiSchema { Type = JsonSchemaType.String, Format = "binary" };
                return Task.CompletedTask;
            })
            .ProducesValidationProblem().ProducesProblem(401).ProducesProblem(403).ProducesProblem(404)
            .WithDescription("Descarga con format=csv, xlsx o pdf. " + period + types);
    }
}

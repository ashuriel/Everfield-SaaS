using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal Task<IResult> CreateCycleAsync(HttpContext http, string organization, CyclePlan plan) =>
        CreateAsync(http, organization, adminOnly: false, async (scope, farms, token) =>
        {
            if (Blank(plan.Name)) return Invalid("name", "Indica el nombre del ciclo.");
            if (!ValidCode(plan.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
            if (plan.PlannedEnd.HasValue && (!plan.PlannedStart.HasValue || plan.PlannedEnd < plan.PlannedStart))
                return Invalid("plannedEnd", "Indica un inicio anterior o igual al final previsto.");
            if (plan.Notes?.Contains('\0') == true) return Invalid("notes", "Indica notas válidas.");
            if (await ValidateCycleAsync(scope.Id, plan, farms, activating: false, token) is { } error)
                return error;

            var actor = PostgresOrganizationAccess.Actor(http.User);
            var cycle = new AgriculturalCycleRow
            {
                OrganizationId = scope.Id, Code = plan.Code, Name = plan.Name.Trim(),
                State = "borrador", StateActorId = actor, ExpectsHarvest = plan.ExpectsHarvest,
                PlannedStart = plan.PlannedStart, PlannedEnd = plan.PlannedEnd, Notes = plan.Notes
            };
            database.Add(cycle);
            await database.SaveChangesAsync(token);
            var links = plan.Units.Select(unit => (Unit: unit, Row: new AgriculturalCycleUnitRow
            {
                OrganizationId = scope.Id, CycleId = cycle.Id, ProductionUnitId = unit.UnitId
            })).ToArray();
            database.AddRange(links.Select(link => link.Row));
            await database.SaveChangesAsync(token);
            database.AddRange(links.SelectMany(link => link.Unit.Crops.Select(planting =>
                new AgriculturalCyclePlantingRow
                {
                    OrganizationId = scope.Id, CycleUnitId = link.Row.Id, CropId = planting.CropId,
                    VarietyId = planting.VarietyId, EstablishmentDate = planting.EstablishmentDate,
                    EstablishmentMethod = planting.Method, AllocatedArea = planting.Area?.Value,
                    AllocatedAreaUnitId = planting.Area?.UnitId, AllocatedFraction = planting.Fraction,
                    PlantsPerSquareMeter = planting.PlantsPerM2, EstimatedHarvestDate = planting.EstimatedHarvestDate,
                    EstimatedYield = planting.EstimatedYield?.Value, EstimatedYieldUnitId = planting.EstimatedYield?.UnitId
                })));
            await database.SaveChangesAsync(token);
            var response = (await LoadCycleResponsesAsync([cycle], scope, actor, token))[0];
            return TypedResults.Created($"{http.Request.Path.Value!.TrimEnd('/')}/{cycle.Id}", response);
        });

    internal Task<IResult> ChangeCycleStateAsync(HttpContext http, string organization, Guid id, Transition change) =>
        CreateAsync(http, organization, adminOnly: false, async (scope, farms, token) =>
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT id FROM public.ciclos_produccion
                WHERE organizacion_id = {scope.Id} AND id = {id} FOR UPDATE
                """, token);
            var cycle = await database.AgriculturalCycles.SingleOrDefaultAsync(row =>
                row.OrganizationId == scope.Id && row.Id == id, token);
            if (cycle is null) return TypedResults.Problem(statusCode: 404);
            var unitIds = await database.Set<AgriculturalCycleUnitRow>().AsNoTracking()
                .Where(row => row.OrganizationId == scope.Id && row.CycleId == id)
                .Select(row => row.ProductionUnitId).ToArrayAsync(token);
            var visibleUnits = await database.Set<AgriculturalProductionUnitRow>().AsNoTracking()
                .CountAsync(row => row.OrganizationId == scope.Id && unitIds.Contains(row.Id) &&
                    farms.Any(farm => farm.Id == row.FarmId), token);
            if (unitIds.Length == 0 || visibleUnits != unitIds.Length) return TypedResults.Problem(statusCode: 404);
            if (cycle.Version != change.Version) return TypedResults.Problem(statusCode: 409);

            var actor = PostgresOrganizationAccess.Actor(http.User);
            var current = (await LoadCycleResponsesAsync([cycle], scope, actor, token))[0];
            var reopening = cycle.State == "cerrado" && change.Target == "activo";
            if (!current.AllowedTransitions.Contains(change.Target))
                return TypedResults.Problem(statusCode: reopening ? 403 : 409);
            var reason = change.Reason?.Trim();
            if (reason?.Contains('\0') == true || ((reopening || change.Target is "suspendido" or "cancelado") &&
                (Blank(reason) || reason == cycle.StateReason)))
                return Invalid("reason", "Indica un motivo nuevo para este cambio.");
            if (change.Target is "activo" or "en_cosecha" &&
                await ValidateCycleAsync(scope.Id, current.Data, farms, activating: true, token) is { } error)
                return error;

            cycle.State = change.Target;
            cycle.StateActorId = actor;
            cycle.StateReason = string.IsNullOrEmpty(reason) ? null : reason;
            await database.SaveChangesAsync(token);
            return TypedResults.Ok((await LoadCycleResponsesAsync([cycle], scope, actor, token))[0]);
        });

    private async Task<IResult?> ValidateCycleAsync(Guid organizationId, CyclePlan plan,
        IQueryable<AgriculturalFarmRow> farms, bool activating, CancellationToken token)
    {
        if (plan.Units is not { Length: > 0 }) return Invalid("units", "Selecciona al menos una unidad.");
        var unitIds = plan.Units.Where(unit => unit is not null).Select(unit => unit.UnitId).ToArray();
        var plantings = plan.Units.Where(unit => unit?.Crops is not null)
            .SelectMany(unit => unit.Crops).Where(planting => planting is not null).ToArray();
        var cropIds = plantings.Select(planting => planting.CropId).Distinct().ToArray();
        var varietyIds = plantings.Where(planting => planting.VarietyId.HasValue)
            .Select(planting => planting.VarietyId!.Value).Distinct().ToArray();
        var units = await (
            from unit in database.Set<AgriculturalProductionUnitRow>().AsNoTracking()
            join farm in farms on new { unit.OrganizationId, Id = unit.FarmId }
                equals new { farm.OrganizationId, farm.Id }
            where unit.OrganizationId == organizationId && unitIds.Contains(unit.Id)
            select new { Unit = unit, FarmActive = farm.Active }
        ).ToDictionaryAsync(row => row.Unit.Id, token);
        var crops = await database.Set<AgriculturalCropRow>().AsNoTracking()
            .Where(row => row.OrganizationId == organizationId && cropIds.Contains(row.Id))
            .ToDictionaryAsync(row => row.Id, row => ToResource(row).Data, token);
        var varieties = await database.Set<AgriculturalCropVarietyRow>().AsNoTracking()
            .Where(row => row.OrganizationId == organizationId && varietyIds.Contains(row.Id))
            .ToDictionaryAsync(row => row.Id, token);
        var measures = await Measurements(organizationId).ToDictionaryAsync(row => row.Id, token);
        return AgriculturalOperations.ValidateCycleUnits(plan, activating,
            id => units.TryGetValue(id, out var row) ? (ToResource(row.Unit).Data, row.FarmActive) : null,
            id => crops.GetValueOrDefault(id),
            id => varieties.TryGetValue(id, out var row) ? (row.CropId, row.Active) : null,
            id => measures.GetValueOrDefault(id));
    }
}

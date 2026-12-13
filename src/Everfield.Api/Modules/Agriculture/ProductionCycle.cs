namespace Everfield.Api.Modules.Agriculture;

internal sealed class ProductionCycle(Guid id, CyclePlan plan, string actor, DateTimeOffset at)
{
    internal Guid Id { get; } = id;
    internal CyclePlan Plan { get; private set; } = plan;
    internal int Version { get; private set; } = 1;
    internal List<CycleEvent> Events { get; } = [new(1, null, "borrador", actor, null, at)];
    internal string State => Events[^1].Target;
    internal bool Editable => State is "borrador" or "planificado" or "programado";

    internal List<(DateTimeOffset At, CyclePlan Plan)> Plans { get; } = [(at, plan)];

    internal void Edit(CyclePlan next, DateTimeOffset changedAt)
    {
        Plans.Add((changedAt, next));
        Plan = next;
        Version++;
    }

    // KAN-23 §5.1. Filter destinations before returning the list to the client.
    internal string[] Destinations(bool canReopen) => Destinations(State, Plan.ExpectsHarvest, canReopen);

    internal static string[] Destinations(string state, bool expectsHarvest, bool canReopen) => state switch
    {
        "borrador" => ["planificado", "cancelado"],
        "planificado" => ["borrador", "programado", "activo", "cancelado"],
        "programado" => ["planificado", "activo", "cancelado"],
        "activo" when expectsHarvest => ["en_cosecha", "cosechado", "suspendido", "cancelado"],
        "activo" => ["suspendido", "cerrado", "cancelado"],
        "en_cosecha" => ["cosechado", "suspendido", "cancelado"],
        "cosechado" => ["cerrado"],
        "suspendido" when expectsHarvest => ["activo", "en_cosecha", "cancelado"],
        "suspendido" => ["activo", "cancelado"],
        "cerrado" when canReopen => ["archivado", "activo"],
        "cerrado" => ["archivado"],
        _ => []
    };

    internal void Record(string target, string? reason, string actorId, DateTimeOffset at)
    {
        Events.Add(new(++Version, State, target, actorId, reason, at));
    }
}

internal sealed partial class AgriculturalOperations
{
    private bool Visible(ProductionCycle cycle) => cycle.Plan.Units.Length > 0 &&
        cycle.Plan.Units.All(u => data.Units.TryGetValue(u.UnitId, out var row) && VisibleFarm(row.FarmId));

    private bool CanReopen(ProductionCycle cycle) =>
        cycle.Plan.Units.All(u => access.CanReopen(data.Units[u.UnitId].FarmId));

    private CycleResponse Response(ProductionCycle cycle) => new(cycle.Id, cycle.Version, cycle.Plan,
        cycle.State, cycle.Destinations(CanReopen(cycle)), cycle.Plan.Units.Select(u =>
        {
            var unit = data.Units[u.UnitId];
            return new CycleUnitNames(u.UnitId, unit.Unit.Data.Name, unit.FarmId, data.Farms[unit.FarmId].Data.Name,
                u.Crops.Select(p => p.CropId).Distinct().ToDictionary(id => id, id => data.Crops[id].Data.Name));
        }).ToArray());

    internal IResult Cycles(Guid? farmId, string? state)
    {
        if (farmId.HasValue && !VisibleFarm(farmId.Value)) return Missing();
        return TypedResults.Ok(data.Cycles.Values.Where(Visible)
            .Where(c => (state is null || c.State == state) &&
                (farmId is null || c.Plan.Units.Any(u => data.Units[u.UnitId].FarmId == farmId)))
            .Select(Response).ToArray());
    }

    internal IResult GetCycle(Guid id) => data.Cycles.TryGetValue(id, out var cycle) && Visible(cycle)
        ? TypedResults.Ok(Response(cycle)) : Missing();

    internal IResult Events(Guid id) => data.Cycles.TryGetValue(id, out var cycle) && Visible(cycle)
        ? TypedResults.Ok(cycle.Events.Select(e => e with { ActorName = data.Name(e.ActorId) }).ToArray()) : Missing();

    internal IResult SaveCycle(string path, CyclePlan? plan, Guid? id = null, int? version = null)
    {
        ProductionCycle? cycle = null;
        if (id.HasValue)
        {
            if (!data.Cycles.TryGetValue(id.Value, out cycle) || !Visible(cycle)) return Missing();
            if (cycle.Version != version) return Conflict();
            if (!cycle.Editable) return Conflict("Solo se puede editar la planificación antes de activar el ciclo.");
        }
        if (plan is null || Blank(plan.Name)) return Invalid("name", "Indica el nombre del ciclo.");
        if (!ValidCode(plan.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
        if (plan.PlannedEnd.HasValue && (!plan.PlannedStart.HasValue || plan.PlannedEnd < plan.PlannedStart))
            return Invalid("plannedEnd", "Indica un inicio anterior o igual al final previsto.");
        if (ValidateUnits(plan, activating: false) is { } error) return error;
        if (cycle is not null && data.Activities.Values.Any(a => a.Data.CycleId == cycle.Id &&
            !plan.Units.Any(u => u.UnitId == a.Data.UnitId)))
            return Conflict("El ciclo debe conservar las unidades con labores registradas.");
        if (cycle is not null && data.Incidents.Values.Any(a => a.Data.CycleId == cycle.Id &&
            !plan.Units.Any(u => u.UnitId == a.Data.UnitId)))
            return Conflict("El ciclo debe conservar las unidades con incidencias registradas.");
        if (cycle is not null && Store.Costs.Values.Any(c => c.Data.Cost.CycleId == cycle.Id &&
            c.Data.Cost.UnitId is Guid unitId && !plan.Units.Any(u => u.UnitId == unitId)))
            return Conflict("El ciclo debe conservar las unidades con costos registrados.");
        if (data.Cycles.Values.Any(c => c.Id != id && c.Plan.Code == plan.Code))
            return Conflict("No se pudo guardar el ciclo con ese código.");
        plan = plan with { Name = plan.Name.Trim() };
        if (cycle is null)
        {
            cycle = new ProductionCycle(Guid.CreateVersion7(), plan, access.ActorId, clock.GetUtcNow());
            data.Cycles.Add(cycle.Id, cycle);
            return TypedResults.Created($"{path}/{cycle.Id}", Response(cycle));
        }
        cycle.Edit(plan, clock.GetUtcNow());
        return TypedResults.Ok(Response(cycle));
    }

    internal IResult ChangeState(Guid id, Transition change)
    {
        if (!data.Cycles.TryGetValue(id, out var cycle) || !Visible(cycle)) return Missing();
        if (cycle.Version != change.Version) return Conflict();
        var reopening = cycle.State == "cerrado" && change.Target == "activo";
        if (reopening && !CanReopen(cycle)) return Forbidden();
        if (!cycle.Destinations(CanReopen(cycle)).Contains(change.Target))
            return Conflict("El estado actual no permite esa transición.");
        var reason = change.Reason?.Trim();
        if (reopening || change.Target is "suspendido" or "cancelado")
        {
            if (Blank(reason) || reason == cycle.Events[^1].Reason)
                return Invalid("reason", "Indica un motivo nuevo para este cambio.");
        }
        if (change.Target is "activo" or "en_cosecha" && ValidateUnits(cycle.Plan, activating: true) is { } error)
            return error;
        cycle.Record(change.Target, string.IsNullOrEmpty(reason) ? null : reason, access.ActorId, clock.GetUtcNow());
        return TypedResults.Ok(Response(cycle));
    }

    private IResult? ValidateUnits(CyclePlan plan, bool activating) =>
        ValidateCycleUnits(plan, activating,
            id => data.Units.TryGetValue(id, out var row) && VisibleFarm(row.FarmId)
                ? (row.Unit.Data, data.Farms[row.FarmId].Data.Active) : null,
            id => data.Crops.GetValueOrDefault(id)?.Data,
            id => data.Varieties.TryGetValue(id, out var row) ? (row.CropId, row.Variety.Data.Active) : null,
            Measure);

    internal static IResult? ValidateCycleUnits(CyclePlan plan, bool activating,
        Func<Guid, (ProductionUnit Unit, bool FarmActive)?> findUnit, Func<Guid, Crop?> findCrop,
        Func<Guid, (Guid CropId, bool Active)?> findVariety, Func<Guid, Measurement?> measure)
    {
        if (plan.Units is not { Length: > 0 }) return Invalid("units", "Selecciona al menos una unidad.");
        HashSet<Guid> units = [];
        for (int i = 0; i < plan.Units.Length; i++)
        {
            var link = plan.Units[i];
            var key = $"units[{i}]";
            if (link is null || !units.Add(link.UnitId)) return Invalid(key, "Indica una unidad sin repetirla.");
            if (findUnit(link.UnitId) is not { } row) return Missing();
            if (!row.Unit.Active || !row.FarmActive)
                return Invalid(key, "Se requiere una finca y una unidad activas.");
            if (link.Crops is null || (activating && link.Crops.Length == 0))
                return Invalid(key + ".crops", "Indica los cultivos de la unidad.");
            HashSet<(Guid, Guid?)> plantings = [];
            for (int j = 0; j < link.Crops.Length; j++)
            {
                var planting = link.Crops[j];
                var field = $"{key}.crops[{j}]";
                if (planting is null || !plantings.Add((planting.CropId, planting.VarietyId)))
                    return Invalid(field, "Indica un cultivo y variedad sin repetirlos.");
                if (ValidatePlanting(planting, row.Unit, field, activating, plan.ExpectsHarvest,
                    findCrop, findVariety, measure) is { } error)
                    return error;
            }
        }
        return null;
    }

    private static IResult? ValidatePlanting(Planting p, ProductionUnit unit, string key, bool activating,
        bool expectsHarvest, Func<Guid, Crop?> findCrop, Func<Guid, (Guid CropId, bool Active)?> findVariety,
        Func<Guid, Measurement?> measure)
    {
        if (findCrop(p.CropId) is not { } crop) return Missing();
        if (!crop.Active) return Invalid(key + ".cropId", "Selecciona un cultivo activo.");
        if (p.VarietyId is Guid varietyId)
        {
            if (findVariety(varietyId) is not { } row) return Missing();
            if (row.CropId != p.CropId || !row.Active)
                return Invalid(key + ".varietyId", "Selecciona una variedad activa del cultivo.");
        }
        if (activating && !p.EstablishmentDate.HasValue)
            return Invalid(key + ".establishmentDate", "Indica la fecha de establecimiento.");
        if ((activating || p.Method is not null) && Blank(p.Method))
            return Invalid(key + ".method", "Indica el método de establecimiento.");
        if ((activating && expectsHarvest && !p.EstimatedHarvestDate.HasValue) ||
            p.EstimatedHarvestDate < p.EstablishmentDate)
            return Invalid(key + ".estimatedHarvestDate", "Indica una fecha de cosecha válida.");
        if (p.PlantsPerM2 is decimal density && (density <= 0 || !FitsNumeric(density)))
            return Invalid(key + ".plantsPerM2", "La densidad debe ser positiva.");
        if (p.EstimatedYield is { } yield && (yield.Value < 0 || !FitsNumeric(yield.Value) ||
            measure(yield.UnitId) is not { } yieldMeasure ||
            yieldMeasure.Dimension != measure(crop.ProductionUnitId)?.Dimension))
            return Invalid(key + ".estimatedYield", "Indica un rendimiento compatible con el cultivo.");
        if (p.Area is { } area && (area.Value <= 0 || !FitsNumeric(area.Value) || measure(area.UnitId)?.Dimension != "area"))
            return Invalid(key + ".area", "Indica una superficie positiva con su unidad de área.");
        if (p.Fraction is decimal fraction)
        {
            if (fraction is <= 0 or > 1 || !FitsNumeric(fraction))
                return Invalid(key + ".fraction", "Indica una fracción mayor que cero y hasta uno.");
            // Intercropping may exceed 100% in aggregate. Check each assignment in its own unit.
            if (unit.Area is { } total && p.Area is { } assigned)
            {
                var source = measure(total.UnitId);
                var target = measure(assigned.UnitId)!;
                var expected = total.Value * fraction * source?.Numerator / source?.Denominator
                    * target.Denominator / target.Numerator;
                if (expected is null || decimal.Round(expected.Value, 4, MidpointRounding.AwayFromZero) != assigned.Value)
                    return Invalid(key + ".fraction", "La fracción no coincide con el área asignada.");
            }
        }
        return null;
    }
}

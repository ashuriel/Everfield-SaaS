namespace Everfield.Api.Modules.Agriculture;

internal sealed record CostAssignment(Guid CycleId, string Reason);

internal sealed partial class AgriculturalOperations
{
    private IEnumerable<Trade<CostEntry>> LaborCosts(FieldActivity activity)
    {
        var work = activity.Data;
        var workers = work.Workers ?? [];
        for (var i = 0; i < workers.Length; i++)
        {
            var worker = workers[i];
            if (worker.TotalCost is not > 0) continue;
            var charge = new CostData("mano_obra", worker.TotalCost.Value, worker.Currency!,
                work.ActualStart!.Value, work.ResponsibleUserId, "mano_obra_labor", activity.Id,
                work.CycleId, work.UnitId);
            // Confirmed work is immutable. Its identifier and line position identify the source.
            yield return Record(new CostEntry(charge, i), "confirmado");
        }
    }

    private bool VisibleCost(CostData cost) => cost.UnitId is Guid unit
        ? VisibleWork(unit, cost.CycleId) : cost.CycleId is Guid cycle && VisibleCycle(cycle);

    internal IResult Costs(Guid? cycleId, Guid? unitId, Guid? activityId, string? currency) =>
        TypedResults.Ok(Store.Costs.Values.Where(c => VisibleCost(c.Data.Cost))
            .Where(c => (cycleId == null || c.Data.Cost.CycleId == cycleId) &&
                (unitId == null || c.Data.Cost.UnitId == unitId) &&
                (activityId == null || c.Data.Cost.ActivityId == activityId) &&
                (currency == null || c.Data.Cost.Currency == currency)).ToArray());

    internal IResult GetCost(HttpContext h, Guid id) =>
        Store.Costs.TryGetValue(id, out var row) && VisibleCost(row.Data.Cost)
            ? Tagged(h, row, row.Version) : Missing();

    internal IResult CreateCost(HttpContext h, CostData body) => Command(h, "cost.create", body, () =>
    {
        if (body.Amount <= 0 || !FitsNumeric(body.Amount) || !MoneyCode(body.Currency) ||
            body.Date == default || body.Date > clock.GetUtcNow() || !Responsible(body.ResponsibleUserId) ||
            Blank(body.Source) || body.Category is not ("insumo" or "mano_obra" or "maquinaria" or
                "combustible" or "transporte" or "servicios" or "mantenimiento" or "otro"))
            return Invalid("cost", "Revisa categoría, importe, moneda, fecha, fuente y responsable.");
        var cost = body;
        if (body.ActivityId is Guid activityId)
        {
            if (!data.Activities.TryGetValue(activityId, out var work) || !VisibleActivity(work.Data))
                return Missing();
            if (work.Data.State != "confirmado") return Conflict("Primero confirma la labor.");
            if (body.UnitId != null && body.UnitId != work.Data.UnitId ||
                body.CycleId != null && work.Data.CycleId != null && work.Data.CycleId != body.CycleId)
                return Invalid("activityId", "La unidad o ciclo difieren de la labor.");
            if (body.Category == "mano_obra" && Store.Costs.Values.Any(c => c.State == "confirmado"
                && c.Data.WorkerIndex != null && c.Data.Cost.ActivityId == activityId))
                return Conflict("La mano de obra ya se registró al confirmar la labor.");
            cost = body with { UnitId = work.Data.UnitId, CycleId = work.Data.CycleId ?? body.CycleId };
        }
        if (cost.UnitId == null && cost.CycleId == null)
            return Invalid("cost", "Indica una unidad, ciclo o labor.");
        if (!VisibleCost(cost)) return Missing();
        var row = Record(new CostEntry(cost), "confirmado");
        Store.Costs.Add(row.Id, row);
        return Tagged(h, row, row.Version, row.Id);
    });

    internal IResult AssignCost(HttpContext h, Guid id, CostAssignment body)
    {
        if (!Store.Costs.TryGetValue(id, out var row) || !VisibleCost(row.Data.Cost)) return Missing();
        return Command(h, "cost.assign", body, () =>
        {
            var cost = row.Data.Cost;
            if (Blank(body.Reason)) return Invalid("reason", "Indica el motivo de la asignación.");
            if (row.State != "confirmado" || row.Data.ReversalOf != null || cost.CycleId != null)
                return Conflict("Solo se asignan cargos confirmados sin ciclo.");
            if (cost.UnitId is not Guid unit || !VisibleWork(unit, body.CycleId)) return Missing();
            var updated = Record(row.Data with { Cost = cost with { CycleId = body.CycleId } },
                "confirmado", row, body.Reason);
            Store.Costs[id] = updated;
            return Tagged(h, updated, updated.Version);
        }, id, row.Version);
    }

    internal IResult ReverseCost(HttpContext h, Guid id, ChangeReason body)
    {
        if (!Store.Costs.TryGetValue(id, out var row) || !VisibleCost(row.Data.Cost)) return Missing();
        return Command(h, "cost.reverse", body, () =>
        {
            if (Blank(body.Reason)) return Invalid("reason", "Indica el motivo de reversión.");
            if (row.State != "confirmado" || row.Data.ReversalOf != null)
                return Conflict("Solo se puede revertir una vez el cargo original.");
            var cost = row.Data.Cost;
            var negative = cost with { Amount = -cost.Amount, Date = clock.GetUtcNow(), Source = "reversion" };
            var offset = Record(new CostEntry(negative, ReversalOf: id), "confirmado", reason: body.Reason);
            var result = Record(row.Data, "revertido", row, body.Reason);
            Store.Costs.Add(offset.Id, offset);
            Store.Costs[id] = result;
            return Tagged(h, result, result.Version);
        }, id, row.Version);
    }

    internal IResult CycleCostSummary(Guid id, string? currency)
    {
        if (!VisibleCycle(id)) return Missing();
        currency ??= "DOP";
        if (!MoneyCode(currency)) return Invalid("currency", "Indica el código de moneda.");
        var entries = Store.Costs.Values.Where(c => c.Data.Cost.CycleId == id && VisibleCost(c.Data.Cost)
            && c.Data.Cost.Currency == currency).ToArray();
        var harvests = Store.Harvests.Values.Where(h => h.Data.HarvestData.CycleId == id &&
            h.State == "confirmado" && VisibleHarvest(h)).ToArray();
        var units = harvests.Select(h => h.Data.HarvestData.Total.UnitId).Distinct().ToArray();
        decimal? quantity = units.Length == 1
            ? harvests.Sum(h => h.Data.HarvestData.Lots.Sum(l => l.Marketable)) : null;
        var net = entries.Sum(e => e.Data.Cost.Amount);
        var (value, missing) = MarketableCost(net, entries.Any(c => c.State == "confirmado" &&
            c.Data.ReversalOf == null), units.Length, quantity);
        return TypedResults.Ok(new CostSummary(id, currency, net, quantity, units.Length == 1 ? units[0] : null,
            value, missing,
            entries.Select(c => c.Id).ToArray(), harvests.Select(h => h.Id).ToArray()));
    }

    private static (decimal? Value, string? Missing) MarketableCost(decimal net, bool hasCosts,
        int measures, decimal? quantity)
    {
        if (!hasCosts) return (null, "sin_costos_confirmados");
        if (measures == 0) return (null, "sin_cosecha_confirmada");
        if (measures > 1) return (null, "requiere_conversion_unidades_mixtas");
        if (quantity is not > 0) return (null, "sin_cantidad_comercializable");
        return (Round(net / quantity.Value), null);
    }
}

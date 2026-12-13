namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    private bool VisibleHarvest(Trade<Harvest> row) =>
        VisibleWork(row.Data.HarvestData.UnitId, row.Data.HarvestData.CycleId);

    internal IResult Harvests(Guid? cycleId, Guid? unitId, string? state) =>
        TypedResults.Ok(Store.Harvests.Values.Where(VisibleHarvest)
            .Where(h => (cycleId == null || h.Data.HarvestData.CycleId == cycleId)
                && (unitId == null || h.Data.HarvestData.UnitId == unitId)
                && (state == null || h.State == state)).ToArray());

    internal IResult GetHarvest(HttpContext h, Guid id) =>
        Store.Harvests.TryGetValue(id, out var row) && VisibleHarvest(row)
            ? Tagged(h, row, row.Version) : Missing();

    private IResult? ValidateHarvest(HarvestData input, Guid? id, out HarvestData normalized)
    {
        normalized = input;
        if (!VisibleWork(input.UnitId, input.CycleId)) return Missing();
        var cycle = data.Cycles[input.CycleId];
        var unit = data.Units[input.UnitId];
        if (!cycle.Plan.ExpectsHarvest || cycle.State is not ("activo" or "en_cosecha") ||
            !unit.Unit.Data.Active || !data.Farms[unit.FarmId].Data.Active)
            return Conflict("La unidad y el ciclo deben estar habilitados para cosechar.");
        if (input.Type is not ("parcial" or "final") || !Responsible(input.ResponsibleUserId)
            || input.Date == default || input.Date > clock.GetUtcNow())
            return Invalid("harvest", "Indica tipo, fecha de cosecha y responsable activo.");
        var assigned = cycle.Plan.Units.Single(u => u.UnitId == input.UnitId).Crops;
        var choices = assigned.Where(p => (input.CropId == null || input.CropId == p.CropId)
            && (input.VarietyId == null || input.VarietyId == p.VarietyId)).ToArray();
        if (choices.Length != 1 || (assigned.Length > 1 && input.CropId == null))
            return Invalid("cropId", "Selecciona el cultivo y, si corresponde, la variedad de la asignación.");
        var cropId = choices[0].CropId;
        normalized = input with { CropId = cropId, VarietyId = choices[0].VarietyId };
        if (input.Total is not { Value: > 0 } total || !FitsNumeric(total.Value) ||
            input.Lots is not { Length: > 0 } || Measure(total.UnitId) is not { } measure ||
            measure.Dimension == "area" ||
            Measure(data.Crops[cropId].Data.ProductionUnitId)?.Dimension != measure.Dimension)
            return Invalid("total", "Indica la producción, una unidad compatible y los lotes.");
        var codes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        decimal produced = 0;
        for (var i = 0; i < input.Lots.Length; i++)
        {
            var lot = input.Lots[i];
            var field = $"lots[{i}]";
            if (lot is null || Blank(lot.Code) || lot.Code!.Length > 64 || !codes.Add(lot.Code.Trim()) ||
                lot.Produced <= 0 || !FitsNumeric(lot.Produced) ||
                new[] { lot.Marketable, lot.Rejected, lot.Waste }.Any(v => v < 0 || !FitsNumeric(v)) ||
                lot.Marketable + lot.Rejected + lot.Waste != lot.Produced)
                return Invalid(field, "Indica un código único y cantidades que sumen lo producido.");
            if ((lot.Rejected > 0 || lot.Waste > 0) &&
                (Blank(lot.Reason) || lot.Disposition is not ("descartado" or "compost" or "alimento_animal"
                    or "reprocesado" or "autoconsumo" or "otro")))
                return Invalid(field, "Indica la causa y disposición del rechazo o merma.");
            if (!Store.Items.TryGetValue(lot.ItemId, out var item) ||
                !Store.Locations.TryGetValue(lot.LocationId, out var location) ||
                location.Data.FarmId != unit.FarmId) return Missing();
            if (!ActiveLocation(lot.LocationId) || !item.Data.Active || item.Data.Type == "insumo" ||
                item.Data.CropId != cropId)
                return Invalid(field, "El producto debe corresponder al cultivo y la ubicación debe estar activa.");
            if (ConvertStock(new(lot.Marketable > 0 ? lot.Marketable : lot.Produced, total.UnitId),
                item.Data.UnitId, field, out _) is { } error) return error;
            produced += lot.Produced;
        }
        if (Store.Harvests.Values.Any(h => h.Id != id && h.Data.HarvestData.Lots.Any(l => codes.Contains(l.Code!.Trim()))))
            return CodeConflict();
        return produced == total.Value ? null : Invalid("total", "La suma de lotes difiere de la producción.");
    }

    internal IResult SaveHarvest(HttpContext h, HarvestData body, Guid? id = null)
    {
        Trade<Harvest>? old = null;
        if (id is Guid key)
        {
            if (!Store.Harvests.TryGetValue(key, out old) || !VisibleHarvest(old)) return Missing();
            if (CheckVersion(h, old.Version) is { } error) return error;
            if (old.State != "borrador") return Conflict("Solo se puede editar un borrador.");
        }
        IResult Save()
        {
            if (body.Lots != null)
            {
                var lots = body.Lots.Select((lot, index) => lot is { Code: null }
                    ? lot with { Code = old?.Data.HarvestData.Lots.ElementAtOrDefault(index)?.Code
                        ?? $"L-{Guid.NewGuid():N}" } : lot).ToArray();
                body = body with { Lots = lots };
            }
            if (ValidateHarvest(body, id, out var normalized) is { } error) return error;
            normalized = normalized with { Lots = normalized.Lots.Select(l => l with { Quality = l.Quality ?? "standard" }).ToArray() };
            var lines = normalized.Lots.Select(_ => new HarvestLine(Guid.CreateVersion7(), null, null)).ToArray();
            var row = Record(new Harvest(data.Units[body.UnitId].FarmId, normalized, lines, data.Name(body.ResponsibleUserId)), "borrador", old);
            Store.Harvests[row.Id] = row;
            return Tagged(h, row, row.Version, old == null ? row.Id : null);
        }
        return id == null ? Command(h, "harvest.create", body, Save) : Save();
    }

    internal IResult ConfirmHarvest(HttpContext h, Guid id)
    {
        if (!Store.Harvests.TryGetValue(id, out var row) || !VisibleHarvest(row)) return Missing();
        return Command(h, "harvest.confirm", null, () =>
        {
            if (row.State != "borrador") return Conflict("La cosecha no está en borrador.");
            var input = row.Data.HarvestData;
            if (ValidateHarvest(input, id, out _) is { } error) return error;
            var batch = NewBatch();
            var lines = row.Data.Lines.ToArray();
            for (var i = 0; i < lines.Length; i++)
            {
                var lot = input.Lots[i];
                if (lot.Marketable == 0) continue;
                var line = lines[i];
                var balance = batch.Destination(lot.ItemId, lot.LocationId, line.LotId, lot.Code, input.CycleId);
                if (ConvertStock(new(lot.Marketable, input.Total.UnitId), balance.UnitId,
                    $"lots[{i}]", out var amount) is { } invalid) return invalid;
                if (batch.Move(balance, amount, "entrada_cosecha", "Cosecha confirmada", line.LotId)
                    is { } failure) return failure;
                lines[i] = line with { BalanceId = balance.Id, MovementId = batch.Movements[^1].Id };
            }
            var confirmed = Record(row.Data with { Lines = lines }, "confirmado", row);
            batch.Commit();
            Store.Harvests[id] = confirmed;
            return Tagged(h, confirmed, confirmed.Version);
        }, id, row.Version);
    }

    internal IResult VoidHarvest(HttpContext h, Guid id, ChangeReason body)
    {
        if (!Store.Harvests.TryGetValue(id, out var row) || !VisibleHarvest(row)) return Missing();
        return Command(h, "harvest.void", body, () =>
        {
            if (Blank(body.Reason)) return Invalid("reason", "Indica el motivo de anulación.");
            if (row.State == "anulado") return Conflict("La cosecha ya está anulada.");
            var batch = NewBatch();
            var ids = row.Data.Lines.Where(l => l.MovementId.HasValue).Select(l => l.MovementId!.Value);
            if (batch.Reverse(ids, body.Reason) is { } error) return error;
            var lots = row.Data.Lines.Select(line => line.LotId).ToHashSet();
            if (Store.Balances.Values.Any(b => b.LotId is Guid lot && lots.Contains(lot) && batch.Remaining(b) != 0))
                return Conflict("Revierte los movimientos pendientes del lote antes de anular la cosecha.");
            var result = Record(row.Data, "anulado", row, body.Reason);
            batch.Commit();
            Store.VoidedLots.UnionWith(lots);
            Store.Harvests[id] = result;
            return Tagged(h, result, result.Version);
        }, id, row.Version);
    }
}

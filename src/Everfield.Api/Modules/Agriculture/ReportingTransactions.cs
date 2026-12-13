namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    // A cancelled draft never affected production, stock or revenue.
    private static IEnumerable<(TradeEvent Event, int Sign)> Effects(TradeEvent[] events, ReportFilters f)
    {
        foreach (var e in events.SkipWhile(e => e.State != "confirmado").Where(e => f.Includes(e.At)))
            yield return (e, e.State == "confirmado" ? 1 : -1);
    }

    private IEnumerable<ReportRow> ProductionRows(ReportFilters f)
    {
        foreach (var h in Store.Harvests.Values.Where(VisibleHarvest))
        {
            var d = h.Data.HarvestData;
            if (!f.Matches(h.Data.FarmId, d.UnitId, d.CycleId)) continue;
            foreach (var (e, sign) in Effects(h.History, f))
            foreach (var (lot, line) in d.Lots.Zip(h.Data.Lines))
            {
                if (f.ItemId.HasValue && lot.ItemId != f.ItemId) continue;
                yield return new("harvest", h.Id, e.State, e.At, e.ActorId, d.Date, h.Data.FarmId, d.UnitId,
                    d.CycleId, Store.Items[lot.ItemId].Data.Name, d.Type, lot.ItemId, line.LotId, lot.Code,
                    d.CropId, MovementId: line.MovementId, Reason: e.Reason ?? lot.Reason,
                    Measure: Measure(d.Total.UnitId)!.Code, Quantity: sign * lot.Produced,
                    Marketable: sign * lot.Marketable, Rejected: sign * lot.Rejected, Waste: sign * lot.Waste);
            }
        }
    }

    private Dictionary<Guid, Guid> LotUnits() => Store.Harvests.Values.Where(VisibleHarvest)
        .SelectMany(h => h.Data.Lines.Select(l => (l.LotId, h.Data.HarvestData.UnitId)))
        .ToDictionary(l => l.LotId, l => l.UnitId);

    private IEnumerable<ReportRow> InventoryRows(ReportFilters f)
    {
        var units = LotUnits();
        var movements = Store.Movements.Values.Where(m => f.Through(m.At)).ToLookup(m => m.BalanceId);
        var balances = new List<ReportRow>();
        foreach (var b in Store.Balances.Values.Where(VisibleBalance))
        {
            if (b.LotId is Guid origin && !units.ContainsKey(origin)) continue;
            Guid? unit = b.LotId is Guid lot ? units[lot] : null;
            if (!f.Matches(b.FarmId, unit, b.CycleId) || f.ItemId.HasValue && f.ItemId != b.ItemId ||
                !movements.Contains(b.Id)) continue;
            decimal opening = movements[b.Id].First().Before, incoming = 0, outgoing = 0;
            foreach (var m in movements[b.Id])
            {
                if (f.Before(m.At)) opening += m.Delta;
                else if (m.Delta > 0) incoming += m.Delta;
                else outgoing -= m.Delta;
            }
            balances.Add(new("balance", b.Id, "cierre", FarmId: b.FarmId, UnitId: unit, CycleId: b.CycleId,
                ItemId: b.ItemId, Name: Store.Items[b.ItemId].Data.Name, LotId: b.LotId, LotCode: b.LotCode,
                ReferenceId: b.LocationId, Measure: Measure(b.UnitId)!.Code, Opening: opening,
                Incoming: incoming, Outgoing: outgoing, Closing: opening + incoming - outgoing));
        }
        if (access.Admin) return balances;
        return balances.GroupBy(b => (b.FarmId, b.ItemId, b.Name, b.Measure))
            .Select(g => new ReportRow("item", g.Key.ItemId!.Value, "cierre", FarmId: g.Key.FarmId,
                ItemId: g.Key.ItemId, Name: g.Key.Name, Measure: g.Key.Measure, Opening: g.Sum(b => b.Opening),
                Incoming: g.Sum(b => b.Incoming), Outgoing: g.Sum(b => b.Outgoing), Closing: g.Sum(b => b.Closing)));
    }

    private IEnumerable<ReportRow> MovementRows(ReportFilters f)
    {
        if (!access.Admin) yield break;
        var units = LotUnits();
        foreach (var m in Store.Movements.Values.Where(m => f.Includes(m.At)))
        {
            var b = Store.Balances[m.BalanceId];
            if (b.LotId is Guid origin && !units.ContainsKey(origin)) continue;
            Guid? unit = b.LotId is Guid lot ? units[lot] : null;
            if (!VisibleBalance(b) || !f.Matches(b.FarmId, unit, b.CycleId)) continue;
            yield return new("movement", m.Id, m.Type, m.At, m.ActorId, FarmId: b.FarmId,
                UnitId: unit, CycleId: b.CycleId, ItemId: b.ItemId, LotId: b.LotId, LotCode: b.LotCode,
                ReferenceId: m.OriginId, Reason: m.Reason, Measure: Measure(m.UnitId)!.Code, Quantity: m.Delta);
        }
    }

    private IEnumerable<ReportRow> CostRows(ReportFilters f, HashSet<string> warnings, bool history)
    {
        foreach (var trade in Store.Costs.Values.Where(t => VisibleCost(t.Data.Cost)))
        {
            var d = trade.Data.Cost;
            if (f.Currency != null && f.Currency != d.Currency) continue;
            var assignment = trade.History.Skip(1).FirstOrDefault(e => e.State == "confirmado");
            var first = trade.History[0];
            var cycle = assignment != null && !f.Through(assignment.At) ? null : d.CycleId;
            if (f.CycleId.HasValue && cycle != f.CycleId) continue;

            Guid? farm = d.UnitId is Guid unit ? data.Units[unit].FarmId : null;
            Guid[] farms = [];
            if (farm == null && cycle is Guid id)
            {
                var plan = data.Cycles[id].Plans.LastOrDefault(p => f.Through(p.At)).Plan;
                if (plan == null) continue;
                farms = plan.Units.Select(u => data.Units[u.UnitId].FarmId).Distinct().ToArray();
                if (farms.Any(x => !VisibleFarm(x))) continue;
                if (farms.Length == 1) farm = farms[0];
            }
            if (!f.Matches(farm, d.UnitId, cycle))
            {
                if (d.UnitId == null && cycle is Guid c && f.Includes(first.At) &&
                    (f.FarmId == null || farms.Contains(f.FarmId.Value)) &&
                    (f.UnitId == null || data.Cycles[c].Plan.Units.Any(u => u.UnitId == f.UnitId)))
                    warnings.Add($"costo_sin_asignacion/{c}/{d.Currency}");
                continue;
            }

            var row = new ReportRow("cost", trade.Id, trade.Data.ReversalOf.HasValue ? "reversion" : first.State,
                first.At, first.ActorId, d.Date, farm, d.UnitId, cycle, d.Source, d.Category,
                ReferenceId: trade.Data.ReversalOf ?? d.ActivityId, Reason: first.Reason,
                Currency: d.Currency, Amount: d.Amount);
            if (f.Includes(first.At)) yield return row;
            if (history && assignment != null && f.Includes(assignment.At))
                yield return row with { State = "asignado", At = assignment.At, ActorId = assignment.ActorId,
                    Reason = assignment.Reason, Amount = null };
        }
    }

    private IEnumerable<ReportRow> SaleRows(ReportFilters f)
    {
        var units = LotUnits();
        foreach (var sale in Store.Sales.Values)
        {
            var d = sale.Data.SaleData;
            if (f.BuyerId != null && f.BuyerId != d.BuyerId || f.Currency != null && f.Currency != d.Currency)
                continue;
            var subtotal = sale.Data.Total + d.Discount;
            foreach (var (e, sign) in Effects(sale.History, f))
            {
                // Differences of rounded cumulative shares reconcile even for very small lines.
                decimal running = 0, allocated = 0;
                foreach (var (line, detail) in d.Lines.Zip(sale.Data.Details))
                {
                    running += detail.Subtotal;
                    var discount = subtotal == 0 ? 0 : Round(d.Discount * running / subtotal) - allocated;
                    allocated += discount;
                    var b = Store.Balances[line.BalanceId];
                    Guid? unit = b.LotId is Guid lot ? units[lot] : null;
                    if (!f.Matches(b.FarmId, unit, detail.CycleId) || f.ItemId != null && f.ItemId != detail.ItemId)
                        continue;
                    yield return new("sale", sale.Id, e.State, e.At, e.ActorId, d.Date, b.FarmId, unit, detail.CycleId,
                        Store.Items[detail.ItemId].Data.Name, ItemId: detail.ItemId, LotId: detail.LotId, LotCode: b.LotCode,
                        LineId: detail.Id, MovementId: detail.MovementId, Reason: e.Reason,
                        Measure: Measure(detail.UnitId)!.Code, Quantity: sign * line.Quantity, Currency: d.Currency,
                        Amount: sign * (detail.Subtotal - discount), BuyerId: d.BuyerId, Buyer: Store.Buyers[d.BuyerId].Data.Name,
                        UnitPrice: line.UnitPrice, LineDiscount: sign * line.Discount, HeaderDiscount: sign * discount);
                }
            }
        }
    }
}

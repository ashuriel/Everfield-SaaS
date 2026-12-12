namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    internal static DateOnly LocalDay(DateTimeOffset at) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, DemoTimeZone).Date);

    internal IResult Report(string organizationId, string type, ReportFilters filters,
        bool dashboard = true, string? format = null)
    {
        if (!dashboard && type is not ("cycles" or "production" or "inputs" or "inventory" or "costs" or "sales" or "history"))
            return Missing();
        if (!access.Admin && (type == "sales" || filters.BuyerId.HasValue)) return Forbidden();
        if (format is not (null or "csv" or "pdf" or "xlsx"))
            return Invalid("format", "Elige csv, pdf o xlsx.");
        var now = clock.GetUtcNow();
        var f = filters with { To = filters.To ?? LocalDay(now) };
        if (f.From > f.To || f.To > LocalDay(now)) return Invalid("to", "Revisa el período hasta hoy.");
        if (f.Currency != null && (!MoneyCode(f.Currency) || type is not ("costs" or "sales" or "dashboard")))
            return Invalid("currency", "Usa el código de tres letras en costos, ventas o panel.");
        if (f.ItemId != null && type is not ("inputs" or "production" or "inventory" or "sales"))
            return Invalid("itemId", "Este reporte no admite filtro por artículo.");
        if (f.BuyerId != null && type != "sales") return Invalid("buyerId", "Aplica solo a ventas.");
        if (f.FarmId is Guid farm && !VisibleFarm(farm) ||
            f.UnitId is Guid unit && !VisibleWork(unit, f.CycleId) ||
            f.CycleId is Guid cycle && !VisibleCycle(cycle) ||
            f.ItemId is Guid item && !Store.Items.ContainsKey(item) ||
            f.BuyerId is Guid buyer && !Store.Buyers.ContainsKey(buyer)) return Missing();

        var warnings = new HashSet<string>();
        var rows = new List<ReportRow>();
        var totals = new List<Indicator>();
        bool Include(string report) => dashboard || type == report;
        var history = type == "history";
        var cycles = Include("cycles") || history || type == "costs" ? CycleRows(f, history).ToArray() : [];
        if (type == "cycles" || history) rows.AddRange(cycles);
        if (Include("cycles"))
        {
            var active = cycles.Where(c => c.State is "activo" or "en_cosecha");
            totals.Add(CountRows("activeCycles", "Ciclos activos o en cosecha al cierre", active));
            if (!dashboard) totals.Add(CountRows("cycles", "Ciclos distintos al cierre", cycles));
        }
        if (dashboard || history || type == "inputs")
        {
            var activities = WorkRows(f, history).ToArray();
            if (dashboard)
            {
                totals.Add(CountRows("pendingActivities", "Labores pendientes de confirmación al cierre",
                    activities.Where(r => r.State is "planificado" or "en_progreso" or "completado")));
                totals.Add(CountRows("confirmedActivities", "Labores confirmadas en el período",
                    activities.Where(r => r.State == "confirmado" && f.Includes(r.At!.Value))));
            }
            if (history)
            {
                rows.AddRange(activities);
                rows.AddRange(IncidentRows(f));
            }
            if (type == "inputs")
            {
                rows.AddRange(InputRows(f, activities));
                foreach (var g in rows.GroupBy(r => (r.ItemId, r.Measure)))
                    totals.Add(new("consumed", g.Sum(x => x.Quantity), g.Key.Measure!,
                        "Suma del consumo confirmado", Sources(g), ItemId: g.Key.ItemId));
            }
        }

        var production = Include("production") || history || type == "costs" ? ProductionRows(f).ToArray() : [];
        if (type == "production" || history) rows.AddRange(production);
        if (Include("production")) totals.AddRange(ProductionIndicators(production));

        if (Include("inventory"))
        {
            var balances = InventoryRows(f).ToArray();
            if (!dashboard) rows.AddRange(balances);
            totals.AddRange(StockIndicators(balances));
        }
        if (history) rows.AddRange(MovementRows(f));

        if (Include("costs") || history)
        {
            var costs = CostRows(f, warnings, history).ToArray();
            if (!dashboard) rows.AddRange(costs);
            if (!history)
            {
                totals.AddRange(MoneyIndicators(costs, false, f.Currency));
                totals.AddRange(UnitCostIndicators(cycles, costs, production, f.Currency, warnings));
            }
        }
        if (access.Admin && (Include("sales") || history))
        {
            var sales = SaleRows(f).ToArray();
            if (!dashboard) rows.AddRange(sales);
            if (!history)
            {
                totals.AddRange(MoneyIndicators(sales, true, f.Currency));
                foreach (var g in sales.GroupBy(x => x.Measure))
                    totals.Add(new("sold", g.Sum(x => x.Quantity), g.Key!,
                        "Unidades vendidas menos anuladas", Sources(g)));
            }
        }
        if (history) totals.Add(new("historyRows", rows.Count, "registros", "Filas del historial", Sources(rows)));
        var report = new AgriculturalReport("1.0", type, organizationId, now, "America/Santo_Domingo", f,
            rows.OrderBy(x => x.At).ThenBy(x => x.SourceId).ToArray(), totals.ToArray(),
            warnings.Order().ToArray(), dashboard ? GetSetupProgress() : null);
        return format == null ? TypedResults.Ok(report) : new ReportDownload(report, format);
    }

    private IEnumerable<ReportRow> CycleRows(ReportFilters f, bool history)
    {
        foreach (var cycle in data.Cycles.Values.Where(Visible))
        {
            var events = cycle.Events.Where(e => f.Through(e.At)).ToArray();
            if (events.Length == 0) continue;
            foreach (var e in history ? events.Where(e => f.Includes(e.At)) : events.TakeLast(1))
            {
                var plan = cycle.Plans.Last(p => history ? p.At <= e.At : f.Through(p.At)).Plan;
                if (plan.Units.Any(u => !VisibleFarm(data.Units[u.UnitId].FarmId))) continue;
                foreach (var u in plan.Units)
                {
                    var farm = data.Units[u.UnitId].FarmId;
                    if (f.Matches(farm, u.UnitId, cycle.Id))
                        yield return new("cycle", cycle.Id, e.Target, e.At, e.ActorId, FarmId: farm,
                            UnitId: u.UnitId, CycleId: cycle.Id, Name: plan.Name, Category: plan.Code, Reason: e.Reason);
                }
            }
        }
    }

    private IEnumerable<ReportRow> WorkRows(ReportFilters f, bool history)
    {
        foreach (var a in data.Activities.Values.Where(a => VisibleActivity(a.Data)))
        {
            var work = a.Data;
            var farm = data.Units[work.UnitId].FarmId;
            if (!f.Matches(farm, work.UnitId, work.CycleId)) continue;
            var events = a.History.Where(e => f.Through(e.At));
            foreach (var e in history ? events.Where(e => f.Includes(e.At)) : events.TakeLast(1))
                yield return new("activity", a.Id, e.State, e.At, e.ActorId,
                    e.BusinessDate ?? work.ActualStart ?? work.PlannedStart,
                    farm, work.UnitId, work.CycleId, Category: e.WorkType ?? work.Type);
        }
    }

    private IEnumerable<ReportRow> IncidentRows(ReportFilters f)
    {
        foreach (var i in data.Incidents.Values)
        {
            var d = i.Data;
            var farm = data.Units[d.UnitId].FarmId;
            if (VisibleWork(d.UnitId, d.CycleId) && f.Matches(farm, d.UnitId, d.CycleId) && f.Includes(i.CreatedAt))
                yield return new("incident", i.Id, "registrado", i.CreatedAt, i.AuthorId, d.OccurredAt,
                    farm, d.UnitId, d.CycleId, Category: d.Type);
        }
    }

    private IEnumerable<ReportRow> InputRows(ReportFilters f, IEnumerable<ReportRow> work)
    {
        foreach (var row in work.Where(r => r.State == "confirmado" && f.Includes(r.At!.Value)))
        foreach (var input in data.Activities[row.SourceId].Consumptions)
        {
            var b = Store.Balances[input.ItemId];
            if (!VisibleBalance(b) || f.ItemId != null && f.ItemId != b.ItemId) continue;
            yield return row with { ItemId = b.ItemId, LotId = b.LotId, LotCode = b.LotCode,
                LineId = input.InputId, Name = Store.Items[b.ItemId].Data.Name, MovementId = input.MovementId,
                Measure = Measure(input.Quantity.UnitId)!.Code, Quantity = input.Quantity.Value };
        }
    }
}

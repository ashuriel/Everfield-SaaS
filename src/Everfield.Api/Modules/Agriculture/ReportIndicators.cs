namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    private static Guid[] Sources(IEnumerable<ReportRow> rows) => rows.Select(x => x.SourceId).Distinct().ToArray();

    private static Indicator CountRows(string code, string formula, IEnumerable<ReportRow> rows)
    {
        var ids = Sources(rows);
        return new(code, ids.Length, "registros", formula, ids);
    }

    private static IEnumerable<Indicator> ProductionIndicators(ReportRow[] rows)
    {
        if (rows.Length == 0)
            yield return new("produced", null, "", "Producción neta", [], "sin_cosecha_confirmada");
        foreach (var g in rows.GroupBy(x => x.Measure!))
        {
            var ids = Sources(g);
            var total = g.Sum(x => x.Quantity!.Value);
            yield return new("produced", total, g.Key, "Producción confirmada menos anulaciones", ids);
            foreach (var (code, label, value) in new[] {
                ("marketable", "Comercializable", g.Sum(x => x.Marketable!.Value)),
                ("rejected", "Rechazo", g.Sum(x => x.Rejected!.Value)),
                ("waste", "Merma", g.Sum(x => x.Waste!.Value)) })
            {
                yield return new(code, value, g.Key, label + " neto", ids);
                yield return new(code + "Percent", total > 0 ? Round(value * 100 / total) : null,
                    "%", $"{label} ({g.Key}) / producción neta ({g.Key}) × 100", ids,
                    total > 0 ? null : "sin_produccion_positiva", Category: g.Key);
            }
        }
    }

    private static IEnumerable<Indicator> StockIndicators(ReportRow[] balances)
    {
        foreach (var g in balances.GroupBy(r => (r.ItemId, r.Measure)))
        {
            var ids = Sources(g);
            Indicator Stock(string code, string formula, decimal? value) =>
                new(code, value, g.Key.Measure!, formula, ids, ItemId: g.Key.ItemId);
            yield return Stock("opening", "Movimientos anteriores", g.Sum(b => b.Opening));
            yield return Stock("incoming", "Entradas del período", g.Sum(b => b.Incoming));
            yield return Stock("outgoing", "Salidas del período", g.Sum(b => b.Outgoing));
            yield return Stock("closing", "Saldo inicial + entradas − salidas", g.Sum(b => b.Closing));
        }
    }

    private static IEnumerable<Indicator> MoneyIndicators(ReportRow[] rows, bool sales, string? currency)
    {
        var code = sales ? "income" : "cost";
        var formula = sales ? "Ventas menos descuentos y cancelaciones" : "Cargos menos reversiones";
        if (rows.Length == 0)
            yield return new(code, null, currency ?? "DOP", formula, [], sales ? "sin_ventas" : "sin_costos_confirmados");
        foreach (var g in rows.GroupBy(r => r.Currency!))
        {
            yield return new(code, g.Sum(r => r.Amount), g.Key, formula, Sources(g));
            if (!sales)
                foreach (var category in g.GroupBy(r => r.Category))
                    yield return new("costByCategory", category.Sum(r => r.Amount), g.Key, formula,
                        Sources(category), Category: category.Key);
        }
    }

    private static IEnumerable<Indicator> UnitCostIndicators(ReportRow[] cycles, ReportRow[] costs,
        ReportRow[] production, string? currency, HashSet<string> warnings)
    {
        var byCycle = costs.ToLookup(x => x.CycleId);
        var crops = production.ToLookup(x => x.CycleId);
        foreach (var id in cycles.Select(x => x.SourceId).Distinct())
        {
            var harvests = crops[id].ToArray();
            var units = harvests.GroupBy(x => x.SourceId).Where(g => g.Sum(x => x.Quantity) != 0)
                .Select(g => g.First().Measure).Distinct().ToArray();
            var quantity = harvests.Sum(x => x.Marketable);
            var charges = byCycle[id];
            foreach (var money in charges.Select(x => x.Currency!).Distinct().DefaultIfEmpty(currency ?? "DOP"))
            {
                var entries = charges.Where(x => x.Currency == money).ToArray();
                var reversed = entries.Where(x => x.State == "reversion").Select(x => x.ReferenceId).ToHashSet();
                var hasCosts = entries.Any(x => x.State == "confirmado" && !reversed.Contains(x.SourceId));
                var (value, missing) = MarketableCost(entries.Sum(x => x.Amount!.Value), hasCosts, units.Length, quantity);
                if (warnings.Contains($"costo_sin_asignacion/{id}/{money}")) missing = "costo_sin_asignacion";
                yield return new("costPerMarketableUnit", missing == null ? value : null,
                    units.Length == 1 ? $"{money}/{units[0]}" : money,
                    "Costo por unidad comercializable = costo neto del ciclo / cantidad comercializable",
                    Sources(entries.Concat(harvests)), missing, id);
            }
        }
    }
}

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    // One batch per command. Repeated lines see each other's pending debits.
    private sealed class StockBatch(AgriculturalData data, string actor, DateTimeOffset at, string? name)
    {
        private readonly TransactionData store = data.Transactions;
        private readonly Dictionary<Guid, StockBalance> pending = [];
        internal List<StockMovement> Movements { get; } = [];
        internal decimal Remaining(StockBalance balance) => pending.GetValueOrDefault(balance.Id, balance).Available;

        internal StockBalance Destination(Guid itemId, Guid locationId, Guid? lotId = null,
            string? lotCode = null, Guid? cycleId = null)
        {
            bool Matches(StockBalance b) => b.ItemId == itemId && b.LocationId == locationId && b.LotId == lotId;
            return pending.Values.FirstOrDefault(Matches) ?? store.Balances.Values.FirstOrDefault(Matches) ??
                new(Guid.CreateVersion7(), itemId, locationId, store.Locations[locationId].Data.FarmId,
                    store.Items[itemId].Data.UnitId, lotId, lotCode, cycleId, 0);
        }

        internal IResult? Move(StockBalance balance, decimal delta, string type, string reason, Guid origin,
            Guid? reversal = null)
        {
            if (balance.LotId is Guid lot && store.VoidedLots.Contains(lot))
                return Conflict("La cosecha de este lote está anulada.");
            var current = pending.GetValueOrDefault(balance.Id, balance);
            var after = current.Available + delta;
            if (after < 0)
                return TypedResults.Problem(statusCode: 409, type: ProblemTypes.Stock, detail: "Existencias insuficientes para la operación.",
                    extensions: new Dictionary<string, object?>
                    {
                        ["itemId"] = balance.Id, ["balanceId"] = balance.Id,
                        ["available"] = new Quantity(balance.Available, balance.UnitId),
                        ["shortage"] = new Quantity(-after, balance.UnitId)
                    });
            if (delta == 0 || !FitsNumeric(delta) || !FitsNumeric(after))
                return Invalid("quantity", "La cantidad o el saldo queda fuera del rango permitido.");
            pending[current.Id] = current with { Available = after };
            Movements.Add(new(Guid.CreateVersion7(), current.Id, type, delta, current.UnitId,
                current.Available, after, actor, at, reason, origin, reversal, name,
                store.Balances.Values.Where(b => b.ItemId == balance.ItemId && !pending.ContainsKey(b.Id)).Sum(b => b.Available)
                + pending.Values.Where(b => b.ItemId == balance.ItemId).Sum(b => b.Available),
                store.Items[balance.ItemId].Data.Name, store.Locations[balance.LocationId].Data.Name,
                data.Farms[balance.FarmId].Data.Name, data.Measurements.FirstOrDefault(m => m.Id == balance.UnitId)?.Name));
            return null;
        }

        internal IResult? Reverse(IEnumerable<Guid> ids, string reason)
        {
            foreach (var id in ids)
            {
                var original = store.Movements[id];
                if (store.Movements.Values.Any(m => m.ReversalOf == id))
                    return Conflict("El movimiento ya fue revertido.");
                if (Move(store.Balances[original.BalanceId], -original.Delta, "reversion", reason, id, id)
                    is { } error) return error;
            }
            return null;
        }

        internal void Commit()
        {
            foreach (var (id, balance) in pending) store.Balances[id] = balance;
            foreach (var movement in Movements) store.Movements.Add(movement.Id, movement);
        }
    }

    private StockBatch NewBatch() => new(data, access.ActorId, clock.GetUtcNow(), data.Name(access.ActorId));

    private void SeedStock(Guid farmId)
    {
        var locationId = Guid.CreateVersion7();
        Store.Locations.Add(locationId, new(locationId, 1, new(farmId, $"demo_{farmId:N}", "Principal")));
        var batch = NewBatch();
        foreach (var (itemId, amount) in data.InitialStock)
        {
            if (!Store.Items[itemId].Data.Active) continue;
            batch.Move(batch.Destination(itemId, locationId), amount, "entrada", "Saldo inicial de prueba", farmId);
        }
        batch.Commit();
    }

    private bool VisibleBalance(StockBalance b) => VisibleFarm(b.FarmId) &&
        (b.CycleId is not Guid c || VisibleCycle(c));
    private bool ActiveLocation(Guid id) => Store.Locations.TryGetValue(id, out var row) &&
        row.Data.Active && data.Farms[row.Data.FarmId].Data.Active;

    // Preserve the 2.3 wire contract. An option identifies exactly one farm/location/lot balance.
    private ActivitySupply[] ActivitySupplies(Guid farmId) => Store.Balances.Values
        .Where(b => b.FarmId == farmId && VisibleBalance(b) && ActiveLocation(b.LocationId) &&
            (b.LotId is not Guid lot || !Store.VoidedLots.Contains(lot)) &&
            Store.Items[b.ItemId].Data is { Active: true, Type: "insumo" or "doble_proposito" })
        .Select(b =>
        {
            var item = Store.Items[b.ItemId].Data;
            var location = Store.Locations[b.LocationId].Data;
            var label = b.LotCode is null ? item.Name : $"{item.Name} · {b.LotCode}";
            if (b.LotId.HasValue || location.Code != $"demo_{farmId:N}") label += $" · {location.Name}";
            return new ActivitySupply(b.Id, label, b.UnitId, b.Available);
        }).ToArray();

    internal IResult Balances(Guid? farmId, Guid? itemId, Guid? locationId, Guid? lotId)
    {
        if (farmId is Guid farm && !VisibleFarm(farm)) return Missing();
        return TypedResults.Ok(Store.Balances.Values.Where(VisibleBalance)
            .Where(b => (farmId == null || b.FarmId == farmId) && (itemId == null || b.ItemId == itemId)
                && (locationId == null || b.LocationId == locationId) && (lotId == null || b.LotId == lotId))
            .Select(b => b with { ItemName = Store.Items[b.ItemId].Data.Name, LocationName = Store.Locations[b.LocationId].Data.Name,
                FarmName = data.Farms[b.FarmId].Data.Name, UnitName = Measure(b.UnitId)?.Name }).ToArray());
    }

    internal IResult Movements(Guid? balanceId, Guid? originId, Guid? farmId, string? type)
    {
        if (farmId is Guid farm && !VisibleFarm(farm)) return Missing();
        // Work backwards from visible stock. Apply filters after computing the scoped item total.
        var totals = Store.Balances.Values.Where(VisibleBalance).GroupBy(b => b.ItemId)
            .ToDictionary(g => g.Key, g => g.Sum(b => b.Available));
        var rows = new List<StockMovement>();
        foreach (var m in Store.Movements.Values.Reverse())
        {
            var b = Store.Balances[m.BalanceId];
            if (!VisibleBalance(b)) continue;
            var after = totals[b.ItemId];
            totals[b.ItemId] -= m.Delta;
            if (!access.Admin && (m.Type == "despacho_venta" || m.ReversalOf is Guid original &&
                Store.Movements.GetValueOrDefault(original)?.Type == "despacho_venta")) continue;
            if (balanceId.HasValue && m.BalanceId != balanceId || originId.HasValue && m.OriginId != originId ||
                farmId.HasValue && b.FarmId != farmId || type != null && m.Type != type) continue;
            rows.Add(m with { ItemBalanceAfter = after, ItemName = Store.Items[b.ItemId].Data.Name,
                LocationName = Store.Locations[b.LocationId].Data.Name, FarmName = data.Farms[b.FarmId].Data.Name,
                UnitName = Measure(b.UnitId)?.Name });
        }
        rows.Reverse();
        return TypedResults.Ok(rows.ToArray());
    }

    internal IResult PostStock(HttpContext http, StockCommand body) => !access.Admin ? Forbidden() :
        Command(http, "stock.post", body, () =>
        {
            if (Blank(body.Reason) || body.Type is not ("entrada" or "ajuste_entrada" or "ajuste_salida"
                or "merma" or "transferencia"))
                return Invalid("type", "Indica un movimiento manual válido y su motivo.");
            var batch = NewBatch();
            var credit = body.Type is "entrada" or "ajuste_entrada";
            StockBalance balance;
            if (body.BalanceId is Guid id)
            {
                if (!Store.Balances.TryGetValue(id, out var existing)) return Missing();
                if (body.ItemId != null || body.LocationId != null)
                    return Invalid("balanceId", "Selecciona el saldo o el artículo y la ubicación.");
                balance = existing;
                if (balance.LotId.HasValue && body.Type == "entrada")
                    return Conflict("Una recepción no puede atribuirse a un lote de cosecha.");
            }
            else
            {
                if (!credit || body.ItemId is not Guid item || body.LocationId is not Guid location)
                    return Invalid("balanceId", "Indica el saldo de origen o el destino de la entrada.");
                if (!Store.Items.ContainsKey(item) || !Store.Locations.ContainsKey(location)) return Missing();
                balance = batch.Destination(item, location);
            }
            if (!ActiveLocation(balance.LocationId) || !Store.Items[balance.ItemId].Data.Active)
                return Conflict("Artículo o ubicación inactivos.");
            if (ConvertStock(body.Quantity, balance.UnitId, "quantity", out var quantity) is { } error) return error;
            var origin = Guid.CreateVersion7();
            if (body.Type == "transferencia")
            {
                if (body.DestinationId is not Guid target || balance.LocationId == target)
                    return Invalid("destinationId", "Selecciona otra ubicación.");
                if (!Store.Locations.ContainsKey(target)) return Missing();
                if (!ActiveLocation(target)) return Conflict("La ubicación de destino está inactiva.");
                var dest = batch.Destination(balance.ItemId, target, balance.LotId, balance.LotCode, balance.CycleId);
                if (batch.Move(balance, -quantity, "transferencia_salida", body.Reason, origin) is { } debit) return debit;
                if (batch.Move(dest, quantity, "transferencia_entrada", body.Reason, origin) is { } entry) return entry;
            }
            else
            {
                if (body.DestinationId != null) return Invalid("destinationId", "Solo se admite para transferencias.");
                if (batch.Move(balance, credit ? quantity : -quantity, body.Type, body.Reason, origin) is { } failure)
                    return failure;
            }
            batch.Commit();
            return TypedResults.Ok(batch.Movements.ToArray());
        });

    internal IResult ReverseStock(HttpContext http, Guid id, ChangeReason body)
    {
        if (!access.Admin) return Forbidden();
        if (!Store.Movements.TryGetValue(id, out var movement)) return Missing();
        return Command(http, "stock.reverse", body, () =>
        {
            if (Blank(body.Reason)) return Invalid("reason", "Indica el motivo de la reversión.");
            if (movement.Type is "entrada_cosecha" or "despacho_venta" or "consumo" or "reversion" ||
                data.Farms.ContainsKey(movement.OriginId))
                return Conflict("El movimiento no admite reversión manual.");
            var batch = NewBatch();
            var ids = Store.Movements.Values.Where(m => m.OriginId == movement.OriginId).Select(m => m.Id);
            if (batch.Reverse(ids, body.Reason) is { } error) return error;
            batch.Commit();
            return TypedResults.Ok(batch.Movements.ToArray());
        }, id);
    }
}

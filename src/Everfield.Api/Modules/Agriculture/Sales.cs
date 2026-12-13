namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    internal IResult GetSale(HttpContext h, Guid id)
    {
        if (!access.Admin) return Forbidden();
        return Store.Sales.TryGetValue(id, out var row) ? Tagged(h, row, row.Version) : Missing();
    }

    internal IResult Sales(Guid? buyerId, Guid? itemId, DateOnly? from, DateOnly? to, string? state)
    {
        if (!access.Admin) return Forbidden();
        if (from > to) return Invalid("to", "El fin debe ser posterior o igual al inicio.");
        return TypedResults.Ok(Store.Sales.Values.Where(row =>
        {
            var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(row.Data.SaleData.Date, DemoTimeZone).Date);
            return (buyerId == null || row.Data.SaleData.BuyerId == buyerId)
                && (itemId == null || row.Data.Details.Any(l => l.ItemId == itemId))
                && (state == null || row.State == state) && (from == null || day >= from) && (to == null || day <= to);
        }).OrderByDescending(s => s.Data.SaleData.Date).ToArray());
    }

    private IResult? ValidateSale(SaleData input, out Sale sale)
    {
        sale = new(input, [], 0);
        if (!Store.Buyers.TryGetValue(input.BuyerId, out var buyer)) return Missing();
        if (!buyer.Data.Active) return Conflict("El comprador está inactivo.");
        if (!Responsible(input.ResponsibleUserId) || !MoneyCode(input.Currency) ||
            input.Date == default || input.Date > clock.GetUtcNow() || input.Lines is not { Length: > 0 })
            return Invalid("sale", "Indica responsable, moneda, fecha y al menos una línea.");
        var details = new SaleDetail[input.Lines.Length];
        decimal subtotal = 0;
        for (var i = 0; i < input.Lines.Length; i++)
        {
            var line = input.Lines[i];
            if (line == null || line.BalanceId == Guid.Empty || line.Quantity <= 0 ||
                !FitsNumeric(line.Quantity) || !FitsNumeric(line.UnitPrice) || line.UnitPrice < 0 ||
                !FitsNumeric(line.Discount) || line.Discount < 0)
                return Invalid($"lines[{i}]", "Indica saldo, cantidad, precio y descuento válidos.");
            if (!Store.Balances.TryGetValue(line.BalanceId, out var balance)) return Missing();
            if (!ActiveLocation(balance.LocationId) ||
                Store.Items[balance.ItemId].Data is not { Active: true, Type: "producto_agricola" or "doble_proposito" })
                return Conflict("El saldo debe corresponder a un producto y una ubicación activos.");
            var amount = Round(line.Quantity * line.UnitPrice) - line.Discount;
            if (amount < 0 || !FitsNumeric(amount) || !FitsNumeric(subtotal + amount))
                return Invalid($"lines[{i}]", "Revisa el importe y el descuento de la línea.");
            subtotal += amount;
            details[i] = new(Guid.CreateVersion7(), balance.ItemId, balance.UnitId, balance.LotId,
                balance.CycleId, amount, null);
        }
        if (!FitsNumeric(input.Discount) || input.Discount < 0 || input.Discount > subtotal)
            return Invalid("discount", "El descuento debe estar entre cero y el subtotal.");
        sale = new(input, details, subtotal - input.Discount);
        return null;
    }

    internal IResult SaveSale(HttpContext h, SaleData input, Guid? id = null)
    {
        if (!access.Admin) return Forbidden();
        Trade<Sale>? old = null;
        if (id is Guid key)
        {
            if (!Store.Sales.TryGetValue(key, out old)) return Missing();
            if (CheckVersion(h, old.Version) is { } error) return error;
            if (old.State != "borrador") return Conflict("Solo se puede editar un borrador.");
        }
        IResult Save()
        {
            if (ValidateSale(input, out var sale) is { } error) return error;
            var reference = old?.Data.Reference;
            while (reference == null || Store.Sales.Values.Any(s => s.Id != id && s.Data.Reference == reference))
                reference = "V-" + System.Security.Cryptography.RandomNumberGenerator.GetString(
                    "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);
            sale = sale with { Reference = reference, ResponsibleName = data.Name(input.ResponsibleUserId) };
            var row = Record(sale, "borrador", old);
            Store.Sales[row.Id] = row;
            return Tagged(h, row, row.Version, old == null ? row.Id : null);
        }
        return id == null ? Command(h, "sale.create", input, Save) : Save();
    }

    internal IResult ConfirmSale(HttpContext h, Guid id)
    {
        if (!access.Admin) return Forbidden();
        if (!Store.Sales.TryGetValue(id, out var row)) return Missing();
        return Command(h, "sale.confirm", null, () =>
        {
            if (row.State != "borrador") return Conflict("La venta no está en borrador.");
            var input = row.Data.SaleData;
            if (ValidateSale(input, out _) is { } error) return error;
            var batch = NewBatch();
            var details = row.Data.Details.ToArray();
            for (var i = 0; i < details.Length; i++)
            {
                var line = input.Lines[i];
                var balance = Store.Balances[line.BalanceId];
                if (batch.Move(balance, -line.Quantity, "despacho_venta", "Venta confirmada", details[i].Id)
                    is { } failure) return failure;
                details[i] = details[i] with { MovementId = batch.Movements[i].Id };
            }
            var result = Record(row.Data with { Details = details }, "confirmado", row);
            batch.Commit();
            Store.Sales[id] = result;
            return Tagged(h, result, result.Version);
        }, id, row.Version);
    }

    internal IResult CancelSale(HttpContext h, Guid id, ChangeReason body)
    {
        if (!access.Admin) return Forbidden();
        if (!Store.Sales.TryGetValue(id, out var row)) return Missing();
        return Command(h, "sale.cancel", body, () =>
        {
            if (Blank(body.Reason)) return Invalid("reason", "Indica el motivo de cancelación.");
            if (row.State == "cancelado") return Conflict("La venta ya está cancelada.");
            var batch = NewBatch();
            var ids = row.Data.Details.Where(l => l.MovementId.HasValue).Select(l => l.MovementId!.Value);
            if (batch.Reverse(ids, body.Reason) is { } error) return error;
            var result = Record(row.Data, "cancelado", row, body.Reason);
            batch.Commit();
            Store.Sales[id] = result;
            return Tagged(h, result, result.Version);
        }, id, row.Version);
    }
}

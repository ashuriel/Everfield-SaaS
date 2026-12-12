namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    // Keep the captured quantity on the input. Only the stock movement uses the
    // article's base unit. In particular a generic sack has no mass conversion.
    private IResult? ValidateInputs(ActivityData draft, FieldActivity? previous, out decimal[] quantities)
    {
        var stock = data.FarmSupplies[data.Units[draft.UnitId].FarmId];
        var inputs = draft.Inputs ?? [];
        quantities = new decimal[inputs.Length];
        var existing = previous?.Data.Inputs?.Select(line => line.Id).ToHashSet();
        for (var i = 0; i < inputs.Length; i++)
        {
            var line = inputs[i];
            var field = $"inputs[{i}]";
            if (line?.Quantity is not { } quantity || quantity.Value <= 0 || !FitsNumeric(quantity.Value))
                return Invalid(field, "Indica una cantidad positiva con hasta cuatro decimales.");
            if (line.Id is Guid id && existing?.Remove(id) != true)
                return Invalid(field, "La línea debe pertenecer a esta labor y no repetirse.");
            var item = stock.SingleOrDefault(s => s.Id == line.ItemId);
            if (item is null || Measure(quantity.UnitId) is not { } from) return Missing();
            var to = Measure(item.UnitId)!;
            if (from.Id == to.Id)
            {
                quantities[i] = quantity.Value;
                continue;
            }
            if (from.Dimension != to.Dimension || from.Numerator is null || from.Denominator is null ||
                to.Numerator is null || to.Denominator is null)
                return Invalid(field, "La unidad no es compatible con el insumo.");
            decimal converted = quantity.Value * from.Numerator.Value / from.Denominator.Value
                * to.Denominator.Value / to.Numerator.Value;
            quantities[i] = decimal.Round(converted, 4, MidpointRounding.AwayFromZero);
            if (quantities[i] <= 0 || !FitsNumeric(quantities[i]))
                return Invalid(field, "La cantidad convertida queda fuera del rango de inventario.");
        }
        return null;
    }

    internal IResult Confirm(Guid id, ConfirmActivity command)
    {
        if (!data.Activities.TryGetValue(id, out var activity) || !VisibleActivity(activity.Data)) return Missing();
        if (command.IdempotencyKey == Guid.Empty)
            return Invalid("idempotencyKey", "Indica una clave UUID para la confirmación.");
        var receipt = new ConfirmationReceipt(id, command.Version);
        if (data.Confirmations.TryGetValue(command.IdempotencyKey, out var existing))
            return existing == receipt ? TypedResults.Ok(activity) : Conflict("La clave ya pertenece a otra solicitud.");

        var draft = activity.Data;
        if (draft.State == "confirmado")
        {
            if (command.Version != activity.Version && command.Version != activity.Version - 1) return Conflict();
            data.Confirmations.Add(command.IdempotencyKey, receipt);
            return TypedResults.Ok(activity);
        }
        if (command.Version != activity.Version) return Conflict();
        if (draft.State != "completado") return Conflict("Primero completa la labor.");
        if (ValidateWorkContext(draft) is { } contextError) return contextError;
        if (!access.ActiveMember(draft.ResponsibleUserId)) return Conflict("El responsable ya no está activo.");
        if (ValidateWorkers(draft.Workers ?? []) is { } workerError) return workerError;
        var now = clock.GetUtcNow();
        if ((draft.ActualEnd ?? draft.ActualStart) > now) return Conflict("La labor aún no ha terminado.");
        if (ValidateInputs(draft, activity, out var converted) is { } inputError) return inputError;

        // Stage all debits before publishing any of them under the session lock.
        var farm = data.Units[draft.UnitId].FarmId;
        var stock = data.FarmSupplies[farm];
        var next = stock.ToArray();
        var inputs = draft.Inputs ?? [];
        var movements = new ActivityConsumption[inputs.Length];
        for (int i = 0; i < inputs.Length; i++)
        {
            var line = inputs[i];
            int index = Array.FindIndex(next, item => item.Id == line.ItemId);
            var item = next[index];
            if (item.Available < converted[i])
                return TypedResults.Problem(statusCode: 409, detail: $"Existencias insuficientes para {item.Name}.",
                    extensions: new Dictionary<string, object?>
                    {
                        ["itemId"] = item.Id, ["available"] = new Quantity(stock[index].Available, item.UnitId)
                    });
            next[index] = item with { Available = item.Available - converted[i] };
            movements[i] = new(line.Id!.Value, Guid.CreateVersion7(), item.Id, new(converted[i], item.UnitId));
        }
        var change = new ActivityEvent(activity.Version + 1, access.ActorId, "confirmado", now);
        var confirmed = activity with
        {
            Data = draft with { State = change.State }, Version = change.Version,
            History = [.. activity.History, change], Consumptions = movements
        };
        data.FarmSupplies[farm] = next;
        data.Activities[id] = confirmed;
        data.Confirmations.Add(command.IdempotencyKey, receipt);
        return TypedResults.Ok(confirmed);
    }
}

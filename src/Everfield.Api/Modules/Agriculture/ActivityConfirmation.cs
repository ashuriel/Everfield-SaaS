namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    // Keep the captured quantity on the input. Only the stock movement uses the
    // article's base unit. In particular a generic sack has no mass conversion.
    private IResult? ValidateInputs(ActivityData draft, FieldActivity? previous, out decimal[] quantities)
    {
        var stock = ActivitySupplies(data.Units[draft.UnitId].FarmId);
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
            if (item is null) return Missing();
            if (ConvertStock(quantity, item.UnitId, field, out quantities[i]) is { } error) return error;
        }
        return null;
    }

    internal IResult CreateActivity(HttpContext h, string path, ActivityData body) =>
        h.Request.Headers.ContainsKey("Idempotency-Key")
            ? Command(h, "activity.create", body, () => SaveActivity(path, body))
            : SaveActivity(path, body);

    internal IResult ConfirmRequest(HttpContext h, Guid id, ConfirmActivity body) =>
        Command(h, "labores.confirmar", body, () => Confirm(id, body), id,
            suppliedKey: body.IdempotencyKey.ToString("D"));

    private IResult Confirm(Guid id, ConfirmActivity command)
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
        var batch = NewBatch();
        var inputs = draft.Inputs ?? [];
        var movements = new ActivityConsumption[inputs.Length];
        for (int i = 0; i < inputs.Length; i++)
        {
            var line = inputs[i];
            var balance = Store.Balances[line.ItemId];
            if (batch.Move(balance, -converted[i], "consumo", "Confirmación de labor", id) is { } error)
                return error;
            movements[i] = new(line.Id!.Value, batch.Movements[i].Id, line.ItemId, new(converted[i], balance.UnitId));
        }
        var change = new ActivityEvent(activity.Version + 1, access.ActorId, "confirmado", now) { ActorName = data.Name(access.ActorId) };
        var confirmed = activity with
        {
            Data = draft with { State = change.State }, Version = change.Version,
            History = [.. activity.History, change], Consumptions = movements
        };
        var costs = LaborCosts(confirmed).ToArray();
        batch.Commit();
        foreach (var cost in costs) Store.Costs.Add(cost.Id, cost);
        data.Activities[id] = confirmed;
        data.Confirmations.Add(command.IdempotencyKey, receipt);
        return TypedResults.Ok(confirmed);
    }
}

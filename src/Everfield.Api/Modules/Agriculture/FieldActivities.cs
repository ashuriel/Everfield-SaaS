namespace Everfield.Api.Modules.Agriculture;

internal sealed record ActivitySupply(Guid Id, string Name, Guid UnitId, decimal Available);
internal sealed record ActivityInput(Guid ItemId, Quantity Quantity, Guid? Id = null);
internal sealed record ActivityWorker(string? UserId = null, string? Name = null, int Count = 1,
    decimal? PersonHours = null, decimal? DailyRate = null, decimal? TotalCost = null, string? Currency = null);
internal sealed record ActivityData(Guid UnitId, string Type, string ResponsibleUserId, string State,
    Guid? CycleId = null, DateTimeOffset? PlannedStart = null, DateTimeOffset? PlannedEnd = null,
    DateTimeOffset? ActualStart = null, DateTimeOffset? ActualEnd = null, ActivityInput[]? Inputs = null,
    ActivityWorker[]? Workers = null, string? Notes = null, Coordinates? Gps = null);
internal sealed record ActivityEvent(int Version, string ActorId, string State, DateTimeOffset At)
{
    // The activity can be rescheduled. Preserve the business date and type of each revision.
    public string? ActorName { get; init; }
    internal DateTimeOffset? BusinessDate { get; init; }
    internal string? WorkType { get; init; }
}
internal sealed record ActivityConsumption(Guid InputId, Guid MovementId, Guid ItemId, Quantity Quantity);
internal sealed record FieldActivity(Guid Id, int Version, ActivityData Data, ActivityEvent[] History,
    ActivityConsumption[] Consumptions, string? ResponsibleName = null);
internal sealed record ConfirmActivity(int Version, Guid IdempotencyKey);
internal sealed record ConfirmationReceipt(Guid ActivityId, int RequestVersion);

internal sealed partial class AgriculturalOperations
{
    private static readonly TimeZoneInfo DemoTimeZone = TimeZoneInfo.FindSystemTimeZoneById("America/Santo_Domingo");

    private bool VisibleWork(Guid unitId, Guid? cycleId) =>
        data.Units.TryGetValue(unitId, out var unit) && VisibleFarm(unit.FarmId) &&
        (cycleId is not Guid id || (data.Cycles.TryGetValue(id, out var cycle) && Visible(cycle) &&
            cycle.Plan.Units.Any(u => u.UnitId == unitId)));

    private bool VisibleActivity(ActivityData activity) => VisibleWork(activity.UnitId, activity.CycleId);

    internal IResult Supplies(Guid farmId) => VisibleFarm(farmId)
        ? TypedResults.Ok(ActivitySupplies(farmId)) : Missing();

    internal IResult GetActivity(Guid id) =>
        data.Activities.TryGetValue(id, out var activity) && VisibleActivity(activity.Data)
            ? TypedResults.Ok(activity) : Missing();

    internal IResult Activities(Guid? cycleId, Guid? unitId, DateOnly? date, string? type, string? state)
    {
        if (cycleId is Guid c && (!data.Cycles.TryGetValue(c, out var cycle) || !Visible(cycle))) return Missing();
        if (unitId is Guid u && (!data.Units.TryGetValue(u, out var unit) || !VisibleFarm(unit.FarmId))) return Missing();

        static DateTimeOffset Start(FieldActivity a) => (a.Data.ActualStart ?? a.Data.PlannedStart)!.Value;
        return TypedResults.Ok(data.Activities.Values.Where(a => VisibleActivity(a.Data))
            .Where(a => (!cycleId.HasValue || a.Data.CycleId == cycleId) && (!unitId.HasValue || a.Data.UnitId == unitId))
            .Where(a => (type is null || a.Data.Type == type) && (state is null || a.Data.State == state))
            .Where(a => date is null || DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(Start(a), DemoTimeZone).Date) == date)
            .OrderByDescending(Start).ThenBy(a => a.Id).ToArray());
    }

    internal IResult SaveActivity(string path, ActivityData? draft, Guid? id = null, int? version = null)
    {
        FieldActivity? previous = null;
        if (id.HasValue)
        {
            if (!data.Activities.TryGetValue(id.Value, out previous) || !VisibleActivity(previous.Data)) return Missing();
            if (previous.Version != version) return Conflict();
            if (previous.Data.State is "confirmado" or "cancelado")
                return Conflict("La labor ya está confirmada o cancelada.");
        }
        if (draft is null) return Invalid("data", "Indica los datos de la labor.");
        if (!VisibleActivity(draft)) return Missing();
        if (previous is not null && (previous.Data.UnitId != draft.UnitId || previous.Data.CycleId != draft.CycleId))
            return Conflict("La labor debe conservar su unidad y ciclo.");
        if (draft.State is not ("planificado" or "en_progreso" or "completado" or "cancelado"))
            return Invalid("state", "La confirmación requiere una operación separada.");
        if (draft.State == "cancelado" && previous is null)
            return Invalid("state", "Solo se puede cancelar una labor existente.");
        if (draft.State != "cancelado" && ValidateWorkContext(draft) is { } contextError) return contextError;
        if (draft.Type is not ("siembra" or "riego" or "fertilizacion" or "proteccion_cultivo"
            or "inspeccion" or "mantenimiento" or "cosecha" or "general"))
            return Invalid("type", "Selecciona un tipo de labor válido.");
        if (Blank(draft.ResponsibleUserId) || !access.ActiveMember(draft.ResponsibleUserId))
            return Invalid("responsibleUserId", "Selecciona un responsable activo de la organización.");
        if (draft.PlannedEnd.HasValue && (!draft.PlannedStart.HasValue || draft.PlannedEnd < draft.PlannedStart))
            return Invalid("plannedEnd", "El fin previsto requiere un inicio anterior o igual.");
        if (draft.ActualEnd.HasValue && (!draft.ActualStart.HasValue || draft.ActualEnd < draft.ActualStart))
            return Invalid("actualEnd", "El fin real requiere un inicio anterior o igual.");
        if (draft.ActualStart is null && (draft.PlannedStart is null || draft.State is "en_progreso" or "completado"))
            return Invalid("actualStart", "Indica la fecha de la labor y el inicio real si ya se ejecutó.");
        if (draft.State == "planificado" && (draft.PlannedStart is null || draft.ActualStart.HasValue))
            return Invalid("plannedStart", "La labor planificada requiere inicio previsto y no admite ejecución real.");
        if (Location(null, draft.Gps) is { } gpsError) return gpsError;
        if (ValidateWorkers(draft.Workers ?? []) is { } workerError) return workerError;
        if (ValidateInputs(draft, previous, out _) is { } inputError) return inputError;

        var normalized = draft with
        {
            Inputs = (draft.Inputs ?? []).Select(line => line with { Id = line.Id ?? Guid.CreateVersion7() }).ToArray(),
            Workers = draft.Workers ?? []
        };
        var next = (previous?.Version ?? 0) + 1;
        var change = new ActivityEvent(next, access.ActorId, draft.State, clock.GetUtcNow())
        {
            ActorName = data.Name(access.ActorId), BusinessDate = draft.ActualStart ?? draft.PlannedStart, WorkType = draft.Type
        };
        var activity = new FieldActivity(id ?? Guid.CreateVersion7(), next, normalized,
            [.. previous?.History ?? [], change], [], data.Name(draft.ResponsibleUserId));
        data.Activities[activity.Id] = activity;
        return previous is null ? TypedResults.Created($"{path}/{activity.Id}", activity) : TypedResults.Ok(activity);
    }

    private IResult? ValidateWorkContext(ActivityData draft)
    {
        if (!GetSetupProgress().CanRegisterActivities)
            return Conflict("Completa la configuración de finca, unidad y cultivo antes de registrar labores.");
        var unit = data.Units[draft.UnitId];
        if (!unit.Unit.Data.Active || !data.Farms[unit.FarmId].Data.Active)
            return Conflict("La finca y la unidad deben estar activas.");
        if (draft.CycleId is not Guid id) return null;
        var cycle = data.Cycles[id];
        if (cycle.State is "activo" or "en_cosecha") return null;
        if (draft.State == "planificado" && cycle.State is "planificado" or "programado") return null;
        return Conflict("El estado del ciclo no permite registrar esta labor.");
    }

    private IResult? ValidateWorkers(ActivityWorker[] workers)
    {
        for (var i = 0; i < workers.Length; i++)
        {
            var worker = workers[i];
            var key = $"workers[{i}]";
            if (worker is null || worker.Count <= 0 || (worker.UserId is null ? Blank(worker.Name)
                : worker.Count != 1 || !access.ActiveMember(worker.UserId)))
                return Invalid(key, "Indica un miembro activo o el nombre del participante o cuadrilla.");
            if (new[] { worker.PersonHours, worker.DailyRate, worker.TotalCost }
                .Any(value => value is decimal n && (n < 0 || !FitsNumeric(n))))
                return Invalid(key, "Horas e importes deben ser no negativos con hasta cuatro decimales.");
            var hasMoney = worker.DailyRate.HasValue || worker.TotalCost.HasValue;
            if (hasMoney != (worker.Currency is not null) ||
                worker.Currency is { } code && (code.Length != 3 || !code.All(char.IsAsciiLetterUpper)))
                return Invalid(key + ".currency", "Indica la moneda de tres letras solo cuando registres importes.");
        }
        return null;
    }
}

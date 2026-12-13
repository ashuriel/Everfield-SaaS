using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal async Task<IResult> ReadActivitiesAsync(HttpContext http, string organization, Guid? recordId,
        Guid? cycleId = null, Guid? unitId = null, DateOnly? date = null, string? type = null, string? state = null)
    {
        var token = http.RequestAborted;
        await using var transaction = await database.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        var units = VisibleFieldUnits(scope!.Id, farms!);
        var links = VisibleFieldCycleUnits(scope.Id, units);
        if (cycleId is Guid cycle && !await links.AnyAsync(row => row.CycleId == cycle, token))
            return TypedResults.Problem(statusCode: 404);
        if (unitId is Guid unit && !await units.AnyAsync(row => row.Id == unit, token))
            return TypedResults.Problem(statusCode: 404);
        var entries = VisibleActivities(scope.Id, units, links);
        if (recordId.HasValue) entries = entries.Where(row => row.Activity.Id == recordId);
        if (cycleId.HasValue) entries = entries.Where(row => row.CycleId == cycleId);
        if (unitId.HasValue) entries = entries.Where(row => row.UnitId == unitId);
        if (type is not null) entries = entries.Where(row => row.Activity.Kind == type);
        if (state is not null) entries = entries.Where(row => row.Activity.State == state);
        if (date is DateOnly day)
        {
            var zone = TimeZoneInfo.FindSystemTimeZoneById("America/Santo_Domingo");
            var dateStart = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(day.ToDateTime(TimeOnly.MinValue), zone));
            var dateEnd = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(day.AddDays(1).ToDateTime(TimeOnly.MinValue), zone));
            entries = entries.Where(row => (row.Activity.ActualStart ?? row.Activity.PlannedStart) >= dateStart &&
                (row.Activity.ActualStart ?? row.Activity.PlannedStart) < dateEnd);
        }
        var rows = await entries.OrderByDescending(row => row.Activity.ActualStart ?? row.Activity.PlannedStart)
            .ThenBy(row => row.Activity.Id).ToArrayAsync(token);
        if (recordId.HasValue && rows.Length == 0) return TypedResults.Problem(statusCode: 404);
        var result = await LoadActivitiesAsync(scope.Id, rows, token);
        return recordId.HasValue ? TypedResults.Ok(result[0]) : TypedResults.Ok(result);
    }

    internal Task<IResult> CreateActivityAsync(HttpContext http, string organization, ActivityData body) =>
        CreateAsync(http, organization, adminOnly: false, async (scope, farms, token) =>
        {
            if (body.State is not ("planificado" or "en_progreso" or "completado"))
                return Invalid("state", "La confirmación requiere una operación separada.");
            if (body.Type is not ("siembra" or "riego" or "fertilizacion" or "proteccion_cultivo" or
                "inspeccion" or "mantenimiento" or "cosecha" or "general"))
                return Invalid("type", "Selecciona un tipo de labor válido.");
            if (body.Inputs is { Length: > 0 })
                return TypedResults.Problem(statusCode: 409, detail: "El consumo de insumos aún no está disponible.");
            if (body.PlannedEnd.HasValue && (!body.PlannedStart.HasValue || body.PlannedEnd < body.PlannedStart))
                return Invalid("plannedEnd", "El fin previsto requiere un inicio anterior o igual.");
            if (body.ActualEnd.HasValue && (!body.ActualStart.HasValue || body.ActualEnd < body.ActualStart))
                return Invalid("actualEnd", "El fin real requiere un inicio anterior o igual.");
            if (body.ActualStart is null && (body.PlannedStart is null || body.State is "en_progreso" or "completado"))
                return Invalid("actualStart", "Indica la fecha de la labor y el inicio real si ya se ejecutó.");
            if (body.State == "planificado" && (body.PlannedStart is null || body.ActualStart.HasValue))
                return Invalid("plannedStart", "La labor planificada requiere inicio previsto y no admite ejecución real.");
            if (body.Notes?.Contains('\0') == true) return Invalid("notes", "Indica notas válidas.");
            if (await ValidateLocationAsync(scope.Id, null, body.Gps, token) is { } locationError) return locationError;

            var organizationId = scope.Id;
            if (!Guid.TryParse(body.ResponsibleUserId, out var responsible) ||
                !await access.ActiveMemberships(responsible).AnyAsync(row => row.OrganizacionId == organizationId, token))
                return Invalid("responsibleUserId", "Selecciona un responsable activo de la organización.");

            var units = VisibleFieldUnits(organizationId, farms);
            var unit = await units.SingleOrDefaultAsync(row => row.Id == body.UnitId, token);
            if (unit is null) return TypedResults.Problem(statusCode: 404);
            if (!unit.Active || !await farms.AnyAsync(row => row.Id == unit.FarmId && row.Active, token) ||
                !await database.Set<AgriculturalCropRow>().AnyAsync(row => row.OrganizationId == organizationId && row.Active, token))
                return TypedResults.Problem(statusCode: 409, detail: "Completa la configuración antes de registrar labores.");

            Guid? cycleUnitId = null;
            if (body.CycleId is Guid cycleId)
            {
                var link = await VisibleFieldCycleUnits(organizationId, units).SingleOrDefaultAsync(row =>
                    row.CycleId == cycleId && row.ProductionUnitId == unit.Id, token);
                if (link is null) return TypedResults.Problem(statusCode: 404);
                var cycle = await database.AgriculturalCycles.AsNoTracking().SingleAsync(row =>
                    row.OrganizationId == organizationId && row.Id == cycleId, token);
                if (cycle.State is not ("activo" or "en_cosecha") &&
                    !(body.State == "planificado" && cycle.State is "planificado" or "programado"))
                    return TypedResults.Problem(statusCode: 409, detail: "El estado del ciclo no permite registrar esta labor.");
                cycleUnitId = link.Id;
            }

            var workers = body.Workers ?? [];
            var labor = new List<AgriculturalActivityLaborRow>(workers.Length);
            for (var i = 0; i < workers.Length; i++)
            {
                var worker = workers[i];
                var field = $"workers[{i}]";
                if (worker is null || worker.Count <= 0 || worker.Name?.Contains('\0') == true)
                    return Invalid(field, "Indica un participante válido.");
                Guid? workerId = null;
                if (worker.UserId is { } user)
                {
                    if (!Guid.TryParse(user, out var id) || worker.Count != 1 || !await access.ActiveMemberships(id)
                            .AnyAsync(member => member.OrganizacionId == organizationId, token))
                        return Invalid(field, "Indica un miembro activo de la organización.");
                    workerId = id;
                }
                else if (Blank(worker.Name)) return Invalid(field, "Indica el nombre del participante o cuadrilla.");
                if (new[] { worker.PersonHours, worker.DailyRate, worker.TotalCost }
                    .Any(value => value is decimal amount && (amount < 0 || !FitsNumeric(amount))))
                    return Invalid(field, "Horas e importes deben ser no negativos con hasta cuatro decimales.");
                if ((worker.DailyRate.HasValue || worker.TotalCost.HasValue) != (worker.Currency is not null) ||
                    worker.Currency is { } currency && (currency.Length != 3 || !currency.All(char.IsAsciiLetterUpper)))
                    return Invalid(field + ".currency", "Indica la moneda de tres letras solo cuando registres importes.");
                labor.Add(new AgriculturalActivityLaborRow
                {
                    OrganizationId = organizationId, WorkerId = workerId, ParticipantName = worker.Name,
                    WorkerCount = worker.Count, PersonHours = worker.PersonHours, DailyWage = worker.DailyRate,
                    TotalCost = worker.TotalCost, Currency = worker.Currency
                });
            }
            var row = new AgriculturalActivityRow
            {
                OrganizationId = organizationId, ProductionUnitId = cycleUnitId is null ? unit.Id : null,
                CycleUnitId = cycleUnitId, Kind = body.Type, State = body.State,
                ActorId = PostgresOrganizationAccess.Actor(http.User), ResponsibleUserId = responsible,
                PlannedStart = body.PlannedStart?.ToUniversalTime(), PlannedEnd = body.PlannedEnd?.ToUniversalTime(),
                ActualStart = body.ActualStart?.ToUniversalTime(), ActualEnd = body.ActualEnd?.ToUniversalTime(),
                Notes = body.Notes, Latitude = body.Gps?.Latitude, Longitude = body.Gps?.Longitude
            };
            database.Add(row);
            await database.SaveChangesAsync(token);
            foreach (var worker in labor) worker.ActivityId = row.Id;
            database.AddRange(labor);
            await database.SaveChangesAsync(token);
            var result = (await LoadActivitiesAsync(organizationId,
                [new ActivityLocation { Activity = row, UnitId = unit.Id, CycleId = body.CycleId }], token))[0];
            return TypedResults.Created($"{http.Request.Path.Value!.TrimEnd('/')}/{row.Id}", result);
        });

    internal Task<IResult> ConfirmActivityAsync(HttpContext http, string organization, Guid id, ConfirmActivity body) =>
        CreateAsync(http, organization, adminOnly: false, async (scope, farms, token) =>
        {
            if (body.IdempotencyKey == Guid.Empty) return Invalid("idempotencyKey", "Indica una clave válida.");
            var org = scope.Id;
            var actor = PostgresOrganizationAccess.Actor(http.User);
            var units = VisibleFieldUnits(org, farms);
            var entries = VisibleActivities(org, units, VisibleFieldCycleUnits(org, units));
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT id FROM public.labores_campo WHERE organizacion_id = {org} AND id = {id} FOR UPDATE
                """, token);
            var entry = await entries.SingleOrDefaultAsync(row => row.Activity.Id == id, token);
            if (entry is null) return TypedResults.Problem(statusCode: 404);

            var key = body.IdempotencyKey.ToString("D");
            var hash = SHA256.HashData(Encoding.UTF8.GetBytes(FormattableString.Invariant($"{actor:D}:{id:D}:{body.Version}")));
            // A replay uses the original receipt even when the resource version has changed.
            var receipt = await database.Database.SqlQuery<ActivityConfirmationReceipt>($"""
                SELECT hash_solicitud AS "Hash", cuerpo_respuesta::text AS "Body", fecha_expiracion > now() AS "Live"
                FROM public.claves_idempotencia WHERE organizacion_id = {org} AND operacion = 'labores.confirmar'
                    AND clave_idempotencia = {key}
                """).SingleOrDefaultAsync(token);
            if (receipt is not null)
            {
                return receipt.Live && receipt.Body is string response && receipt.Hash.AsSpan().SequenceEqual(hash)
                    ? TypedResults.Content(response, "application/json")
                    : TypedResults.Problem(statusCode: 409, detail: "La clave ya pertenece a otra solicitud o caducó.");
            }

            var row = await database.Set<AgriculturalActivityRow>().AsTracking()
                .SingleAsync(activity => activity.OrganizationId == org && activity.Id == id, token);
            var now = DateTimeOffset.UtcNow;
            if (row.Version != body.Version || row.State != "completado" || (row.ActualEnd ?? row.ActualStart) > now ||
                await database.Set<AgriculturalActivityInputRow>().AnyAsync(input =>
                    input.OrganizationId == org && input.ActivityId == id, token) ||
                await database.Set<AgriculturalActivityLaborRow>().AnyAsync(worker =>
                    worker.OrganizationId == org && worker.ActivityId == id && worker.TotalCost > 0, token))
                return TypedResults.Problem(statusCode: 409, detail: "La labor no se puede confirmar en su estado actual.");
            if (!await units.AnyAsync(unit => unit.Id == entry.UnitId && unit.Active &&
                    farms.Any(farm => farm.Id == unit.FarmId && farm.Active), token) ||
                !await database.Set<AgriculturalCropRow>().AnyAsync(crop => crop.OrganizationId == org && crop.Active, token))
                return TypedResults.Problem(statusCode: 409, detail: "Completa la configuración antes de confirmar labores.");
            if (entry.CycleId is Guid cycle && !await database.AgriculturalCycles.AnyAsync(candidate =>
                    candidate.OrganizationId == org && candidate.Id == cycle &&
                    (candidate.State == "activo" || candidate.State == "en_cosecha"), token))
                return TypedResults.Problem(statusCode: 409, detail: "El estado del ciclo no permite confirmar esta labor.");
            var responsible = row.ResponsibleUserId ?? row.ActorId;
            if (!await access.ActiveMemberships(responsible).AnyAsync(member => member.OrganizacionId == org, token))
                return TypedResults.Problem(statusCode: 409, detail: "El responsable ya no está activo.");
            var reserved = await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.claves_idempotencia
                    (organizacion_id, operacion, clave_idempotencia, hash_solicitud, solicitado_por_usuario_id, bloqueado_hasta)
                VALUES ({org}, 'labores.confirmar', {key}, {hash}, {actor}, now() + interval '1 minute')
                ON CONFLICT (organizacion_id, operacion, clave_idempotencia) DO NOTHING
                """, token);
            if (reserved == 0) return TypedResults.Problem(statusCode: 409, detail: "La clave ya pertenece a otra solicitud.");
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT set_config('app.usuario_id', {actor.ToString()}, true)
                """, token);
            row.State = "confirmado";
            row.ConfirmedAt = now;
            row.ConfirmedBy = actor;
            await database.SaveChangesAsync(token);
            var result = (await LoadActivitiesAsync(org,
                [new ActivityLocation { Activity = row, UnitId = entry.UnitId, CycleId = entry.CycleId }], token))[0];
            var json = JsonSerializer.Serialize(result, JsonSerializerOptions.Web);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.claves_idempotencia
                   SET estado = 'completado', fecha_completado = now(), codigo_estado_respuesta = 200,
                       cuerpo_respuesta = CAST({json} AS jsonb), recurso_id = {id}, tipo_recurso = 'labor'
                 WHERE organizacion_id = {org} AND operacion = 'labores.confirmar' AND clave_idempotencia = {key}
                """, token);
            return TypedResults.Ok(result);
        });

    private IQueryable<AgriculturalProductionUnitRow> VisibleFieldUnits(Guid organizationId,
        IQueryable<AgriculturalFarmRow> farms) => database.Set<AgriculturalProductionUnitRow>().AsNoTracking()
        .Where(row => row.OrganizationId == organizationId && farms.Any(farm => farm.Id == row.FarmId));

    private IQueryable<AgriculturalCycleUnitRow> VisibleFieldCycleUnits(Guid organizationId,
        IQueryable<AgriculturalProductionUnitRow> units)
    {
        var links = database.Set<AgriculturalCycleUnitRow>().AsNoTracking().Where(row => row.OrganizationId == organizationId);
        return links.Where(link => !links.Any(other => other.CycleId == link.CycleId &&
            !units.Any(unit => unit.Id == other.ProductionUnitId)));
    }

    private IQueryable<ActivityLocation> VisibleActivities(Guid organizationId,
        IQueryable<AgriculturalProductionUnitRow> units, IQueryable<AgriculturalCycleUnitRow> links)
    {
        return from activity in database.Set<AgriculturalActivityRow>()
               join cycleUnit in links on activity.CycleUnitId equals (Guid?)cycleUnit.Id into cycleUnits
               from cycleUnit in cycleUnits.DefaultIfEmpty()
               where activity.OrganizationId == organizationId &&
                   (cycleUnit != null || units.Any(unit => unit.Id == activity.ProductionUnitId))
               select new ActivityLocation
               {
                   Activity = activity, UnitId = activity.ProductionUnitId ?? cycleUnit!.ProductionUnitId,
                   CycleId = cycleUnit == null ? null : cycleUnit.CycleId
               };
    }

    private async Task<FieldActivity[]> LoadActivitiesAsync(Guid organizationId, ActivityLocation[] entries, CancellationToken token)
    {
        var ids = entries.Select(row => row.Activity.Id).ToArray();
        var workers = (await database.Set<AgriculturalActivityLaborRow>().AsNoTracking()
            .Where(row => row.OrganizationId == organizationId && ids.Contains(row.ActivityId))
            .OrderBy(row => row.Id).ToArrayAsync(token)).ToLookup(row => row.ActivityId);
        var inputs = (await database.Set<AgriculturalActivityInputRow>().AsNoTracking()
            .Where(row => row.OrganizationId == organizationId && ids.Contains(row.ActivityId))
            .OrderBy(row => row.Id).ToArrayAsync(token)).ToLookup(row => row.ActivityId);
        var history = (await database.Database.SqlQuery<ActivityHistoryRow>($"""
            SELECT labor_campo_id AS "ActivityId", version_fila AS "Version", usuario_actor_id AS "ActorId",
                estado AS "State", fecha_ocurrencia AS "At", fecha_labor AS "BusinessDate", tipo_labor AS "WorkType"
            FROM public.eventos_labor WHERE organizacion_id = {organizationId} AND labor_campo_id = ANY({ids})
            """).OrderBy(row => row.Version).ToArrayAsync(token)).ToLookup(row => row.ActivityId);
        return entries.Select(entry =>
        {
            var row = entry.Activity;
            var data = new ActivityData(entry.UnitId, row.Kind, (row.ResponsibleUserId ?? row.ActorId).ToString(), row.State,
                entry.CycleId, row.PlannedStart, row.PlannedEnd, row.ActualStart, row.ActualEnd,
                inputs[row.Id].Select(input => new ActivityInput(input.CatalogItemId,
                    new Quantity(input.Quantity, input.MeasureUnitId), input.Id)).ToArray(),
                workers[row.Id].Select(worker => new ActivityWorker(worker.WorkerId?.ToString(), worker.ParticipantName,
                    worker.WorkerCount, worker.PersonHours, worker.DailyWage, worker.TotalCost, worker.Currency)).ToArray(),
                row.Notes, row.Latitude is decimal latitude && row.Longitude is decimal longitude ? new Coordinates(latitude, longitude) : null);
            return new FieldActivity(row.Id, row.Version, data, history[row.Id].Select(eventRow =>
                new ActivityEvent(eventRow.Version, eventRow.ActorId.ToString(), eventRow.State, eventRow.At)
                { BusinessDate = eventRow.BusinessDate, WorkType = eventRow.WorkType }).ToArray(), []);
        }).ToArray();
    }

    private sealed class ActivityLocation
    {
        internal required AgriculturalActivityRow Activity { get; init; }
        internal Guid UnitId { get; init; }
        internal Guid? CycleId { get; init; }
    }
    private sealed record ActivityHistoryRow(Guid ActivityId, int Version, Guid ActorId, string State,
        DateTimeOffset At, DateTimeOffset? BusinessDate, string WorkType);
    private sealed record ActivityConfirmationReceipt(byte[] Hash, string? Body, bool Live);
}

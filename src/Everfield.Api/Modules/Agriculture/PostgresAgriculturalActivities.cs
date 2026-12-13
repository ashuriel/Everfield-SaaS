using Everfield.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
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


    private sealed record InputLine(Guid Id, Guid ActivityId, Guid ItemId, decimal Quantity, Guid UnitId, Guid? MovementId);
    private sealed record LaborLine(Guid ActivityId, Guid? WorkerId, string? Name, int Count, decimal? Hours,
        decimal? Rate, decimal? Cost, string? Currency);

    private async Task ReadWorkAsync(Guid organizationId, IQueryable<AgriculturalProductionUnitRow> units,
        IQueryable<AgriculturalCycleUnitRow> links, AgriculturalData state, bool reports, CancellationToken token)
    {
        var entries = await VisibleActivities(organizationId, units, links).AsNoTracking().ToArrayAsync(token);
        var ids = entries.Select(row => row.Activity.Id).ToArray();
        var workers = (await database.Database.SqlQuery<LaborLine>($"""
            SELECT labor_campo_id AS "ActivityId", usuario_trabajador_id AS "WorkerId", nombre_participante AS "Name",
                cantidad_trabajadores AS "Count", horas_persona AS "Hours", monto_jornal_diario AS "Rate",
                monto_costo_mano_obra AS "Cost", codigo_moneda AS "Currency" FROM public.mano_obra_labor
            WHERE organizacion_id={organizationId} AND labor_campo_id=ANY({ids}) ORDER BY numero_linea, id
            """).ToArrayAsync(token)).ToLookup(row => row.ActivityId);
        var inputs = (await database.Database.SqlQuery<InputLine>($"""
            SELECT id AS "Id", labor_campo_id AS "ActivityId", COALESCE(saldo_inventario_id, articulo_catalogo_id) AS "ItemId",
              cantidad AS "Quantity", unidad_medida_id AS "UnitId", movimiento_inventario_id AS "MovementId"
            FROM public.insumos_labor WHERE organizacion_id={organizationId} AND labor_campo_id=ANY({ids})
            ORDER BY numero_linea, id
            """).ToArrayAsync(token)).ToLookup(row => row.ActivityId);
        var history = (await database.Database.SqlQuery<ActivityHistoryRow>($"""
            SELECT labor_campo_id AS "ActivityId", version_fila AS "Version", usuario_actor_id AS "ActorId",
                estado AS "State", fecha_ocurrencia AS "At", fecha_labor AS "BusinessDate", tipo_labor AS "WorkType"
            FROM public.eventos_labor WHERE organizacion_id = {organizationId} AND labor_campo_id = ANY({ids})
            """).OrderBy(row => row.Version).ToArrayAsync(token)).ToLookup(row => row.ActivityId);

        foreach (var entry in entries)
        {
            var row = entry.Activity;
            var data = new ActivityData(entry.UnitId, row.Kind, (row.ResponsibleUserId ?? row.ActorId).ToString(), row.State,
                entry.CycleId, row.PlannedStart, row.PlannedEnd, row.ActualStart, row.ActualEnd,
                inputs[row.Id].Select(i => new ActivityInput(i.ItemId, new(i.Quantity, i.UnitId), i.Id)).ToArray(),
                workers[row.Id].Select(w => new ActivityWorker(w.WorkerId?.ToString(), w.Name, w.Count, w.Hours,
                    w.Rate, w.Cost, w.Currency)).ToArray(), row.Notes,
                row.Latitude is decimal lat && row.Longitude is decimal lon ? new Coordinates(lat, lon) : null);
            var consumed = from i in inputs[row.Id]
                           join m in state.Transactions.Movements.Values on i.MovementId equals m.Id
                           select new ActivityConsumption(i.Id, m.Id, i.ItemId, new(-m.Delta, m.UnitId));
            state.Activities[row.Id] = new(row.Id, row.Version, data, history[row.Id].Select(e =>
                new ActivityEvent(e.Version, e.ActorId.ToString(), e.State, e.At)
                {
                    BusinessDate = e.BusinessDate, WorkType = e.WorkType, ActorName = state.Name(e.ActorId.ToString())
                }).ToArray(), consumed.ToArray(), state.Name(data.ResponsibleUserId));
        }
        if (!reports) return;
        var incidents = await database.Set<AgriculturalIncidentRow>().AsNoTracking()
            .Where(i => i.OrganizationId == organizationId && (units.Any(u => u.Id == i.ProductionUnitId) ||
                links.Any(l => l.Id == i.CycleUnitId))).ToArrayAsync(token);
        var byId = await links.ToDictionaryAsync(l => l.Id, token);
        foreach (var row in incidents)
        {
            var link = byId.GetValueOrDefault(row.CycleUnitId ?? Guid.Empty);
            state.Incidents[row.Id] = new(row.Id, new(row.ProductionUnitId ?? link!.ProductionUnitId, row.Kind,
                row.OccurredAt, row.Description, link?.CycleId, row.EndedAt, row.Phenomenon),
                row.AuthorId.ToString(), row.OccurredAt);
        }
    }

    private async Task SaveActivityAsync(Guid org, Guid actor, FieldActivity activity, TransactionData store, CancellationToken token)
    {
        var id = activity.Id;
        var body = activity.Data;
        if (body.State == "confirmado")
        {
            foreach (var c in activity.Consumptions)
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE public.insumos_labor SET movimiento_inventario_id={c.MovementId}
                    WHERE organizacion_id={org} AND labor_campo_id={id} AND id={c.InputId}
                    """, token);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.labores_campo SET estado='confirmado', fecha_confirmacion={activity.History[^1].At},
                    confirmado_por_usuario_id={actor} WHERE organizacion_id={org} AND id={id}
                """, token);
            return;
        }
        var row = activity.Version == 1 ? new AgriculturalActivityRow { Id = id, OrganizationId = org, ActorId = actor }
            : await database.Set<AgriculturalActivityRow>().SingleAsync(r => r.OrganizationId == org && r.Id == id, token);
        row.CycleUnitId = body.CycleId == null ? null : await database.Set<AgriculturalCycleUnitRow>()
            .Where(u => u.OrganizationId == org && u.CycleId == body.CycleId && u.ProductionUnitId == body.UnitId)
            .Select(u => u.Id).SingleAsync(token);
        row.ProductionUnitId = row.CycleUnitId == null ? body.UnitId : null;
        row.Kind = body.Type;
        row.State = body.State;
        row.ResponsibleUserId = Guid.Parse(body.ResponsibleUserId);
        row.PlannedStart = body.PlannedStart?.ToUniversalTime();
        row.PlannedEnd = body.PlannedEnd?.ToUniversalTime();
        row.ActualStart = body.ActualStart?.ToUniversalTime();
        row.ActualEnd = body.ActualEnd?.ToUniversalTime();
        row.Notes = body.Notes;
        row.Latitude = body.Gps?.Latitude;
        row.Longitude = body.Gps?.Longitude;
        if (activity.Version == 1) database.Add(row);
        else
        {
            database.Entry(row).Property(r => r.State).IsModified = true;
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                DELETE FROM public.insumos_labor WHERE organizacion_id={org} AND labor_campo_id={id};
                DELETE FROM public.mano_obra_labor WHERE organizacion_id={org} AND labor_campo_id={id}
                """, token);
        }
        await database.SaveChangesAsync(token);
        foreach (var (index, input) in (body.Inputs ?? []).Index())
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.insumos_labor (id,organizacion_id,labor_campo_id,numero_linea,articulo_catalogo_id,
                    saldo_inventario_id,cantidad,unidad_medida_id)
                VALUES ({input.Id},{org},{id},{index},{store.Balances[input.ItemId].ItemId},{input.ItemId},
                    {input.Quantity.Value},{input.Quantity.UnitId})
                """, token);
        foreach (var (index, worker) in (body.Workers ?? []).Index())
        {
            Guid? user = worker.UserId is null ? null : Guid.Parse(worker.UserId);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.mano_obra_labor (organizacion_id,labor_campo_id,numero_linea,usuario_trabajador_id,
                    nombre_participante,cantidad_trabajadores,horas_persona,monto_jornal_diario,monto_costo_mano_obra,codigo_moneda)
                VALUES ({org},{id},{index},{user},{worker.Name},{worker.Count},{worker.PersonHours},
                    {worker.DailyRate},{worker.TotalCost},{worker.Currency})
                """, token);
        }
    }

    private sealed class ActivityLocation
    {
        internal required AgriculturalActivityRow Activity { get; init; }
        internal Guid UnitId { get; init; }
        internal Guid? CycleId { get; init; }
    }
    private sealed record ActivityHistoryRow(Guid ActivityId, int Version, Guid ActorId, string State,
        DateTimeOffset At, DateTimeOffset? BusinessDate, string WorkType);
}

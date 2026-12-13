using System.Data;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal async Task<IResult> ExecuteDomainAsync(HttpContext http, string organization,
        Func<AgriculturalOperations, IResult> action, Guid? confirmationKey)
    {
        if (HttpMethods.IsGet(http.Request.Method))
        {
            await using var read = await database.Database.BeginTransactionAsync(
                IsolationLevel.RepeatableRead, http.RequestAborted);
            var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
            return error ?? await ExecuteAsync(scope!, farms!, http.RequestAborted);
        }

        try
        {
            return await CreateAsync(http, organization, false, ExecuteAsync);
        }
        catch (Exception ex) when (ex.GetBaseException() is PostgresException
            { SqlState: "23505" or "23503" or "40001" or "40P01" } || ex is DbUpdateConcurrencyException)
        {
            http.Response.Headers.Remove("ETag");
            return TypedResults.Problem(statusCode: 409, detail: "Conflicto al guardar. Consulta el registro actual.");
        }
        catch (Exception ex) when (ex.GetBaseException() is PostgresException
            { SqlState: "23514" or "22001" or "22003" })
        {
            http.Response.Headers.Remove("ETag");
            return Invalid("data", "Verifica los valores y los límites de los campos.");
        }

        async Task<IResult> ExecuteAsync(OrganizationScope scope, IQueryable<AgriculturalFarmRow> farms, CancellationToken token)
        {
            var actor = PostgresOrganizationAccess.Actor(http.User);
            var org = scope.Id;
            var path = http.Request.Path;
            bool Section(string segment) => path.StartsWithSegments($"/api/v1/organizations/{organization}/{segment}");
            var reports = Section("reports") || Section("dashboard");
            var costs = Section("costs") || Section("cycles") || reports;
            var activities = Section("activities") || Section("costs") || reports;
            var sales = Section("sales") || reports && scope.Role == "admin";
            var harvests = Section("harvests") || Section("cycles") || reports;
            if (scope.Role != "admin" && (sales || Section("inventory") && !HttpMethods.IsGet(http.Request.Method)))
                return TypedResults.Problem(statusCode: 403);
            var write = !HttpMethods.IsGet(http.Request.Method);
            var endpoint = http.GetEndpoint()!.Metadata.GetMetadata<IEndpointNameMetadata>()!.EndpointName;
            if (write)
            {
                // Same lock order as catalog writes, after the membership lock in CreateAsync.
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    SELECT id FROM public.organizaciones WHERE id = {org} FOR NO KEY UPDATE;
                    SELECT set_config('app.usuario_id', {actor.ToString()}, true)
                    """, token);
                await LockDocumentAsync(http, org, token);
            }

            var data = new AgriculturalData(await Measurements(org).ToArrayAsync(token));
            foreach (var row in await farms.ToArrayAsync(token)) data.Farms.Add(row.Id, ToResource(row));
            var units = VisibleFieldUnits(org, farms);
            foreach (var row in await units.ToArrayAsync(token)) data.Units.Add(row.Id, (row.FarmId, ToResource(row)));
            var active = new HashSet<string>();
            var admin = scope.Role == "admin";
            var permissions = new AgriculturalAccess(actor.ToString(), admin,
                data.Farms.Keys.Select(id => new FarmGrant(id)).ToArray(), active.Contains, _ => false);
            var operations = new AgriculturalOperations(data, permissions, http.RequestServices.GetRequiredService<TimeProvider>());
            if (endpoint == "listOrganizationProductionUnits") return action(operations);

            foreach (var member in await MembersAsync(org, token))
            {
                data.Names[member.Id.ToString()] = member.Name;
                if (member.Active) active.Add(member.Id.ToString());
            }
            var store = data.Transactions;
            var farmIds = data.Farms.Keys.ToArray();
            foreach (var item in await InventoryItems(org).ToArrayAsync(token)) store.Items.Add(item.Id, item.Resource());
            foreach (var location in await StockLocations(org, farmIds).ToArrayAsync(token))
                store.Locations.Add(location.Id, location.Resource());
            foreach (var balance in await StockBalances(org, farmIds).ToArrayAsync(token))
                store.Balances.Add(balance.Id, balance);

            var links = VisibleFieldCycleUnits(org, units);
            var cycles = await database.AgriculturalCycles.AsNoTracking().Where(c => c.OrganizationId == org &&
                links.Any(l => l.CycleId == c.Id)).ToArrayAsync(token);
            var events = (await database.AgriculturalCycleEvents.AsNoTracking()
                .Where(e => e.OrganizationId == org && links.Any(l => l.CycleId == e.CycleId))
                .OrderBy(e => e.Version).ToArrayAsync(token)).ToLookup(e => e.CycleId);
            foreach (var row in await LoadCycleResponsesAsync(cycles, scope, actor, token))
            {
                var cycle = new ProductionCycle(row.Id, row.Data, actor.ToString(), events[row.Id].First().CreatedAt);
                cycle.Events.Clear();
                foreach (var e in events[row.Id])
                    cycle.Events.Add(new(e.Version, e.PreviousState, e.State, e.ActorId.ToString(), e.Reason,
                        e.CreatedAt, data.Name(e.ActorId.ToString())));
                data.Cycles.Add(row.Id, cycle);
            }
            foreach (var crop in await database.Set<AgriculturalCropRow>().AsNoTracking()
                .Where(c => c.OrganizationId == org).ToArrayAsync(token))
                data.Crops.Add(crop.Id, ToResource(crop));

            if (reports || Section("inventory") || activities || sales || harvests || endpoint == "listActivityInputs")
                await LoadMovementsAsync(org, data, token);
            if (activities)
                await ReadWorkAsync(org, units, links, data, reports, token);
            if (sales || harvests || costs)
                await LoadTradesAsync(org, data, sales, harvests, costs, token);

            if (!write) return action(operations);
            var key = confirmationKey?.ToString("D") ?? http.Request.Headers["Idempotency-Key"].ToString();
            if (key.Length is >= 8 and <= 255 && !key.Contains('\0'))
                await LoadReceiptsAsync(http, org, key, store, token);
            var prior = new Changes(data);
            var result = action(operations);
            if (result is not IStatusCodeHttpResult { StatusCode: >= 200 and < 300 }) return result;
            var receipt = store.Receipts.SingleOrDefault(pair => ReferenceEquals(pair.Value.Result, result));
            if (receipt.Value != null && prior.Receipts.Contains(receipt.Key)) return result;

            await SaveChangesAsync(org, actor, data, prior, (result as IValueHttpResult)?.Value, token);
            if (receipt.Value != null) await SaveReceiptAsync(org, actor, receipt.Key, receipt.Value, token);
            return result;
        }
    }

    private sealed class Changes(AgriculturalData data)
    {
        internal readonly HashSet<(string, string)> Receipts = [.. data.Transactions.Receipts.Keys];
        internal readonly HashSet<Guid> Balances = [.. data.Transactions.Balances.Keys];
        internal readonly HashSet<Guid> Movements = [.. data.Transactions.Movements.Keys];
        internal readonly Dictionary<Guid, Trade<CostEntry>> Costs = new(data.Transactions.Costs);
        internal readonly Dictionary<Guid, FieldActivity> Activities = new(data.Activities);
    }

    private sealed record MemberName(Guid Id, string Name, bool Active);
    private Task<MemberName[]> MembersAsync(Guid org, CancellationToken token) =>
        database.Database.SqlQuery<MemberName>($"""
            SELECT u.id AS "Id", u.nombre_visible AS "Name", (m.estado='activo' AND u.estado='activo') AS "Active"
            FROM public.membresias_organizacion m JOIN public.usuarios u ON u.id=m.usuario_id
            WHERE m.organizacion_id={org}
            """).ToArrayAsync(token);

    private async Task LockDocumentAsync(HttpContext http, Guid org, CancellationToken token)
    {
        if (!Guid.TryParse((http.Request.RouteValues["id"] ?? http.Request.RouteValues["recordId"])?.ToString(), out var id)) return;
        var endpoint = http.GetEndpoint()!.Metadata.GetMetadata<IEndpointNameMetadata>()!.EndpointName;
        FormattableString? sql = endpoint switch
        {
            "confirmHarvest" or "voidHarvest" or "updateHarvest" =>
                $"SELECT id FROM public.cosechas WHERE organizacion_id={org} AND id={id} FOR UPDATE",
            "confirmSale" or "cancelSale" or "updateSale" =>
                $"SELECT id FROM public.ventas WHERE organizacion_id={org} AND id={id} FOR UPDATE",
            "confirmActivity" or "updateActivity" =>
                $"SELECT id FROM public.labores_campo WHERE organizacion_id={org} AND id={id} FOR UPDATE",
            "reverseCost" or "assignCost" =>
                $"SELECT id FROM public.costos_operativos WHERE organizacion_id={org} AND id={id} FOR UPDATE",
            _ => null
        };
        if (sql != null) await database.Database.ExecuteSqlInterpolatedAsync(sql, token);
    }
}

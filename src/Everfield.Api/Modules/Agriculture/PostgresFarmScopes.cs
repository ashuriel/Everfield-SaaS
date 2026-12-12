using System.Text.Json;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Infrastructure.Persistence.Entities;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed class PostgresFarmScopes(EverfieldDbContext database, PostgresOrganizationAccess access)
{
    internal async Task<IResult> ExecuteAsync(HttpContext http, string organization, string membership, FarmScopes? update)
    {
        if (!Guid.TryParse(organization, out var organizationId) || !Guid.TryParse(membership, out var membershipId))
            return TypedResults.Problem(statusCode: 404);

        var actor = PostgresOrganizationAccess.Actor(http.User);
        var token = http.RequestAborted;
        await using var transaction = await database.Database.BeginTransactionAsync(token);
        // Use a stable order for the two memberships before reading or replacing grants.
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT id FROM public.membresias_organizacion
             WHERE organizacion_id = {organizationId} AND (usuario_id = {actor} OR id = {membershipId})
             ORDER BY id FOR UPDATE
            """, token);
        var scope = await access.ResolveAsync(actor, organizationId, token);
        if (scope is null)
            return TypedResults.Problem(statusCode: 404);
        if (scope.Role != "admin")
            return TypedResults.Problem(statusCode: 403);
        if (!await database.Memberships.AnyAsync(row => row.OrganizacionId == organizationId &&
            row.Id == membershipId && row.Estado == MembershipState.Active && row.Rol.Codigo == "farm_manager", token))
            return TypedResults.Problem(statusCode: 404);

        var headers = database.Set<AgriculturalFarmScopeRow>();
        var header = await headers.SingleOrDefaultAsync(row => row.OrganizationId == organizationId &&
            row.MembershipId == membershipId, token);
        var grants = database.Set<AgriculturalFarmGrantRow>()
            .Where(row => row.OrganizationId == organizationId && row.MembershipId == membershipId);
        var before = await grants.OrderBy(row => row.FarmId)
            .Select(row => new FarmGrant(row.FarmId, row.CanReopen)).ToArrayAsync(token);
        var version = header?.Version ?? 0;
        if (update is null)
            return TypedResults.Ok(new FarmScopes(version, before));
        if (update.Version != version)
            return TypedResults.Problem(statusCode: 409);
        if (update.Farms is null || update.Farms.Any(grant => grant is null) ||
            update.Farms.DistinctBy(grant => grant.FarmId).Count() != update.Farms.Length)
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["farms"] = ["Indica una lista de fincas sin duplicados."]
            });

        var ids = update.Farms.Select(grant => grant.FarmId).ToArray();
        if (await database.Set<AgriculturalFarmRow>()
            .CountAsync(row => row.OrganizationId == organizationId && ids.Contains(row.Id), token) != ids.Length)
            return TypedResults.Problem(statusCode: 404);

        if (header is null)
        {
            header = new AgriculturalFarmScopeRow { OrganizationId = organizationId, MembershipId = membershipId };
            headers.Add(header);
        }
        header.Version = version + 1;
        await database.SaveChangesAsync(token);
        await grants.ExecuteDeleteAsync(token);
        database.AddRange(update.Farms.Select(grant => new AgriculturalFarmGrantRow
        {
            OrganizationId = organizationId, MembershipId = membershipId,
            FarmId = grant.FarmId, CanReopen = grant.CanReopen
        }));
        await database.SaveChangesAsync(token);
        var oldJson = JsonSerializer.Serialize(before, JsonSerializerOptions.Web);
        var newJson = JsonSerializer.Serialize(update.Farms, JsonSerializerOptions.Web);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.auditoria_alcances_finca
                (organizacion_id, membresia_id, usuario_actor_id, version_nueva, permisos_anteriores, permisos_nuevos)
            VALUES ({organizationId}, {membershipId}, {actor}, {header.Version}, CAST({oldJson} AS jsonb), CAST({newJson} AS jsonb))
            """, token);
        await transaction.CommitAsync(token);
        return TypedResults.Ok(update with { Version = header.Version });
    }
}

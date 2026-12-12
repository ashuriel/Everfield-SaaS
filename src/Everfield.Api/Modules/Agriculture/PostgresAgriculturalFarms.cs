using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed class PostgresAgriculturalFarms(EverfieldDbContext database, PostgresOrganizationAccess access)
{
    internal async Task<IResult> ReadAsync(HttpContext http, string organization, Guid? farmId)
    {
        if (!Guid.TryParse(organization, out var organizationId))
            return TypedResults.Problem(statusCode: 404);
        var cancellationToken = http.RequestAborted;
        var actor = PostgresOrganizationAccess.Actor(http.User);
        var scope = await access.ResolveAsync(actor, organizationId, cancellationToken);
        if (scope is null)
            return TypedResults.Problem(statusCode: 404);
        if (scope.Role is not ("admin" or "farm_manager"))
            return TypedResults.Problem(statusCode: 403);

        var membership = access.ActiveMemberships(actor).Where(row => row.OrganizacionId == organizationId);
        var farms = database.Set<AgriculturalFarmRow>().AsNoTracking()
            .Where(row => row.OrganizationId == organizationId);
        if (scope.Role == "admin")
        {
            farms = farms.Where(_ => membership.Any(member => member.Rol.Codigo == "admin"));
        }
        else
        {
            var grants = database.Set<AgriculturalFarmGrantRow>();
            farms = farms.Where(row => membership.Any(member => member.Rol.Codigo == "farm_manager" &&
                grants.Any(grant => grant.OrganizationId == organizationId && grant.MembershipId == member.Id &&
                    grant.FarmId == row.Id)));
        }

        if (farmId is Guid id)
        {
            var farm = await farms.SingleOrDefaultAsync(row => row.Id == id, cancellationToken);
            return farm is null ? TypedResults.Problem(statusCode: 404) : TypedResults.Ok(ToResource(farm));
        }

        var rows = await farms.OrderBy(row => row.Name).ThenBy(row => row.Id).ToArrayAsync(cancellationToken);
        return TypedResults.Ok(rows.Select(ToResource).ToArray());
    }

    private static Resource<Farm> ToResource(AgriculturalFarmRow row) => new(row.Id, row.Version,
        new Farm(row.Name, row.Locality, row.ResponsibleUserId.ToString(),
            row.Area is decimal area && row.AreaUnitId is Guid unit ? new Quantity(area, unit) : null,
            row.Latitude is decimal latitude && row.Longitude is decimal longitude
                ? new Coordinates(latitude, longitude) : null,
            row.Active));
}

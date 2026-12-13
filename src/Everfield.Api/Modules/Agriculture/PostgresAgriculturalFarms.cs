using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms(EverfieldDbContext database, PostgresOrganizationAccess access)
{
    internal async Task<IResult> ReadAsync(HttpContext http, string organization, Guid? farmId)
    {
        var (_, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null)
            return error;

        if (farmId is Guid id)
        {
            var farm = await farms!.SingleOrDefaultAsync(row => row.Id == id, http.RequestAborted);
            return farm is null ? TypedResults.Problem(statusCode: 404) : TypedResults.Ok(ToResource(farm));
        }

        var rows = await farms!.OrderBy(row => row.Name).ThenBy(row => row.Id).ToArrayAsync(http.RequestAborted);
        return TypedResults.Ok(rows.Select(ToResource).ToArray());
    }

    internal async Task<IResult> SetupAsync(HttpContext http, string organization)
    {
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null)
            return error;

        var organizationId = scope!.Id;
        var activeFarms = farms!.Where(farm => farm.Active);
        var units = database.Set<AgriculturalProductionUnitRow>();
        var crops = database.Set<AgriculturalCropRow>();
        var status = await access.ActiveMemberships(PostgresOrganizationAccess.Actor(http.User))
            .Where(member => member.OrganizacionId == organizationId && member.Rol.Codigo == scope.Role)
            .Select(_ => new
            {
                HasFarm = activeFarms.Any(),
                HasUnit = units.Any(unit => unit.OrganizationId == organizationId && unit.Active &&
                    activeFarms.Any(farm => farm.Id == unit.FarmId)),
                HasCrop = crops.Any(crop => crop.OrganizationId == organizationId && crop.Active)
            }).SingleOrDefaultAsync(http.RequestAborted);
        return status is null ? TypedResults.Problem(statusCode: 404)
            : TypedResults.Ok(SetupProgress.From(status.HasFarm, status.HasUnit, status.HasCrop));
    }

    private async Task<(OrganizationScope? Scope, IQueryable<AgriculturalFarmRow>? Farms, IResult? Error)>
        ResolveFarmsAsync(HttpContext http, string organization)
    {
        if (!Guid.TryParse(organization, out var organizationId))
            return (null, null, TypedResults.Problem(statusCode: 404));
        var cancellationToken = http.RequestAborted;
        var actor = PostgresOrganizationAccess.Actor(http.User);
        var scope = await access.ResolveAsync(actor, organizationId, cancellationToken);
        if (scope is null)
            return (null, null, TypedResults.Problem(statusCode: 404));
        if (scope.Role is not ("admin" or "farm_manager"))
            return (null, null, TypedResults.Problem(statusCode: 403));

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

        return (scope, farms, null);
    }

    private static Resource<Farm> ToResource(AgriculturalFarmRow row) => new(row.Id, row.Version,
        new Farm(row.Name, row.Locality, row.ResponsibleUserId.ToString(),
            row.Area is decimal area && row.AreaUnitId is Guid unit ? new Quantity(area, unit) : null,
            row.Latitude is decimal latitude && row.Longitude is decimal longitude
                ? new Coordinates(latitude, longitude) : null,
            row.Active));

    private IQueryable<Measurement> Measurements(Guid organizationId) =>
        database.Database.SqlQuery<Measurement>($"""
            SELECT id AS "Id", codigo AS "Code", nombre AS "Name", dimension AS "Dimension",
                   numerador_factor AS "Numerator", denominador_factor AS "Denominator"
              FROM public.unidades_medida WHERE organizacion_id = {organizationId} AND esta_activo
            """);
}

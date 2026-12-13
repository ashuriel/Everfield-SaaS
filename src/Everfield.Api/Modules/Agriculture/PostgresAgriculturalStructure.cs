using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal async Task<IResult> ListMeasurementsAsync(HttpContext http, string organization)
    {
        var (scope, _, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        return TypedResults.Ok(await Measurements(scope!.Id).OrderBy(row => row.Code).ToArrayAsync(http.RequestAborted));
    }

    internal async Task<IResult> ReadUnitsAsync(HttpContext http, string organization, Guid farmId, Guid? unitId)
    {
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        var token = http.RequestAborted;
        if (!await farms!.AnyAsync(row => row.Id == farmId, token)) return TypedResults.Problem(statusCode: 404);
        var query = database.Set<AgriculturalProductionUnitRow>().AsNoTracking().Where(row =>
            row.OrganizationId == scope!.Id && row.FarmId == farmId && farms!.Any(farm => farm.Id == row.FarmId));
        if (unitId is Guid id)
        {
            var row = await query.SingleOrDefaultAsync(unit => unit.Id == id, token);
            return row is null ? TypedResults.Problem(statusCode: 404) : TypedResults.Ok(ToResource(row));
        }
        return TypedResults.Ok((await query.OrderBy(row => row.Code).ToArrayAsync(token)).Select(ToResource).ToArray());
    }

    internal async Task<IResult> ReadCropsAsync(HttpContext http, string organization, Guid? cropId, string? search)
    {
        var (scope, _, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        var token = http.RequestAborted;
        var query = database.Set<AgriculturalCropRow>().AsNoTracking().Where(row => row.OrganizationId == scope!.Id);
        if (cropId is Guid id)
        {
            var row = await query.SingleOrDefaultAsync(crop => crop.Id == id, token);
            return row is null ? TypedResults.Problem(statusCode: 404) : TypedResults.Ok(ToResource(row));
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var needle = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            query = query.Where(row => EF.Functions.ILike(row.Name, "%" + needle + "%", "\\"));
        }
        return TypedResults.Ok((await query.OrderBy(row => row.Code).ToArrayAsync(token)).Select(ToResource).ToArray());
    }

    internal Task<IResult> CreateFarmAsync(HttpContext http, string organization, Farm body) =>
        CreateAsync(http, organization, adminOnly: true, async (scope, _, token) =>
        {
            if (Blank(body.Name)) return Invalid("name", "Indica el nombre de la finca.");
            if (Blank(body.Locality)) return Invalid("locality", "Indica la localidad.");
            if (!Guid.TryParse(body.ResponsibleUserId, out var responsible) ||
                !await access.ActiveMemberships(responsible).AnyAsync(member => member.OrganizacionId == scope.Id, token))
                return Invalid("responsibleUserId", "Selecciona un miembro activo de la organización.");
            if (await ValidateLocationAsync(scope.Id, body.Area, body.Gps, token) is { } error) return error;
            var row = new AgriculturalFarmRow
            {
                OrganizationId = scope.Id, Name = body.Name.Trim(), Locality = body.Locality.Trim(),
                ResponsibleUserId = responsible, Area = body.Area?.Value, AreaUnitId = body.Area?.UnitId,
                Latitude = body.Gps?.Latitude, Longitude = body.Gps?.Longitude, Active = body.Active
            };
            database.Add(row);
            await database.SaveChangesAsync(token);
            return Created(http, ToResource(row));
        });

    internal Task<IResult> CreateUnitAsync(HttpContext http, string organization, Guid farmId, ProductionUnit body) =>
        CreateAsync(http, organization, adminOnly: false, async (scope, farms, token) =>
        {
            var farm = await farms.SingleOrDefaultAsync(row => row.Id == farmId, token);
            if (farm is null) return TypedResults.Problem(statusCode: 404);
            if (!farm.Active) return TypedResults.Problem(statusCode: 409, detail: "La finca está inactiva.");
            if (Blank(body.Name)) return Invalid("name", "Indica el nombre de la unidad.");
            if (!ValidCode(body.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
            if (body.UnitClass is not ("fisica" or "logica")) return Invalid("unitClass", "Usa fisica o logica.");
            if (Blank(body.Type)) return Invalid("type", "Indica el tipo de unidad.");
            if (await ValidateLocationAsync(scope.Id, body.Area, body.Gps, token) is { } error) return error;
            if (body.ParentId is Guid parentId && !await database.Set<AgriculturalProductionUnitRow>().AnyAsync(row =>
                row.OrganizationId == scope.Id && row.FarmId == farmId && row.Id == parentId, token))
                return TypedResults.Problem(statusCode: 404);

            var row = new AgriculturalProductionUnitRow
            {
                OrganizationId = scope.Id, FarmId = farmId, ParentId = body.ParentId, Code = body.Code,
                Name = body.Name.Trim(), UnitClass = body.UnitClass, UnitType = body.Type.Trim(),
                Area = body.Area?.Value, AreaUnitId = body.Area?.UnitId, Latitude = body.Gps?.Latitude,
                Longitude = body.Gps?.Longitude, Active = body.Active
            };
            database.Add(row);
            await database.SaveChangesAsync(token);
            return Created(http, ToResource(row));
        });

    internal Task<IResult> CreateCropAsync(HttpContext http, string organization, Crop body) =>
        CreateAsync(http, organization, adminOnly: true, async (scope, _, token) =>
        {
            if (Blank(body.Name)) return Invalid("name", "Indica el nombre del cultivo.");
            if (!ValidCode(body.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
            var measure = await Measurements(scope.Id).SingleOrDefaultAsync(row => row.Id == body.ProductionUnitId, token);
            if (measure is null) return TypedResults.Problem(statusCode: 404);
            if (measure.Dimension == "area") return Invalid("productionUnitId", "Usa una unidad de producción.");
            if (body.ScientificName?.Contains('\0') == true)
                return Invalid("scientificName", "Indica un nombre científico válido.");

            var row = new AgriculturalCropRow
            {
                OrganizationId = scope.Id, Code = body.Code, Name = body.Name.Trim(), ScientificName = body.ScientificName,
                ProductionUnitId = body.ProductionUnitId, Active = body.Active
            };
            database.Add(row);
            await database.SaveChangesAsync(token);
            return Created(http, ToResource(row));
        });

    private async Task<IResult> CreateAsync(HttpContext http, string organization, bool adminOnly,
        Func<OrganizationScope, IQueryable<AgriculturalFarmRow>, CancellationToken, Task<IResult>> create)
    {
        if (!Guid.TryParse(organization, out var organizationId)) return TypedResults.Problem(statusCode: 404);
        var token = http.RequestAborted;
        var actor = PostgresOrganizationAccess.Actor(http.User);
        await using var transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT id FROM public.membresias_organizacion
            WHERE organizacion_id = {organizationId} AND usuario_id = {actor} FOR UPDATE
            """, token);
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        if (adminOnly && scope!.Role != "admin") return TypedResults.Problem(statusCode: 403);
        try
        {
            // Bound cleanup work per write and keep the key, request hash and resource reference.
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.claves_idempotencia SET cuerpo_respuesta=NULL WHERE organizacion_id={organizationId}
                AND id IN (SELECT id FROM public.claves_idempotencia WHERE organizacion_id={organizationId}
                    AND fecha_expiracion <= now() AND cuerpo_respuesta IS NOT NULL
                    ORDER BY fecha_expiracion,id LIMIT 50 FOR UPDATE SKIP LOCKED)
                """, token);
            var result = await create(scope!, farms!, token);
            if (result is IStatusCodeHttpResult { StatusCode: >= 200 and < 300 })
                await transaction.CommitAsync(token);
            return result;
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return TypedResults.Problem(statusCode: 409, detail: "Ya existe un registro con ese código.");
        }
    }

    private async Task<IResult?> ValidateLocationAsync(Guid organizationId, Quantity? area, Coordinates? gps,
        CancellationToken token)
    {
        if (area is not null && (area.Value <= 0 || !FitsNumeric(area.Value) ||
            !await Measurements(organizationId).AnyAsync(row => row.Id == area.UnitId && row.Dimension == "area", token)))
            return Invalid("area", "Indica una superficie positiva con su unidad de área.");
        if (gps is not null && (gps.Latitude is < -90 or > 90 || gps.Longitude is < -180 or > 180 ||
            !FitsNumeric(gps.Latitude) || !FitsNumeric(gps.Longitude)))
            return Invalid("gps", "Indica coordenadas válidas con hasta cuatro decimales.");
        return null;
    }

    private static bool Blank(string? value) => string.IsNullOrWhiteSpace(value) || value.Contains('\0');
    private static bool ValidCode(string? value) => !Blank(value) &&
        value!.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '_');
    private static bool FitsNumeric(decimal value) =>
        value is > -100000000000000m and < 100000000000000m && decimal.Round(value, 4) == value;
    private static IResult Invalid(string field, string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
    private static IResult Created<T>(HttpContext http, Resource<T> row) =>
        TypedResults.Created($"{http.Request.Path.Value!.TrimEnd('/')}/{row.Id}", row);

    private static Resource<ProductionUnit> ToResource(AgriculturalProductionUnitRow row) => new(row.Id, row.Version,
        new ProductionUnit(row.Code, row.Name, row.UnitClass, row.UnitType, row.ParentId,
            row.Area is decimal area && row.AreaUnitId is Guid unit ? new Quantity(area, unit) : null,
            row.Latitude is decimal latitude && row.Longitude is decimal longitude
                ? new Coordinates(latitude, longitude) : null, row.Active));

    private static Resource<Crop> ToResource(AgriculturalCropRow row) => new(row.Id, row.Version,
        new Crop(row.Code, row.Name, row.ProductionUnitId, row.ScientificName, row.Active));
}

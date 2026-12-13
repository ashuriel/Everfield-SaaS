namespace Everfield.Api.Modules.Agriculture;

// All lookups below are local to one authorized organization.
internal sealed class AgriculturalData(Measurement[] measurements)
{
    internal Dictionary<string, string> Names { get; } = [];
    internal string? Name(string userId) => Names.GetValueOrDefault(userId);
    internal Measurement[] Measurements { get; } = measurements;
    internal Dictionary<Guid, Resource<Farm>> Farms { get; } = [];
    internal Dictionary<Guid, (Guid FarmId, Resource<ProductionUnit> Unit)> Units { get; } = [];
    internal Dictionary<Guid, Resource<Crop>> Crops { get; } = [];
    internal Dictionary<Guid, (Guid CropId, Resource<Variety> Variety)> Varieties { get; } = [];
    internal Dictionary<Guid, ProductionCycle> Cycles { get; } = [];
    internal Dictionary<Guid, FieldActivity> Activities { get; } = [];
    internal Dictionary<Guid, FieldIncident> Incidents { get; } = [];
    internal Dictionary<Guid, StoredEvidence> Evidence { get; } = [];
    internal Dictionary<Guid, ConfirmationReceipt> Confirmations { get; } = [];
    internal TransactionData Transactions { get; } = new();
    internal List<(Guid ItemId, decimal Amount)> InitialStock { get; } = [];
    internal Dictionary<string, FarmScopes> Grants { get; } = [];
    internal List<ScopeChange> ScopeChanges { get; } = [];
}

internal sealed record ScopeChange(string ActorId, string MembershipId, FarmScopes Before, FarmScopes After,
    DateTimeOffset At);

internal sealed record AgriculturalAccess(string ActorId, bool Admin, FarmGrant[] Grants,
    Func<string, bool> ActiveMember, Func<string, bool> ActiveManager)
{
    internal bool CanAccess(Guid farmId) => Admin || Grants.Any(g => g.FarmId == farmId);
    internal bool CanReopen(Guid farmId) => Admin || Grants.Any(g => g.FarmId == farmId && g.CanReopen);
}

internal sealed partial class AgriculturalOperations(AgriculturalData data, AgriculturalAccess access, TimeProvider clock)
{
    private static IResult Missing() => TypedResults.Problem(statusCode: 404);
    private static IResult Forbidden() => TypedResults.Problem(statusCode: 403);
    private static IResult Conflict(string detail = "El registro cambió. Consulta la versión actual.") =>
        TypedResults.Problem(statusCode: 409, detail: detail);
    private static IResult Invalid(string field, string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
    private static IResult CodeConflict() => Conflict("Ya existe un registro con ese código.");
    private static bool Blank(string? value) => string.IsNullOrWhiteSpace(value) || value.Contains('\0');
    private static bool ValidCode(string? value) => !Blank(value) &&
        value!.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '_');
    private static bool FitsNumeric(decimal value) =>
        value is > -100000000000000m and < 100000000000000m && decimal.Round(value, 4) == value;
    private Measurement? Measure(Guid id) => data.Measurements.FirstOrDefault(m => m.Id == id);
    private bool ValidArea(Quantity area) => area.Value > 0 && FitsNumeric(area.Value) &&
        Measure(area.UnitId)?.Dimension == "area";

    private IResult? Location(Quantity? area, Coordinates? gps)
    {
        if (area is not null && !ValidArea(area))
            return Invalid("area", "Indica una superficie positiva con su unidad de área.");
        if (gps is not null && (gps.Latitude is < -90 or > 90 || gps.Longitude is < -180 or > 180 ||
            !FitsNumeric(gps.Latitude) || !FitsNumeric(gps.Longitude)))
            return Invalid("gps", "Indica coordenadas válidas con hasta cuatro decimales.");
        return null;
    }

    private static IResult Saved<T>(string path, Resource<T> row) =>
        row.Version == 1 ? TypedResults.Created($"{path}/{row.Id}", row) : TypedResults.Ok(row);

    internal IResult Setup() => TypedResults.Ok(GetSetupProgress());

    private SetupProgress GetSetupProgress()
    {
        var farms = data.Farms.Values.Where(f => f.Data.Active && access.CanAccess(f.Id)).Select(f => f.Id).ToHashSet();
        return SetupProgress.From(farms.Count > 0,
            data.Units.Values.Any(u => farms.Contains(u.FarmId) && u.Unit.Data.Active),
            data.Crops.Values.Any(c => c.Data.Active));
    }

    internal IResult Measurements() => TypedResults.Ok(data.Measurements);
    internal IResult Farms() => TypedResults.Ok(data.Farms.Values.Where(f => access.CanAccess(f.Id)).ToArray());
    internal IResult GetFarm(Guid id) => access.CanAccess(id) && data.Farms.TryGetValue(id, out var farm)
        ? TypedResults.Ok(farm) : Missing();

    internal IResult SaveFarm(string path, Farm? farm, Guid? id = null, int? version = null)
    {
        if (id.HasValue && (!access.CanAccess(id.Value) || !data.Farms.ContainsKey(id.Value))) return Missing();
        if (!access.Admin) return Forbidden();
        if (id.HasValue && data.Farms[id.Value].Version != version) return Conflict();
        if (farm is null || Blank(farm.Name)) return Invalid("name", "Indica el nombre de la finca.");
        if (Blank(farm.Locality)) return Invalid("locality", "Indica la localidad.");
        if (Blank(farm.ResponsibleUserId) || !access.ActiveMember(farm.ResponsibleUserId))
            return Invalid("responsibleUserId", "Selecciona un miembro activo de la organización.");
        if (Location(farm.Area, farm.Gps) is { } error) return error;
        var row = new Resource<Farm>(id ?? Guid.CreateVersion7(), (version ?? 0) + 1,
            farm with { Name = farm.Name.Trim(), Locality = farm.Locality.Trim() });
        data.Farms[row.Id] = row;
        if (id is null) SeedStock(row.Id);
        return Saved(path, row);
    }

    private bool VisibleFarm(Guid farmId) => access.CanAccess(farmId) && data.Farms.ContainsKey(farmId);

    internal IResult OrganizationUnits(Guid? farmId, bool? active)
    {
        if (farmId is Guid farm && !VisibleFarm(farm)) return Missing();
        return TypedResults.Ok(data.Units.Values.Where(u => VisibleFarm(u.FarmId) &&
            (farmId == null || u.FarmId == farmId) && (active == null || u.Unit.Data.Active == active))
            .Select(u => new ScopedUnit(u.Unit.Id, u.Unit.Version, u.FarmId, u.Unit.Data))
            .OrderBy(u => u.FarmId).ThenBy(u => u.Data.Code).ToArray());
    }

    internal IResult Units(Guid farmId) => VisibleFarm(farmId)
        ? TypedResults.Ok(data.Units.Values.Where(u => u.FarmId == farmId).Select(u => u.Unit).ToArray()) : Missing();

    internal IResult GetUnit(Guid farmId, Guid id) => VisibleFarm(farmId) &&
        data.Units.TryGetValue(id, out var row) && row.FarmId == farmId ? TypedResults.Ok(row.Unit) : Missing();

    internal IResult SaveUnit(string path, Guid farmId, ProductionUnit? unit, Guid? id = null, int? version = null)
    {
        if (!VisibleFarm(farmId)) return Missing();
        if (id.HasValue)
        {
            if (!data.Units.TryGetValue(id.Value, out var current) || current.FarmId != farmId) return Missing();
            if (current.Unit.Version != version) return Conflict();
        }
        if (!data.Farms[farmId].Data.Active) return Conflict("La finca está inactiva.");
        if (unit is null || Blank(unit.Name)) return Invalid("name", "Indica el nombre de la unidad.");
        if (!ValidCode(unit.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
        if (unit.UnitClass is not ("fisica" or "logica")) return Invalid("unitClass", "Usa fisica o logica.");
        if (Blank(unit.Type)) return Invalid("type", "Indica el tipo de unidad.");
        if (Location(unit.Area, unit.Gps) is { } error) return error;
        if (data.Units.Values.Any(u => u.FarmId == farmId && u.Unit.Id != id && u.Unit.Data.Code == unit.Code))
            return CodeConflict();
        var ancestors = new HashSet<Guid>();
        for (var parentId = unit.ParentId; parentId.HasValue;)
        {
            if (parentId == id || !ancestors.Add(parentId.Value))
                return Invalid("parentId", "La jerarquía no puede contener ciclos.");
            if (!data.Units.TryGetValue(parentId.Value, out var parent) || parent.FarmId != farmId)
                return Missing();
            parentId = parent.Unit.Data.ParentId;
        }
        var row = new Resource<ProductionUnit>(id ?? Guid.CreateVersion7(), (version ?? 0) + 1,
            unit with { Name = unit.Name.Trim(), Type = unit.Type.Trim() });
        data.Units[row.Id] = (farmId, row);
        return Saved(path, row);
    }

    internal IResult Crops(string? search) => TypedResults.Ok(data.Crops.Values
        .Where(c => string.IsNullOrWhiteSpace(search) || c.Data.Name.Contains(search.Trim(), StringComparison.OrdinalIgnoreCase))
        .ToArray());

    internal IResult GetCrop(Guid id) => data.Crops.TryGetValue(id, out var row) ? TypedResults.Ok(row) : Missing();

    internal IResult SaveCrop(string path, Crop? crop, Guid? id = null, int? version = null)
    {
        if (!access.Admin) return Forbidden();
        if (id.HasValue && !data.Crops.ContainsKey(id.Value)) return Missing();
        if (id.HasValue && data.Crops[id.Value].Version != version) return Conflict();
        if (crop is null || Blank(crop.Name)) return Invalid("name", "Indica el nombre del cultivo.");
        if (!ValidCode(crop.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
        if (Measure(crop.ProductionUnitId) is not { } measure) return Missing();
        if (measure.Dimension == "area") return Invalid("productionUnitId", "Usa una unidad de producción.");
        if (data.Crops.Values.Any(c => c.Id != id && c.Data.Code == crop.Code)) return CodeConflict();
        if (id.HasValue && data.Crops[id.Value].Data.ProductionUnitId != crop.ProductionUnitId &&
            data.Cycles.Values.Any(c => c.Plan.Units.Any(u => u.Crops.Any(p => p.CropId == id))))
            return Conflict("El cultivo ya tiene una unidad de producción en uso.");
        var row = new Resource<Crop>(id ?? Guid.CreateVersion7(), (version ?? 0) + 1,
            crop with { Name = crop.Name.Trim() });
        data.Crops[row.Id] = row;
        return Saved(path, row);
    }

    internal IResult Varieties(Guid cropId) => data.Crops.ContainsKey(cropId)
        ? TypedResults.Ok(data.Varieties.Values.Where(v => v.CropId == cropId).Select(v => v.Variety).ToArray()) : Missing();

    internal IResult GetVariety(Guid cropId, Guid id) =>
        data.Varieties.TryGetValue(id, out var row) && row.CropId == cropId ? TypedResults.Ok(row.Variety) : Missing();

    internal IResult SaveVariety(string path, Guid cropId, Variety? variety, Guid? id = null, int? version = null)
    {
        if (!access.Admin) return Forbidden();
        if (!data.Crops.TryGetValue(cropId, out var crop)) return Missing();
        if (id.HasValue)
        {
            if (!data.Varieties.TryGetValue(id.Value, out var current) || current.CropId != cropId) return Missing();
            if (current.Variety.Version != version) return Conflict();
        }
        if (!crop.Data.Active) return Conflict("El cultivo está inactivo.");
        if (variety is null || Blank(variety.Name)) return Invalid("name", "Indica el nombre de la variedad.");
        if (!ValidCode(variety.Code)) return Invalid("code", "Usa minúsculas, números y guion bajo.");
        if (data.Varieties.Values.Any(v => v.CropId == cropId && v.Variety.Id != id &&
            v.Variety.Data.Code == variety.Code)) return CodeConflict();
        var row = new Resource<Variety>(id ?? Guid.CreateVersion7(), (version ?? 0) + 1,
            variety with { Name = variety.Name.Trim() });
        data.Varieties[row.Id] = (cropId, row);
        return Saved(path, row);
    }

    internal IResult Scopes(string membershipId, FarmScopes? update = null)
    {
        if (!access.Admin) return Forbidden();
        if (!access.ActiveManager(membershipId)) return Missing();
        var current = data.Grants.GetValueOrDefault(membershipId) ?? new FarmScopes(0, []);
        if (update is null) return TypedResults.Ok(current);
        if (update.Version != current.Version) return Conflict();
        if (update.Farms is null || update.Farms.Any(f => f is null) ||
            update.Farms.DistinctBy(g => g.FarmId).Count() != update.Farms.Length)
            return Invalid("farms", "Indica una lista de fincas sin duplicados.");
        if (update.Farms.Any(g => !VisibleFarm(g.FarmId))) return Missing();
        var next = update with { Version = current.Version + 1 };
        data.ScopeChanges.Add(new(access.ActorId, membershipId, current, next, clock.GetUtcNow()));
        data.Grants[membershipId] = next;
        return TypedResults.Ok(next);
    }
}

using System.Text.Json.Serialization;

namespace Everfield.Api.Modules.Agriculture;

// Resource identity and concurrency belong to the server, never to editable data.
internal sealed record Resource<T>(Guid Id, int Version, T Data);
internal sealed record Replace<T>(int Version, T Data);
internal sealed record Measurement(Guid Id, string Code, string Name, string Dimension,
    decimal? Numerator, decimal? Denominator);
internal sealed record Quantity([property: JsonRequired] decimal Value, Guid UnitId);
internal sealed record Coordinates([property: JsonRequired] decimal Latitude, [property: JsonRequired] decimal Longitude);
internal sealed record Farm(string Name, string Locality, string ResponsibleUserId,
    Quantity? Area = null, Coordinates? Gps = null, bool Active = true);
internal sealed record ProductionUnit(string Code, string Name, string UnitClass, string Type,
    Guid? ParentId = null, Quantity? Area = null, Coordinates? Gps = null, bool Active = true);
internal sealed record Crop(string Code, string Name, Guid ProductionUnitId,
    string? ScientificName = null, bool Active = true);
internal sealed record Variety(string Code, string Name, bool Active = true);
internal sealed record SetupProgress(string Status, string[] MissingSteps, bool CanRegisterActivities)
{
    internal static SetupProgress From(bool hasFarm, bool hasUnit, bool hasCrop)
    {
        List<string> missing = [];
        if (!hasFarm) missing.Add("farm");
        if (!hasUnit) missing.Add("productionUnit");
        if (!hasCrop) missing.Add("crop");
        return new SetupProgress(missing.Count == 0 ? "completado" : "borrador",
            missing.ToArray(), missing.Count == 0);
    }
}
internal sealed record ScopedUnit(Guid Id, int Version, Guid FarmId, ProductionUnit Data);
internal sealed record FarmGrant(Guid FarmId, bool CanReopen = false);
internal sealed record FarmScopes([property: JsonRequired] int Version, FarmGrant[] Farms);
internal sealed record Planting(Guid CropId, Guid? VarietyId = null, DateOnly? EstablishmentDate = null,
    string? Method = null, Quantity? Area = null, decimal? Fraction = null, decimal? PlantsPerM2 = null,
    DateOnly? EstimatedHarvestDate = null, Quantity? EstimatedYield = null);
internal sealed record CycleUnit(Guid UnitId, Planting[] Crops);
internal sealed record CyclePlan(string Code, string Name, CycleUnit[] Units, bool ExpectsHarvest = true,
    DateOnly? PlannedStart = null, DateOnly? PlannedEnd = null, string? Notes = null);
internal sealed record CycleUnitNames(Guid UnitId, string UnitName, Guid FarmId, string FarmName,
    Dictionary<Guid, string> CropNames);
internal sealed record CycleResponse(Guid Id, int Version, CyclePlan Data, string State, string[] AllowedTransitions,
    CycleUnitNames[] UnitNames);
internal sealed record Transition(int Version, string Target, string? Reason = null);
internal sealed record CycleEvent(int Version, string? Previous, string Target, string ActorId,
    string? Reason, DateTimeOffset At, string? ActorName = null);

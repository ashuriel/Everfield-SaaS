using System.Data;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal async Task<IResult> ReadCyclesAsync(HttpContext http, string organization, Guid? farmId = null,
        string? state = null, Guid? cycleId = null, bool history = false)
    {
        var token = http.RequestAborted;
        await using var transaction = await database.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        if (farmId is Guid farm && !await farms!.AnyAsync(row => row.Id == farm, token))
            return TypedResults.Problem(statusCode: 404);

        var organizationId = scope!.Id;
        var units = database.Set<AgriculturalProductionUnitRow>().AsNoTracking();
        var links = from link in database.Set<AgriculturalCycleUnitRow>().AsNoTracking()
                    join unit in units on new { link.OrganizationId, Id = link.ProductionUnitId }
                        equals new { unit.OrganizationId, unit.Id }
                    where link.OrganizationId == organizationId
                    select new { Link = link, unit.FarmId };
        var cycles = database.AgriculturalCycles.AsNoTracking().Where(row =>
            row.OrganizationId == organizationId &&
            links.Any(link => link.Link.CycleId == row.Id) &&
            !links.Any(link => link.Link.CycleId == row.Id && !farms!.Any(f => f.Id == link.FarmId)));

        if (farmId is Guid filterFarm)
            cycles = cycles.Where(row => links.Any(link => link.Link.CycleId == row.Id && link.FarmId == filterFarm));
        if (state is not null)
            cycles = cycles.Where(row => row.State == state);
        if (cycleId is Guid id)
            cycles = cycles.Where(row => row.Id == id);

        if (history && cycleId is Guid historyId)
        {
            if (!await cycles.AnyAsync(token)) return TypedResults.Problem(statusCode: 404);
            var events = await database.AgriculturalCycleEvents.AsNoTracking().Where(row =>
                    row.OrganizationId == organizationId && row.CycleId == historyId)
                .OrderBy(row => row.Version)
                .ToArrayAsync(token);
            var names = (await MembersAsync(organizationId, token)).ToDictionary(m => m.Id, m => m.Name);
            return TypedResults.Ok(events.Select(row => new CycleEvent(row.Version, row.PreviousState, row.State,
                row.ActorId.ToString(), row.Reason, row.CreatedAt, names.GetValueOrDefault(row.ActorId))).ToArray());
        }

        var rows = await cycles.OrderBy(row => row.Code).ToArrayAsync(token);
        if (cycleId.HasValue && rows.Length == 0) return TypedResults.Problem(statusCode: 404);
        var responses = await LoadCycleResponsesAsync(rows, scope, PostgresOrganizationAccess.Actor(http.User), token);
        return cycleId.HasValue ? TypedResults.Ok(responses[0]) : TypedResults.Ok(responses);
    }

    private async Task<CycleResponse[]> LoadCycleResponsesAsync(AgriculturalCycleRow[] rows, OrganizationScope scope,
        Guid actor, CancellationToken token)
    {
        var organizationId = scope.Id;
        var ids = rows.Select(row => row.Id).ToArray();
        var cycleUnits = (await (
            from link in database.Set<AgriculturalCycleUnitRow>().AsNoTracking()
            join unit in database.Set<AgriculturalProductionUnitRow>().AsNoTracking()
                on new { link.OrganizationId, Id = link.ProductionUnitId } equals new { unit.OrganizationId, unit.Id }
            join farm in database.Set<AgriculturalFarmRow>().AsNoTracking()
                on new { unit.OrganizationId, Id = unit.FarmId } equals new { farm.OrganizationId, farm.Id }
            where link.OrganizationId == organizationId && ids.Contains(link.CycleId)
            orderby link.Id
            select new { Link = link, unit.FarmId, unit.Name, FarmName = farm.Name }).ToArrayAsync(token)).ToLookup(row => row.Link.CycleId);
        var plantings = (await (
            from planting in database.Set<AgriculturalCyclePlantingRow>().AsNoTracking()
            join link in database.Set<AgriculturalCycleUnitRow>().AsNoTracking()
                on new { planting.OrganizationId, Id = planting.CycleUnitId } equals new { link.OrganizationId, link.Id }
            where planting.OrganizationId == organizationId && ids.Contains(link.CycleId)
            orderby planting.Id
            select planting).ToArrayAsync(token)).ToLookup(planting => planting.CycleUnitId);
        var cropNames = await database.Set<AgriculturalCropRow>().AsNoTracking().Where(c => c.OrganizationId == organizationId)
            .ToDictionaryAsync(c => c.Id, c => c.Name, token);
        var reopenableFarms = scope.Role == "admin" ? [] : (await (
            from grant in database.Set<AgriculturalFarmGrantRow>().AsNoTracking()
            join membership in access.ActiveMemberships(actor)
                on new { grant.OrganizationId, grant.MembershipId }
                equals new { OrganizationId = membership.OrganizacionId, MembershipId = membership.Id }
            where grant.OrganizationId == organizationId && grant.CanReopen && membership.Rol.Codigo == "farm_manager"
            select grant.FarmId).ToArrayAsync(token)).ToHashSet();
        return rows.Select(row => new CycleResponse(row.Id, row.Version,
            new CyclePlan(row.Code, row.Name, cycleUnits[row.Id].Select(unit =>
                new CycleUnit(unit.Link.ProductionUnitId, plantings[unit.Link.Id].Select(ToPlanting).ToArray())).ToArray(),
                row.ExpectsHarvest, row.PlannedStart, row.PlannedEnd, row.Notes), row.State,
            ProductionCycle.Destinations(row.State, row.ExpectsHarvest, scope.Role == "admin" ||
                cycleUnits[row.Id].All(unit => reopenableFarms.Contains(unit.FarmId))),
            cycleUnits[row.Id].Select(u => new CycleUnitNames(u.Link.ProductionUnitId, u.Name, u.FarmId, u.FarmName,
                plantings[u.Link.Id].Select(p => p.CropId).Distinct().ToDictionary(id => id, id => cropNames[id])))
                .ToArray())).ToArray();
    }

    private static Planting ToPlanting(AgriculturalCyclePlantingRow row) =>
        new(row.CropId, row.VarietyId, row.EstablishmentDate, row.EstablishmentMethod,
            row.AllocatedArea is decimal area && row.AllocatedAreaUnitId is Guid areaUnit ? new Quantity(area, areaUnit) : null,
            row.AllocatedFraction, row.PlantsPerSquareMeter, row.EstimatedHarvestDate,
            row.EstimatedYield is decimal yield && row.EstimatedYieldUnitId is Guid yieldUnit ? new Quantity(yield, yieldUnit) : null);
}

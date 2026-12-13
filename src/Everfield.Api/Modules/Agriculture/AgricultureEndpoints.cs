using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;

namespace Everfield.Api.Modules.Agriculture;

internal interface IAgriculturalSession
{
    Task<IResult> ExecuteAsync(string actor, string organizationId, Func<AgriculturalOperations, IResult> action,
        CancellationToken cancellationToken);
}

internal static partial class AgricultureEndpoints
{
    private static Task<IResult> Run(HttpContext http, string organizationId, Func<AgriculturalOperations, IResult> action) =>
        http.RequestServices.GetRequiredService<IAgriculturalSession>().ExecuteAsync(
            http.User.FindFirstValue(ClaimTypes.NameIdentifier)!, organizationId, action, http.RequestAborted);

    private static string Path(HttpContext http) => http.Request.Path.Value!.TrimEnd('/');

    internal static void MapPostgresStructure(IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/v1/organizations/{organizationId}")
            .RequireAuthorization().WithTags("Agriculture");
        group.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            http.Response.Headers.CacheControl = "no-store";
            if (!HttpMethods.IsGet(http.Request.Method) &&
                !await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
                return TypedResults.Problem(statusCode: 400, detail: "A valid CSRF token is required.");
            return await next(context);
        });
        group.MapGet("/setup", (HttpContext http, string organizationId, PostgresAgriculturalFarms service) =>
            service.SetupAsync(http, organizationId))
            .Read<SetupProgress>("getSetup")
            .WithDescription("Progreso calculado a partir de los pasos guardados y las fincas accesibles al actor.");
        group.MapGet("/measurement-units", (HttpContext http, string organizationId, PostgresAgriculturalFarms service) =>
            service.ListMeasurementsAsync(http, organizationId)).Read<Measurement[]>("listMeasurementUnits");
        var farms = group.MapGroup("/farms");
        farms.MapGet("", (HttpContext http, string organizationId, PostgresAgriculturalFarms service) =>
            service.ReadAsync(http, organizationId, null)).Read<Resource<Farm>[]>("listFarms");
        farms.MapGet("/{farmId:guid}", (HttpContext http, string organizationId, Guid farmId, PostgresAgriculturalFarms service) =>
            service.ReadAsync(http, organizationId, farmId)).Read<Resource<Farm>>("getFarm");
        farms.MapPost("", (HttpContext http, string organizationId, Farm body, PostgresAgriculturalFarms service) =>
            service.CreateFarmAsync(http, organizationId, body)).Write<Resource<Farm>>("createFarm", 201);
        var units = farms.MapGroup("/{farmId:guid}/production-units");
        units.MapGet("", (HttpContext http, string organizationId, Guid farmId, PostgresAgriculturalFarms service) =>
            service.ReadUnitsAsync(http, organizationId, farmId, null)).Read<Resource<ProductionUnit>[]>("listProductionUnits");
        units.MapGet("/{unitId:guid}", (HttpContext http, string organizationId, Guid farmId, Guid unitId, PostgresAgriculturalFarms service) =>
            service.ReadUnitsAsync(http, organizationId, farmId, unitId)).Read<Resource<ProductionUnit>>("getProductionUnit");
        units.MapPost("", (HttpContext http, string organizationId, Guid farmId, ProductionUnit body, PostgresAgriculturalFarms service) =>
            service.CreateUnitAsync(http, organizationId, farmId, body)).Write<Resource<ProductionUnit>>("createProductionUnit", 201)
            .WithDescription("unitClass acepta fisica o logica. type identifica parcela, invernadero, vivero, hidroponia o centro de costos.");
        var crops = group.MapGroup("/crops");
        crops.MapGet("", (HttpContext http, string organizationId, string? search, PostgresAgriculturalFarms service) =>
            service.ReadCropsAsync(http, organizationId, null, search)).Read<Resource<Crop>[]>("listCrops");
        crops.MapGet("/{cropId:guid}", (HttpContext http, string organizationId, Guid cropId, PostgresAgriculturalFarms service) =>
            service.ReadCropsAsync(http, organizationId, cropId, null)).Read<Resource<Crop>>("getCrop");
        crops.MapPost("", (HttpContext http, string organizationId, Crop body, PostgresAgriculturalFarms service) =>
            service.CreateCropAsync(http, organizationId, body)).Write<Resource<Crop>>("createCrop", 201);
        var cycles = group.MapGroup("/cycles");
        cycles.MapGet("", (HttpContext http, string organizationId, Guid? farmId, string? state, PostgresAgriculturalFarms service) =>
            service.ReadCyclesAsync(http, organizationId, farmId, state)).Read<CycleResponse[]>("listCycles");
        cycles.MapGet("/{cycleId:guid}", (HttpContext http, string organizationId, Guid cycleId, PostgresAgriculturalFarms service) =>
            service.ReadCyclesAsync(http, organizationId, cycleId: cycleId)).Read<CycleResponse>("getCycle");
        cycles.MapGet("/{cycleId:guid}/events", (HttpContext http, string organizationId, Guid cycleId, PostgresAgriculturalFarms service) =>
            service.ReadCyclesAsync(http, organizationId, cycleId: cycleId, history: true)).Read<CycleEvent[]>("listCycleEvents");
        cycles.MapPost("", (HttpContext http, string organizationId, CyclePlan body, PostgresAgriculturalFarms service) =>
            service.CreateCycleAsync(http, organizationId, body)).Write<CycleResponse>("createCycle", 201);
        cycles.MapPost("/{cycleId:guid}/transitions", (HttpContext http, string organizationId, Guid cycleId, Transition body, PostgresAgriculturalFarms service) =>
            service.ChangeCycleStateAsync(http, organizationId, cycleId, body)).Write<CycleResponse>("transitionCycle");
        var activities = group.MapGroup("/activities");
        activities.MapGet("", (HttpContext http, string organizationId, Guid? cycleId, Guid? unitId,
            DateOnly? date, string? type, string? state, PostgresAgriculturalFarms service) =>
            service.ReadActivitiesAsync(http, organizationId, null, cycleId, unitId, date, type, state))
            .Read<FieldActivity[]>("listActivities");
        activities.MapGet("/{recordId:guid}", (HttpContext http, string organizationId, Guid recordId, PostgresAgriculturalFarms service) =>
            service.ReadActivitiesAsync(http, organizationId, recordId)).Read<FieldActivity>("getActivity");
        activities.MapPost("", (HttpContext http, string organizationId, ActivityData body, PostgresAgriculturalFarms service) =>
            service.CreateActivityAsync(http, organizationId, body)).Write<FieldActivity>("createActivity", 201);
        activities.MapPost("/{recordId:guid}/confirm", (HttpContext http, string organizationId, Guid recordId,
            ConfirmActivity body, PostgresAgriculturalFarms service) =>
            service.ConfirmActivityAsync(http, organizationId, recordId, body)).Write<FieldActivity>("confirmActivity");
        var scopes = group.MapGroup("/memberships/{membershipId}/farm-scopes");
        scopes.MapGet("", (HttpContext http, string organizationId, string membershipId, PostgresFarmScopes service) =>
            service.ExecuteAsync(http, organizationId, membershipId, null)).Read<FarmScopes>("getFarmScopes");
        scopes.MapPut("", (HttpContext http, string organizationId, string membershipId, FarmScopes body, PostgresFarmScopes service) =>
            service.ExecuteAsync(http, organizationId, membershipId, body)).Write<FarmScopes>("replaceFarmScopes");
        var buyers = group.MapGroup("/buyers");
        buyers.MapGet("", (HttpContext http, string organizationId, string? search, bool? active, PostgresAgriculturalFarms service) =>
            service.ReadBuyersAsync(http, organizationId, null, search, active)).Read<Resource<Buyer>[]>("listBuyers");
        buyers.MapGet("/{id:guid}", (HttpContext http, string organizationId, Guid id, PostgresAgriculturalFarms service) =>
            service.ReadBuyersAsync(http, organizationId, id)).Read<Resource<Buyer>>("getBuyer").Headers();
        buyers.MapPost("", (HttpContext http, string organizationId, Buyer body, PostgresAgriculturalFarms service) =>
            service.WriteBuyerAsync(http, organizationId, null, body)).Write<Resource<Buyer>>("createBuyer", 201).Headers(key: true);
        buyers.MapPut("/{id:guid}", (HttpContext http, string organizationId, Guid id, Buyer body, PostgresAgriculturalFarms service) =>
            service.WriteBuyerAsync(http, organizationId, id, body)).Write<Resource<Buyer>>("updateBuyer").Headers(match: true);
        var inventory = group.MapGroup("/inventory");
        inventory.MapGet("/items", (HttpContext http, string organizationId, PostgresAgriculturalFarms service) =>
            service.ReadInventoryItemsAsync(http, organizationId, null)).Read<Resource<InventoryItem>[]>("listItems");
        inventory.MapGet("/items/{id:guid}", (HttpContext http, string organizationId, Guid id, PostgresAgriculturalFarms service) =>
            service.ReadInventoryItemsAsync(http, organizationId, id)).Read<Resource<InventoryItem>>("getItem").Headers();
        inventory.MapPost("/items", (HttpContext http, string organizationId, InventoryItem body, PostgresAgriculturalFarms service) =>
            service.CreateInventoryItemAsync(http, organizationId, body)).Write<Resource<InventoryItem>>("createItem", 201).Headers(key: true);
        inventory.MapGet("/locations", (HttpContext http, string organizationId, Guid? farmId, PostgresAgriculturalFarms service) =>
            service.ReadInventoryLocationsAsync(http, organizationId, farmId, null)).Read<Resource<StockLocation>[]>("listLocations");
        inventory.MapGet("/locations/{id:guid}", (HttpContext http, string organizationId, Guid id, PostgresAgriculturalFarms service) =>
            service.ReadInventoryLocationsAsync(http, organizationId, null, id)).Read<Resource<StockLocation>>("getLocation").Headers();
        inventory.MapGet("/balances", (HttpContext http, string organizationId, Guid? farmId, Guid? itemId,
            Guid? locationId, Guid? lotId, PostgresAgriculturalFarms service) =>
            service.ReadStockBalancesAsync(http, organizationId, farmId, itemId, locationId, lotId))
            .Read<StockBalance[]>("listStockBalances");
    }

    internal static void Map(IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/v1/organizations/{organizationId}").RequireAuthorization()
            .WithTags("Agriculture");
        group.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            http.Response.Headers.CacheControl = "no-store";
            if (!HttpMethods.IsGet(http.Request.Method) &&
                !await http.RequestServices.GetRequiredService<IAntiforgery>().IsRequestValidAsync(http))
                return TypedResults.Problem(statusCode: 400, detail: "A valid CSRF token is required.");
            return await next(context);
        });

        MapFieldWork(group);
        MapTransactions(group);
        MapReporting(group);

        group.MapGet("/setup", (HttpContext h, string organizationId) =>
            Run(h, organizationId, s => s.Setup()))
            .Read<SetupProgress>("getSetup")
            .WithDescription("Progreso calculado a partir de los pasos guardados y las fincas accesibles al actor.");
        group.MapGet("/measurement-units", (HttpContext h, string organizationId) =>
            Run(h, organizationId, s => s.Measurements()))
            .Read<Measurement[]>("listMeasurementUnits");

        var farms = group.MapGroup("/farms");
        farms.MapGet("", (HttpContext h, string organizationId) =>
            Run(h, organizationId, s => s.Farms()))
            .Read<Resource<Farm>[]>("listFarms");
        farms.MapGet("/{farmId:guid}", (HttpContext h, string organizationId, Guid farmId) =>
            Run(h, organizationId, s => s.GetFarm(farmId)))
            .Read<Resource<Farm>>("getFarm");
        farms.MapPost("", (HttpContext h, string organizationId, Farm body) =>
            Run(h, organizationId, s => s.SaveFarm(Path(h), body)))
            .Write<Resource<Farm>>("createFarm", 201);
        farms.MapPut("/{farmId:guid}", (HttpContext h, string organizationId, Guid farmId, Replace<Farm> body) =>
            Run(h, organizationId, s => s.SaveFarm(Path(h), body.Data, farmId, body.Version)))
            .Write<Resource<Farm>>("updateFarm");

        var units = farms.MapGroup("/{farmId:guid}/production-units");
        units.MapGet("", (HttpContext h, string organizationId, Guid farmId) =>
            Run(h, organizationId, s => s.Units(farmId)))
            .Read<Resource<ProductionUnit>[]>("listProductionUnits");
        units.MapGet("/{unitId:guid}", (HttpContext h, string organizationId, Guid farmId, Guid unitId) =>
            Run(h, organizationId, s => s.GetUnit(farmId, unitId)))
            .Read<Resource<ProductionUnit>>("getProductionUnit");
        units.MapPost("", (HttpContext h, string organizationId, Guid farmId, ProductionUnit body) =>
            Run(h, organizationId, s => s.SaveUnit(Path(h), farmId, body)))
            .Write<Resource<ProductionUnit>>("createProductionUnit", 201)
            .WithDescription("unitClass acepta fisica o logica. type identifica parcela, invernadero, vivero, hidroponia o centro de costos.");
        units.MapPut("/{unitId:guid}", (HttpContext h, string organizationId, Guid farmId, Guid unitId, Replace<ProductionUnit> body) =>
            Run(h, organizationId, s => s.SaveUnit(Path(h), farmId, body.Data, unitId, body.Version)))
            .Write<Resource<ProductionUnit>>("updateProductionUnit");

        var crops = group.MapGroup("/crops");
        crops.MapGet("", (HttpContext h, string organizationId, string? search) =>
            Run(h, organizationId, s => s.Crops(search)))
            .Read<Resource<Crop>[]>("listCrops");
        crops.MapGet("/{cropId:guid}", (HttpContext h, string organizationId, Guid cropId) =>
            Run(h, organizationId, s => s.GetCrop(cropId)))
            .Read<Resource<Crop>>("getCrop");
        crops.MapPost("", (HttpContext h, string organizationId, Crop body) =>
            Run(h, organizationId, s => s.SaveCrop(Path(h), body)))
            .Write<Resource<Crop>>("createCrop", 201);
        crops.MapPut("/{cropId:guid}", (HttpContext h, string organizationId, Guid cropId, Replace<Crop> body) =>
            Run(h, organizationId, s => s.SaveCrop(Path(h), body.Data, cropId, body.Version)))
            .Write<Resource<Crop>>("updateCrop");

        var varieties = crops.MapGroup("/{cropId:guid}/varieties");
        varieties.MapGet("", (HttpContext h, string organizationId, Guid cropId) =>
            Run(h, organizationId, s => s.Varieties(cropId)))
            .Read<Resource<Variety>[]>("listVarieties");
        varieties.MapGet("/{varietyId:guid}", (HttpContext h, string organizationId, Guid cropId, Guid varietyId) =>
            Run(h, organizationId, s => s.GetVariety(cropId, varietyId)))
            .Read<Resource<Variety>>("getVariety");
        varieties.MapPost("", (HttpContext h, string organizationId, Guid cropId, Variety body) =>
            Run(h, organizationId, s => s.SaveVariety(Path(h), cropId, body)))
            .Write<Resource<Variety>>("createVariety", 201);
        varieties.MapPut("/{varietyId:guid}", (HttpContext h, string organizationId, Guid cropId, Guid varietyId, Replace<Variety> body) =>
            Run(h, organizationId, s => s.SaveVariety(Path(h), cropId, body.Data, varietyId, body.Version)))
            .Write<Resource<Variety>>("updateVariety");

        var cycles = group.MapGroup("/cycles");
        cycles.MapGet("", (HttpContext h, string organizationId, Guid? farmId, string? state) =>
            Run(h, organizationId, s => s.Cycles(farmId, state)))
            .Read<CycleResponse[]>("listCycles");
        cycles.MapGet("/{cycleId:guid}", (HttpContext h, string organizationId, Guid cycleId) =>
            Run(h, organizationId, s => s.GetCycle(cycleId)))
            .Read<CycleResponse>("getCycle");
        cycles.MapPost("", (HttpContext h, string organizationId, CyclePlan body) =>
            Run(h, organizationId, s => s.SaveCycle(Path(h), body)))
            .Write<CycleResponse>("createCycle", 201)
            .WithDescription("Crea un borrador con al menos una unidad. Cada unidad admite varios cultivos. La fracción se expresa entre 0 y 1, excluyendo 0.");
        cycles.MapPut("/{cycleId:guid}", (HttpContext h, string organizationId, Guid cycleId, Replace<CyclePlan> body) =>
            Run(h, organizationId, s => s.SaveCycle(Path(h), body.Data, cycleId, body.Version)))
            .Write<CycleResponse>("updateCycle");
        cycles.MapPost("/{cycleId:guid}/transitions", (HttpContext h, string organizationId, Guid cycleId, Transition body) =>
            Run(h, organizationId, s => s.ChangeState(cycleId, body)))
            .Write<CycleResponse>("transitionCycle")
            .WithDescription("Usar un destino de allowedTransitions. Estados posibles: borrador, planificado, programado, " +
                "activo, en_cosecha, cosechado, suspendido, cerrado, archivado y cancelado. Suspender, cancelar y reabrir " +
                "requieren motivo. Para activar se exige cultivo, método y fecha de establecimiento por asignación, " +
                "y fecha estimada de cosecha si expectsHarvest es verdadero.");
        cycles.MapGet("/{cycleId:guid}/events", (HttpContext h, string organizationId, Guid cycleId) =>
            Run(h, organizationId, s => s.Events(cycleId)))
            .Read<CycleEvent[]>("listCycleEvents");

        var scopes = group.MapGroup("/memberships/{membershipId}/farm-scopes");
        scopes.MapGet("", (HttpContext h, string organizationId, string membershipId) =>
            Run(h, organizationId, s => s.Scopes(membershipId)))
            .Read<FarmScopes>("getFarmScopes");
        scopes.MapPut("", (HttpContext h, string organizationId, string membershipId, FarmScopes body) =>
            Run(h, organizationId, s => s.Scopes(membershipId, body)))
            .Write<FarmScopes>("replaceFarmScopes")
            .WithDescription("El administrador reemplaza las fincas de un farm_manager. La versión inicial es 0. Una lista vacía revoca todas las asignaciones.");
    }

    private static RouteHandlerBuilder Read<T>(this RouteHandlerBuilder builder, string name, int status = 200) =>
        builder.WithName(name).Produces<T>(status).ProducesProblem(401).ProducesProblem(403).ProducesProblem(404);

    private static RouteHandlerBuilder Write<T>(this RouteHandlerBuilder builder, string name, int status = 200) =>
        builder.Read<T>(name, status).ProducesValidationProblem().ProducesProblem(409);
}

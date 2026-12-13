using Microsoft.OpenApi;

namespace Everfield.Api.Modules.Agriculture;

internal static partial class AgricultureEndpoints
{
    private static void MapTransactions(RouteGroupBuilder group, bool persistent = false)
    {
        var inventory = group.MapGroup("/inventory");
        if (!persistent)
        {
            inventory.MapGet("/balances", (HttpContext h, string organizationId, Guid? farmId, Guid? itemId,
                Guid? locationId, Guid? lotId) => Run(h, organizationId, s => s.Balances(farmId, itemId, locationId, lotId)))
                .Read<StockBalance[]>("listStockBalances")
                .WithDescription("Saldos por finca, ubicación, artículo y lote. Usar id como balanceId.");
        }
        inventory.MapGet("/movements", (HttpContext h, string organizationId, Guid? balanceId, Guid? originId,
            Guid? farmId, string? type) => Run(h, organizationId, s => s.Movements(balanceId, originId, farmId, type)))
            .Read<StockMovement[]>("listStockMovements");
        inventory.MapPost("/movements", (HttpContext h, string organizationId, StockCommand body) =>
            Run(h, organizationId, s => s.PostStock(h, body)))
            .Write<StockMovement[]>("postStockMovement").Headers(key: true, tagged: false)
            .WithDescription("entrada o ajuste_entrada con itemId y locationId o saldo. ajuste_salida, merma y transferencia con balanceId. Para transferir indicar destinationId.");
        inventory.MapPost("/movements/{id:guid}/reverse", (HttpContext h, string organizationId, Guid id, ChangeReason body) =>
            Run(h, organizationId, s => s.ReverseStock(h, id, body)))
            .Write<StockMovement[]>("reverseStockMovement").Headers(key: true, tagged: false);

        var items = group.MapGroup("/inventory/items");
        if (!persistent)
        {
            items.MapGet("", (HttpContext h, string organizationId) =>
                Run(h, organizationId, s => s.Items())).Read<Resource<InventoryItem>[]>("listItems");
            items.MapGet("/{id:guid}", (HttpContext h, string organizationId, Guid id) =>
                Run(h, organizationId, s => s.Item(h, id))).Read<Resource<InventoryItem>>("getItem").Headers();
            items.MapPost("", (HttpContext h, string organizationId, InventoryItem body) =>
                Run(h, organizationId, s => s.SaveItem(h, body)))
                .Write<Resource<InventoryItem>>("createItem", 201).Headers(key: true)
                .WithDescription("SKU único. Tipos insumo, producto_agricola o doble_proposito. Asociar cropId para cosechar.");
        }
        items.MapPut("/{id:guid}", (HttpContext h, string organizationId, Guid id, InventoryItem body) =>
            Run(h, organizationId, s => s.SaveItem(h, body, id)))
            .Write<Resource<InventoryItem>>("updateItem").Headers(match: true);

        var locations = group.MapGroup("/inventory/locations");
        if (!persistent)
        {
            locations.MapGet("", (HttpContext h, string organizationId, Guid? farmId) =>
                Run(h, organizationId, s => s.Locations(farmId))).Read<Resource<StockLocation>[]>("listLocations");
            locations.MapGet("/{id:guid}", (HttpContext h, string organizationId, Guid id) =>
                Run(h, organizationId, s => s.LocationById(h, id))).Read<Resource<StockLocation>>("getLocation").Headers();
        }
        locations.MapPost("", (HttpContext h, string organizationId, StockLocation body) =>
            Run(h, organizationId, s => s.SaveLocation(h, body)))
            .Write<Resource<StockLocation>>("createLocation", 201).Headers(key: true)
            .WithDescription("Ubicación de una finca. Cada finca nace con una ubicación Principal.");
        locations.MapPut("/{id:guid}", (HttpContext h, string organizationId, Guid id, StockLocation body) =>
            Run(h, organizationId, s => s.SaveLocation(h, body, id)))
            .Write<Resource<StockLocation>>("updateLocation").Headers(match: true);

        var harvests = group.MapGroup("/harvests");
        harvests.MapGet("", (HttpContext h, string organizationId, Guid? cycleId, Guid? unitId, string? state) =>
            Run(h, organizationId, s => s.Harvests(cycleId, unitId, state))).Read<Trade<Harvest>[]>("listHarvests");
        harvests.MapGet("/{id:guid}", (HttpContext h, string organizationId, Guid id) =>
            Run(h, organizationId, s => s.GetHarvest(h, id))).Read<Trade<Harvest>>("getHarvest").Headers();
        harvests.MapPost("", (HttpContext h, string organizationId, HarvestData body) =>
            Run(h, organizationId, s => s.SaveHarvest(h, body)))
            .Write<Trade<Harvest>>("createHarvest", 201).Headers(key: true)
            .WithDescription("Borrador parcial o final. Las cantidades de cada lote usan la unidad del total. Rechazo o merma requieren reason y disposition.");
        harvests.MapPut("/{id:guid}", (HttpContext h, string organizationId, Guid id, HarvestData body) =>
            Run(h, organizationId, s => s.SaveHarvest(h, body, id)))
            .Write<Trade<Harvest>>("updateHarvest").Headers(match: true);
        harvests.MapPost("/{id:guid}/confirm", (HttpContext h, string organizationId, Guid id) =>
            Run(h, organizationId, s => s.ConfirmHarvest(h, id)))
            .Write<Trade<Harvest>>("confirmHarvest").Headers(key: true, match: true);
        harvests.MapPost("/{id:guid}/void", (HttpContext h, string organizationId, Guid id, ChangeReason body) =>
            Run(h, organizationId, s => s.VoidHarvest(h, id, body)))
            .Write<Trade<Harvest>>("voidHarvest").Headers(key: true, match: true);

        var costs = group.MapGroup("/costs");
        costs.MapGet("", (HttpContext h, string organizationId, Guid? cycleId, Guid? unitId, Guid? activityId, string? currency) =>
            Run(h, organizationId, s => s.Costs(cycleId, unitId, activityId, currency))).Read<Trade<CostEntry>[]>("listCosts");
        costs.MapGet("/{id:guid}", (HttpContext h, string organizationId, Guid id) =>
            Run(h, organizationId, s => s.GetCost(h, id))).Read<Trade<CostEntry>>("getCost").Headers();
        costs.MapPost("", (HttpContext h, string organizationId, CostData body) =>
            Run(h, organizationId, s => s.CreateCost(h, body)))
            .Write<Trade<CostEntry>>("createCost", 201).Headers(key: true)
            .WithDescription("Cargo operativo confirmado con origen, importe positivo y moneda. Vincular al menos una labor, unidad o ciclo.");
        costs.MapPost("/{id:guid}/reverse", (HttpContext h, string organizationId, Guid id, ChangeReason body) =>
            Run(h, organizationId, s => s.ReverseCost(h, id, body)))
            .Write<Trade<CostEntry>>("reverseCost").Headers(key: true, match: true);
        costs.MapPost("/{id:guid}/assign-cycle", (HttpContext h, string organizationId, Guid id, CostAssignment body) =>
            Run(h, organizationId, s => s.AssignCost(h, id, body)))
            .Write<Trade<CostEntry>>("assignCost").Headers(key: true, match: true);

        if (!persistent)
        {
            var buyers = group.MapGroup("/buyers");
            buyers.MapGet("", (HttpContext h, string organizationId, string? search, bool? active) =>
                Run(h, organizationId, s => s.Buyers(search, active))).Read<Resource<Buyer>[]>("listBuyers");
            buyers.MapGet("/{id:guid}", (HttpContext h, string organizationId, Guid id) =>
                Run(h, organizationId, s => s.BuyerById(h, id))).Read<Resource<Buyer>>("getBuyer").Headers();
            buyers.MapPost("", (HttpContext h, string organizationId, Buyer body) =>
                Run(h, organizationId, s => s.SaveBuyer(h, body)))
                .Write<Resource<Buyer>>("createBuyer", 201).Headers(key: true)
                .WithDescription("Directorio comercial. Usar active=false para desactivar sin perder el historial.");
            buyers.MapPut("/{id:guid}", (HttpContext h, string organizationId, Guid id, Buyer body) =>
                Run(h, organizationId, s => s.SaveBuyer(h, body, id)))
                .Write<Resource<Buyer>>("updateBuyer").Headers(match: true);
        }

        var sales = group.MapGroup("/sales");
        sales.MapGet("", (HttpContext h, string organizationId, Guid? buyerId, Guid? itemId, DateOnly? from, DateOnly? to, string? state) =>
            Run(h, organizationId, s => s.Sales(buyerId, itemId, from, to, state)))
            .Read<Trade<Sale>[]>("listSales").ProducesValidationProblem()
            .WithDescription("Solo administración. Filtra por fecha de venta en America/Santo_Domingo. " +
                "Ambos extremos son inclusivos. Si from es posterior a to se devuelve 400. " +
                "Para consultar el efecto de confirmaciones y cancelaciones por período usa el reporte sales.");
        sales.MapGet("/{id:guid}", (HttpContext h, string organizationId, Guid id) =>
            Run(h, organizationId, s => s.GetSale(h, id))).Read<Trade<Sale>>("getSale").Headers();
        sales.MapPost("", (HttpContext h, string organizationId, SaleData body) =>
            Run(h, organizationId, s => s.SaveSale(h, body)))
            .Write<Trade<Sale>>("createSale", 201).Headers(key: true)
            .WithDescription("Borrador de venta interna no fiscal. Cada línea requiere balanceId y cantidades en la unidad del saldo. Descuentos en moneda.");
        sales.MapPut("/{id:guid}", (HttpContext h, string organizationId, Guid id, SaleData body) =>
            Run(h, organizationId, s => s.SaveSale(h, body, id)))
            .Write<Trade<Sale>>("updateSale").Headers(match: true);
        sales.MapPost("/{id:guid}/confirm", (HttpContext h, string organizationId, Guid id) =>
            Run(h, organizationId, s => s.ConfirmSale(h, id)))
            .Write<Trade<Sale>>("confirmSale").Headers(key: true, match: true);
        sales.MapPost("/{id:guid}/cancel", (HttpContext h, string organizationId, Guid id, ChangeReason body) =>
            Run(h, organizationId, s => s.CancelSale(h, id, body)))
            .Write<Trade<Sale>>("cancelSale").Headers(key: true, match: true);

        group.MapGet("/cycles/{id:guid}/cost-summary", (HttpContext h, string organizationId, Guid id, string? currency) =>
            Run(h, organizationId, s => s.CycleCostSummary(id, currency)))
            .Read<CostSummary>("getCycleCostSummary").ProducesValidationProblem()
            .WithDescription("Costo por unidad comercializable. Moneda predeterminada DOP. missing indica la causa de un valor nulo.");
    }

    private static RouteHandlerBuilder Headers(this RouteHandlerBuilder builder, bool key = false,
        bool match = false, bool tagged = true, bool optional = false)
    {
        if (match) builder.ProducesProblem(412).ProducesProblem(428);
        return builder.AddOpenApiOperationTransformer((operation, _, _) =>
        {
            void Header(string name, string description)
            {
                operation.Parameters ??= [];
                operation.Parameters.Add(new OpenApiParameter
                {
                    Name = name, In = ParameterLocation.Header, Required = !optional,
                    Description = description, Schema = new OpenApiSchema { Type = JsonSchemaType.String }
                });
            }
            if (key) Header("Idempotency-Key", "Clave de 8 a 255 caracteres ASCII visibles, sin espacios ni comas. " +
                "Reintentar con el mismo actor, recurso, contenido e If-Match original cuando corresponda.");
            if (match) Header("If-Match", "ETag devuelto al leer el recurso, incluidas las comillas.");
            if (tagged && operation.Responses != null)
                foreach (var (status, value) in operation.Responses)
                    if (status is "200" or "201" && value is OpenApiResponse response)
                    {
                        response.Headers ??= new Dictionary<string, IOpenApiHeader>();
                        response.Headers["ETag"] = new OpenApiHeader
                        {
                            Description = "Versión para If-Match.", Schema = new OpenApiSchema { Type = JsonSchemaType.String }
                        };
                    }
            return Task.CompletedTask;
        });
    }
}

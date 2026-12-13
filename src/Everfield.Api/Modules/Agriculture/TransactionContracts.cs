using System.Text.Json.Serialization;

namespace Everfield.Api.Modules.Agriculture;

internal sealed record ChangeReason(string Reason);
internal sealed record TradeEvent(string State, string ActorId, DateTimeOffset At, string? Reason, string? ActorName = null);
internal sealed record Trade<T>(Guid Id, int Version, string State, T Data, TradeEvent[] History);
internal sealed record InventoryItem(string Sku, string Name, string Type, string Category, Guid UnitId,
    Guid? CropId = null, bool Active = true);
internal sealed record StockLocation(Guid FarmId, string Code, string Name, bool Active = true);
internal sealed record StockBalance(Guid Id, Guid ItemId, Guid LocationId, Guid FarmId, Guid UnitId,
    Guid? LotId, string? LotCode, Guid? CycleId, decimal Available, string? ItemName = null,
    string? LocationName = null, string? FarmName = null, string? UnitName = null);
internal sealed record StockMovement(Guid Id, Guid BalanceId, string Type, decimal Delta, Guid UnitId,
    decimal Before, decimal After, string ActorId, DateTimeOffset At, string Reason, Guid OriginId,
    Guid? ReversalOf = null, string? ActorName = null, decimal? ItemBalanceAfter = null,
    string? ItemName = null, string? LocationName = null, string? FarmName = null, string? UnitName = null);
internal sealed record StockCommand(string Type, Quantity Quantity, string Reason, Guid? BalanceId = null,
    Guid? ItemId = null, Guid? LocationId = null, Guid? DestinationId = null);
internal sealed record HarvestLot(Guid ItemId, Guid LocationId, decimal Produced,
    [property: JsonRequired] decimal Marketable, decimal Rejected = 0, decimal Waste = 0,
    string? Reason = null, string? Disposition = null, string? Category = null, string? Quality = null,
    string? Size = null, string? Condition = null, string? Code = null);
internal sealed record HarvestData(Guid CycleId, Guid UnitId, string Type, DateTimeOffset Date,
    string ResponsibleUserId, Quantity Total, HarvestLot[] Lots, Guid? CropId = null, Guid? VarietyId = null);
internal sealed record HarvestLine(Guid LotId, Guid? BalanceId, Guid? MovementId);
internal sealed record Harvest(Guid FarmId, HarvestData HarvestData, HarvestLine[] Lines, string? ResponsibleName = null);
internal sealed record CostData(string Category, decimal Amount, string Currency, DateTimeOffset Date,
    string ResponsibleUserId, string Source, Guid? ActivityId = null, Guid? CycleId = null,
    Guid? UnitId = null);
internal sealed record CostEntry(CostData Cost, int? WorkerIndex = null, Guid? ReversalOf = null);
internal sealed record CostSummary(Guid CycleId, string Currency, decimal NetCost, decimal? Marketable,
    Guid? UnitId, decimal? CostPerMarketableUnit, string? Missing, Guid[] CostIds, Guid[] HarvestIds);
internal sealed record Buyer(string Code, string Name, string Type = "individual", string? IdentificationType = null,
    string? IdentificationNumber = null, string? Contact = null, string? Phone = null,
    string? Email = null, string? Terms = null, bool Active = true);
internal sealed record SaleLine(Guid BalanceId, decimal Quantity, [property: JsonRequired] decimal UnitPrice,
    decimal Discount = 0);
internal sealed record SaleData(Guid BuyerId, DateTimeOffset Date, string Currency, string ResponsibleUserId,
    SaleLine[] Lines, decimal Discount = 0);
internal sealed record SaleDetail(Guid Id, Guid ItemId, Guid UnitId, Guid? LotId, Guid? CycleId, decimal Subtotal,
    Guid? MovementId);
internal sealed record Sale(SaleData SaleData, SaleDetail[] Details, decimal Total, string DocumentType = "interno_no_fiscal",
    string? Reference = null, string? ResponsibleName = null);

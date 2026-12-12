namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class AgriculturalOperations
{
    internal IResult Items() => TypedResults.Ok(Store.Items.Values.ToArray());

    internal IResult Locations(Guid? farmId) => farmId.HasValue && !VisibleFarm(farmId.Value) ? Missing() :
        TypedResults.Ok(Store.Locations.Values.Where(l => VisibleFarm(l.Data.FarmId)
            && (!farmId.HasValue || l.Data.FarmId == farmId)).ToArray());

    internal IResult Buyers(string? search, bool? active) => !access.Admin ? Forbidden() :
        TypedResults.Ok(Store.Buyers.Values.Where(b => (active == null || b.Data.Active == active) &&
            (search == null || b.Data.Name.Contains(search, StringComparison.OrdinalIgnoreCase)
                || b.Data.Code.Contains(search, StringComparison.OrdinalIgnoreCase))).ToArray());

    private static IResult CatalogRow<T>(HttpContext h, Dictionary<Guid, Resource<T>> rows, Guid id) =>
        rows.TryGetValue(id, out var row) ? Tagged(h, row, row.Version) : Missing();

    internal IResult Item(HttpContext h, Guid id) => CatalogRow(h, Store.Items, id);
    internal IResult BuyerById(HttpContext h, Guid id) => access.Admin ? CatalogRow(h, Store.Buyers, id) : Forbidden();
    internal IResult LocationById(HttpContext h, Guid id) =>
        Store.Locations.TryGetValue(id, out var row) && VisibleFarm(row.Data.FarmId)
            ? Tagged(h, row, row.Version) : Missing();

    private IResult SaveCatalog<T>(HttpContext h, Guid? id, T value, Dictionary<Guid, Resource<T>> rows,
        string operation, Func<Resource<T>?, IResult?> validate)
    {
        if (!access.Admin) return Forbidden();
        Resource<T>? old = null;
        if (id is Guid key)
        {
            if (!rows.TryGetValue(key, out old)) return Missing();
            if (CheckVersion(h, old.Version) is { } error) return error;
        }
        IResult Save()
        {
            if (validate(old) is { } error) return error;
            var row = new Resource<T>(id ?? Guid.CreateVersion7(), (old?.Version ?? 0) + 1, value);
            rows[row.Id] = row;
            return Tagged(h, row, row.Version, old == null ? row.Id : null);
        }
        return id.HasValue ? Save() : Command(h, operation, value, Save);
    }

    internal IResult SaveItem(HttpContext h, InventoryItem item, Guid? id = null) =>
        SaveCatalog(h, id, item, Store.Items, "item.create", old =>
        {
            if (Blank(item.Sku) || item.Sku.Length > 64 || Blank(item.Name) || Blank(item.Category) ||
                item.Type is not ("insumo" or "producto_agricola" or "doble_proposito"))
                return Invalid("item", "Indica SKU, nombre, categoría y tipo válido.");
            if (Store.Items.Values.Any(i => i.Id != id &&
                string.Equals(i.Data.Sku.Trim(), item.Sku.Trim(), StringComparison.OrdinalIgnoreCase)))
                return CodeConflict();
            if (Measure(item.UnitId) is not { } measure || measure.Dimension == "area")
                return Invalid("unitId", "Selecciona una unidad de inventario válida.");
            if (item.CropId is Guid crop && !data.Crops.ContainsKey(crop)) return Missing();
            if (old != null && Store.Balances.Values.Any(b => b.ItemId == id))
            {
                if (old.Data.UnitId != item.UnitId || old.Data.CropId != item.CropId ||
                    (old.Data.Type != item.Type && item.Type != "doble_proposito"))
                    return Conflict("Conserva la unidad, el cultivo y los usos del artículo con historial.");
                if (!item.Active && Store.Balances.Values.Any(b => b.ItemId == id && b.Available > 0))
                    return Conflict("El artículo todavía tiene existencias.");
            }
            return null;
        });

    internal IResult SaveLocation(HttpContext h, StockLocation location, Guid? id = null) =>
        SaveCatalog(h, id, location, Store.Locations, "location.create", old =>
        {
            if (!VisibleFarm(location.FarmId)) return Missing();
            if (Blank(location.Name) || Blank(location.Code) || location.Code.Length > 40)
                return Invalid("location", "Indica nombre y código de ubicación.");
            if (Store.Locations.Values.Any(l => l.Id != id &&
                string.Equals(l.Data.Code.Trim(), location.Code.Trim(), StringComparison.OrdinalIgnoreCase)))
                return CodeConflict();
            if (old != null && old.Data.FarmId != location.FarmId)
                return Conflict("La ubicación debe conservar su finca.");
            if (!location.Active && Store.Balances.Values.Any(b => b.LocationId == id && b.Available > 0))
                return Conflict("La ubicación todavía tiene existencias.");
            return null;
        });

    internal IResult SaveBuyer(HttpContext h, Buyer buyer, Guid? id = null) =>
        SaveCatalog(h, id, buyer, Store.Buyers, "buyer.create", _ =>
        {
            if (Blank(buyer.Name) || buyer.Name.Length > 180 || Blank(buyer.Code) || buyer.Code.Length > 40 ||
                buyer.Type is not ("individual" or "mayorista" or "minorista" or "cooperativa" or "agroindustria"
                    or "exportador" or "otro"))
                return Invalid("buyer", "Indica código, nombre y tipo de comprador válidos.");
            if ((buyer.IdentificationType != null || buyer.IdentificationNumber != null) &&
                (buyer.IdentificationType is not ("cedula" or "rnc" or "pasaporte" or "codigo_interno" or "otro")
                    || Blank(buyer.IdentificationNumber) || buyer.IdentificationNumber!.Length > 50))
                return Invalid("identification", "Completa el tipo y el número de identificación.");
            return Store.Buyers.Values.Any(b => b.Id != id &&
                string.Equals(b.Data.Code.Trim(), buyer.Code.Trim(), StringComparison.OrdinalIgnoreCase))
                ? CodeConflict() : null;
        });
}

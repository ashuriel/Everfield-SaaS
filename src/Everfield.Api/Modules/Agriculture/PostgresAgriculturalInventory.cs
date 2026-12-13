using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using Everfield.Api.Infrastructure.Persistence;
using Everfield.Api.Modules.Identity;
using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    internal Task<IResult> CreateInventoryItemAsync(HttpContext http, string organization, InventoryItem item) =>
        CreateAsync(http, organization, adminOnly: true, async (scope, _, token) =>
        {
            if (Blank(item.Sku) || item.Sku.Length > 64 || Blank(item.Name) || item.Name.Length > 180 ||
                Blank(item.Category) || item.Category.Length > 64 ||
                item.Type is not ("insumo" or "producto_agricola" or "doble_proposito"))
                return Invalid("item", "Indica SKU, nombre, categoría y tipo válido.");
            var key = http.Request.Headers["Idempotency-Key"].ToString();
            if (key.Length is < 8 or > 255 || key.Any(c => c is < '!' or > '~' or ','))
                return Invalid("Idempotency-Key", "Envía una clave única de 8 a 255 caracteres.");
            var org = scope.Id;
            var actor = PostgresOrganizationAccess.Actor(http.User);
            item = item with { Sku = item.Sku.Trim(), Name = item.Name.Trim(), Category = item.Category.Trim() };
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT id FROM public.organizaciones WHERE id = {org} FOR NO KEY UPDATE
                """, token);
            var hash = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { actor, item }));
            if (await ReplayCatalogCreationAsync<InventoryItem>(http, org, "inventario.articulo_crear", key, hash, token) is { } replay)
                return replay;
            if (!await Measurements(org).AnyAsync(row => row.Id == item.UnitId && row.Dimension != "area", token))
                return Invalid("unitId", "Selecciona una unidad de inventario válida.");
            if (item.CropId is Guid crop && !await database.Set<AgriculturalCropRow>()
                .AnyAsync(row => row.OrganizationId == org && row.Id == crop, token))
                return TypedResults.Problem(statusCode: 404);
            var sku = item.Sku.ToLowerInvariant();
            if (await InventoryItems(org).AnyAsync(row => row.Sku.ToLower() == sku, token))
                return TypedResults.Problem(statusCode: 409, detail: "Ya existe un artículo con ese SKU.");
            var id = Guid.CreateVersion7();
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.articulos_catalogo (id, organizacion_id, sku, nombre, tipo_articulo,
                    categoria, unidad_predeterminada_id, cultivo_id, esta_activo, creado_por_usuario_id)
                VALUES ({id}, {org}, {item.Sku}, {item.Name}, {item.Type}, {item.Category}, {item.UnitId},
                    {item.CropId}, {item.Active}, {actor})
                """, token);
            var result = (await InventoryItems(org).SingleAsync(row => row.Id == id, token)).Resource();
            http.Response.Headers.ETag = VersionTag(result.Version);
            await SaveCatalogCreationAsync(org, actor, "inventario.articulo_crear", "articulo", key, hash, result, token);
            return Created(http, result);
        });

    internal async Task<IResult> ReadInventoryItemsAsync(HttpContext http, string organization, Guid? itemId)
    {
        var (scope, _, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        var org = scope!.Id;
        var rows = InventoryItems(org);
        if (itemId is Guid id)
        {
            var row = await rows.SingleOrDefaultAsync(item => item.Id == id, http.RequestAborted);
            if (row is null) return TypedResults.Problem(statusCode: 404);
            http.Response.Headers.ETag = VersionTag(row.Version);
            return TypedResults.Ok(row.Resource());
        }
        return TypedResults.Ok((await rows.OrderBy(row => row.Sku).ToArrayAsync(http.RequestAborted))
            .Select(row => row.Resource()).ToArray());
    }

    internal async Task<IResult> ReadInventoryLocationsAsync(HttpContext http, string organization, Guid? farmId, Guid? id)
    {
        var token = http.RequestAborted;
        await using var transaction = await database.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        var org = scope!.Id;
        var farmIds = await farms!.Select(farm => farm.Id).ToArrayAsync(token);
        if (farmId.HasValue && !farmIds.Contains(farmId.Value)) return TypedResults.Problem(statusCode: 404);
        var rows = StockLocations(org, farmIds);
        if (farmId.HasValue) rows = rows.Where(row => row.FarmId == farmId.Value);
        if (id.HasValue)
        {
            var row = await rows.SingleOrDefaultAsync(item => item.Id == id.Value, token);
            if (row is null) return TypedResults.Problem(statusCode: 404);
            http.Response.Headers.ETag = VersionTag(row.Version);
            return TypedResults.Ok(row.Resource());
        }
        return TypedResults.Ok((await rows.OrderBy(row => row.Code).ToArrayAsync(token))
            .Select(row => row.Resource()).ToArray());
    }

    internal async Task<IResult> ReadStockBalancesAsync(HttpContext http, string organization, Guid? farmId, Guid? itemId,
        Guid? locationId, Guid? lotId)
    {
        var token = http.RequestAborted;
        await using var transaction = await database.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
        var (scope, farms, error) = await ResolveFarmsAsync(http, organization);
        if (error is not null) return error;
        var org = scope!.Id;
        var farmIds = await farms!.Select(farm => farm.Id).ToArrayAsync(token);
        if (farmId.HasValue && !farmIds.Contains(farmId.Value)) return TypedResults.Problem(statusCode: 404);

        var balances = StockBalances(org, farmIds);
        if (farmId.HasValue) balances = balances.Where(row => row.FarmId == farmId.Value);
        if (itemId.HasValue) balances = balances.Where(row => row.ItemId == itemId.Value);
        if (locationId.HasValue) balances = balances.Where(row => row.LocationId == locationId.Value);
        if (lotId.HasValue) balances = balances.Where(row => row.LotId == lotId.Value);
        return TypedResults.Ok(await balances.OrderBy(row => row.Id).ToArrayAsync(token));
    }

    private IQueryable<StockLocationRow> StockLocations(Guid org, Guid[] farmIds) =>
        database.Database.SqlQuery<StockLocationRow>($"""
            SELECT id AS "Id", version_fila AS "Version", finca_id AS "FarmId",
                   codigo AS "Code", nombre AS "Name", esta_activo AS "Active"
            FROM public.ubicaciones_inventario WHERE organizacion_id = {org} AND finca_id = ANY({farmIds})
            """);

    private IQueryable<StockBalance> StockBalances(Guid org, Guid[] farmIds) =>
        database.Database.SqlQuery<StockBalance>($"""
            SELECT b.id AS "Id", b.articulo_catalogo_id AS "ItemId", b.ubicacion_id AS "LocationId",
                   location.finca_id AS "FarmId", b.unidad_medida_id AS "UnitId", b.lote_cosecha_id AS "LotId",
                   COALESCE(lote.codigo_lote, b.codigo_lote_proveedor) AS "LotCode",
                   harvest.ciclo_produccion_id AS "CycleId", b.cantidad_disponible AS "Available",
                   item.nombre AS "ItemName", location.nombre AS "LocationName", farm.nombre AS "FarmName",
                   measure.nombre AS "UnitName"
            FROM public.saldos_inventario b
            JOIN public.ubicaciones_inventario location
              ON (location.organizacion_id, location.id) = (b.organizacion_id, b.ubicacion_id)
            JOIN public.fincas farm ON (farm.organizacion_id,farm.id)=(b.organizacion_id,location.finca_id)
            JOIN public.articulos_catalogo item ON (item.organizacion_id,item.id)=(b.organizacion_id,b.articulo_catalogo_id)
            JOIN public.unidades_medida measure ON (measure.organizacion_id,measure.id)=(b.organizacion_id,b.unidad_medida_id)
            LEFT JOIN public.lotes_cosecha lote
              ON (lote.organizacion_id, lote.id) = (b.organizacion_id, b.lote_cosecha_id)
            LEFT JOIN public.cosechas harvest
              ON (harvest.organizacion_id, harvest.id) = (lote.organizacion_id, lote.cosecha_id)
            WHERE b.organizacion_id = {org} AND location.finca_id = ANY({farmIds})
              AND (harvest.id IS NULL OR (
                   EXISTS (SELECT 1 FROM public.unidades_ciclo link
                           WHERE link.organizacion_id = b.organizacion_id AND link.ciclo_produccion_id = harvest.ciclo_produccion_id)
                   AND NOT EXISTS (
                        SELECT 1 FROM public.unidades_ciclo link
                        JOIN public.unidades_productivas unit
                          ON (unit.organizacion_id, unit.id) = (link.organizacion_id, link.unidad_productiva_id)
                        WHERE link.organizacion_id = b.organizacion_id AND link.ciclo_produccion_id = harvest.ciclo_produccion_id
                          AND NOT (unit.finca_id = ANY({farmIds}))
                   )
              ))
            """);

    private IQueryable<CatalogStockRow> InventoryItems(Guid org) => database.Database.SqlQuery<CatalogStockRow>($"""
        SELECT id AS "Id", version_fila AS "Version", sku AS "Sku", nombre AS "Name",
               tipo_articulo AS "Type", categoria AS "Category", unidad_predeterminada_id AS "UnitId",
               cultivo_id AS "CropId", esta_activo AS "Active"
        FROM public.articulos_catalogo WHERE organizacion_id = {org}
        """);

    private sealed record CatalogStockRow(Guid Id, int Version, string Sku, string Name, string Type, string Category,
        Guid UnitId, Guid? CropId, bool Active)
    {
        internal Resource<InventoryItem> Resource() => new(Id, Version, new InventoryItem(Sku, Name, Type, Category, UnitId, CropId, Active));
    }

    private sealed record StockLocationRow(Guid Id, int Version, Guid FarmId, string Code, string Name, bool Active)
    {
        internal Resource<StockLocation> Resource() => new(Id, Version, new StockLocation(FarmId, Code, Name, Active));
    }
}

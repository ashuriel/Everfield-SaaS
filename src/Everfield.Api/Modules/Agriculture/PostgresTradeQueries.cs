using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    private sealed record EventRow(string Resource, Guid Id, string State, string Actor, DateTimeOffset At, string? Reason);
    private sealed record HarvestRow(Guid Id, int Version, string State, Guid Farm, Guid Cycle, Guid Unit,
        Guid? Crop, Guid? Variety, string Type, DateTimeOffset Date, string Responsible, decimal Total, Guid Measure);
    private sealed record LotRow(Guid Id, Guid Harvest, string Code, Guid Item, Guid Location, decimal Produced,
        decimal Marketable, decimal Rejected, decimal Waste, string? Reason, string? Disposition, string? Category,
        string? Quality, string? Size, string? Condition, Guid? Balance, Guid? Movement);
    private sealed record CostRow(Guid Id, int Version, string State, string Category, decimal Amount, string Currency,
        DateTimeOffset Date, string Responsible, string Source, Guid? Activity, Guid? Cycle, Guid? Unit, int? Worker, Guid? Reversal);
    private sealed record SaleRow(Guid Id, int Version, string State, Guid Buyer, DateTimeOffset Date, string Currency,
        string Responsible, decimal Discount, decimal Total, string Reference);
    private sealed record DetailRow(Guid Id, Guid Sale, Guid Balance, decimal Quantity, decimal Price, decimal Discount,
        Guid Item, Guid Unit, Guid? Lot, Guid? Cycle, decimal Subtotal, Guid? Movement);

    private async Task LoadTradesAsync(Guid org, AgriculturalData data, bool sales, bool harvests, bool costs, CancellationToken token)
    {
        var store = data.Transactions;
        var units = data.Units.Keys.ToArray();
        var cycles = data.Cycles.Keys.ToArray();
        var events = (await database.Database.SqlQuery<EventRow>($"""
            SELECT recurso AS "Resource", recurso_id AS "Id", estado AS "State", usuario_actor_id::text AS "Actor",
                fecha_ocurrencia AS "At", motivo AS "Reason" FROM public.eventos_transaccion
            WHERE organizacion_id={org} AND ({sales} OR recurso <> 'venta') ORDER BY version_fila
            """).ToArrayAsync(token)).ToLookup(e => (e.Resource, e.Id));
        TradeEvent[] History(string type, Guid id) => events[(type, id)]
            .Select(e => new TradeEvent(e.State, e.Actor, e.At, e.Reason, data.Name(e.Actor))).ToArray();

        if (harvests)
        {
            var rows = await database.Database.SqlQuery<HarvestRow>($"""
                SELECT h.id AS "Id", h.version_fila AS "Version", h.estado AS "State", h.finca_id AS "Farm",
                    h.ciclo_produccion_id AS "Cycle", h.unidad_productiva_id AS "Unit", p.cultivo_id AS "Crop",
                    p.variedad_cultivo_id AS "Variety", h.tipo_cosecha AS "Type", h.fecha_cosecha AS "Date",
                    h.usuario_responsable_id::text AS "Responsible", h.cantidad_total_reportada AS "Total",
                    h.unidad_medida_id AS "Measure" FROM public.cosechas h LEFT JOIN public.cultivos_unidad_ciclo p
                    ON (p.organizacion_id,p.id)=(h.organizacion_id,h.cultivo_unidad_ciclo_id)
                WHERE h.organizacion_id={org} AND h.unidad_productiva_id=ANY({units}) AND h.ciclo_produccion_id=ANY({cycles})
                """).ToArrayAsync(token);
            var ids = rows.Select(h => h.Id).ToArray();
            var lots = (await database.Database.SqlQuery<LotRow>($"""
                SELECT l.id AS "Id", l.cosecha_id AS "Harvest", l.codigo_lote AS "Code", l.articulo_catalogo_id AS "Item",
                    l.ubicacion_destino_id AS "Location", l.cantidad_producida AS "Produced", l.cantidad_comercializable AS "Marketable",
                    l.cantidad_rechazada AS "Rejected", l.cantidad_merma AS "Waste", l.motivo_merma AS "Reason",
                    l.disposicion_merma AS "Disposition", l.categoria AS "Category", l.grado_calidad AS "Quality",
                    l.clasificacion_calibre AS "Size", l.clasificacion_condicion AS "Condition",
                    m.saldo_inventario_id AS "Balance", l.movimiento_inventario_id AS "Movement"
                FROM public.lotes_cosecha l LEFT JOIN public.movimientos_inventario m
                  ON (m.organizacion_id,m.id)=(l.organizacion_id,l.movimiento_inventario_id)
                WHERE l.organizacion_id={org} AND l.cosecha_id=ANY({ids}) ORDER BY l.numero_linea,l.id
                """).ToArrayAsync(token)).ToLookup(l => l.Harvest);
            foreach (var h in rows)
            {
                var lines = lots[h.Id].Select(l => new HarvestLine(l.Id, l.Balance, l.Movement)).ToArray();
                var body = new HarvestData(h.Cycle, h.Unit, h.Type, h.Date, h.Responsible, new(h.Total, h.Measure),
                    lots[h.Id].Select(l => new HarvestLot(l.Item, l.Location, l.Produced, l.Marketable, l.Rejected,
                        l.Waste, l.Reason, l.Disposition, l.Category, l.Quality, l.Size, l.Condition, l.Code)).ToArray(), h.Crop, h.Variety);
                store.Harvests.Add(h.Id, new(h.Id, h.Version, h.State, new(h.Farm, body, lines, data.Name(h.Responsible)),
                    History("cosecha", h.Id)));
            }
        }
        if (costs)
        {
            var rows = await database.Database.SqlQuery<CostRow>($"""
                SELECT c.id AS "Id", c.version_fila AS "Version", c.estado AS "State", k.categoria_canonica AS "Category",
                    c.monto AS "Amount", c.codigo_moneda AS "Currency", c.fecha_incurrido AS "Date",
                    c.usuario_responsable_id::text AS "Responsible", c.descripcion AS "Source", c.labor_campo_id AS "Activity",
                    c.ciclo_produccion_id AS "Cycle", c.unidad_productiva_id AS "Unit", w.numero_linea AS "Worker",
                    c.reversion_de_costo_id AS "Reversal"
                FROM public.costos_operativos c JOIN public.categorias_costo k
                  ON (k.organizacion_id,k.id)=(c.organizacion_id,c.categoria_costo_id)
                LEFT JOIN public.mano_obra_labor w ON (w.organizacion_id,w.id)=(c.organizacion_id,c.mano_obra_labor_id)
                WHERE c.organizacion_id={org} AND (c.unidad_productiva_id IS NULL OR c.unidad_productiva_id=ANY({units}))
                  AND (c.ciclo_produccion_id IS NULL OR c.ciclo_produccion_id=ANY({cycles}))
                  AND c.estado IN ('confirmado','revertido')
                """).ToArrayAsync(token);
            foreach (var c in rows)
            {
                var cost = new CostData(c.Category, c.Amount, c.Currency, c.Date, c.Responsible, c.Source, c.Activity, c.Cycle, c.Unit);
                store.Costs.Add(c.Id, new(c.Id, c.Version, c.State, new(cost, c.Worker, c.Reversal), History("costo", c.Id)));
            }
        }
        if (!sales) return;
        foreach (var buyer in await Buyers(org).ToArrayAsync(token)) store.Buyers.Add(buyer.Id, buyer.Resource());
        var details = (await database.Database.SqlQuery<DetailRow>($"""
            SELECT id AS "Id", venta_id AS "Sale", saldo_inventario_id AS "Balance", cantidad AS "Quantity",
                precio_unitario AS "Price", monto_descuento_linea AS "Discount", articulo_catalogo_id AS "Item",
                unidad_medida_id AS "Unit", lote_cosecha_id AS "Lot", ciclo_produccion_id AS "Cycle",
                monto_subtotal AS "Subtotal", movimiento_inventario_id AS "Movement"
            FROM public.detalles_venta WHERE organizacion_id={org} ORDER BY numero_linea
            """).ToArrayAsync(token)).ToLookup(d => d.Sale);
        foreach (var s in await database.Database.SqlQuery<SaleRow>($"""
            SELECT id AS "Id", version_fila AS "Version", estado AS "State", comprador_id AS "Buyer",
                fecha_venta AS "Date", codigo_moneda AS "Currency", usuario_responsable_id::text AS "Responsible",
                monto_descuento AS "Discount", monto_total AS "Total", codigo_referencia_interna AS "Reference"
            FROM public.ventas WHERE organizacion_id={org}
            """).ToArrayAsync(token))
        {
            var body = new SaleData(s.Buyer, s.Date, s.Currency, s.Responsible,
                details[s.Id].Select(l => new SaleLine(l.Balance, l.Quantity, l.Price, l.Discount)).ToArray(), s.Discount);
            var lines = details[s.Id].Select(l => new SaleDetail(l.Id, l.Item, l.Unit, l.Lot, l.Cycle, l.Subtotal, l.Movement)).ToArray();
            store.Sales.Add(s.Id, new(s.Id, s.Version, s.State, new(body, lines, s.Total, Reference: s.Reference,
                ResponsibleName: data.Name(s.Responsible)), History("venta", s.Id)));
        }
    }
}

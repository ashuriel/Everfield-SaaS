using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    private async Task LoadMovementsAsync(Guid org, AgriculturalData data, CancellationToken token)
    {
        var store = data.Transactions;
        var balances = store.Balances.Keys.ToArray();
        var movements = await database.Database.SqlQuery<StockMovement>($"""
            SELECT id AS "Id", saldo_inventario_id AS "BalanceId", tipo_movimiento AS "Type",
                variacion_cantidad AS "Delta", unidad_medida_id AS "UnitId", saldo_anterior AS "Before",
                saldo_posterior AS "After", ejecutado_por_usuario_id::text AS "ActorId",
                fecha_ocurrencia AS "At", motivo AS "Reason", coalesce(origen_id,id) AS "OriginId",
                reversion_de_movimiento_id AS "ReversalOf", NULL::text AS "ActorName", NULL::numeric AS "ItemBalanceAfter",
                NULL::text AS "ItemName", NULL::text AS "LocationName", NULL::text AS "FarmName", NULL::text AS "UnitName"
            FROM public.movimientos_inventario WHERE organizacion_id={org} AND saldo_inventario_id=ANY({balances})
            ORDER BY orden
            """).ToArrayAsync(token);
        foreach (var m in movements) store.Movements.Add(m.Id, m with { ActorName = data.Name(m.ActorId) });
        foreach (var lot in await database.Database.SqlQuery<Guid>($"""
            SELECT l.id AS "Value" FROM public.lotes_cosecha l JOIN public.cosechas c
                ON (c.organizacion_id,c.id)=(l.organizacion_id,l.cosecha_id)
            WHERE c.organizacion_id={org} AND c.estado='anulado'
            """).ToArrayAsync(token)) store.VoidedLots.Add(lot);
    }

    private async Task SaveChangesAsync(Guid org, Guid actor, AgriculturalData data, Changes prior,
        object? result, CancellationToken token)
    {
        var store = data.Transactions;
        var movements = store.Movements.Values.Where(m => !prior.Movements.Contains(m.Id)).ToArray();
        var ids = movements.Select(m => m.BalanceId).Distinct().ToArray();
        if (ids.Length > 0)
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT id FROM public.saldos_inventario WHERE organizacion_id={org} AND id=ANY({ids}) ORDER BY id FOR UPDATE
                """, token);
            foreach (var id in ids.Where(id => !prior.Balances.Contains(id)))
            {
                var b = store.Balances[id];
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO public.saldos_inventario (id,organizacion_id,articulo_catalogo_id,ubicacion_id,
                        lote_cosecha_id,unidad_medida_id) VALUES ({id},{org},{b.ItemId},{b.LocationId},{b.LotId},{b.UnitId})
                    """, token);
            }
            foreach (var m in movements)
            {
                var input = (result as FieldActivity)?.Consumptions.SingleOrDefault(c => c.MovementId == m.Id);
                await SaveMovementAsync(org, actor, m, store.Balances[m.BalanceId], input?.InputId, token);
            }
        }
        switch (result)
        {
            case FieldActivity activity when prior.Activities.GetValueOrDefault(activity.Id) != activity:
                await SaveActivityAsync(org, actor, activity, store, token);
                break;
            case Trade<Harvest> harvest:
                await SaveHarvestAsync(org, actor, data, harvest, token);
                break;
            case Trade<Sale> sale:
                await SaveSaleAsync(org, actor, store, sale, token);
                break;
            case Resource<InventoryItem> item:
                var i = item.Data;
                if (await database.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE public.articulos_catalogo SET sku={i.Sku},nombre={i.Name},tipo_articulo={i.Type},
                        categoria={i.Category},unidad_predeterminada_id={i.UnitId},cultivo_id={i.CropId},
                        esta_activo={i.Active},modificado_por_usuario_id={actor}
                    WHERE organizacion_id={org} AND id={item.Id} AND version_fila={item.Version - 1}
                    """, token) != 1) throw new DbUpdateConcurrencyException();
                break;
            case Resource<StockLocation> location:
                var l = location.Data;
                if (location.Version == 1)
                    await database.Database.ExecuteSqlInterpolatedAsync($"""
                        INSERT INTO public.ubicaciones_inventario (id,organizacion_id,finca_id,codigo,nombre,
                            esta_activo,creado_por_usuario_id)
                        VALUES ({location.Id},{org},{l.FarmId},{l.Code},{l.Name},{l.Active},{actor})
                        """, token);
                else if (await database.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE public.ubicaciones_inventario SET codigo={l.Code},nombre={l.Name},esta_activo={l.Active},
                        modificado_por_usuario_id={actor}
                    WHERE organizacion_id={org} AND id={location.Id} AND version_fila={location.Version - 1}
                    """, token) != 1) throw new DbUpdateConcurrencyException();
                break;
        }
        foreach (var cost in store.Costs.Values.Where(c => prior.Costs.GetValueOrDefault(c.Id) != c))
            await SaveCostAsync(org, actor, cost, token);
    }

    private async Task SaveMovementAsync(Guid org, Guid actor, StockMovement m, StockBalance b, Guid? input, CancellationToken token)
    {
        var origin = m.Type switch
        {
            "entrada_cosecha" => "lote_cosecha",
            "consumo" => "labor_campo",
            "despacho_venta" => "detalle_venta",
            "reversion" => "reversion",
            "transferencia_entrada" or "transferencia_salida" => "transferencia",
            _ => "ajuste_manual"
        };
        Guid? transfer = origin == "transferencia" ? m.OriginId : null;
        if (await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE public.saldos_inventario SET cantidad_existencia=cantidad_existencia+{m.Delta},
                fecha_ultimo_movimiento={m.At} WHERE organizacion_id={org} AND id={b.Id}
                AND cantidad_disponible={m.Before} AND cantidad_disponible+{m.Delta}>=0
            """, token) != 1) throw new DbUpdateConcurrencyException();
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.movimientos_inventario (id,organizacion_id,saldo_inventario_id,articulo_catalogo_id,
                ubicacion_id,lote_cosecha_id,tipo_movimiento,cantidad,variacion_cantidad,unidad_medida_id,
                saldo_anterior,saldo_posterior,tipo_origen,origen_id,grupo_transferencia_id,reversion_de_movimiento_id,
                motivo,clave_idempotencia,fecha_ocurrencia,ejecutado_por_usuario_id,insumo_labor_id)
            VALUES ({m.Id},{org},{b.Id},{b.ItemId},{b.LocationId},{b.LotId},{m.Type},{Math.Abs(m.Delta)},
                {m.Delta},{m.UnitId},{m.Before},{m.After},{origin},{m.OriginId},{transfer},{m.ReversalOf},
                {m.Reason},{m.Id.ToString()},{m.At},{actor},{input})
            """, token);
    }
}

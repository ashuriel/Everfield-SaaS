using Microsoft.EntityFrameworkCore;

namespace Everfield.Api.Modules.Agriculture;

internal sealed partial class PostgresAgriculturalFarms
{
    private Task<int> AppendEventAsync<T>(Guid org, Guid actor, string resource, Trade<T> row, CancellationToken token)
    {
        var e = row.History[^1];
        return database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.eventos_transaccion (organizacion_id,recurso,recurso_id,version_fila,estado,
                usuario_actor_id,fecha_ocurrencia,motivo)
            VALUES ({org},{resource},{row.Id},{row.Version},{row.State},{actor},{e.At},{e.Reason})
            """, token);
    }

    private async Task SaveHarvestAsync(Guid org, Guid actor, AgriculturalData data, Trade<Harvest> row, CancellationToken token)
    {
        var h = row.Data.HarvestData;
        var id = row.Id;
        var e = row.History[^1];
        if (row.State == "borrador")
        {
            var planting = await database.Database.SqlQuery<Guid>($"""
                SELECT p.id AS "Value" FROM public.cultivos_unidad_ciclo p JOIN public.unidades_ciclo u
                  ON (p.organizacion_id,p.unidad_ciclo_id)=(u.organizacion_id,u.id)
                WHERE p.organizacion_id={org} AND u.ciclo_produccion_id={h.CycleId} AND u.unidad_productiva_id={h.UnitId}
                    AND p.cultivo_id={h.CropId} AND p.variedad_cultivo_id IS NOT DISTINCT FROM {h.VarietyId}
                """).SingleAsync(token);
            if (row.Version > 1)
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    DELETE FROM public.lotes_cosecha WHERE organizacion_id={org} AND cosecha_id={id}
                    """, token);
            if (await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.cosechas (id,organizacion_id,finca_id,ciclo_produccion_id,unidad_productiva_id,
                    cultivo_unidad_ciclo_id,codigo_cosecha,tipo_cosecha,fecha_cosecha,cantidad_total_reportada,
                    unidad_medida_id,usuario_responsable_id,creado_por_usuario_id)
                VALUES ({id},{org},{row.Data.FarmId},{h.CycleId},{h.UnitId},{planting},{id.ToString("N")},{h.Type},
                    {h.Date.ToUniversalTime()},{h.Total.Value},{h.Total.UnitId},{Guid.Parse(h.ResponsibleUserId)},{actor})
                ON CONFLICT (id) DO UPDATE SET finca_id=excluded.finca_id,ciclo_produccion_id=excluded.ciclo_produccion_id,
                    unidad_productiva_id=excluded.unidad_productiva_id,cultivo_unidad_ciclo_id=excluded.cultivo_unidad_ciclo_id,
                    tipo_cosecha=excluded.tipo_cosecha,fecha_cosecha=excluded.fecha_cosecha,
                    cantidad_total_reportada=excluded.cantidad_total_reportada,unidad_medida_id=excluded.unidad_medida_id,
                    usuario_responsable_id=excluded.usuario_responsable_id,modificado_por_usuario_id={actor}
                WHERE cosechas.organizacion_id={org} AND cosechas.version_fila={row.Version - 1} AND cosechas.estado='borrador'
                """, token) != 1) throw new DbUpdateConcurrencyException();
            var from = data.Measurements.Single(m => m.Id == h.Total.UnitId);
            foreach (var (index, lot) in h.Lots.Index())
            {
                var to = data.Measurements.Single(m => m.Id == data.Transactions.Items[lot.ItemId].Data.UnitId);
                var n = from == to ? 1m : from.Numerator!.Value * to.Denominator!.Value;
                var d = from == to ? 1m : from.Denominator!.Value * to.Numerator!.Value;
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO public.lotes_cosecha (id,organizacion_id,cosecha_id,numero_linea,articulo_catalogo_id,
                        ubicacion_destino_id,codigo_lote,grado_calidad,clasificacion_calibre,clasificacion_condicion,
                        unidad_medida_id,factor_conversion_unidad,numerador_conversion,denominador_conversion,
                        cantidad_producida,cantidad_comercializable,cantidad_rechazada,cantidad_merma,motivo_merma,
                        disposicion_merma,categoria,creado_por_usuario_id)
                    VALUES ({row.Data.Lines[index].LotId},{org},{id},{index},{lot.ItemId},{lot.LocationId},{lot.Code},
                        {lot.Quality ?? "standard"},{lot.Size},{lot.Condition},{from.Id},{n/d},{n},{d},{lot.Produced},{lot.Marketable},
                        {lot.Rejected},{lot.Waste},{lot.Reason},{lot.Disposition},{lot.Category},{actor})
                    """, token);
            }
        }
        else if (row.State == "confirmado")
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.cosechas SET estado='confirmado',fecha_confirmacion={e.At},confirmado_por_usuario_id={actor},
                    modificado_por_usuario_id={actor} WHERE organizacion_id={org} AND id={id}
                """, token);
            foreach (var line in row.Data.Lines.Where(l => l.MovementId != null))
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE public.lotes_cosecha SET movimiento_inventario_id={line.MovementId},modificado_por_usuario_id={actor}
                    WHERE organizacion_id={org} AND id={line.LotId} AND cosecha_id={id}
                    """, token);
        }
        else
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.cosechas SET estado='anulado',fecha_anulacion={e.At},anulado_por_usuario_id={actor},
                    motivo_anulacion={e.Reason},modificado_por_usuario_id={actor} WHERE organizacion_id={org} AND id={id}
                """, token);
        await AppendEventAsync(org, actor, "cosecha", row, token);
    }

    private async Task SaveSaleAsync(Guid org, Guid actor, TransactionData store, Trade<Sale> row, CancellationToken token)
    {
        var s = row.Data.SaleData;
        var id = row.Id;
        var e = row.History[^1];
        if (row.State == "borrador")
        {
            if (await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.ventas (id,organizacion_id,comprador_id,codigo_referencia_interna,fecha_venta,
                    codigo_moneda,monto_subtotal,monto_descuento,monto_total,usuario_responsable_id,creado_por_usuario_id)
                VALUES ({id},{org},{s.BuyerId},{row.Data.Reference},{s.Date.ToUniversalTime()},{s.Currency},
                    {row.Data.Total+s.Discount},{s.Discount},{row.Data.Total},{Guid.Parse(s.ResponsibleUserId)},{actor})
                ON CONFLICT (id) DO UPDATE SET comprador_id=excluded.comprador_id,fecha_venta=excluded.fecha_venta,
                    codigo_moneda=excluded.codigo_moneda,monto_subtotal=excluded.monto_subtotal,
                    monto_descuento=excluded.monto_descuento,monto_total=excluded.monto_total,
                    usuario_responsable_id=excluded.usuario_responsable_id,modificado_por_usuario_id={actor}
                WHERE ventas.organizacion_id={org} AND ventas.version_fila={row.Version - 1} AND ventas.estado='borrador'
                """, token) != 1) throw new DbUpdateConcurrencyException();
            if (row.Version > 1)
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    DELETE FROM public.detalles_venta WHERE organizacion_id={org} AND venta_id={id}
                    """, token);
            foreach (var (index, detail) in row.Data.Details.Index())
            {
                var line = s.Lines[index];
                var balance = store.Balances[line.BalanceId];
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO public.detalles_venta (id,organizacion_id,venta_id,numero_linea,articulo_catalogo_id,
                        ubicacion_id,lote_cosecha_id,ciclo_produccion_id,unidad_medida_id,cantidad,precio_unitario,
                        monto_descuento_linea,monto_subtotal,saldo_inventario_id)
                    VALUES ({detail.Id},{org},{id},{index+1},{detail.ItemId},{balance.LocationId},{detail.LotId},
                        {detail.CycleId},{detail.UnitId},{line.Quantity},{line.UnitPrice},{line.Discount},
                        {detail.Subtotal},{line.BalanceId})
                    """, token);
            }
        }
        else if (row.State == "confirmado")
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.ventas SET estado='confirmado',estado_cumplimiento='despachado',
                    fecha_confirmacion={e.At},confirmado_por_usuario_id={actor},modificado_por_usuario_id={actor}
                WHERE organizacion_id={org} AND id={id}
                """, token);
            foreach (var line in row.Data.Details)
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE public.detalles_venta SET movimiento_inventario_id={line.MovementId}
                    WHERE organizacion_id={org} AND id={line.Id} AND venta_id={id}
                    """, token);
        }
        else
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.ventas SET estado='cancelado',estado_cumplimiento='no_aplica',
                    fecha_cancelacion={e.At},cancelado_por_usuario_id={actor},motivo_cancelacion={e.Reason},
                    modificado_por_usuario_id={actor} WHERE organizacion_id={org} AND id={id}
                """, token);
        await AppendEventAsync(org, actor, "venta", row, token);
    }

    private async Task SaveCostAsync(Guid org, Guid actor, Trade<CostEntry> row, CancellationToken token)
    {
        var c = row.Data.Cost;
        var e = row.History[^1];
        if (row.Version == 1)
        {
            var category = await database.Database.SqlQuery<Guid>($"""
                SELECT id AS "Value" FROM public.categorias_costo WHERE organizacion_id={org}
                    AND categoria_canonica={c.Category} AND esta_activo ORDER BY es_predeterminada_sistema DESC,id LIMIT 1
                """).SingleOrDefaultAsync(token);
            if (category == Guid.Empty)
            {
                category = Guid.CreateVersion7();
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO public.categorias_costo (id,organizacion_id,codigo,nombre,categoria_canonica,
                        es_predeterminada_sistema,creado_por_usuario_id)
                    VALUES ({category},{org},{c.Category},{c.Category.Replace('_',' ')},{c.Category},true,{actor})
                    """, token);
            }
            Guid? worker = null;
            if (row.Data.WorkerIndex is int index)
                worker = await database.Database.SqlQuery<Guid>($"""
                    SELECT id AS "Value" FROM public.mano_obra_labor WHERE organizacion_id={org}
                      AND labor_campo_id={c.ActivityId} AND numero_linea={index}
                    """).SingleAsync(token);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO public.costos_operativos (id,organizacion_id,categoria_costo_id,unidad_productiva_id,
                    ciclo_produccion_id,labor_campo_id,mano_obra_labor_id,tipo_asiento,reversion_de_costo_id,estado,
                    fecha_incurrido,descripcion,monto,codigo_moneda,usuario_responsable_id,creado_por_usuario_id)
                VALUES ({row.Id},{org},{category},{c.UnitId},{c.CycleId},{c.ActivityId},{worker},
                    {(row.Data.ReversalOf.HasValue ? "reversion" : "cargo")},{row.Data.ReversalOf},'confirmado',
                    {c.Date.ToUniversalTime()},{c.Source},{c.Amount},{c.Currency},{Guid.Parse(c.ResponsibleUserId)},{actor})
                """, token);
        }
        else if (row.State == "revertido")
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.costos_operativos SET estado='revertido',fecha_anulacion={e.At},anulado_por_usuario_id={actor},
                    motivo_anulacion={e.Reason},modificado_por_usuario_id={actor} WHERE organizacion_id={org} AND id={row.Id}
                """, token);
        else
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.costos_operativos SET ciclo_produccion_id={c.CycleId},modificado_por_usuario_id={actor}
                WHERE organizacion_id={org} AND id={row.Id}
                """, token);
        await AppendEventAsync(org, actor, "costo", row, token);
    }
}

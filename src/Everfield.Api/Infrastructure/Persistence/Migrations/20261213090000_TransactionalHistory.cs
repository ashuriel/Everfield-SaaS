using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261213090000_TransactionalHistory")]
public sealed class TransactionalHistory : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE public.mano_obra_labor ADD COLUMN numero_linea integer;
        ALTER TABLE public.insumos_labor ADD COLUMN numero_linea integer;
        ALTER TABLE public.lotes_cosecha ADD COLUMN numero_linea integer, ADD COLUMN categoria text;
        ALTER TABLE public.movimientos_inventario ADD COLUMN orden bigint GENERATED ALWAYS AS IDENTITY,
            ADD COLUMN insumo_labor_id uuid,
            ADD FOREIGN KEY (organizacion_id, insumo_labor_id) REFERENCES public.insumos_labor(organizacion_id, id),
            ADD UNIQUE (organizacion_id, insumo_labor_id);
        CREATE UNIQUE INDEX uq_consumo_insumo ON public.insumos_labor(organizacion_id, movimiento_inventario_id)
            WHERE movimiento_inventario_id IS NOT NULL;

        CREATE TABLE public.eventos_transaccion (
            organizacion_id uuid NOT NULL REFERENCES public.organizaciones(id),
            recurso text NOT NULL CHECK (recurso IN ('cosecha','venta','costo')),
            recurso_id uuid NOT NULL,
            version_fila integer NOT NULL CHECK (version_fila > 0),
            estado text NOT NULL, usuario_actor_id uuid NOT NULL REFERENCES public.usuarios(id),
            fecha_ocurrencia timestamptz NOT NULL, motivo text,
            PRIMARY KEY (organizacion_id, recurso, recurso_id, version_fila)
        );
        -- Preserve recorded business events when upgrading an organization with posted documents.
        -- Do not infer draft edits or cycle assignments without a recorded timestamp.
        INSERT INTO public.eventos_transaccion
        SELECT organizacion_id,'cosecha',id,1,'confirmado',confirmado_por_usuario_id,fecha_confirmacion,NULL
          FROM public.cosechas WHERE fecha_confirmacion IS NOT NULL AND confirmado_por_usuario_id IS NOT NULL
        UNION ALL
        SELECT organizacion_id,'cosecha',id,2,'anulado',anulado_por_usuario_id,fecha_anulacion,motivo_anulacion
          FROM public.cosechas WHERE estado='anulado'
        UNION ALL
        SELECT organizacion_id,'venta',id,1,'confirmado',confirmado_por_usuario_id,fecha_confirmacion,NULL
          FROM public.ventas WHERE fecha_confirmacion IS NOT NULL AND confirmado_por_usuario_id IS NOT NULL
        UNION ALL
        SELECT organizacion_id,'venta',id,2,'cancelado',cancelado_por_usuario_id,fecha_cancelacion,motivo_cancelacion
          FROM public.ventas WHERE estado='cancelado'
        UNION ALL
        SELECT organizacion_id,'costo',id,1,'confirmado',creado_por_usuario_id,fecha_creacion,NULL
          FROM public.costos_operativos WHERE estado IN ('confirmado','revertido')
        UNION ALL
        SELECT organizacion_id,'costo',id,2,'revertido',anulado_por_usuario_id,fecha_anulacion,motivo_anulacion
          FROM public.costos_operativos WHERE estado='revertido';
        CREATE TRIGGER trg_eventos_transaccion_inmutable BEFORE UPDATE OR DELETE ON public.eventos_transaccion
            FOR EACH ROW EXECUTE FUNCTION public.impedir_mutacion();
        GRANT SELECT, INSERT ON public.eventos_transaccion TO app_ejecucion;

        -- Only unposted draft lines can be replaced by an edit.
        CREATE FUNCTION public.validar_reemplazo_lote() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF OLD.movimiento_inventario_id IS NOT NULL OR NOT EXISTS (
                SELECT 1 FROM public.cosechas WHERE organizacion_id = OLD.organizacion_id
                AND id = OLD.cosecha_id AND estado = 'borrador' FOR UPDATE
            ) THEN RAISE EXCEPTION 'El lote no es un borrador' USING ERRCODE = '23514'; END IF;
            RETURN OLD;
        END $$;
        CREATE TRIGGER trg_lotes_solo_borrador BEFORE DELETE ON public.lotes_cosecha
            FOR EACH ROW EXECUTE FUNCTION public.validar_reemplazo_lote();
        REVOKE EXECUTE ON FUNCTION public.validar_reemplazo_lote() FROM PUBLIC;
        GRANT DELETE ON public.lotes_cosecha TO app_ejecucion;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        REVOKE DELETE ON public.lotes_cosecha FROM app_ejecucion;
        DROP TRIGGER trg_lotes_solo_borrador ON public.lotes_cosecha;
        DROP FUNCTION public.validar_reemplazo_lote();
        DROP TABLE public.eventos_transaccion;
        DROP INDEX public.uq_consumo_insumo;
        ALTER TABLE public.movimientos_inventario DROP COLUMN insumo_labor_id, DROP COLUMN orden;
        ALTER TABLE public.lotes_cosecha DROP COLUMN numero_linea, DROP COLUMN categoria;
        ALTER TABLE public.insumos_labor DROP COLUMN numero_linea;
        ALTER TABLE public.mano_obra_labor DROP COLUMN numero_linea;
        """);
}

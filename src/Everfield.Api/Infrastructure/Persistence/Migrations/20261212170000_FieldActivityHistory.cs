using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212170000_FieldActivityHistory")]
public sealed class FieldActivityHistory : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE public.eventos_labor (
                organizacion_id uuid NOT NULL,
                labor_campo_id uuid NOT NULL,
                version_fila integer NOT NULL CHECK (version_fila > 0),
                usuario_actor_id uuid NOT NULL REFERENCES public.usuarios(id),
                estado text NOT NULL,
                fecha_ocurrencia timestamptz NOT NULL DEFAULT now(),
                fecha_labor timestamptz,
                tipo_labor text NOT NULL,
                PRIMARY KEY (organizacion_id, labor_campo_id, version_fila),
                FOREIGN KEY (organizacion_id, labor_campo_id) REFERENCES public.labores_campo(organizacion_id, id)
            );
            CREATE FUNCTION public.registrar_evento_labor()
            RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
            BEGIN
                INSERT INTO public.eventos_labor
                    (organizacion_id, labor_campo_id, version_fila, usuario_actor_id, estado, fecha_labor, tipo_labor)
                VALUES (NEW.organizacion_id, NEW.id, NEW.version_fila,
                    COALESCE(NULLIF(current_setting('app.usuario_id', true), '')::uuid, NEW.usuario_actor_id),
                    NEW.estado, COALESCE(NEW.fecha_inicio_real, NEW.fecha_inicio_planificada), NEW.tipo_labor);
                RETURN NEW;
            END;
            $$;
            CREATE TRIGGER trg_labores_campo__registrar_evento
                AFTER INSERT OR UPDATE ON public.labores_campo
                FOR EACH ROW EXECUTE FUNCTION public.registrar_evento_labor();
            CREATE TRIGGER trg_eventos_labor__inmutable
                BEFORE UPDATE OR DELETE ON public.eventos_labor
                FOR EACH ROW EXECUTE FUNCTION public.impedir_mutacion();
            CREATE TRIGGER trg_eventos_labor__sin_truncar
                BEFORE TRUNCATE ON public.eventos_labor
                FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_mutacion();
            REVOKE EXECUTE ON FUNCTION public.registrar_evento_labor() FROM PUBLIC;
            GRANT SELECT ON public.eventos_labor TO app_ejecucion;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TRIGGER trg_labores_campo__registrar_evento ON public.labores_campo;
            DROP FUNCTION public.registrar_evento_labor();
            DROP TABLE public.eventos_labor;
            """);
    }
}

using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212120000_FarmScopeAssignments")]
public sealed class FarmScopeAssignments : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            INSERT INTO public.roles (id, codigo, nombre, descripcion, es_asignable)
            VALUES ('0193a000-0000-7000-8000-000000000003', 'farm_manager', 'Encargado de finca',
                    'Operación agrícola limitada a las fincas asignadas.', true);

            CREATE TABLE public.alcances_finca_membresia (
                organizacion_id uuid NOT NULL,
                membresia_id uuid NOT NULL,
                version_fila integer NOT NULL DEFAULT 0 CHECK (version_fila >= 0),
                PRIMARY KEY (organizacion_id, membresia_id),
                FOREIGN KEY (organizacion_id, membresia_id)
                    REFERENCES public.membresias_organizacion (organizacion_id, id)
            );

            CREATE TABLE public.permisos_finca_membresia (
                organizacion_id uuid NOT NULL,
                membresia_id uuid NOT NULL,
                finca_id uuid NOT NULL,
                puede_reabrir boolean NOT NULL DEFAULT false,
                PRIMARY KEY (organizacion_id, membresia_id, finca_id),
                FOREIGN KEY (organizacion_id, membresia_id)
                    REFERENCES public.alcances_finca_membresia (organizacion_id, membresia_id),
                FOREIGN KEY (organizacion_id, finca_id)
                    REFERENCES public.fincas (organizacion_id, id)
            );

            CREATE FUNCTION public.validar_encargado_finca()
            RETURNS trigger
            LANGUAGE plpgsql
            SET search_path = pg_catalog
            AS $$
            BEGIN
                PERFORM 1 FROM public.membresias_organizacion AS m
                    JOIN public.roles AS r ON r.id = m.rol_id
                    WHERE m.organizacion_id = NEW.organizacion_id
                      AND m.id = NEW.membresia_id AND m.estado = 'activo'
                      AND r.codigo = 'farm_manager'
                    FOR SHARE OF m;
                IF NOT FOUND THEN
                    RAISE EXCEPTION 'El alcance de finca requiere un encargado activo'
                        USING ERRCODE = '23514';
                END IF;
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER trg_permisos_finca_validar_encargado
                BEFORE INSERT OR UPDATE ON public.permisos_finca_membresia
                FOR EACH ROW EXECUTE FUNCTION public.validar_encargado_finca();

            CREATE FUNCTION public.revocar_permisos_finca()
            RETURNS trigger
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = pg_catalog
            AS $$
            BEGIN
                DELETE FROM public.permisos_finca_membresia
                    WHERE organizacion_id = OLD.organizacion_id AND membresia_id = OLD.id;
                UPDATE public.alcances_finca_membresia SET version_fila = version_fila + 1
                    WHERE organizacion_id = OLD.organizacion_id AND membresia_id = OLD.id;
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER trg_membresias_revocar_permisos_finca
                AFTER UPDATE OF rol_id, estado ON public.membresias_organizacion
                FOR EACH ROW WHEN (OLD.rol_id IS DISTINCT FROM NEW.rol_id
                                 OR (OLD.estado = 'activo' AND NEW.estado <> 'activo'))
                EXECUTE FUNCTION public.revocar_permisos_finca();

            REVOKE EXECUTE ON FUNCTION public.validar_encargado_finca(),
                public.revocar_permisos_finca() FROM PUBLIC;
            GRANT SELECT, INSERT ON public.alcances_finca_membresia TO app_ejecucion;
            GRANT UPDATE (version_fila) ON public.alcances_finca_membresia TO app_ejecucion;
            GRANT SELECT, INSERT, DELETE ON public.permisos_finca_membresia TO app_ejecucion;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TRIGGER trg_membresias_revocar_permisos_finca ON public.membresias_organizacion;
            DROP TABLE public.permisos_finca_membresia, public.alcances_finca_membresia;
            DROP FUNCTION public.revocar_permisos_finca(), public.validar_encargado_finca();
            DELETE FROM public.roles WHERE codigo = 'farm_manager';
            """);
    }
}

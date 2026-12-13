using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212180000_ProvisionFarmStockLocations")]
public sealed class ProvisionFarmStockLocations : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            INSERT INTO public.ubicaciones_inventario (
                organizacion_id, finca_id, codigo, nombre, es_predeterminada, esta_activo,
                origen_datos, creado_por_usuario_id)
            SELECT f.organizacion_id, f.id, 'f_' || replace(f.id::text, '-', ''), 'Principal',
                true, f.esta_activo, 'derivado_sistema', f.usuario_responsable_id
            FROM public.fincas f
            WHERE NOT EXISTS (
                SELECT 1 FROM public.ubicaciones_inventario u
                WHERE u.organizacion_id = f.organizacion_id AND u.finca_id = f.id
                  AND u.es_predeterminada AND (u.esta_activo OR NOT f.esta_activo)
            );

            CREATE FUNCTION public.aprovisionar_ubicacion_de_nueva_finca()
            RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
            BEGIN
                INSERT INTO public.ubicaciones_inventario (
                    organizacion_id, finca_id, codigo, nombre, es_predeterminada, esta_activo,
                    origen_datos, creado_por_usuario_id)
                VALUES (NEW.organizacion_id, NEW.id, 'f_' || replace(NEW.id::text, '-', ''), 'Principal',
                    true, NEW.esta_activo, 'derivado_sistema', NEW.usuario_responsable_id);
                RETURN NEW;
            END;
            $$;
            CREATE TRIGGER trg_fincas__aprovisionar_ubicacion
                AFTER INSERT ON public.fincas
                FOR EACH ROW EXECUTE FUNCTION public.aprovisionar_ubicacion_de_nueva_finca();
            REVOKE EXECUTE ON FUNCTION public.aprovisionar_ubicacion_de_nueva_finca() FROM PUBLIC;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Keep provisioned locations because inventory may already reference them.
        migrationBuilder.Sql("""
            DROP TRIGGER trg_fincas__aprovisionar_ubicacion ON public.fincas;
            DROP FUNCTION public.aprovisionar_ubicacion_de_nueva_finca();
            """);
    }
}

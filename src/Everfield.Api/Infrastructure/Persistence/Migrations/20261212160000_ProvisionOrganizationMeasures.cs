using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212160000_ProvisionOrganizationMeasures")]
public sealed class ProvisionOrganizationMeasures : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DO $provision$
            BEGIN
                PERFORM public.aprovisionar_unidades_estandar(id) FROM public.organizaciones ORDER BY id;
            END
            $provision$;

            CREATE FUNCTION public.aprovisionar_medidas_de_nueva_organizacion()
            RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
            BEGIN
                PERFORM public.aprovisionar_unidades_estandar(NEW.id);
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER trg_organizaciones__aprovisionar_medidas
                AFTER INSERT ON public.organizaciones
                FOR EACH ROW EXECUTE FUNCTION public.aprovisionar_medidas_de_nueva_organizacion();
            REVOKE EXECUTE ON FUNCTION public.aprovisionar_medidas_de_nueva_organizacion() FROM PUBLIC;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TRIGGER trg_organizaciones__aprovisionar_medidas ON public.organizaciones;
            DROP FUNCTION public.aprovisionar_medidas_de_nueva_organizacion();
            """);
    }
}

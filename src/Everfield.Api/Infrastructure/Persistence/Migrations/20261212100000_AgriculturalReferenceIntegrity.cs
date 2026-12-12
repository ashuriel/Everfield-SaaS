using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212100000_AgriculturalReferenceIntegrity")]
public sealed class AgriculturalReferenceIntegrity : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE public.unidades_productivas
                ADD CONSTRAINT uq_unidades_productivas_org_finca_id UNIQUE (organizacion_id, finca_id, id),
                ADD CONSTRAINT fk_unidades_productivas_padre_misma_finca
                    FOREIGN KEY (organizacion_id, finca_id, unidad_padre_id)
                    REFERENCES public.unidades_productivas (organizacion_id, finca_id, id);

            ALTER TABLE public.variedades_cultivo
                ADD CONSTRAINT uq_variedades_cultivo_org_cultivo_id UNIQUE (organizacion_id, cultivo_id, id);

            ALTER TABLE public.cultivos_unidad_ciclo
                ADD CONSTRAINT fk_cultivos_unidad_ciclo_variedad_del_cultivo
                    FOREIGN KEY (organizacion_id, cultivo_id, variedad_cultivo_id)
                    REFERENCES public.variedades_cultivo (organizacion_id, cultivo_id, id);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE public.cultivos_unidad_ciclo
                DROP CONSTRAINT fk_cultivos_unidad_ciclo_variedad_del_cultivo;
            ALTER TABLE public.variedades_cultivo
                DROP CONSTRAINT uq_variedades_cultivo_org_cultivo_id;
            ALTER TABLE public.unidades_productivas
                DROP CONSTRAINT fk_unidades_productivas_padre_misma_finca,
                DROP CONSTRAINT uq_unidades_productivas_org_finca_id;
            """);
    }
}

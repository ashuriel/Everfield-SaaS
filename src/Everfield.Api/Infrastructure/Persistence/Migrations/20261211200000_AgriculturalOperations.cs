using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261211200000_AgriculturalOperations")]
public sealed class AgriculturalOperations : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Keep the reviewed PostgreSQL constraints, triggers and privileges in one frozen resource.
        const string resource = "Everfield.Api.Infrastructure.Persistence.Migrations.AgriculturalOperations.sql";
        using var stream = typeof(AgriculturalOperations).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"Missing migration resource: {resource}");
        using var reader = new StreamReader(stream);
        migrationBuilder.Sql(reader.ReadToEnd());
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TABLE public.evidencias_operacion, public.incidencias_operativas,
                public.mano_obra_labor, public.insumos_labor, public.labores_campo,
                public.cultivos_unidad_ciclo, public.eventos_estado_ciclo, public.unidades_ciclo,
                public.ciclos_produccion, public.variedades_cultivo, public.cultivos,
                public.unidades_productivas, public.fincas, public.unidades_medida,
                public.estandares_medida, public.lotes_importacion, public.adjuntos;
            DROP FUNCTION public.registrar_estado_ciclo(), public.preparar_cambio_estado_ciclo(),
                public.aprovisionar_unidades_estandar(uuid);
            """);
    }
}

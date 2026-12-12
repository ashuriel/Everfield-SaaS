using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212140000_AgriculturalTransactions")]
public sealed class AgriculturalTransactions : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        const string resource = "Everfield.Api.Infrastructure.Persistence.Migrations.AgriculturalTransactions.sql";
        using var stream = typeof(AgriculturalTransactions).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"Missing migration resource: {resource}");
        using var reader = new StreamReader(stream);
        migrationBuilder.Sql(reader.ReadToEnd());
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE public.insumos_labor
                DROP CONSTRAINT fk_insumos_labor_articulo_catalogo_id,
                DROP CONSTRAINT fk_insumos_labor_movimiento_inventario_id,
                DROP CONSTRAINT fk_insumos_labor_saldo,
                DROP COLUMN saldo_inventario_id;
            DROP TABLE public.detalles_venta, public.ventas, public.compradores,
                public.costos_operativos, public.categorias_costo, public.movimientos_inventario,
                public.saldos_inventario, public.lotes_cosecha, public.cosechas,
                public.articulos_catalogo, public.ubicaciones_inventario;
            ALTER TABLE public.mano_obra_labor DROP CONSTRAINT uq_mano_obra_labor_org_labor_id;
            """);
    }
}

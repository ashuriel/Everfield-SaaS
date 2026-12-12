using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212110000_FieldWorkResponsibleMember")]
public sealed class FieldWorkResponsibleMember : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE public.labores_campo
                ADD COLUMN usuario_responsable_id uuid,
                ADD CONSTRAINT fk_labores_campo_responsable_membresia
                    FOREIGN KEY (organizacion_id, usuario_responsable_id)
                    REFERENCES public.membresias_organizacion (organizacion_id, usuario_id);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE public.labores_campo
                DROP CONSTRAINT fk_labores_campo_responsable_membresia,
                DROP COLUMN usuario_responsable_id;
            """);
    }
}

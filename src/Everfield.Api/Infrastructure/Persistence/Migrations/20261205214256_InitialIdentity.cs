using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Everfield.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InitialIdentity : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            const string resource = "Everfield.Api.Infrastructure.Persistence.Migrations.InitialIdentity.sql";
            using var stream = typeof(InitialIdentity).Assembly.GetManifestResourceStream(resource)
                ?? throw new InvalidOperationException($"Missing migration resource: {resource}");
            using var reader = new StreamReader(stream);
            migrationBuilder.Sql(reader.ReadToEnd());
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP TABLE public.auditoria_membresias, public.membresias_organizacion,
                    public.permisos_rol, public.permisos, public.roles, public.sesiones_usuario,
                    public.organizaciones, public.usuarios;
                DROP FUNCTION public.impedir_mutacion(), public.actualizar_fecha_modificacion(),
                    public.actualizar_fila();
                """);
        }
    }
}

using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212150000_FarmScopeAudit")]
public sealed class FarmScopeAudit : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE public.auditoria_alcances_finca (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                organizacion_id uuid NOT NULL,
                membresia_id uuid NOT NULL,
                usuario_actor_id uuid NOT NULL,
                version_nueva integer NOT NULL CHECK (version_nueva > 0),
                permisos_anteriores jsonb NOT NULL CHECK (jsonb_typeof(permisos_anteriores) = 'array'),
                permisos_nuevos jsonb NOT NULL CHECK (jsonb_typeof(permisos_nuevos) = 'array'),
                fecha_ocurrencia timestamptz NOT NULL DEFAULT now(),
                UNIQUE (organizacion_id, membresia_id, version_nueva),
                FOREIGN KEY (organizacion_id, membresia_id)
                    REFERENCES public.membresias_organizacion (organizacion_id, id),
                FOREIGN KEY (organizacion_id, usuario_actor_id)
                    REFERENCES public.membresias_organizacion (organizacion_id, usuario_id)
            );
            CREATE TRIGGER trg_auditoria_alcances_finca__inmutable
                BEFORE UPDATE OR DELETE ON public.auditoria_alcances_finca
                FOR EACH ROW EXECUTE FUNCTION public.impedir_mutacion();
            CREATE TRIGGER trg_auditoria_alcances_finca__sin_truncar
                BEFORE TRUNCATE ON public.auditoria_alcances_finca
                FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_mutacion();
            GRANT SELECT, INSERT ON public.auditoria_alcances_finca TO app_ejecucion;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DROP TABLE public.auditoria_alcances_finca;");
    }
}

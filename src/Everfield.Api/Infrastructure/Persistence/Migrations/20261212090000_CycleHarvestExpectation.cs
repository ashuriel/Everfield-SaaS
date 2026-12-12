using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212090000_CycleHarvestExpectation")]
public sealed class CycleHarvestExpectation : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE public.ciclos_produccion
                ADD COLUMN espera_cosecha boolean NOT NULL DEFAULT true,
                ADD CONSTRAINT ck_ciclos_produccion_estado_cosecha
                    CHECK (espera_cosecha OR estado NOT IN ('en_cosecha', 'cosechado'));

            CREATE FUNCTION public.validar_cierre_segun_cosecha()
            RETURNS trigger
            LANGUAGE plpgsql
            SET search_path = pg_catalog
            AS $$
            BEGIN
                IF OLD.estado = 'activo' AND NEW.estado = 'cerrado'
                    AND (OLD.espera_cosecha OR NEW.espera_cosecha) THEN
                    RAISE EXCEPTION 'Un ciclo con cosecha prevista debe pasar por cosechado antes de cerrar'
                        USING ERRCODE = '23514';
                END IF;
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER trg_ciclos_produccion__validar_cierre_segun_cosecha
                BEFORE UPDATE OF estado ON public.ciclos_produccion
                FOR EACH ROW EXECUTE FUNCTION public.validar_cierre_segun_cosecha();

            REVOKE EXECUTE ON FUNCTION public.validar_cierre_segun_cosecha() FROM PUBLIC;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TRIGGER trg_ciclos_produccion__validar_cierre_segun_cosecha ON public.ciclos_produccion;
            DROP FUNCTION public.validar_cierre_segun_cosecha();
            ALTER TABLE public.ciclos_produccion
                DROP CONSTRAINT ck_ciclos_produccion_estado_cosecha,
                DROP COLUMN espera_cosecha;
            """);
    }
}

using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Everfield.Api.Infrastructure.Persistence.Migrations;

[DbContext(typeof(EverfieldDbContext))]
[Migration("20261212130000_TransactionIdempotencyKeys")]
public sealed class TransactionIdempotencyKeys : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE public.claves_idempotencia (
                id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
                organizacion_id      uuid        NOT NULL,
                operacion            text        NOT NULL,
                clave_idempotencia      text        NOT NULL,
                hash_solicitud         bytea       NOT NULL,
                solicitado_por_usuario_id uuid        NOT NULL,
                estado               text        NOT NULL DEFAULT 'en_progreso',
                bloqueado_hasta         timestamptz NULL,
                codigo_estado_respuesta smallint    NULL,
                cuerpo_respuesta        jsonb       NULL,
                tipo_recurso        text        NULL,
                recurso_id          uuid        NULL,
                fecha_creacion           timestamptz NOT NULL DEFAULT now(),
                fecha_completado         timestamptz NULL,
                fecha_expiracion           timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
                CONSTRAINT pk_claves_idempotencia PRIMARY KEY (id),
                CONSTRAINT uq_claves_idempotencia__organizacion_id_id UNIQUE (organizacion_id, id),
                CONSTRAINT uq_claves_idempotencia__org_operacion_clave
                    UNIQUE (organizacion_id, operacion, clave_idempotencia),
                CONSTRAINT fk_claves_idempotencia__organizaciones
                    FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones (id) ON DELETE RESTRICT,
                CONSTRAINT fk_claves_idempotencia__usuarios_solic_por
                    FOREIGN KEY (solicitado_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
                CONSTRAINT ck_claves_idempotencia__operacion
                    CHECK (operacion ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$' AND length(operacion) <= 128),
                CONSTRAINT ck_claves_idempotencia__clave
                    CHECK (clave_idempotencia ~ '^[\x21-\x7E]{8,255}$' AND strpos(clave_idempotencia, ',') = 0),
                CONSTRAINT ck_claves_idempotencia__largo_hash_solicitud
                    CHECK (octet_length(hash_solicitud) = 32),
                CONSTRAINT ck_claves_idempotencia__estado
                    CHECK (estado IN ('en_progreso', 'completado', 'fallido')),
                CONSTRAINT ck_claves_idempotencia__lease
                    CHECK (estado <> 'en_progreso' OR bloqueado_hasta IS NOT NULL),
                CONSTRAINT ck_claves_idempotencia__codigo_estado_respuesta
                    CHECK (codigo_estado_respuesta IS NULL OR codigo_estado_respuesta BETWEEN 100 AND 599),
                CONSTRAINT ck_claves_idempotencia__completed
                    CHECK (estado <> 'completado' OR codigo_estado_respuesta IS NOT NULL),
                CONSTRAINT ck_claves_idempotencia__fecha_completado
                    CHECK ((estado = 'en_progreso') = (fecha_completado IS NULL)),
                CONSTRAINT ck_claves_idempotencia__tipo_recurso
                    CHECK (tipo_recurso IS NULL OR tipo_recurso ~ '^[a-z][a-z0-9_]{1,62}$'),
                CONSTRAINT ck_claves_idempotencia__expiry
                    CHECK (fecha_expiracion > fecha_creacion)
            );

            CREATE INDEX ix_claves_idempotencia__fecha_expiracion
                ON public.claves_idempotencia (fecha_expiracion);

            GRANT SELECT, INSERT ON public.claves_idempotencia TO app_ejecucion;
            GRANT UPDATE (estado, bloqueado_hasta, codigo_estado_respuesta, cuerpo_respuesta,
                tipo_recurso, recurso_id, fecha_completado) ON public.claves_idempotencia TO app_ejecucion;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DROP TABLE public.claves_idempotencia;");
    }
}

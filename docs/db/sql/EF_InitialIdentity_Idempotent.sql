CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261205214256_InitialIdentity') THEN
    -- KAN-23: first eight identity and organization tables (frozen at migration creation).

    -- Mantiene fecha_modificacion y version_fila en cada UPDATE (fuente de verdad del ETag).
    CREATE OR REPLACE FUNCTION public.actualizar_fila()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
        NEW.fecha_modificacion  := now();
        NEW.version_fila := OLD.version_fila + 1;
        RETURN NEW;
    END;
    $$;

    -- Variante para tablas sin version_fila (catálogos).
    CREATE OR REPLACE FUNCTION public.actualizar_fecha_modificacion()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
        NEW.fecha_modificacion := now();
        RETURN NEW;
    END;
    $$;

    -- Bloquea UPDATE y DELETE en tablas de auditoría (solo inserción).
    CREATE OR REPLACE FUNCTION public.impedir_mutacion()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
        RAISE EXCEPTION 'La tabla % es de solo inserción', TG_TABLE_NAME
            USING ERRCODE = 'insufficient_privilege';
    END;
    $$;

    -- ---------------------------------------------------------------------
    -- usuarios
    -- ---------------------------------------------------------------------
    CREATE TABLE public.usuarios (
        id                       uuid        NOT NULL DEFAULT gen_random_uuid(),
        nombre_usuario                text        NOT NULL,
        nombre_usuario_normalizado     text        NOT NULL,
        correo                    text        NULL,
        correo_normalizado         text        NULL,
        correo_confirmado          boolean     NOT NULL DEFAULT false,
        numero_telefono             text        NULL,
        telefono_confirmado   boolean     NOT NULL DEFAULT false,
        nombre_visible             text        NOT NULL,
        hash_contrasena            text        NULL,
        sello_seguridad           text        NOT NULL DEFAULT gen_random_uuid()::text,
        mfa_habilitado       boolean     NOT NULL DEFAULT false,
        bloqueo_habilitado          boolean     NOT NULL DEFAULT true,
        fin_bloqueo              timestamptz NULL,
        conteo_intentos_fallidos      integer     NOT NULL DEFAULT 0,
        estado                   text        NOT NULL DEFAULT 'activo',
        fecha_deshabilitacion              timestamptz NULL,
        es_personal_plataforma        boolean     NOT NULL DEFAULT false,
        puede_crear_organizaciones boolean     NOT NULL DEFAULT false,
        fecha_ultimo_acceso            timestamptz NULL,
        version_fila              integer     NOT NULL DEFAULT 1,
        fecha_creacion               timestamptz NOT NULL DEFAULT now(),
        fecha_modificacion               timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_usuarios PRIMARY KEY (id),
        CONSTRAINT uq_usuarios__nombre_usuario_normalizado UNIQUE (nombre_usuario_normalizado),
        CONSTRAINT ck_usuarios__nombre_usuario_format
            CHECK (length(nombre_usuario) BETWEEN 3 AND 256 AND nombre_usuario ~ '^[A-Za-z0-9._@+-]+$'),
        CONSTRAINT ck_usuarios__nombre_usuario_normalizado_not_blank
            CHECK (length(nombre_usuario_normalizado) BETWEEN 3 AND 256),
        CONSTRAINT ck_usuarios__correo_format
            CHECK (correo IS NULL OR (length(correo) <= 320 AND position('@' IN correo) > 1)),
        CONSTRAINT ck_usuarios__correo_normalizado_pairing
            CHECK ((correo IS NULL) = (correo_normalizado IS NULL)),
        CONSTRAINT ck_usuarios__telefono_e164
            CHECK (numero_telefono IS NULL OR numero_telefono ~ '^\+[1-9][0-9]{6,14}$'),
        CONSTRAINT ck_usuarios__nombre_visible
            CHECK (length(nombre_visible) BETWEEN 1 AND 200 AND nombre_visible = btrim(nombre_visible)),
        CONSTRAINT ck_usuarios__sello_seguridad_not_blank
            CHECK (length(sello_seguridad) > 0),
        CONSTRAINT ck_usuarios__conteo_intentos_fallidos
            CHECK (conteo_intentos_fallidos >= 0),
        CONSTRAINT ck_usuarios__estado
            CHECK (estado IN ('activo', 'deshabilitado')),
        CONSTRAINT ck_usuarios__fecha_deshabilitacion
            CHECK ((estado = 'deshabilitado') = (fecha_deshabilitacion IS NOT NULL)),
        CONSTRAINT ck_usuarios__staff_requires_mfa
            CHECK (NOT es_personal_plataforma OR mfa_habilitado),
        CONSTRAINT ck_usuarios__version_fila
            CHECK (version_fila >= 1)
    );

    CREATE UNIQUE INDEX uq_usuarios__correo_normalizado
        ON public.usuarios (correo_normalizado)
        WHERE correo_normalizado IS NOT NULL;

    CREATE TRIGGER trg_usuarios__actualizar
        BEFORE UPDATE ON public.usuarios
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();

    COMMENT ON TABLE public.usuarios IS
        'Identidad global del usuario, independiente de las organizaciones (FR-001, SEC-001).';

    -- ---------------------------------------------------------------------
    -- sesiones_usuario
    -- ---------------------------------------------------------------------
    CREATE TABLE public.sesiones_usuario (
        id                uuid        NOT NULL DEFAULT gen_random_uuid(),
        usuario_id           uuid        NOT NULL,
        hash_token        bytea       NOT NULL,
        ticket_sesion            bytea       NOT NULL,
        fecha_creacion        timestamptz NOT NULL DEFAULT now(),
        fecha_ultima_renovacion   timestamptz NULL,
        fecha_expiracion        timestamptz NOT NULL,
        fecha_revocacion        timestamptz NULL,
        motivo_revocacion text        NULL,
        ip_cliente         inet        NULL,
        agente_usuario        text        NULL,
        CONSTRAINT pk_sesiones_usuario PRIMARY KEY (id),
        CONSTRAINT uq_sesiones_usuario__hash_token UNIQUE (hash_token),
        CONSTRAINT fk_sesiones_usuario__usuarios
            FOREIGN KEY (usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_sesiones_usuario__largo_hash_token
            CHECK (octet_length(hash_token) = 32),
        CONSTRAINT ck_sesiones_usuario__ticket_sesion_length
            CHECK (octet_length(ticket_sesion) BETWEEN 1 AND 16384),
        CONSTRAINT ck_sesiones_usuario__expiry
            CHECK (fecha_expiracion > fecha_creacion),
        CONSTRAINT ck_sesiones_usuario__revocation_pairing
            CHECK ((fecha_revocacion IS NULL) = (motivo_revocacion IS NULL)),
        CONSTRAINT ck_sesiones_usuario__motivo_revocacion
            CHECK (motivo_revocacion IS NULL OR motivo_revocacion IN
                ('cierre_sesion', 'usuario_deshabilitado', 'cambio_contrasena', 'revocado_admin', 'evento_seguridad')),
        CONSTRAINT ck_sesiones_usuario__agente_usuario_length
            CHECK (agente_usuario IS NULL OR length(agente_usuario) <= 512)
    );

    CREATE INDEX ix_sesiones_usuario__usuario_id_activo
        ON public.sesiones_usuario (usuario_id)
        WHERE fecha_revocacion IS NULL;

    CREATE INDEX ix_sesiones_usuario__fecha_expiracion
        ON public.sesiones_usuario (fecha_expiracion);

    COMMENT ON TABLE public.sesiones_usuario IS
        'Sesiones revocables en servidor (ITicketStore de la cookie __Host-Everfield.Session).';

    -- ---------------------------------------------------------------------
    -- organizaciones (directorio de tenants)
    -- ---------------------------------------------------------------------
    CREATE TABLE public.organizaciones (
        id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
        nombre               text        NOT NULL,
        tipo_organizacion  text        NOT NULL DEFAULT 'productor',
        estado             text        NOT NULL DEFAULT 'activo',
        fecha_suspension       timestamptz NULL,
        fecha_cierre          timestamptz NULL,
        estado_configuracion       text        NOT NULL DEFAULT 'borrador',
        fecha_configuracion_completada timestamptz NULL,
        codigo_pais       char(2)     NOT NULL DEFAULT 'DO',
        zona_horaria          text        NOT NULL DEFAULT 'America/Santo_Domingo',
        moneda_predeterminada   char(3)     NOT NULL DEFAULT 'DOP',
        modo_tenancy       text        NOT NULL DEFAULT 'compartido',
        ubicacion_datos      text        NOT NULL DEFAULT 'compartido-base',
        version_esquema     text        NULL,
        codigo_plan          text        NULL,
        creado_por_usuario_id uuid        NOT NULL,
        version_fila        integer     NOT NULL DEFAULT 1,
        fecha_creacion         timestamptz NOT NULL DEFAULT now(),
        fecha_modificacion         timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_organizaciones PRIMARY KEY (id),
        CONSTRAINT fk_organizaciones__usuarios_creado_por
            FOREIGN KEY (creado_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_organizaciones__nombre
            CHECK (length(nombre) BETWEEN 1 AND 200 AND nombre = btrim(nombre)),
        CONSTRAINT ck_organizaciones__tipo_organizacion
            CHECK (tipo_organizacion IN ('productor', 'agroempresa', 'asociacion', 'cooperativa', 'distribuidor')),
        CONSTRAINT ck_organizaciones__estado
            CHECK (estado IN ('activo', 'suspendido', 'cerrado')),
        CONSTRAINT ck_organizaciones__fecha_suspension
            CHECK (estado <> 'suspendido' OR fecha_suspension IS NOT NULL),
        CONSTRAINT ck_organizaciones__fecha_cierre
            CHECK (estado <> 'cerrado' OR fecha_cierre IS NOT NULL),
        CONSTRAINT ck_organizaciones__estado_configuracion
            CHECK (estado_configuracion IN ('borrador', 'completado')),
        CONSTRAINT ck_organizaciones__fecha_configuracion_completada
            CHECK ((estado_configuracion = 'completado') = (fecha_configuracion_completada IS NOT NULL)),
        CONSTRAINT ck_organizaciones__codigo_pais
            CHECK (codigo_pais ~ '^[A-Z]{2}$'),
        CONSTRAINT ck_organizaciones__zona_horaria
            CHECK (length(zona_horaria) BETWEEN 1 AND 64),
        CONSTRAINT ck_organizaciones__moneda_predeterminada
            CHECK (moneda_predeterminada ~ '^[A-Z]{3}$'),
        CONSTRAINT ck_organizaciones__modo_tenancy
            CHECK (modo_tenancy IN ('compartido', 'dedicado')),
        CONSTRAINT ck_organizaciones__ubicacion_datos
            CHECK (ubicacion_datos ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
        CONSTRAINT ck_organizaciones__codigo_plan
            CHECK (codigo_plan IS NULL OR codigo_plan ~ '^[a-z][a-z0-9_]{1,62}$'),
        CONSTRAINT ck_organizaciones__version_fila
            CHECK (version_fila >= 1)
    );

    CREATE INDEX ix_organizaciones__creado_por_usuario_id
        ON public.organizaciones (creado_por_usuario_id);

    CREATE INDEX ix_organizaciones__ubicacion_datos_silo
        ON public.organizaciones (ubicacion_datos)
        WHERE modo_tenancy = 'dedicado';

    CREATE TRIGGER trg_organizaciones__actualizar
        BEFORE UPDATE ON public.organizaciones
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();

    COMMENT ON TABLE public.organizaciones IS
        'Directorio de tenants: estado, tipo, setup mínimo y ubicación lógica de datos (FR-002, FR-007, SAD §6).';
    COMMENT ON COLUMN public.organizaciones.ubicacion_datos IS
        'Clave lógica resuelta por el Tenant Resolver contra el gestor de secretos. Nunca una cadena de conexión.';

    -- ---------------------------------------------------------------------
    -- roles, permisos, permisos_rol (catálogos globales)
    -- ---------------------------------------------------------------------
    CREATE TABLE public.roles (
        id            uuid        NOT NULL DEFAULT gen_random_uuid(),
        codigo          text        NOT NULL,
        nombre          text        NOT NULL,
        descripcion   text        NULL,
        es_asignable boolean     NOT NULL DEFAULT true,
        fecha_creacion    timestamptz NOT NULL DEFAULT now(),
        fecha_modificacion    timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_roles PRIMARY KEY (id),
        CONSTRAINT uq_roles__codigo UNIQUE (codigo),
        CONSTRAINT ck_roles__codigo CHECK (codigo ~ '^[a-z][a-z0-9_]{1,62}$'),
        CONSTRAINT ck_roles__nombre CHECK (length(nombre) BETWEEN 1 AND 100),
        CONSTRAINT ck_roles__descripcion CHECK (descripcion IS NULL OR length(descripcion) <= 1000)
    );

    CREATE TRIGGER trg_roles__actualizar
        BEFORE UPDATE ON public.roles
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha_modificacion();

    CREATE TABLE public.permisos (
        id          uuid        NOT NULL DEFAULT gen_random_uuid(),
        codigo        text        NOT NULL,
        modulo      text        NOT NULL,
        descripcion text        NULL,
        fecha_creacion  timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_permisos PRIMARY KEY (id),
        CONSTRAINT uq_permisos__codigo UNIQUE (codigo),
        CONSTRAINT ck_permisos__codigo
            CHECK (codigo ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$' AND length(codigo) <= 128),
        CONSTRAINT ck_permisos__modulo CHECK (modulo ~ '^[a-z][a-z0-9_]{1,62}$'),
        CONSTRAINT ck_permisos__descripcion CHECK (descripcion IS NULL OR length(descripcion) <= 1000)
    );

    CREATE TABLE public.permisos_rol (
        rol_id       uuid        NOT NULL,
        permiso_id uuid        NOT NULL,
        fecha_creacion    timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_permisos_rol PRIMARY KEY (rol_id, permiso_id),
        CONSTRAINT fk_permisos_rol__roles
            FOREIGN KEY (rol_id) REFERENCES public.roles (id) ON DELETE CASCADE,
        CONSTRAINT fk_permisos_rol__permisos
            FOREIGN KEY (permiso_id) REFERENCES public.permisos (id) ON DELETE CASCADE
    );

    CREATE INDEX ix_permisos_rol__permiso_id
        ON public.permisos_rol (permiso_id);

    -- ---------------------------------------------------------------------
    -- membresias_organizacion
    -- ---------------------------------------------------------------------
    CREATE TABLE public.membresias_organizacion (
        id                     uuid        NOT NULL DEFAULT gen_random_uuid(),
        organizacion_id        uuid        NOT NULL,
        usuario_id                uuid        NOT NULL,
        rol_id                uuid        NOT NULL,
        estado                 text        NOT NULL DEFAULT 'activo',
        invitado_por_usuario_id     uuid        NULL,
        fecha_activacion           timestamptz NULL,
        fecha_desactivacion         timestamptz NULL,
        desactivado_por_usuario_id uuid        NULL,
        version_fila            integer     NOT NULL DEFAULT 1,
        fecha_creacion             timestamptz NOT NULL DEFAULT now(),
        fecha_modificacion             timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_membresias_organizacion PRIMARY KEY (id),
        CONSTRAINT uq_membresias_organizacion__organizacion_id_id UNIQUE (organizacion_id, id),
        CONSTRAINT uq_membresias_organizacion__organizacion_id_usuario_id UNIQUE (organizacion_id, usuario_id),
        CONSTRAINT fk_membresias_organizacion__organizaciones
            FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones (id) ON DELETE RESTRICT,
        CONSTRAINT fk_membresias_organizacion__usuarios
            FOREIGN KEY (usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_membresias_organizacion__roles
            FOREIGN KEY (rol_id) REFERENCES public.roles (id) ON DELETE RESTRICT,
        CONSTRAINT fk_membresias_organizacion__usuarios_inv_por
            FOREIGN KEY (invitado_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_membresias_organizacion__usuarios_desact_por
            FOREIGN KEY (desactivado_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_membresias_organizacion__estado
            CHECK (estado IN ('invitado', 'activo', 'inactivo')),
        CONSTRAINT ck_membresias_organizacion__fecha_activacion
            CHECK (estado <> 'activo' OR fecha_activacion IS NOT NULL),
        CONSTRAINT ck_membresias_organizacion__fecha_desactivacion
            CHECK ((estado = 'inactivo') = (fecha_desactivacion IS NOT NULL)),
        CONSTRAINT ck_membresias_organizacion__desact_por
            CHECK (desactivado_por_usuario_id IS NULL OR fecha_desactivacion IS NOT NULL),
        CONSTRAINT ck_membresias_organizacion__version_fila
            CHECK (version_fila >= 1)
    );

    CREATE INDEX ix_membresias_organizacion__usuario_id_activo
        ON public.membresias_organizacion (usuario_id, organizacion_id)
        WHERE estado = 'activo';

    CREATE INDEX ix_membresias_organizacion__rol_id
        ON public.membresias_organizacion (rol_id);

    CREATE TRIGGER trg_membresias_organizacion__actualizar
        BEFORE UPDATE ON public.membresias_organizacion
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();

    COMMENT ON TABLE public.membresias_organizacion IS
        'Membresía usuario-organización con rol y estado; una por usuario y organización (FR-001, FR-003, FR-004).';

    -- ---------------------------------------------------------------------
    -- auditoria_membresias (solo inserción)
    -- ---------------------------------------------------------------------
    CREATE TABLE public.auditoria_membresias (
        id               uuid        NOT NULL DEFAULT gen_random_uuid(),
        organizacion_id  uuid        NOT NULL,
        membresia_id    uuid        NOT NULL,
        usuario_actor_id    uuid        NOT NULL,
        accion           text        NOT NULL,
        rol_anterior_id uuid        NULL,
        rol_nuevo_id      uuid        NULL,
        estado_previo  text        NULL,
        estado_nuevo       text        NOT NULL,
        motivo           text        NULL,
        id_correlacion   text        NULL,
        fecha_ocurrencia      timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_auditoria_membresias PRIMARY KEY (id),
        CONSTRAINT uq_auditoria_membresias__organizacion_id_id UNIQUE (organizacion_id, id),
        CONSTRAINT fk_auditoria_membresias__membresias_organizacion
            FOREIGN KEY (organizacion_id, membresia_id)
            REFERENCES public.membresias_organizacion (organizacion_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_auditoria_membresias__usuarios_actor
            FOREIGN KEY (usuario_actor_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_auditoria_membresias__roles_previous
            FOREIGN KEY (rol_anterior_id) REFERENCES public.roles (id) ON DELETE RESTRICT,
        CONSTRAINT fk_auditoria_membresias__rol_nuevo
            FOREIGN KEY (rol_nuevo_id) REFERENCES public.roles (id) ON DELETE RESTRICT,
        CONSTRAINT ck_auditoria_membresias__accion
            CHECK (accion IN ('creado', 'invitado', 'aceptado', 'cambio_rol', 'desactivado', 'reactivado')),
        CONSTRAINT ck_auditoria_membresias__estado_previo
            CHECK (estado_previo IS NULL OR estado_previo IN ('invitado', 'activo', 'inactivo')),
        CONSTRAINT ck_auditoria_membresias__estado_nuevo
            CHECK (estado_nuevo IN ('invitado', 'activo', 'inactivo')),
        CONSTRAINT ck_auditoria_membresias__rol_change
            CHECK (accion <> 'cambio_rol'
                   OR (rol_anterior_id IS NOT NULL AND rol_nuevo_id IS NOT NULL
                       AND rol_anterior_id <> rol_nuevo_id)),
        CONSTRAINT ck_auditoria_membresias__motivo
            CHECK (motivo IS NULL OR length(motivo) <= 1000),
        CONSTRAINT ck_auditoria_membresias__id_correlacion
            CHECK (id_correlacion IS NULL OR length(id_correlacion) <= 128)
    );

    CREATE INDEX ix_auditoria_membresias__membership_fecha_ocurrencia
        ON public.auditoria_membresias (organizacion_id, membresia_id, fecha_ocurrencia DESC);

    CREATE INDEX ix_auditoria_membresias__usuario_actor_id
        ON public.auditoria_membresias (usuario_actor_id);

    CREATE TRIGGER trg_auditoria_membresias__inmutable
        BEFORE UPDATE OR DELETE ON public.auditoria_membresias
        FOR EACH ROW EXECUTE FUNCTION public.impedir_mutacion();

    CREATE TRIGGER trg_auditoria_membresias__sin_truncar BEFORE TRUNCATE ON public.auditoria_membresias FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_mutacion();

    INSERT INTO public.roles (id, codigo, nombre, descripcion, es_asignable) VALUES
        ('0193a000-0000-7000-8000-000000000001', 'admin',  'Administrador',
         'Owner / Org Admin: usuarios, fincas, políticas y administración global dentro de su organización.', true),
        ('0193a000-0000-7000-8000-000000000002', 'miembro', 'Miembro',
         'Miembro ordinario: consulta y registro según permisos; no administra membresías.', true)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.permisos (id, codigo, modulo, descripcion) VALUES
        ('0193a000-0000-7000-8000-000000000101', 'organizacion.leer',           'identidad', 'Consultar la organización.'),
        ('0193a000-0000-7000-8000-000000000102', 'organizacion.actualizar',         'identidad', 'Editar datos y setup de la organización.'),
        ('0193a000-0000-7000-8000-000000000103', 'organizacion.miembros.leer',   'identidad', 'Listar miembros y roles.'),
        ('0193a000-0000-7000-8000-000000000104', 'organizacion.miembros.gestionar', 'identidad', 'Incorporar, cambiar rol y desactivar miembros.'),
        ('0193a000-0000-7000-8000-000000000105', 'auditoria.leer',                  'auditoria',    'Consultar la auditoría de la organización.'),
        ('0193a000-0000-7000-8000-000000000106', 'importaciones.gestionar',              'importaciones',  'Crear, validar, confirmar y revertir lotes de importación.'),
        ('0193a000-0000-7000-8000-000000000107', 'adjuntos.leer',            'archivos',    'Descargar adjuntos autorizados.'),
        ('0193a000-0000-7000-8000-000000000108', 'adjuntos.escribir',           'archivos',    'Subir adjuntos.')
    ON CONFLICT DO NOTHING;

    -- admin: todos los permisos
    INSERT INTO public.permisos_rol (rol_id, permiso_id)
    SELECT '0193a000-0000-7000-8000-000000000001'::uuid, p.id
    FROM public.permisos p
    ON CONFLICT DO NOTHING;

    -- member: subconjunto
    INSERT INTO public.permisos_rol (rol_id, permiso_id)
    SELECT '0193a000-0000-7000-8000-000000000002'::uuid, p.id
    FROM public.permisos p
    WHERE p.codigo IN ('organizacion.leer', 'organizacion.miembros.leer', 'adjuntos.leer', 'adjuntos.escribir')
    ON CONFLICT DO NOTHING;

    GRANT SELECT ON public.usuarios TO app_ejecucion;
    GRANT INSERT (
        id, nombre_usuario, nombre_usuario_normalizado, correo, correo_normalizado,
        correo_confirmado, numero_telefono, telefono_confirmado, nombre_visible,
        hash_contrasena, sello_seguridad, mfa_habilitado, bloqueo_habilitado,
        fin_bloqueo, conteo_intentos_fallidos, estado, fecha_deshabilitacion,
        fecha_ultimo_acceso
    ) ON public.usuarios TO app_ejecucion;
    GRANT UPDATE (
        nombre_usuario, nombre_usuario_normalizado, correo, correo_normalizado, correo_confirmado,
        numero_telefono, telefono_confirmado, nombre_visible, hash_contrasena,
        sello_seguridad, mfa_habilitado, bloqueo_habilitado, fin_bloqueo,
        conteo_intentos_fallidos, estado, fecha_deshabilitacion, fecha_ultimo_acceso
    ) ON public.usuarios TO app_ejecucion;

    GRANT SELECT, INSERT, UPDATE, DELETE ON public.sesiones_usuario TO app_ejecucion;

    GRANT SELECT ON public.organizaciones TO app_ejecucion;
    GRANT INSERT (
        id, nombre, tipo_organizacion, estado, fecha_suspension, fecha_cierre,
        estado_configuracion, fecha_configuracion_completada, codigo_pais,
        zona_horaria, moneda_predeterminada, creado_por_usuario_id
    ) ON public.organizaciones TO app_ejecucion;
    GRANT UPDATE (
        nombre, tipo_organizacion, estado, fecha_suspension, fecha_cierre,
        estado_configuracion, fecha_configuracion_completada, codigo_pais, zona_horaria, moneda_predeterminada
    ) ON public.organizaciones TO app_ejecucion;

    GRANT SELECT                         ON public.roles                          TO app_ejecucion;
    GRANT SELECT                         ON public.permisos                    TO app_ejecucion;
    GRANT SELECT                         ON public.permisos_rol               TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.membresias_organizacion       TO app_ejecucion;
    GRANT SELECT, INSERT                 ON public.auditoria_membresias          TO app_ejecucion;
    REVOKE EXECUTE ON FUNCTION public.actualizar_fila(),
        public.actualizar_fecha_modificacion(), public.impedir_mutacion() FROM PUBLIC;

    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261205214256_InitialIdentity') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261205214256_InitialIdentity', '10.0.15');
    END IF;
END $EF$;
COMMIT;


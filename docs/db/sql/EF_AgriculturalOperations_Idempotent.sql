START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261211200000_AgriculturalOperations') THEN
    -- KAN-26 / 2.1: DDL congelado de KAN-23 y KAN-24 para esta migración EF Core.

    SET LOCAL search_path = public, pg_temp;

    CREATE TABLE public.adjuntos (
        id                  uuid        NOT NULL DEFAULT gen_random_uuid(),
        organizacion_id     uuid        NOT NULL,
        proposito             text        NOT NULL,
        proveedor_almacenamiento    text        NOT NULL DEFAULT 'azure_blob',
        contenedor_almacenamiento   text        NOT NULL,
        clave_almacenamiento         text        NOT NULL,
        nombre_archivo_original  text        NOT NULL,
        tipo_contenido        text        NOT NULL,
        tamano_bytes          bigint      NOT NULL,
        sha256              bytea       NULL,
        estado              text        NOT NULL DEFAULT 'pendiente_carga',
        origen              text        NOT NULL DEFAULT 'manual',
        fecha_captura         timestamptz NULL,
        subido_por_usuario_id uuid        NOT NULL,
        fecha_eliminacion          timestamptz NULL,
        eliminado_por_usuario_id  uuid        NULL,
        version_fila         integer     NOT NULL DEFAULT 1,
        fecha_creacion          timestamptz NOT NULL DEFAULT now(),
        fecha_modificacion          timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_adjuntos PRIMARY KEY (id),
        CONSTRAINT uq_adjuntos__organizacion_id_id UNIQUE (organizacion_id, id),
        CONSTRAINT uq_adjuntos__contenedor_almacenamiento_clave_almacenamiento UNIQUE (contenedor_almacenamiento, clave_almacenamiento),
        CONSTRAINT fk_adjuntos__organizaciones
            FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones (id) ON DELETE RESTRICT,
        CONSTRAINT fk_adjuntos__usuarios_subido_por
            FOREIGN KEY (subido_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_adjuntos__usuarios_elim_por
            FOREIGN KEY (eliminado_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_adjuntos__proposito
            CHECK (proposito IN ('evidencia', 'foto', 'documento', 'archivo_importacion', 'exportacion')),
        CONSTRAINT ck_adjuntos__proveedor_almacenamiento
            CHECK (proveedor_almacenamiento IN ('azure_blob')),
        CONSTRAINT ck_adjuntos__contenedor_almacenamiento
            CHECK (contenedor_almacenamiento ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'),
        CONSTRAINT ck_adjuntos__clave_almacenamiento_tenant_prefix
            CHECK (length(clave_almacenamiento) <= 1024
                   AND left(clave_almacenamiento, 37) = organizacion_id::text || '/'
                   AND length(clave_almacenamiento) > 37),
        CONSTRAINT ck_adjuntos__nombre_archivo_original
            CHECK (length(nombre_archivo_original) BETWEEN 1 AND 255),
        CONSTRAINT ck_adjuntos__tipo_contenido
            CHECK (tipo_contenido ~ '^[a-z]+/[a-z0-9.+-]+$' AND length(tipo_contenido) <= 255),
        CONSTRAINT ck_adjuntos__tamano_bytes
            CHECK (tamano_bytes > 0 AND tamano_bytes <= 104857600),
        CONSTRAINT ck_adjuntos__sha256_length
            CHECK (sha256 IS NULL OR octet_length(sha256) = 32),
        CONSTRAINT ck_adjuntos__estado
            CHECK (estado IN ('pendiente_carga', 'disponible', 'en_cuarentena', 'rechazado', 'eliminado')),
        CONSTRAINT ck_adjuntos__sha256_when_stored
            CHECK (estado NOT IN ('disponible', 'en_cuarentena') OR sha256 IS NOT NULL),
        CONSTRAINT ck_adjuntos__origen
            CHECK (origen IN ('manual', 'importacion', 'sistema', 'externo', 'sensor')),
        CONSTRAINT ck_adjuntos__fecha_eliminacion
            CHECK ((estado = 'eliminado') = (fecha_eliminacion IS NOT NULL)),
        CONSTRAINT ck_adjuntos__elim_por
            CHECK (eliminado_por_usuario_id IS NULL OR fecha_eliminacion IS NOT NULL),
        CONSTRAINT ck_adjuntos__version_fila
            CHECK (version_fila >= 1)
    );

    CREATE INDEX ix_adjuntos__organizacion_id_fecha_creacion
        ON public.adjuntos (organizacion_id, fecha_creacion DESC);

    CREATE INDEX ix_adjuntos__organizacion_id_sha256
        ON public.adjuntos (organizacion_id, sha256)
        WHERE sha256 IS NOT NULL;

    CREATE INDEX ix_adjuntos__subido_por_usuario_id
        ON public.adjuntos (subido_por_usuario_id);

    CREATE TRIGGER trg_adjuntos__actualizar
        BEFORE UPDATE ON public.adjuntos
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();

    COMMENT ON TABLE public.adjuntos IS
        'Metadatos de archivos; el binario vive en Azure Blob privado bajo el prefijo del tenant (FR-022, SEC-007).';

    -- ---------------------------------------------------------------------
    -- lotes_importacion
    -- ---------------------------------------------------------------------
    CREATE TABLE public.lotes_importacion (
        id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
        organizacion_id      uuid        NOT NULL,
        tipo_entidad          text        NOT NULL,
        version_plantilla     integer     NOT NULL DEFAULT 1,
        formato_archivo          text        NOT NULL,
        adjunto_origen_id uuid        NULL,
        nombre_archivo_original   text        NOT NULL,
        sha256_archivo          bytea       NOT NULL,
        mapeo_columnas       jsonb       NOT NULL DEFAULT '{}'::jsonb,
        estado               text        NOT NULL DEFAULT 'cargado',
        total_filas           integer     NULL,
        filas_validas           integer     NULL,
        filas_con_error           integer     NULL,
        filas_confirmadas       integer     NULL,
        creado_por_usuario_id   uuid        NOT NULL,
        confirmado_lote_por_usuario_id uuid        NULL,
        fecha_confirmacion_lote         timestamptz NULL,
        fecha_reversion       timestamptz NULL,
        motivo_reversion      text        NULL,
        version_fila          integer     NOT NULL DEFAULT 1,
        fecha_creacion           timestamptz NOT NULL DEFAULT now(),
        fecha_modificacion           timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_lotes_importacion PRIMARY KEY (id),
        CONSTRAINT uq_lotes_importacion__organizacion_id_id UNIQUE (organizacion_id, id),
        CONSTRAINT fk_lotes_importacion__organizaciones
            FOREIGN KEY (organizacion_id) REFERENCES public.organizaciones (id) ON DELETE RESTRICT,
        CONSTRAINT fk_lotes_importacion__adjuntos_origen
            FOREIGN KEY (organizacion_id, adjunto_origen_id)
            REFERENCES public.adjuntos (organizacion_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_lotes_importacion__usuarios_creado_por
            FOREIGN KEY (creado_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_lotes_importacion__usuarios_conf_lote_por
            FOREIGN KEY (confirmado_lote_por_usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_lotes_importacion__tipo_entidad
            CHECK (tipo_entidad ~ '^[a-z][a-z0-9_]{1,62}$'),
        CONSTRAINT ck_lotes_importacion__version_plantilla
            CHECK (version_plantilla >= 1),
        CONSTRAINT ck_lotes_importacion__formato_archivo
            CHECK (formato_archivo IN ('csv', 'xlsx')),
        CONSTRAINT ck_lotes_importacion__nombre_archivo_original
            CHECK (length(nombre_archivo_original) BETWEEN 1 AND 255),
        CONSTRAINT ck_lotes_importacion__sha256_archivo_length
            CHECK (octet_length(sha256_archivo) = 32),
        CONSTRAINT ck_lotes_importacion__mapeo_columnas
            CHECK (jsonb_typeof(mapeo_columnas) = 'object'),
        CONSTRAINT ck_lotes_importacion__estado
            CHECK (estado IN ('cargado', 'mapeado', 'validando', 'validado', 'confirmando_lote',
                              'confirmado_lote', 'fallido', 'cancelado', 'revertido_lote')),
        CONSTRAINT ck_lotes_importacion__counts_non_negative
            CHECK (COALESCE(total_filas, 0) >= 0 AND COALESCE(filas_validas, 0) >= 0
                   AND COALESCE(filas_con_error, 0) >= 0 AND COALESCE(filas_confirmadas, 0) >= 0),
        CONSTRAINT ck_lotes_importacion__counts_consistent
            CHECK (total_filas IS NULL OR filas_validas IS NULL OR filas_con_error IS NULL
                   OR filas_validas + filas_con_error <= total_filas),
        CONSTRAINT ck_lotes_importacion__filas_confirmadas
            CHECK (filas_confirmadas IS NULL OR filas_validas IS NULL OR filas_confirmadas <= filas_validas),
        CONSTRAINT ck_lotes_importacion__fecha_confirmacion_lote
            CHECK (estado NOT IN ('confirmado_lote', 'revertido_lote')
                   OR (fecha_confirmacion_lote IS NOT NULL AND confirmado_lote_por_usuario_id IS NOT NULL)),
        CONSTRAINT ck_lotes_importacion__rolled_back
            CHECK ((estado = 'revertido_lote') = (fecha_reversion IS NOT NULL)
                   AND (estado <> 'revertido_lote' OR motivo_reversion IS NOT NULL)),
        CONSTRAINT ck_lotes_importacion__motivo_reversion_length
            CHECK (motivo_reversion IS NULL OR length(motivo_reversion) <= 1000),
        CONSTRAINT ck_lotes_importacion__version_fila
            CHECK (version_fila >= 1)
    );

    CREATE INDEX ix_lotes_importacion__organizacion_id_fecha_creacion
        ON public.lotes_importacion (organizacion_id, fecha_creacion DESC);

    CREATE UNIQUE INDEX uq_lotes_importacion__archivo_confirmado
        ON public.lotes_importacion (organizacion_id, tipo_entidad, sha256_archivo)
        WHERE estado = 'confirmado_lote';

    CREATE INDEX ix_lotes_importacion__creado_por_usuario_id
        ON public.lotes_importacion (creado_por_usuario_id);

    CREATE TRIGGER trg_lotes_importacion__actualizar
        BEFORE UPDATE ON public.lotes_importacion
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();

    COMMENT ON TABLE public.lotes_importacion IS
        'Lotes de importación CSV/XLSX con mapeo, validación, confirmación y rollback lógico (FR-012, FR-080, INT-001).';

    CREATE TABLE estandares_medida (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[a-z0-9_]+$'),
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	dimension text NOT NULL CHECK (dimension IN ('area', 'masa', 'volumen', 'conteo')),
    	numerador_factor numeric(18,4) CHECK (numerador_factor > 0 AND numerador_factor < 'Infinity'::numeric),
    	denominador_factor numeric(18,4) CHECK (denominador_factor > 0 AND denominador_factor < 'Infinity'::numeric),
    	CONSTRAINT ck_estandares_medida_factor_par CHECK ((numerador_factor IS NULL) = (denominador_factor IS NULL))
    );

    CREATE TABLE unidades_medida (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	estandar_id uuid,
    	codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]+$'),
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	dimension text NOT NULL CHECK (dimension IN ('area', 'masa', 'volumen', 'conteo')),
    	numerador_factor numeric(18,4) CHECK (numerador_factor > 0 AND numerador_factor < 'Infinity'::numeric),
    	denominador_factor numeric(18,4) CHECK (denominador_factor > 0 AND denominador_factor < 'Infinity'::numeric),
    	esta_activo boolean NOT NULL DEFAULT true,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, codigo),
    	UNIQUE (organizacion_id, estandar_id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (estandar_id) REFERENCES estandares_medida(id),
    	CONSTRAINT ck_unidades_medida_factor_par CHECK ((numerador_factor IS NULL) = (denominador_factor IS NULL)),
    	CONSTRAINT ck_unidades_medida_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_unidades_medida_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_unidades_medida_estandar_id
    	ON unidades_medida (estandar_id);

    CREATE TABLE fincas (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	usuario_responsable_id uuid NOT NULL,
    	localidad text NOT NULL CHECK (btrim(localidad) <> ''),
    	valor_area numeric(18,4) CHECK (valor_area > 0 AND valor_area < 'Infinity'::numeric),
    	unidad_area_id uuid,
    	latitud numeric(18,4) CHECK (latitud BETWEEN -90 AND 90),
    	longitud numeric(18,4) CHECK (longitud BETWEEN -180 AND 180),
    	esta_activo boolean NOT NULL DEFAULT true,
    	UNIQUE (organizacion_id, id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (usuario_responsable_id) REFERENCES usuarios(id),
    	FOREIGN KEY (organizacion_id, unidad_area_id) REFERENCES unidades_medida(organizacion_id, id),
    	CONSTRAINT ck_fincas_area_par CHECK ((valor_area IS NULL) = (unidad_area_id IS NULL)),
    	CONSTRAINT ck_fincas_gps_par CHECK ((latitud IS NULL) = (longitud IS NULL)),
    	CONSTRAINT ck_fincas_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_fincas_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_fincas_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_fincas_esta_activo_nombre
    	ON fincas (organizacion_id, esta_activo, nombre);

    CREATE INDEX ix_fincas_lote_importacion_id
    	ON fincas (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_fincas_usuario_responsable_id
    	ON fincas (organizacion_id, usuario_responsable_id);

    CREATE INDEX ix_fincas_unidad_area_id
    	ON fincas (organizacion_id, unidad_area_id);

    CREATE TABLE unidades_productivas (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	finca_id uuid NOT NULL,
    	unidad_padre_id uuid,
    	codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]+$'),
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	clase_unidad text NOT NULL CHECK (clase_unidad IN ('fisica', 'logica')),
    	tipo_unidad text NOT NULL CHECK (btrim(tipo_unidad) <> ''),
    	valor_area numeric(18,4) CHECK (valor_area > 0 AND valor_area < 'Infinity'::numeric),
    	unidad_area_id uuid,
    	latitud numeric(18,4) CHECK (latitud BETWEEN -90 AND 90),
    	longitud numeric(18,4) CHECK (longitud BETWEEN -180 AND 180),
    	texto_geojson text,
    	esta_activo boolean NOT NULL DEFAULT true,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, finca_id, codigo),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, finca_id) REFERENCES fincas(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_padre_id) REFERENCES unidades_productivas(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_area_id) REFERENCES unidades_medida(organizacion_id, id),
    	CONSTRAINT ck_unidades_productivas_area_par CHECK ((valor_area IS NULL) = (unidad_area_id IS NULL)),
    	CONSTRAINT ck_unidades_productivas_gps_par CHECK ((latitud IS NULL) = (longitud IS NULL)),
    	CONSTRAINT ck_unidades_productivas_padre_no_mismo CHECK (unidad_padre_id <> id),
    	CONSTRAINT ck_unidades_productivas_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_unidades_productivas_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_unidades_productivas_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_unidades_productivas_lote_importacion_id
    	ON unidades_productivas (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_unidades_productivas_unidad_padre_id
    	ON unidades_productivas (organizacion_id, unidad_padre_id);

    CREATE INDEX ix_unidades_productivas_unidad_area_id
    	ON unidades_productivas (organizacion_id, unidad_area_id);

    CREATE TABLE cultivos (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]+$'),
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	nombre_cientifico text,
    	unidad_produccion_id uuid NOT NULL,
    	esta_activo boolean NOT NULL DEFAULT true,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, codigo),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_produccion_id) REFERENCES unidades_medida(organizacion_id, id),
    	CONSTRAINT ck_cultivos_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_cultivos_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_cultivos_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_cultivos_esta_activo_nombre
    	ON cultivos (organizacion_id, esta_activo, nombre);

    CREATE INDEX ix_cultivos_lote_importacion_id
    	ON cultivos (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_cultivos_unidad_produccion_id
    	ON cultivos (organizacion_id, unidad_produccion_id);

    CREATE TABLE variedades_cultivo (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	cultivo_id uuid NOT NULL,
    	codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]+$'),
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	notas text,
    	esta_activo boolean NOT NULL DEFAULT true,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, cultivo_id, codigo),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, cultivo_id) REFERENCES cultivos(organizacion_id, id),
    	CONSTRAINT ck_variedades_cultivo_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_variedades_cultivo_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_variedades_cultivo_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_variedades_cultivo_lote_importacion_id
    	ON variedades_cultivo (organizacion_id, lote_importacion_id);

    CREATE TABLE ciclos_produccion (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]+$'),
    	nombre text NOT NULL CHECK (btrim(nombre) <> ''),
    	estado text NOT NULL DEFAULT 'planificado' CHECK (estado IN ('borrador', 'planificado', 'programado', 'activo', 'en_cosecha', 'cosechado', 'suspendido', 'cerrado', 'archivado', 'cancelado')),
    	usuario_estado_id uuid NOT NULL,
    	motivo_estado text,
    	clonado_de_ciclo_id uuid,
    	fecha_inicio_prevista date,
    	fecha_fin_prevista date,
    	notas text,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, codigo),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (usuario_estado_id) REFERENCES usuarios(id),
    	FOREIGN KEY (organizacion_id, clonado_de_ciclo_id) REFERENCES ciclos_produccion(organizacion_id, id),
    	CONSTRAINT ck_ciclos_produccion_fechas_plan CHECK (fecha_fin_prevista IS NULL OR (fecha_inicio_prevista IS NOT NULL AND fecha_fin_prevista >= fecha_inicio_prevista)),
    	CONSTRAINT ck_ciclos_produccion_clon_no_mismo CHECK (clonado_de_ciclo_id <> id),
    	CONSTRAINT ck_ciclos_produccion_motivo_estado_no_blanco CHECK (motivo_estado IS NULL OR btrim(motivo_estado) <> ''),
    	CONSTRAINT ck_ciclos_produccion_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_ciclos_produccion_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_ciclos_produccion_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_ciclos_produccion_estado_fecha_inicio_prevista
    	ON ciclos_produccion (organizacion_id, estado, fecha_inicio_prevista);

    CREATE INDEX ix_ciclos_produccion_lote_importacion_id
    	ON ciclos_produccion (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_ciclos_produccion_usuario_estado_id
    	ON ciclos_produccion (organizacion_id, usuario_estado_id);

    CREATE INDEX ix_ciclos_produccion_clonado_de_ciclo_id
    	ON ciclos_produccion (organizacion_id, clonado_de_ciclo_id);

    CREATE TABLE unidades_ciclo (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	ciclo_produccion_id uuid NOT NULL,
    	unidad_productiva_id uuid NOT NULL,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, ciclo_produccion_id, unidad_productiva_id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, ciclo_produccion_id) REFERENCES ciclos_produccion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_productiva_id) REFERENCES unidades_productivas(organizacion_id, id),
    	CONSTRAINT ck_unidades_ciclo_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_unidades_ciclo_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_unidades_ciclo_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_unidades_ciclo_lote_importacion_id
    	ON unidades_ciclo (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_unidades_ciclo_unidad_productiva_id
    	ON unidades_ciclo (organizacion_id, unidad_productiva_id);

    CREATE TABLE eventos_estado_ciclo (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'derivado_sistema',
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	ciclo_produccion_id uuid NOT NULL,
    	estado_anterior text CHECK (estado_anterior IN ('borrador', 'planificado', 'programado', 'activo', 'en_cosecha', 'cosechado', 'suspendido', 'cerrado', 'archivado', 'cancelado')),
    	estado_destino text NOT NULL CHECK (estado_destino IN ('borrador', 'planificado', 'programado', 'activo', 'en_cosecha', 'cosechado', 'suspendido', 'cerrado', 'archivado', 'cancelado')),
    	usuario_actor_id uuid NOT NULL,
    	motivo text,
    	version_fila_ciclo integer NOT NULL CHECK (version_fila_ciclo > 0),
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, ciclo_produccion_id, version_fila_ciclo),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, ciclo_produccion_id) REFERENCES ciclos_produccion(organizacion_id, id),
    	FOREIGN KEY (usuario_actor_id) REFERENCES usuarios(id),
    	CONSTRAINT ck_eventos_estado_ciclo_cambio_estado CHECK (estado_anterior IS DISTINCT FROM estado_destino),
    	CONSTRAINT ck_eventos_estado_ciclo_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo'))
    );

    CREATE INDEX ix_eventos_estado_ciclo_ciclo_produccion_id_creat_1
    	ON eventos_estado_ciclo (organizacion_id, ciclo_produccion_id, fecha_creacion);

    CREATE INDEX ix_eventos_estado_ciclo_usuario_actor_id
    	ON eventos_estado_ciclo (organizacion_id, usuario_actor_id);

    CREATE TABLE cultivos_unidad_ciclo (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	unidad_ciclo_id uuid NOT NULL,
    	cultivo_id uuid NOT NULL,
    	variedad_cultivo_id uuid,
    	fecha_establecimiento date,
    	metodo_establecimiento text,
    	valor_area_asignada numeric(18,4) CHECK (valor_area_asignada > 0 AND valor_area_asignada < 'Infinity'::numeric),
    	unidad_area_asignada_id uuid,
    	fraccion_asignada numeric(18,4) CHECK (fraccion_asignada > 0 AND fraccion_asignada <= 1),
    	densidad_plantas_m2 numeric(18,4) CHECK (densidad_plantas_m2 > 0 AND densidad_plantas_m2 < 'Infinity'::numeric),
    	fecha_cosecha_estimada date,
    	valor_rendimiento_estimado numeric(18,4) CHECK (valor_rendimiento_estimado >= 0 AND valor_rendimiento_estimado < 'Infinity'::numeric),
    	unidad_rendimiento_estimado_id uuid,
    	UNIQUE (organizacion_id, id),
    	UNIQUE NULLS NOT DISTINCT (organizacion_id, unidad_ciclo_id, cultivo_id, variedad_cultivo_id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_ciclo_id) REFERENCES unidades_ciclo(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, cultivo_id) REFERENCES cultivos(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, variedad_cultivo_id) REFERENCES variedades_cultivo(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_area_asignada_id) REFERENCES unidades_medida(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_rendimiento_estimado_id) REFERENCES unidades_medida(organizacion_id, id),
    	CONSTRAINT ck_cultivos_unidad_ciclo_allocated_area_par CHECK ((valor_area_asignada IS NULL) = (unidad_area_asignada_id IS NULL)),
    	CONSTRAINT ck_cultivos_unidad_ciclo_expected_yield_par CHECK ((valor_rendimiento_estimado IS NULL) = (unidad_rendimiento_estimado_id IS NULL)),
    	CONSTRAINT ck_cultivos_unidad_ciclo_cosecha_post_siembra CHECK (fecha_cosecha_estimada IS NULL OR fecha_establecimiento IS NULL OR fecha_cosecha_estimada >= fecha_establecimiento),
    	CONSTRAINT ck_cultivos_unidad_ciclo_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_cultivos_unidad_ciclo_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_cultivos_unidad_ciclo_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_cultivos_unidad_ciclo_lote_importacion_id
    	ON cultivos_unidad_ciclo (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_cultivos_unidad_ciclo_cultivo_id
    	ON cultivos_unidad_ciclo (organizacion_id, cultivo_id);

    CREATE INDEX ix_cultivos_unidad_ciclo_variedad_cultivo_id
    	ON cultivos_unidad_ciclo (organizacion_id, variedad_cultivo_id);

    CREATE INDEX ix_cultivos_unidad_ciclo_unidad_area_asignada_id
    	ON cultivos_unidad_ciclo (organizacion_id, unidad_area_asignada_id);

    CREATE INDEX ix_cultivos_unidad_ciclo_unidad_rendimiento_estimado_id
    	ON cultivos_unidad_ciclo (organizacion_id, unidad_rendimiento_estimado_id);

    CREATE TABLE labores_campo (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	unidad_productiva_id uuid,
    	unidad_ciclo_id uuid,
    	tipo_labor text NOT NULL CHECK (tipo_labor IN ('siembra', 'riego', 'fertilizacion', 'proteccion_cultivo', 'inspeccion', 'mantenimiento', 'cosecha', 'general')),
    	estado text NOT NULL DEFAULT 'planificado' CHECK (estado IN ('planificado', 'en_progreso', 'completado', 'confirmado', 'cancelado')),
    	usuario_actor_id uuid NOT NULL,
    	fecha_inicio_planificada timestamptz,
    	fecha_fin_planificada timestamptz,
    	fecha_inicio_real timestamptz,
    	fecha_fin_real timestamptz,
    	fecha_confirmacion timestamptz,
    	confirmado_por_usuario_id uuid,
    	notas text,
    	latitud numeric(18,4) CHECK (latitud BETWEEN -90 AND 90),
    	longitud numeric(18,4) CHECK (longitud BETWEEN -180 AND 180),
    	UNIQUE (organizacion_id, id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_productiva_id) REFERENCES unidades_productivas(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_ciclo_id) REFERENCES unidades_ciclo(organizacion_id, id),
    	FOREIGN KEY (usuario_actor_id) REFERENCES usuarios(id),
    	FOREIGN KEY (confirmado_por_usuario_id) REFERENCES usuarios(id),
    	CONSTRAINT ck_labores_campo_ubicacion_xor CHECK (num_nonnulls(unidad_productiva_id, unidad_ciclo_id) = 1),
    	CONSTRAINT ck_labores_campo_gps_par CHECK ((latitud IS NULL) = (longitud IS NULL)),
    	CONSTRAINT ck_labores_campo_planned_periodo CHECK (fecha_fin_planificada IS NULL OR (fecha_inicio_planificada IS NOT NULL AND fecha_fin_planificada >= fecha_inicio_planificada)),
    	CONSTRAINT ck_labores_campo_actual_periodo CHECK (fecha_fin_real IS NULL OR (fecha_inicio_real IS NOT NULL AND fecha_fin_real >= fecha_inicio_real)),
    	CONSTRAINT ck_labores_campo_inicio_ejecucion CHECK (estado NOT IN ('en_progreso', 'completado', 'confirmado') OR fecha_inicio_real IS NOT NULL),
    	CONSTRAINT ck_labores_campo_confirmacion CHECK ((estado = 'confirmado') = (fecha_confirmacion IS NOT NULL) AND (fecha_confirmacion IS NULL) = (confirmado_por_usuario_id IS NULL)),
    	CONSTRAINT ck_labores_campo_confirmacion_tiempo CHECK (fecha_confirmacion IS NULL OR fecha_confirmacion >= COALESCE(fecha_fin_real, fecha_inicio_real)),
    	CONSTRAINT ck_labores_campo_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_labores_campo_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_labores_campo_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_labores_campo_unidad_ciclo_id_fecha_inicio_planificada
    	ON labores_campo (organizacion_id, unidad_ciclo_id, fecha_inicio_planificada);

    CREATE INDEX ix_labores_campo_unidad_productiva_id_fecha_inicio_real
    	ON labores_campo (organizacion_id, unidad_productiva_id, fecha_inicio_real);

    CREATE INDEX ix_labores_campo_estado_fecha_inicio_planificada
    	ON labores_campo (organizacion_id, estado, fecha_inicio_planificada);

    CREATE INDEX ix_labores_campo_lote_importacion_id
    	ON labores_campo (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_labores_campo_usuario_actor_id
    	ON labores_campo (organizacion_id, usuario_actor_id);

    CREATE INDEX ix_labores_campo_confirmado_por_usuario_id
    	ON labores_campo (organizacion_id, confirmado_por_usuario_id);

    CREATE TABLE insumos_labor (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	labor_campo_id uuid NOT NULL,
    	articulo_catalogo_id uuid NOT NULL,
    	cantidad numeric(18,4) NOT NULL CHECK (cantidad > 0 AND cantidad < 'Infinity'::numeric),
    	unidad_medida_id uuid NOT NULL,
    	movimiento_inventario_id uuid,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, movimiento_inventario_id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, labor_campo_id) REFERENCES labores_campo(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_medida_id) REFERENCES unidades_medida(organizacion_id, id),
    	CONSTRAINT ck_insumos_labor_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_insumos_labor_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_insumos_labor_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_insumos_labor_lote_importacion_id
    	ON insumos_labor (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_insumos_labor_labor_campo_id
    	ON insumos_labor (organizacion_id, labor_campo_id);

    CREATE INDEX ix_insumos_labor_articulo_catalogo_id
    	ON insumos_labor (organizacion_id, articulo_catalogo_id);

    CREATE INDEX ix_insumos_labor_unidad_medida_id
    	ON insumos_labor (organizacion_id, unidad_medida_id);

    CREATE TABLE mano_obra_labor (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	labor_campo_id uuid NOT NULL,
    	usuario_trabajador_id uuid,
    	nombre_participante text,
    	cantidad_trabajadores integer NOT NULL DEFAULT 1 CHECK (cantidad_trabajadores > 0),
    	horas_persona numeric(18,4) CHECK (horas_persona >= 0 AND horas_persona < 'Infinity'::numeric),
    	monto_jornal_diario numeric(18,4) CHECK (monto_jornal_diario >= 0 AND monto_jornal_diario < 'Infinity'::numeric),
    	monto_costo_mano_obra numeric(18,4) CHECK (monto_costo_mano_obra >= 0 AND monto_costo_mano_obra < 'Infinity'::numeric),
    	codigo_moneda text CHECK (codigo_moneda ~ '^[A-Z]{3}$'),
    	UNIQUE (organizacion_id, id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, labor_campo_id) REFERENCES labores_campo(organizacion_id, id),
    	FOREIGN KEY (usuario_trabajador_id) REFERENCES usuarios(id),
    	CONSTRAINT ck_mano_obra_labor_identidad_trabajador CHECK ((usuario_trabajador_id IS NOT NULL AND cantidad_trabajadores = 1) OR (usuario_trabajador_id IS NULL AND nombre_participante IS NOT NULL AND btrim(nombre_participante) <> '')),
    	CONSTRAINT ck_mano_obra_labor_moneda_montos CHECK ((codigo_moneda IS NOT NULL) = (num_nonnulls(monto_jornal_diario, monto_costo_mano_obra) > 0)),
    	CONSTRAINT ck_mano_obra_labor_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_mano_obra_labor_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_mano_obra_labor_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_mano_obra_labor_lote_importacion_id
    	ON mano_obra_labor (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_mano_obra_labor_labor_campo_id
    	ON mano_obra_labor (organizacion_id, labor_campo_id);

    CREATE INDEX ix_mano_obra_labor_usuario_trabajador_id
    	ON mano_obra_labor (organizacion_id, usuario_trabajador_id);

    CREATE TABLE incidencias_operativas (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	lote_importacion_id uuid,
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	unidad_productiva_id uuid,
    	unidad_ciclo_id uuid,
    	tipo_incidencia text NOT NULL CHECK (tipo_incidencia IN ('plaga', 'enfermedad', 'desviacion_operativa', 'evento_adverso', 'otro')),
    	fenomeno text,
    	fecha_ocurrencia timestamptz NOT NULL,
    	fecha_fin timestamptz,
    	usuario_autor_id uuid NOT NULL,
    	descripcion text NOT NULL CHECK (btrim(descripcion) <> ''),
    	latitud numeric(18,4) CHECK (latitud BETWEEN -90 AND 90),
    	longitud numeric(18,4) CHECK (longitud BETWEEN -180 AND 180),
    	UNIQUE (organizacion_id, id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, lote_importacion_id) REFERENCES lotes_importacion(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_productiva_id) REFERENCES unidades_productivas(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, unidad_ciclo_id) REFERENCES unidades_ciclo(organizacion_id, id),
    	FOREIGN KEY (usuario_autor_id) REFERENCES usuarios(id),
    	CONSTRAINT ck_incidencias_operativas_ubicacion_xor CHECK (num_nonnulls(unidad_productiva_id, unidad_ciclo_id) = 1),
    	CONSTRAINT ck_incidencias_operativas_gps_par CHECK ((latitud IS NULL) = (longitud IS NULL)),
    	CONSTRAINT ck_incidencias_operativas_incidencia_periodo CHECK (fecha_fin IS NULL OR (fecha_ocurrencia IS NOT NULL AND fecha_fin >= fecha_ocurrencia)),
    	CONSTRAINT ck_incidencias_operativas_fenomeno_adverso CHECK (tipo_incidencia <> 'evento_adverso' OR (fenomeno IS NOT NULL AND btrim(fenomeno) <> '')),
    	CONSTRAINT ck_incidencias_operativas_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_incidencias_operativas_import_origin CHECK (lote_importacion_id IS NULL OR origen_datos = 'importado'),
    	CONSTRAINT ck_incidencias_operativas_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_incidencias_operativas_unidad_ciclo_id_fecha_ocurrencia
    	ON incidencias_operativas (organizacion_id, unidad_ciclo_id, fecha_ocurrencia);

    CREATE INDEX ix_inc_op_unidad_productiva_id_fecha_ocurrencia
    	ON incidencias_operativas (organizacion_id, unidad_productiva_id, fecha_ocurrencia);

    CREATE INDEX ix_incidencias_operativas_tipo_incidencia_fecha_ocurrencia
    	ON incidencias_operativas (organizacion_id, tipo_incidencia, fecha_ocurrencia);

    CREATE INDEX ix_incidencias_operativas_lote_importacion_id
    	ON incidencias_operativas (organizacion_id, lote_importacion_id);

    CREATE INDEX ix_incidencias_operativas_usuario_autor_id
    	ON incidencias_operativas (organizacion_id, usuario_autor_id);

    CREATE TABLE evidencias_operacion (
    	id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    	organizacion_id uuid NOT NULL,
    	origen_datos text NOT NULL DEFAULT 'manual',
    	fecha_creacion timestamptz NOT NULL DEFAULT now(),
    	fecha_modificacion timestamptz NOT NULL DEFAULT now(),
    	version_fila integer NOT NULL DEFAULT 1,
    	labor_campo_id uuid,
    	incidencia_operativa_id uuid,
    	adjunto_id uuid NOT NULL,
    	vinculado_por_usuario_id uuid NOT NULL,
    	UNIQUE (organizacion_id, id),
    	UNIQUE (organizacion_id, labor_campo_id, adjunto_id),
    	UNIQUE (organizacion_id, incidencia_operativa_id, adjunto_id),
    	FOREIGN KEY (organizacion_id) REFERENCES organizaciones(id),
    	FOREIGN KEY (organizacion_id, labor_campo_id) REFERENCES labores_campo(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, incidencia_operativa_id) REFERENCES incidencias_operativas(organizacion_id, id),
    	FOREIGN KEY (organizacion_id, adjunto_id) REFERENCES adjuntos(organizacion_id, id),
    	FOREIGN KEY (vinculado_por_usuario_id) REFERENCES usuarios(id),
    	CONSTRAINT ck_evidencias_operacion_propietario_xor CHECK (num_nonnulls(labor_campo_id, incidencia_operativa_id) = 1),
    	CONSTRAINT ck_evidencias_operacion_origen CHECK (origen_datos IN ('manual', 'importado', 'derivado_sistema', 'externo')),
    	CONSTRAINT ck_evidencias_operacion_version CHECK (version_fila > 0)
    );

    CREATE INDEX ix_operacion_adjunto_evidencia_id
    	ON evidencias_operacion (organizacion_id, adjunto_id);

    CREATE INDEX ix_evidencias_operacion_vinculado_por_usuario_id
    	ON evidencias_operacion (organizacion_id, vinculado_por_usuario_id);



    CREATE FUNCTION aprovisionar_unidades_estandar(organizacion_objetivo_id uuid)
    RETURNS void
    LANGUAGE sql
    SET search_path = public, pg_temp
    AS $$
    	INSERT INTO unidades_medida
    		(organizacion_id, estandar_id, codigo, nombre, dimension,
    		 numerador_factor, denominador_factor, origen_datos)
    	SELECT organizacion_objetivo_id, id, codigo, nombre, dimension,
    	       numerador_factor, denominador_factor, 'derivado_sistema'
    	FROM estandares_medida
    	ORDER BY codigo
    	ON CONFLICT (organizacion_id, estandar_id) DO NOTHING;
    $$;


    CREATE FUNCTION preparar_cambio_estado_ciclo()
    RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public, pg_temp
    AS $$
    DECLARE
    	requiere_motivo boolean;
    BEGIN
    	IF OLD.estado IS NOT DISTINCT FROM NEW.estado THEN
    		RETURN NEW;
    	END IF;

    	requiere_motivo := NEW.estado IN ('suspendido', 'cancelado')
    		OR (OLD.estado = 'cerrado' AND NEW.estado = 'activo');

    	IF NOT requiere_motivo AND NEW.motivo_estado IS NOT DISTINCT FROM OLD.motivo_estado THEN
    		NEW.motivo_estado := NULL;
    	ELSIF requiere_motivo
    		AND OLD.motivo_estado IS NOT NULL
    		AND NEW.motivo_estado IS NOT DISTINCT FROM OLD.motivo_estado THEN
    		RAISE EXCEPTION 'La transición de % a % exige un motivo nuevo explícito', OLD.estado, NEW.estado
    			USING ERRCODE = '23514';
    	END IF;

    	RETURN NEW;
    END;
    $$;

    CREATE TRIGGER trg_ciclos_produccion__preparar_estado
    	BEFORE UPDATE OF estado ON public.ciclos_produccion
    	FOR EACH ROW
    	EXECUTE FUNCTION public.preparar_cambio_estado_ciclo();

    CREATE FUNCTION registrar_estado_ciclo()
    RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $$
    DECLARE
    	estado_previo_var text;
    	transicion_permitida boolean;
    	actor_efectivo_id uuid;
    BEGIN
    	IF TG_OP = 'INSERT' THEN
    		IF NEW.origen_datos <> 'importado' AND NEW.estado NOT IN ('borrador', 'planificado') THEN
    			RAISE EXCEPTION 'El ciclo debe iniciar en borrador o planificado' USING ERRCODE = '23514';
    		END IF;
    	ELSE
    		IF OLD.estado = NEW.estado THEN
    			RETURN NEW;
    		END IF;

    		estado_previo_var := OLD.estado;
    		transicion_permitida := CASE estado_previo_var
    			WHEN 'borrador' THEN NEW.estado IN ('planificado', 'cancelado')
    			WHEN 'planificado' THEN NEW.estado IN ('borrador', 'programado', 'activo', 'cancelado')
    			WHEN 'programado' THEN NEW.estado IN ('planificado', 'activo', 'cancelado')
    			WHEN 'activo' THEN NEW.estado IN ('en_cosecha', 'cosechado', 'suspendido', 'cerrado', 'cancelado')
    			WHEN 'en_cosecha' THEN NEW.estado IN ('cosechado', 'suspendido', 'cancelado')
    			WHEN 'cosechado' THEN NEW.estado = 'cerrado'
    			WHEN 'suspendido' THEN NEW.estado IN ('activo', 'en_cosecha', 'cancelado')
    			WHEN 'cerrado' THEN NEW.estado IN ('archivado', 'activo')
    			ELSE false
    		END;
    		IF NOT transicion_permitida THEN
    			RAISE EXCEPTION 'Transición de ciclo inválida (% a %)', estado_previo_var, NEW.estado
    				USING ERRCODE = '23514';
    		END IF;
    	END IF;

    	IF (NEW.estado IN ('suspendido', 'cancelado')
    		OR (estado_previo_var = 'cerrado' AND NEW.estado = 'activo'))
    		AND NULLIF(btrim(NEW.motivo_estado), '') IS NULL THEN
    		RAISE EXCEPTION 'La transición exige un motivo' USING ERRCODE = '23514';
    	END IF;

    	actor_efectivo_id := COALESCE(
    		NULLIF(current_setting('app.usuario_id', true), '')::uuid,
    		NEW.usuario_estado_id
    	);

    	INSERT INTO public.eventos_estado_ciclo
    		(organizacion_id, ciclo_produccion_id, estado_anterior, estado_destino,
    		 usuario_actor_id, motivo, version_fila_ciclo)
    	VALUES
    		(NEW.organizacion_id, NEW.id, estado_previo_var, NEW.estado,
    		 actor_efectivo_id, NEW.motivo_estado, NEW.version_fila);
    	RETURN NEW;
    END;
    $$;

    CREATE TRIGGER ciclos_produccion_registrar_estado
    	AFTER INSERT OR UPDATE OF estado ON ciclos_produccion
    	FOR EACH ROW
    	EXECUTE FUNCTION registrar_estado_ciclo();

    -- Triggers de concurrencia (actualizar_fila) e inmutabilidad del Dominio 2
    CREATE TRIGGER trg_eventos_estado_ciclo__inmutable
        BEFORE UPDATE OR DELETE ON public.eventos_estado_ciclo
        FOR EACH ROW EXECUTE FUNCTION public.impedir_mutacion();
    CREATE TRIGGER trg_eventos_estado_ciclo__sin_truncar
        BEFORE TRUNCATE ON public.eventos_estado_ciclo
        FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_mutacion();
    CREATE TRIGGER trg_unidades_medida__actualizar
        BEFORE UPDATE ON public.unidades_medida
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_fincas__actualizar
        BEFORE UPDATE ON public.fincas
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_unidades_productivas__actualizar
        BEFORE UPDATE ON public.unidades_productivas
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_cultivos__actualizar
        BEFORE UPDATE ON public.cultivos
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_variedades_cultivo__actualizar
        BEFORE UPDATE ON public.variedades_cultivo
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_ciclos_produccion__actualizar
        BEFORE UPDATE ON public.ciclos_produccion
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_unidades_ciclo__actualizar
        BEFORE UPDATE ON public.unidades_ciclo
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_cultivos_unidad_ciclo__actualizar
        BEFORE UPDATE ON public.cultivos_unidad_ciclo
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_labores_campo__actualizar
        BEFORE UPDATE ON public.labores_campo
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_insumos_labor__actualizar
        BEFORE UPDATE ON public.insumos_labor
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_mano_obra_labor__actualizar
        BEFORE UPDATE ON public.mano_obra_labor
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_incidencias_operativas__actualizar
        BEFORE UPDATE ON public.incidencias_operativas
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();
    CREATE TRIGGER trg_evidencias_operacion__actualizar
        BEFORE UPDATE ON public.evidencias_operacion
        FOR EACH ROW EXECUTE FUNCTION public.actualizar_fila();

    -- 2. Estándares de unidades de medida (incluye medidas agrícolas dominicanas)
    INSERT INTO estandares_medida
    	(id, codigo, nombre, dimension, numerador_factor, denominador_factor)
    VALUES
    	('94ab8db6-0aa9-467a-bc62-000000000001', 'm2', 'Metro cuadrado', 'area', 1, 1),
    	('94ab8db6-0aa9-467a-bc62-000000000002', 'ha', 'Hectárea', 'area', 10000, 1),
    	('94ab8db6-0aa9-467a-bc62-000000000003', 'tarea_do', 'Tarea dominicana', 'area', 62886, 100),
    	('94ab8db6-0aa9-467a-bc62-000000000004', 'kg', 'Kilogramo', 'masa', 1, 1),
    	('94ab8db6-0aa9-467a-bc62-000000000005', 'lb', 'Libra', 'masa', 45359237, 100000000),
    	('94ab8db6-0aa9-467a-bc62-000000000006', 'quintal_do', 'Quintal dominicano', 'masa', 45359237, 1000000),
    	('94ab8db6-0aa9-467a-bc62-000000000007', 'l', 'Litro', 'volumen', 1, 1),
    	('94ab8db6-0aa9-467a-bc62-000000000008', 'unidad', 'Unidad', 'conteo', 1, 1),
    	('94ab8db6-0aa9-467a-bc62-000000000009', 'saco', 'Saco', 'conteo', NULL, NULL)
    ON CONFLICT (codigo) DO NOTHING;

    -- 3. Aprovisionamiento de unidades estándar para organizaciones existentes
    DO $catalog$
    BEGIN
        PERFORM public.aprovisionar_unidades_estandar(id) FROM public.organizaciones ORDER BY id;
    END
    $catalog$;

    -- Consulta 04 de 07. Lee las unidades activas por finca en orden de nombre e ID.
    -- UNIQUE (organizacion_id, finca_id, codigo) sirve a la búsqueda por código.
    CREATE INDEX IF NOT EXISTS ix_unidades_productivas__finca_activas_nombre
        ON public.unidades_productivas (organizacion_id, finca_id, nombre, id)
        WHERE esta_activo;

    -- Consulta 06 de 07. Acota el historial ejecutado a un intervalo por unidad de
    -- ciclo. Comparte el prefijo (organizacion_id, unidad_ciclo_id) con
    -- ix_labores_campo_unidad_ciclo_id_fecha_inicio_planificada. Mantenga ambos
    -- índices para los rangos sobre fecha_inicio_real y fecha_inicio_planificada,
    -- respectivamente. El índice por unidad productiva cubre otra rama de la
    -- restricción de ubicación.
    CREATE INDEX IF NOT EXISTS ix_labores_campo__unidad_ciclo_fecha_real
        ON public.labores_campo (organizacion_id, unidad_ciclo_id, fecha_inicio_real DESC)
        WHERE fecha_inicio_real IS NOT NULL AND unidad_ciclo_id IS NOT NULL;

    GRANT SELECT, INSERT, UPDATE         ON public.lotes_importacion                 TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.adjuntos                    TO app_ejecucion;
    GRANT SELECT                         ON public.estandares_medida     TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.unidades_medida               TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.fincas                          TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.unidades_productivas               TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.cultivos                          TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.variedades_cultivo                 TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.ciclos_produccion              TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.unidades_ciclo                    TO app_ejecucion;
    GRANT SELECT                         ON public.eventos_estado_ciclo TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.cultivos_unidad_ciclo               TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.labores_campo               TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.insumos_labor                TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.mano_obra_labor                 TO app_ejecucion;
    GRANT SELECT, INSERT, UPDATE         ON public.incidencias_operativas          TO app_ejecucion;
    GRANT SELECT, INSERT, DELETE         ON public.evidencias_operacion             TO app_ejecucion;

    REVOKE EXECUTE ON FUNCTION public.aprovisionar_unidades_estandar(uuid),
        public.preparar_cambio_estado_ciclo(), public.registrar_estado_ciclo() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.aprovisionar_unidades_estandar(uuid) TO app_ejecucion;

    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261211200000_AgriculturalOperations') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261211200000_AgriculturalOperations', '10.0.15');
    END IF;
END $EF$;
COMMIT;


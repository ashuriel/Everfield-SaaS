#!/usr/bin/env bash
# =============================================================================
# AgriNexo / Everfield-SaaS — KAN-24
# init_db_local.sh: arranque reproducible de la base de datos PostgreSQL 17
# Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
#
# Secuencia:
#   1. (solo perfil local) crea la base si no existe; --recrear la elimina antes.
#   2. Roles como administrador con 00_roles_azure_pg.sql en todos los perfiles
#      (idempotente: crea los roles NOLOGIN, detecta atributos elevados y aplica
#      los privilegios sobre current_database()). Después habilita LOGIN y fija
#      la contraseña de cada rol por stdin y valida que los tres roles existan.
#   3. DDL como migrador_bd: 01..04 sobre una base vacía. Si el esquema ya está
#      completo (39 tablas) se omite; si está a medias, el script se detiene.
#      En bases KAN-23 renombra auditoria_membresias.estado_previo_var a
#      estado_previo.
#   4. SELECT explícito para solo_lectura_soporte (36 tablas, columnas no
#      sensibles de usuarios y las 4 vistas; nunca sesiones_usuario,
#      claves_idempotencia, "__EFMigrationsHistory" ni credenciales).
#   5. 05_catalogos_semilla.sql y 08_indices_optimizacion_kan24.sql (dos veces).
#   6. Con --include-qa-seed: 06_datos_prueba_qa.sql con
#      agrinexo.permitir_datos_qa = 'si' en la sesión.
#   7. Re-ejecuta 05 (y 06) y compara el conteo de filas de las 39 tablas.
#   8. Verificaciones: 39 tablas, 173 FK validadas, 4 vistas security_invoker,
#      8 triggers de inmutabilidad habilitados, 2 índices de 08, FK entre
#      organizaciones rechazada (23503) y sondas negativas como app_ejecucion
#      y solo_lectura_soporte.
#
# Modos de conexión:
#   * psql nativo (por defecto, localhost).
#   * contenedor Docker: --contenedor <nombre>. Sin --host usa el socket local
#     del contenedor (se ignoran PGHOST, PGHOSTADDR, PGSERVICE y PGCONN); con
#     --host el psql del contenedor conecta a ese servidor.
#
# Seguridad:
#   * --recrear solo se acepta en el perfil local y contra el socket del
#     contenedor o un servidor de loopback (localhost, 127.0.0.1, ::1 o un
#     directorio de socket Unix).
#   * --base solo admite [A-Za-z0-9_-], de 1 a 63 caracteres.
#   * Las contraseñas nunca viajan como argumentos de psql ni de docker: el
#     ALTER ROLE va por stdin y, en modo contenedor con --host, psql lee un
#     archivo pgpass 0600 creado por stdin en un directorio propio de la
#     ejecución, que se elimina al terminar.
#
# Contraseñas (nunca en el repositorio; se leen del entorno):
#   AGRINEXO_ADMIN_PASSWORD (o PGPASSWORD), AGRINEXO_MIGRADOR_PASSWORD,
#   AGRINEXO_APP_PASSWORD, AGRINEXO_SOPORTE_PASSWORD.
#   Perfiles neon y azure: las cuatro son obligatorias y se validan antes de
#   escribir nada. Perfil local: si faltan, se usan valores de desarrollo solo
#   cuando el destino es el socket del contenedor o un servidor de loopback.
#
# Ejemplos:
#   docker run -d --name agrinexo-pg -e POSTGRES_PASSWORD=postgres \
#       -p 127.0.0.1:5432:5432 postgres:17
#   ./init_db_local.sh --contenedor agrinexo-pg --include-qa-seed --recrear
#   ./init_db_local.sh --perfil azure --host srv.postgres.database.azure.com \
#       --admin-usuario agrinexo_admin --base agrinexo
# =============================================================================
set -euo pipefail

# En Git Bash / MSYS evita que las rutas /tmp/... dentro del contenedor se
# conviertan en rutas de Windows.
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

DIR_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR_SQL="$(cd "$DIR_SCRIPT/../sql" && pwd)"

PERFIL="local"
CONTENEDOR=""
HOST=""
PUERTO="5432"
BASE="agrinexo"
ADMIN_USUARIO=""
SSLMODE=""
INCLUIR_QA=0
RECREAR=0

uso() {
    sed -n '2,57p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    cat <<'EOF'
Opciones:
  --perfil local|neon|azure   Perfil de ambiente (por defecto: local)
  --contenedor NOMBRE         Ejecuta psql dentro del contenedor Docker indicado
  --host SERVIDOR             Servidor PostgreSQL (nativo: localhost por defecto)
  --puerto N                  Puerto (por defecto: 5432)
  --base NOMBRE               Base de datos (por defecto: agrinexo)
  --admin-usuario USUARIO     Administrador (local: postgres, neon: neondb_owner)
  --sslmode MODO              disable|prefer|require|verify-full (local: prefer, nube: require)
  --include-qa-seed           Carga 06_datos_prueba_qa.sql (solo Dev/QA/Test)
  --recrear                   Solo perfil local y loopback: elimina y recrea la base
  -h, --help                  Muestra esta ayuda
EOF
}

falla() { echo "ERROR: $*" >&2; exit 2; }

while [[ $# -gt 0 ]]; do
    case "$1" in
        --perfil|--profile) PERFIL="${2:-}"; shift 2 ;;
        --contenedor|--container) CONTENEDOR="${2:-}"; shift 2 ;;
        --host) HOST="${2:-}"; shift 2 ;;
        --puerto|--port) PUERTO="${2:-}"; shift 2 ;;
        --base|--database) BASE="${2:-}"; shift 2 ;;
        --admin-usuario|--admin-user) ADMIN_USUARIO="${2:-}"; shift 2 ;;
        --sslmode) SSLMODE="${2:-}"; shift 2 ;;
        --include-qa-seed) INCLUIR_QA=1; shift ;;
        --recrear|--recreate) RECREAR=1; shift ;;
        -h|--help) uso; exit 0 ;;
        *) echo "Opción desconocida: $1" >&2; uso >&2; exit 2 ;;
    esac
done

# -----------------------------------------------------------------------------
# Validación de parámetros (antes de cualquier conexión)
# -----------------------------------------------------------------------------
[[ "$BASE" =~ ^[A-Za-z0-9_-]{1,63}$ ]] \
    || falla "--base inválida: '$BASE' (solo letras, dígitos, _ y -, de 1 a 63 caracteres)."
[[ "$PUERTO" =~ ^[0-9]{1,5}$ ]] || falla "--puerto inválido: '$PUERTO'."
[[ -z "$CONTENEDOR" || "$CONTENEDOR" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] \
    || falla "--contenedor inválido: '$CONTENEDOR'."
case "$SSLMODE" in
    ''|disable|allow|prefer|require|verify-ca|verify-full) ;;
    *) falla "--sslmode inválido: '$SSLMODE'." ;;
esac

HOST_INDICADO="$HOST"
if [[ -z "$CONTENEDOR" && -z "$HOST" ]]; then
    HOST="localhost"
fi

SOCKET_CONTENEDOR=0
[[ -n "$CONTENEDOR" && -z "$HOST" ]] && SOCKET_CONTENEDOR=1

es_loopback() {
    case "$1" in
        localhost|127.0.0.1|::1|'[::1]') return 0 ;;
        /*) return 0 ;;   # directorio de socket Unix
        *) return 1 ;;
    esac
}

DESTINO_LOCAL=0
if [[ $SOCKET_CONTENEDOR -eq 1 ]] || es_loopback "$HOST"; then
    DESTINO_LOCAL=1
fi

case "$PERFIL" in
    local)
        : "${ADMIN_USUARIO:=postgres}"
        : "${SSLMODE:=prefer}"
        ;;
    neon|azure)
        [[ "$PERFIL" == "neon" ]] && : "${ADMIN_USUARIO:=neondb_owner}"
        : "${SSLMODE:=require}"
        [[ -n "$ADMIN_USUARIO" ]] || falla "El perfil $PERFIL requiere --admin-usuario."
        [[ -n "$HOST_INDICADO" ]] || falla "El perfil $PERFIL requiere --host."
        ;;
    *) falla "Perfil inválido: $PERFIL (use local, neon o azure)" ;;
esac

if [[ $RECREAR -eq 1 ]]; then
    [[ "$PERFIL" == "local" ]] || falla "--recrear solo está permitido en el perfil local."
    [[ $DESTINO_LOCAL -eq 1 ]] \
        || falla "--recrear solo está permitido contra el socket del contenedor o un servidor de loopback (host: $HOST)."
fi

PATRON_NO_DEV='(prod|produccion|staging|stage|alpha|beta|live)'
PATRON_DEV='(dev|qa|local|test|prueba)'
BASE_MINUS="$(printf '%s' "$BASE" | tr '[:upper:]' '[:lower:]')"
ENTORNO_QA=""
if [[ $INCLUIR_QA -eq 1 ]]; then
    [[ ! "$BASE_MINUS" =~ $PATRON_NO_DEV ]] \
        || falla "--include-qa-seed rechazado: la base '$BASE' parece productiva o de staging."
    if [[ "$PERFIL" == "local" ]]; then
        ENTORNO_QA="local"
    elif [[ "$BASE_MINUS" =~ $PATRON_DEV ]]; then
        ENTORNO_QA="qa"
    else
        falla "--include-qa-seed requiere el perfil local o una base Dev/QA explícita (nombre con dev, qa, local, test o prueba)."
    fi
fi

# Contraseñas: se validan antes de escribir nada.
CLAVE_ADMIN="${AGRINEXO_ADMIN_PASSWORD:-${PGPASSWORD:-}}"
CLAVE_MIGRADOR="${AGRINEXO_MIGRADOR_PASSWORD:-}"
CLAVE_APP="${AGRINEXO_APP_PASSWORD:-}"
CLAVE_SOPORTE="${AGRINEXO_SOPORTE_PASSWORD:-}"
if [[ "$PERFIL" == "local" && $DESTINO_LOCAL -eq 1 ]]; then
    : "${CLAVE_ADMIN:=postgres}"
    : "${CLAVE_MIGRADOR:=migrador_local_dev}"
    : "${CLAVE_APP:=app_local_dev}"
    : "${CLAVE_SOPORTE:=soporte_local_dev}"
fi
faltantes=()
[[ -n "$CLAVE_ADMIN" || $SOCKET_CONTENEDOR -eq 1 ]] || faltantes+=("AGRINEXO_ADMIN_PASSWORD")
[[ -n "$CLAVE_MIGRADOR" ]] || faltantes+=("AGRINEXO_MIGRADOR_PASSWORD")
[[ -n "$CLAVE_APP" ]] || faltantes+=("AGRINEXO_APP_PASSWORD")
[[ -n "$CLAVE_SOPORTE" ]] || faltantes+=("AGRINEXO_SOPORTE_PASSWORD")
if [[ ${#faltantes[@]} -gt 0 ]]; then
    falla "faltan contraseñas en el entorno: ${faltantes[*]} (perfil $PERFIL, host ${HOST:-socket})."
fi
for clave in "$CLAVE_ADMIN" "$CLAVE_MIGRADOR" "$CLAVE_APP" "$CLAVE_SOPORTE"; do
    [[ "$clave" != *$'\n'* && "$clave" != *$'\r'* ]] || falla "las contraseñas no pueden contener saltos de línea."
done

clave_de() {
    case "$1" in
        migrador_bd) printf '%s' "$CLAVE_MIGRADOR" ;;
        app_ejecucion) printf '%s' "$CLAVE_APP" ;;
        solo_lectura_soporte) printf '%s' "$CLAVE_SOPORTE" ;;
        *) printf '%s' "$CLAVE_ADMIN" ;;
    esac
}

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }

# -----------------------------------------------------------------------------
# Ejecución de psql (nativo o dentro del contenedor). Lee el SQL desde stdin.
# OPCIONES_SESION (PGOPTIONS) solo se usa para la carga de datos QA.
# -----------------------------------------------------------------------------
OPCIONES_SESION=""
DIR_REMOTO=""
# Variables que podrían desviar la conexión hacia otro servidor o servicio.
SIN_ENTORNO_PG=(env -u PGHOST -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE -u PGCONN)

psql_cmd() {           # usuario base [args psql]
    local usuario="$1" base="$2"
    shift 2
    if [[ -n "$CONTENEDOR" ]]; then
        local entorno=(-e "PGSSLMODE=$SSLMODE" -e PGCLIENTENCODING=UTF8 -e "PGOPTIONS=$OPCIONES_SESION")
        local conexion=(-U "$usuario" -d "$base")
        if [[ -n "$HOST" ]]; then
            entorno+=(-e "PGPASSFILE=$DIR_REMOTO/pgpass")
            conexion+=(-h "$HOST" -p "$PUERTO")
        fi
        docker exec -i "${entorno[@]}" "$CONTENEDOR" "${SIN_ENTORNO_PG[@]}" -u PGPASSWORD \
            psql -X -v ON_ERROR_STOP=1 "${conexion[@]}" "$@"
    else
        # La contraseña viaja en el entorno del proceso hijo, nunca en argumentos.
        PGPASSWORD="$(clave_de "$usuario")" PGSSLMODE="$SSLMODE" PGCLIENTENCODING=UTF8 \
            PGOPTIONS="$OPCIONES_SESION" "${SIN_ENTORNO_PG[@]}" \
            psql -X -v ON_ERROR_STOP=1 -h "$HOST" -p "$PUERTO" -U "$usuario" -d "$base" "$@"
    fi
}

ejecutar_archivo() {   # usuario archivo [args psql]
    local usuario="$1" archivo="$2"
    shift 2
    info "$(basename "$archivo") como $usuario" >&2
    psql_cmd "$usuario" "$BASE" -q "$@" -f - < "$archivo"
}

ejecutar_sql() {       # usuario base sql [args psql]
    local usuario="$1" base="$2" sql="$3"
    shift 3
    printf '%s\n' "$sql" | psql_cmd "$usuario" "$base" -q "$@" -f -
}

consultar() {          # usuario base sql [args psql] -> salida sin formato
    local usuario="$1" base="$2" sql="$3"
    shift 3
    printf '%s\n' "$sql" | psql_cmd "$usuario" "$base" -q -tA "$@" -f - | tr -d '\r'
}

limpiar() {
    if [[ -n "$CONTENEDOR" && -n "$DIR_REMOTO" ]]; then
        docker exec "$CONTENEDOR" rm -rf "$DIR_REMOTO" >/dev/null 2>&1 || true
    fi
}
trap limpiar EXIT

# -----------------------------------------------------------------------------
# SQL embebido
# -----------------------------------------------------------------------------
SQL_CONTEOS="$(cat <<'EOF'
SELECT c.relname || '|' ||
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname),
                           false, true, '')))[1]::text
FROM pg_class c
JOIN pg_namespace ns ON ns.oid = c.relnamespace
WHERE ns.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname <> '__EFMigrationsHistory'
ORDER BY c.relname;
EOF
)"

SQL_ROLES_VALIDOS="$(cat <<'EOF'
SELECT string_agg(rolname, ',' ORDER BY rolname)
FROM pg_roles
WHERE rolname IN ('migrador_bd', 'app_ejecucion', 'solo_lectura_soporte')
  AND rolcanlogin;
EOF
)"

SQL_ESTADO_ESQUEMA="$(cat <<'EOF'
SELECT (to_regclass('public.usuarios') IS NOT NULL)::int || '|' || count(*)
FROM pg_class c
JOIN pg_namespace ns ON ns.oid = c.relnamespace
WHERE ns.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname <> '__EFMigrationsHistory';
EOF
)"

# Bases creadas con KAN-23 que conservan el nombre anterior de la columna.
SQL_RENOMBRE_ESTADO_PREVIO="$(cat <<'EOF'
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_attribute
               WHERE attrelid = 'public.auditoria_membresias'::regclass
                 AND attname = 'estado_previo_var' AND NOT attisdropped)
       AND NOT EXISTS (SELECT 1 FROM pg_attribute
                       WHERE attrelid = 'public.auditoria_membresias'::regclass
                         AND attname = 'estado_previo' AND NOT attisdropped) THEN
        ALTER TABLE public.auditoria_membresias RENAME COLUMN estado_previo_var TO estado_previo;
        RAISE NOTICE 'auditoria_membresias.estado_previo_var renombrada a estado_previo.';
    END IF;
END
$$;
EOF
)"

# Lista explícita: 36 tablas, columnas no sensibles de usuarios y las 4 vistas.
# Fuera de la lista: sesiones_usuario, claves_idempotencia,
# "__EFMigrationsHistory", usuarios.hash_contrasena y usuarios.sello_seguridad.
SQL_PRIVILEGIOS_SOPORTE="$(cat <<'EOF'
BEGIN;
SET LOCAL search_path = public;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM solo_lectura_soporte;
GRANT SELECT ON
    public.organizaciones, public.roles, public.permisos, public.permisos_rol,
    public.membresias_organizacion, public.auditoria_membresias, public.adjuntos,
    public.lotes_importacion, public.errores_importacion, public.registros_auditoria,
    public.estandares_medida, public.unidades_medida, public.fincas,
    public.unidades_productivas, public.cultivos, public.variedades_cultivo,
    public.ciclos_produccion, public.unidades_ciclo, public.eventos_estado_ciclo,
    public.cultivos_unidad_ciclo, public.labores_campo, public.insumos_labor,
    public.mano_obra_labor, public.incidencias_operativas, public.evidencias_operacion,
    public.ubicaciones_inventario, public.articulos_catalogo, public.cosechas,
    public.lotes_cosecha, public.saldos_inventario, public.movimientos_inventario,
    public.categorias_costo, public.costos_operativos, public.compradores,
    public.ventas, public.detalles_venta,
    public.v_resumen_economico_ciclo, public.v_posicion_inventario,
    public.v_huella_productiva_trazable, public.v_rendimiento_superficie_ciclo
TO solo_lectura_soporte;
GRANT SELECT (id, nombre_usuario, nombre_usuario_normalizado, correo,
              correo_normalizado, correo_confirmado, numero_telefono, telefono_confirmado,
              nombre_visible, mfa_habilitado, bloqueo_habilitado, fin_bloqueo,
              conteo_intentos_fallidos, estado, fecha_deshabilitacion, es_personal_plataforma,
              puede_crear_organizaciones, fecha_ultimo_acceso, version_fila, fecha_creacion,
              fecha_modificacion)
    ON public.usuarios TO solo_lectura_soporte;
COMMIT;
EOF
)"

SQL_VERIFICACION="$(cat <<'EOF'
DO $$
DECLARE
    n integer;
    faltan text[];
    triggers_inmutables constant text[] := ARRAY[
        'trg_auditoria_membresias__inmutable', 'trg_auditoria_membresias__sin_truncar',
        'trg_registros_auditoria__inmutable', 'trg_registros_auditoria__sin_truncar',
        'trg_eventos_estado_ciclo__inmutable', 'trg_eventos_estado_ciclo__sin_truncar',
        'trg_movimientos_inventario__inmutable', 'trg_movimientos_inventario__sin_truncar'];
BEGIN
    SELECT count(*) INTO n
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p')
      AND c.relname <> '__EFMigrationsHistory';
    IF n <> 39 THEN
        RAISE EXCEPTION 'Se esperaban 39 tablas en public y hay %', n;
    END IF;

    SELECT count(*) INTO n
    FROM pg_constraint
    WHERE contype = 'f' AND convalidated AND connamespace = 'public'::regnamespace;
    IF n <> 173 THEN
        RAISE EXCEPTION 'Se esperaban 173 FK validadas en public y hay %', n;
    END IF;
    SELECT count(*) INTO n
    FROM pg_constraint
    WHERE contype = 'f' AND NOT convalidated AND connamespace = 'public'::regnamespace;
    IF n <> 0 THEN
        RAISE EXCEPTION 'Hay % FK sin validar en public', n;
    END IF;

    SELECT count(*) INTO n
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public' AND c.relkind = 'v'
      AND c.relname IN ('v_resumen_economico_ciclo', 'v_posicion_inventario',
                        'v_huella_productiva_trazable', 'v_rendimiento_superficie_ciclo')
      AND coalesce(c.reloptions, '{}') @> ARRAY['security_invoker=true'];
    IF n <> 4 THEN
        RAISE EXCEPTION 'Se esperaban 4 vistas con security_invoker = true y hay %', n;
    END IF;

    SELECT array_agg(nombre ORDER BY nombre) INTO faltan
    FROM unnest(triggers_inmutables) AS nombre
    WHERE NOT EXISTS (
        SELECT 1
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public' AND NOT t.tgisinternal
          AND t.tgname = nombre AND t.tgenabled = 'O');
    IF faltan IS NOT NULL THEN
        RAISE EXCEPTION 'Triggers de inmutabilidad ausentes o deshabilitados: %', faltan;
    END IF;

    SELECT count(*) INTO n
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND (indexname, indexdef) IN (
        ('ix_unidades_productivas__finca_activas_nombre',
         'CREATE INDEX ix_unidades_productivas__finca_activas_nombre ON public.unidades_productivas USING btree (organizacion_id, finca_id, nombre, id) WHERE esta_activo'),
        ('ix_labores_campo__unidad_ciclo_fecha_real',
         'CREATE INDEX ix_labores_campo__unidad_ciclo_fecha_real ON public.labores_campo USING btree (organizacion_id, unidad_ciclo_id, fecha_inicio_real DESC) WHERE ((fecha_inicio_real IS NOT NULL) AND (unidad_ciclo_id IS NOT NULL))'));
    IF n <> 2 THEN
        RAISE EXCEPTION 'Se esperaban los 2 índices de 08 con su definición y hay %', n;
    END IF;

    RAISE NOTICE 'OK: 39 tablas, 173 FK validadas, 4 vistas security_invoker, 8 triggers de inmutabilidad y 2 índices de 08.';
END
$$;

-- Privilegios de solo_lectura_soporte: nada fuera de la lista explícita.
DO $$
DECLARE
    permitidas constant text[] := ARRAY[
        'organizaciones', 'roles', 'permisos', 'permisos_rol', 'membresias_organizacion',
        'auditoria_membresias', 'adjuntos', 'lotes_importacion', 'errores_importacion',
        'registros_auditoria', 'estandares_medida', 'unidades_medida', 'fincas',
        'unidades_productivas', 'cultivos', 'variedades_cultivo', 'ciclos_produccion',
        'unidades_ciclo', 'eventos_estado_ciclo', 'cultivos_unidad_ciclo', 'labores_campo',
        'insumos_labor', 'mano_obra_labor', 'incidencias_operativas', 'evidencias_operacion',
        'ubicaciones_inventario', 'articulos_catalogo', 'cosechas', 'lotes_cosecha',
        'saldos_inventario', 'movimientos_inventario', 'categorias_costo', 'costos_operativos',
        'compradores', 'ventas', 'detalles_venta',
        'v_resumen_economico_ciclo', 'v_posicion_inventario',
        'v_huella_productiva_trazable', 'v_rendimiento_superficie_ciclo'];
    extra text[];
BEGIN
    SELECT array_agg(c.relname::text ORDER BY c.relname) INTO extra
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND (has_table_privilege('solo_lectura_soporte', c.oid, 'SELECT')
           AND c.relname <> ALL (permitidas)
        OR has_table_privilege('solo_lectura_soporte', c.oid,
                               'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'));
    IF extra IS NOT NULL THEN
        RAISE EXCEPTION 'solo_lectura_soporte tiene privilegios fuera de la lista explícita: %', extra;
    END IF;
    IF has_column_privilege('solo_lectura_soporte', 'public.usuarios', 'hash_contrasena', 'SELECT')
       OR has_column_privilege('solo_lectura_soporte', 'public.usuarios', 'sello_seguridad', 'SELECT') THEN
        RAISE EXCEPTION 'solo_lectura_soporte puede leer credenciales de usuarios';
    END IF;
    IF to_regclass('public."__EFMigrationsHistory"') IS NULL THEN
        RAISE NOTICE 'OK: "__EFMigrationsHistory" no existe; la lista explícita no la incluye.';
    END IF;
    RAISE NOTICE 'OK: solo_lectura_soporte limitado a 36 tablas, columnas no sensibles de usuarios y 4 vistas.';
END
$$;

-- FK compuesta entre organizaciones: una venta de B con comprador de A.
BEGIN;
DO $$
DECLARE
    u uuid := gen_random_uuid();
    org_a uuid := gen_random_uuid();
    org_b uuid := gen_random_uuid();
    comprador_a uuid := gen_random_uuid();
    sufijo text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    estado text;
    restriccion text;
BEGIN
    INSERT INTO public.usuarios (id, nombre_usuario, nombre_usuario_normalizado, nombre_visible)
    VALUES (u, 'sonda.fk.' || sufijo, upper('sonda.fk.' || sufijo), 'Sonda FK');
    INSERT INTO public.organizaciones (id, nombre, creado_por_usuario_id)
    VALUES (org_a, 'Sonda A ' || sufijo, u), (org_b, 'Sonda B ' || sufijo, u);
    INSERT INTO public.compradores (id, organizacion_id, codigo_comprador, nombre_visible,
                                    creado_por_usuario_id)
    VALUES (comprador_a, org_a, 'SONDA-' || sufijo, 'Comprador sonda', u);
    BEGIN
        INSERT INTO public.ventas (organizacion_id, comprador_id, codigo_referencia_interna,
                                   fecha_venta, usuario_responsable_id, creado_por_usuario_id)
        VALUES (org_b, comprador_a, 'SONDA-' || sufijo, now(), u, u);
        RAISE EXCEPTION 'FALLA: se aceptó una venta de la organización B con comprador de la organización A';
    EXCEPTION WHEN foreign_key_violation THEN
        GET STACKED DIAGNOSTICS estado = RETURNED_SQLSTATE, restriccion = CONSTRAINT_NAME;
        IF estado <> '23503' OR restriccion <> 'fk_ventas_comprador' THEN
            RAISE EXCEPTION 'FALLA: se esperaba 23503 en fk_ventas_comprador y llegó % en %',
                estado, restriccion;
        END IF;
        RAISE NOTICE 'OK: FK entre organizaciones rechazada con SQLSTATE % (%).', estado, restriccion;
    END;
END
$$;
ROLLBACK;

\if :qa
DO $$
DECLARE
    r record;
    n bigint;
    vacias text[] := '{}';
BEGIN
    FOR r IN
        SELECT c.relname
        FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p')
          AND c.relname <> '__EFMigrationsHistory'
    LOOP
        EXECUTE format('SELECT count(*) FROM public.%I', r.relname) INTO n;
        IF n = 0 THEN
            vacias := vacias || r.relname::text;
        END IF;
    END LOOP;
    IF cardinality(vacias) > 0 THEN
        RAISE EXCEPTION 'Tablas sin datos QA: %', vacias;
    END IF;
    RAISE NOTICE 'OK: las 39 tablas contienen datos QA.';
END
$$;

BEGIN;
DO $$
BEGIN
    BEGIN
        UPDATE public.ciclos_produccion
        SET estado = 'archivado', usuario_estado_id = usuario_estado_id
        WHERE id = '0194b000-0015-7000-8000-000000000004';
        RAISE EXCEPTION 'FALLA: la máquina de estados aceptó activo -> archivado';
    EXCEPTION WHEN check_violation THEN
        RAISE NOTICE 'OK: transición de ciclo inválida rechazada (activo -> archivado).';
    END;
    BEGIN
        UPDATE public.movimientos_inventario SET motivo = motivo
        WHERE id = '0194b000-0025-7000-8000-000000000001';
        RAISE EXCEPTION 'FALLA: el libro mayor de inventario aceptó un UPDATE';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'OK: movimientos_inventario es inmutable incluso para su dueño.';
    END;
END
$$;
ROLLBACK;
\endif

BEGIN;
DO $$
BEGIN
    BEGIN
        TRUNCATE public.registros_auditoria;
        RAISE EXCEPTION 'FALLA: TRUNCATE permitido sobre registros_auditoria';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'OK: registros_auditoria rechaza TRUNCATE (trigger de inmutabilidad).';
    END;
    BEGIN
        TRUNCATE public.eventos_estado_ciclo;
        RAISE EXCEPTION 'FALLA: TRUNCATE permitido sobre eventos_estado_ciclo';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'OK: eventos_estado_ciclo rechaza TRUNCATE (trigger de inmutabilidad).';
    END;
END
$$;
ROLLBACK;
EOF
)"

SQL_SONDAS_APP="$(cat <<'EOF'
BEGIN;
DO $$
DECLARE
    sondas text[] := ARRAY[
        'UPDATE public.movimientos_inventario SET motivo = motivo',
        'DELETE FROM public.movimientos_inventario',
        'DELETE FROM public.registros_auditoria',
        'UPDATE public.auditoria_membresias SET motivo = motivo',
        'INSERT INTO public.eventos_estado_ciclo (organizacion_id, ciclo_produccion_id, estado_destino, usuario_actor_id, version_fila_ciclo) VALUES (gen_random_uuid(), gen_random_uuid(), ''activo'', gen_random_uuid(), 99)',
        'TRUNCATE public.ventas',
        'UPDATE public.usuarios SET es_personal_plataforma = true',
        'UPDATE public.organizaciones SET ubicacion_datos = ''silo-intruso''',
        'DELETE FROM public.ventas',
        'CREATE TABLE public.sonda_intrusa (id integer)',
        'DROP VIEW public.v_posicion_inventario',
        'ALTER TABLE public.cosechas DISABLE TRIGGER ALL'
    ];
    sonda text;
BEGIN
    FOREACH sonda IN ARRAY sondas LOOP
        BEGIN
            EXECUTE sonda;
            RAISE EXCEPTION 'FALLA de seguridad: app_ejecucion pudo ejecutar: %', sonda
                USING ERRCODE = 'P0001';
        EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'OK (denegado): %', left(sonda, 70);
        END;
    END LOOP;
END
$$;
SELECT 'v_resumen_economico_ciclo' AS vista, count(*) AS filas FROM public.v_resumen_economico_ciclo
UNION ALL SELECT 'v_posicion_inventario', count(*) FROM public.v_posicion_inventario
UNION ALL SELECT 'v_huella_productiva_trazable', count(*) FROM public.v_huella_productiva_trazable
UNION ALL SELECT 'v_rendimiento_superficie_ciclo', count(*) FROM public.v_rendimiento_superficie_ciclo;
ROLLBACK;
EOF
)"

SQL_SONDAS_SOPORTE="$(cat <<'EOF'
BEGIN;
DO $$
DECLARE
    denegadas text[] := ARRAY[
        'SELECT 1 FROM public.sesiones_usuario LIMIT 1',
        'SELECT 1 FROM public.claves_idempotencia LIMIT 1',
        'SELECT hash_contrasena FROM public.usuarios LIMIT 1',
        'SELECT sello_seguridad FROM public.usuarios LIMIT 1',
        'SELECT * FROM public.usuarios LIMIT 1'];
    sonda text;
    n bigint;
BEGIN
    IF to_regclass('public."__EFMigrationsHistory"') IS NOT NULL THEN
        denegadas := denegadas || 'SELECT 1 FROM public."__EFMigrationsHistory" LIMIT 1'::text;
    END IF;
    FOREACH sonda IN ARRAY denegadas LOOP
        BEGIN
            EXECUTE sonda;
            RAISE EXCEPTION 'FALLA de seguridad: solo_lectura_soporte pudo ejecutar: %', sonda
                USING ERRCODE = 'P0001';
        EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'OK (denegado): %', sonda;
        END;
    END LOOP;

    BEGIN
        UPDATE public.fincas SET nombre = nombre;
        RAISE EXCEPTION 'FALLA de seguridad: solo_lectura_soporte pudo modificar fincas'
            USING ERRCODE = 'P0001';
    EXCEPTION WHEN insufficient_privilege OR read_only_sql_transaction THEN
        RAISE NOTICE 'OK (denegado): UPDATE public.fincas';
    END;

    SELECT count(*) INTO n FROM public.fincas;
    SELECT count(*) INTO n FROM (SELECT id, correo, estado FROM public.usuarios) u;
    SELECT count(*) INTO n FROM public.v_resumen_economico_ciclo;
    SELECT count(*) INTO n FROM public.v_posicion_inventario;
    SELECT count(*) INTO n FROM public.v_huella_productiva_trazable;
    SELECT count(*) INTO n FROM public.v_rendimiento_superficie_ciclo;
    RAISE NOTICE 'OK: lectura permitida de tablas operativas, columnas no sensibles de usuarios y 4 vistas.';
END
$$;
ROLLBACK;
EOF
)"

# -----------------------------------------------------------------------------
# 0. Prerrequisitos
# -----------------------------------------------------------------------------
paso "Perfil: $PERFIL | base: $BASE | modo: $([[ -n "$CONTENEDOR" ]] && echo "docker ($CONTENEDOR${HOST:+ -> $HOST})" || echo "psql nativo ($HOST)") | QA: $INCLUIR_QA"

if [[ -n "$CONTENEDOR" ]]; then
    command -v docker >/dev/null || { echo "docker no está disponible en PATH." >&2; exit 1; }
    if [[ "$(docker inspect -f '{{.State.Running}}' "$CONTENEDOR" 2>/dev/null)" != "true" ]]; then
        echo "El contenedor '$CONTENEDOR' no existe o no está en ejecución." >&2; exit 1
    fi
else
    command -v psql >/dev/null || { echo "psql no está disponible en PATH (use --contenedor)." >&2; exit 1; }
fi

for f in 00_roles_azure_pg.sql 01_dominio1_identidad_multitenant.sql \
         02_dominio2_fincas_ciclos_operaciones.sql 03_dominio3_cosecha_inventario_ventas.sql \
         04_vistas_y_privilegios.sql 05_catalogos_semilla.sql 08_indices_optimizacion_kan24.sql; do
    [[ -f "$DIR_SQL/$f" ]] || { echo "Falta $DIR_SQL/$f" >&2; exit 1; }
done
if [[ $INCLUIR_QA -eq 1 && ! -f "$DIR_SQL/06_datos_prueba_qa.sql" ]]; then
    echo "Falta $DIR_SQL/06_datos_prueba_qa.sql" >&2; exit 1
fi

# Contenedor con --host: pgpass 0600 en un directorio propio de esta ejecución,
# escrito por stdin para que ninguna contraseña aparezca en argumentos.
if [[ -n "$CONTENEDOR" && -n "$HOST" ]]; then
    DIR_REMOTO="/tmp/agrinexo_init_$(date +%s)_$$_${RANDOM}${RANDOM}"
    escapar_pgpass() { local v="${1//\\/\\\\}"; printf '%s' "${v//:/\\:}"; }
    {
        for usuario in "$ADMIN_USUARIO" migrador_bd app_ejecucion solo_lectura_soporte; do
            printf '*:*:*:%s:%s\n' "$(escapar_pgpass "$usuario")" "$(escapar_pgpass "$(clave_de "$usuario")")"
        done
    } | docker exec -i "$CONTENEDOR" sh -c 'umask 077 && mkdir "$1" && cat > "$1/pgpass"' sh "$DIR_REMOTO"
fi

# -----------------------------------------------------------------------------
# 1. Base de datos (solo perfil local)
# -----------------------------------------------------------------------------
if [[ "$PERFIL" == "local" ]]; then
    paso "Base de datos local"
    if [[ $RECREAR -eq 1 ]]; then
        info "Eliminando la base $BASE (--recrear)"
        ejecutar_sql "$ADMIN_USUARIO" postgres 'DROP DATABASE IF EXISTS :"base" WITH (FORCE);' -v base="$BASE"
    fi
    existe="$(consultar "$ADMIN_USUARIO" postgres \
        "SELECT 1 FROM pg_database WHERE datname = :'base';" -v base="$BASE")"
    if [[ "$existe" != "1" ]]; then
        info "Creando la base $BASE"
        ejecutar_sql "$ADMIN_USUARIO" postgres \
            "CREATE DATABASE :\"base\" ENCODING 'UTF8' TEMPLATE template0;" -v base="$BASE"
    else
        info "La base $BASE ya existe"
    fi
fi

# -----------------------------------------------------------------------------
# 2. Roles (administrador)
# -----------------------------------------------------------------------------
paso "Roles de base de datos"
ejecutar_archivo "$ADMIN_USUARIO" "$DIR_SQL/00_roles_azure_pg.sql" > /dev/null

# LOGIN + contraseña por stdin: el valor no aparece en argumentos ni en -v.
escapar_literal() { printf "'%s'" "${1//\'/\'\'}"; }
SQL_CLAVES="SET standard_conforming_strings = on;"
for rol in migrador_bd app_ejecucion solo_lectura_soporte; do
    SQL_CLAVES+=$'\n'"ALTER ROLE $rol LOGIN PASSWORD $(escapar_literal "$(clave_de "$rol")");"
done
ejecutar_sql "$ADMIN_USUARIO" "$BASE" "$SQL_CLAVES"
unset SQL_CLAVES
info "LOGIN y contraseña fijados para migrador_bd, app_ejecucion y solo_lectura_soporte"

roles="$(consultar "$ADMIN_USUARIO" "$BASE" "$SQL_ROLES_VALIDOS")"
if [[ "$roles" != "app_ejecucion,migrador_bd,solo_lectura_soporte" ]]; then
    echo "FALLA: roles con LOGIN esperados: app_ejecucion,migrador_bd,solo_lectura_soporte; encontrados: ${roles:-ninguno}" >&2
    exit 1
fi
info "OK: migrador_bd, app_ejecucion y solo_lectura_soporte existen con LOGIN"

# -----------------------------------------------------------------------------
# 3. DDL (migrador_bd)
# -----------------------------------------------------------------------------
paso "Esquema (01..04)"
estado="$(consultar migrador_bd "$BASE" "$SQL_ESTADO_ESQUEMA")"
tiene_usuarios="${estado%%|*}"
tablas="${estado#*|}"
if [[ "$tiene_usuarios" == "0" && "$tablas" == "0" ]]; then
    for f in 01_dominio1_identidad_multitenant.sql 02_dominio2_fincas_ciclos_operaciones.sql \
             03_dominio3_cosecha_inventario_ventas.sql 04_vistas_y_privilegios.sql; do
        ejecutar_archivo migrador_bd "$DIR_SQL/$f"
    done
elif [[ "$tiene_usuarios" == "1" && "$tablas" -ge 39 ]]; then
    info "El esquema ya existe ($tablas tablas); se omite 01..04"
    ejecutar_sql migrador_bd "$BASE" "$SQL_RENOMBRE_ESTADO_PREVIO"
else
    echo "FALLA: esquema parcial en $BASE ($tablas de 39 tablas; usuarios=$tiene_usuarios)." >&2
    echo "       No se reanuda 01..04 sobre un despliegue incompleto. Restaure la base o use --recrear en local." >&2
    exit 1
fi

paso "Privilegios de soporte (lista explícita)"
ejecutar_sql migrador_bd "$BASE" "$SQL_PRIVILEGIOS_SOPORTE"

# -----------------------------------------------------------------------------
# 4. Catálogos semilla, índices de 08 y datos QA
# -----------------------------------------------------------------------------
paso "Catálogos semilla e índices de optimización"
ejecutar_archivo migrador_bd "$DIR_SQL/05_catalogos_semilla.sql" > /dev/null
ejecutar_archivo migrador_bd "$DIR_SQL/08_indices_optimizacion_kan24.sql"
info "Re-ejecución de 08 (idempotencia)"
ejecutar_archivo migrador_bd "$DIR_SQL/08_indices_optimizacion_kan24.sql"

cargar_qa() {
    OPCIONES_SESION="-c agrinexo.permitir_datos_qa=si -c agrinexo.entorno=$ENTORNO_QA"
    ejecutar_archivo migrador_bd "$DIR_SQL/06_datos_prueba_qa.sql" > /dev/null
    OPCIONES_SESION=""
}
if [[ $INCLUIR_QA -eq 1 ]]; then
    paso "Datos QA (agrinexo.entorno=$ENTORNO_QA)"
    cargar_qa
fi

# -----------------------------------------------------------------------------
# 5. Prueba de idempotencia: segunda ejecución sin cambios en los conteos
# -----------------------------------------------------------------------------
paso "Prueba de idempotencia (segunda ejecución)"
antes="$(consultar migrador_bd "$BASE" "$SQL_CONTEOS")"
ejecutar_archivo migrador_bd "$DIR_SQL/05_catalogos_semilla.sql" > /dev/null
if [[ $INCLUIR_QA -eq 1 ]]; then
    cargar_qa
fi
despues="$(consultar migrador_bd "$BASE" "$SQL_CONTEOS")"
if [[ "$antes" != "$despues" ]]; then
    echo "FALLA: los conteos cambiaron tras la segunda ejecución" >&2
    diff <(echo "$antes") <(echo "$despues") >&2 || true
    exit 1
fi
info "OK: conteos idénticos tras re-ejecutar 05$([[ $INCLUIR_QA -eq 1 ]] && echo ' y 06')"

# -----------------------------------------------------------------------------
# 6. Verificaciones de integridad y seguridad
# -----------------------------------------------------------------------------
paso "Verificaciones de integridad"
ejecutar_sql migrador_bd "$BASE" "$SQL_VERIFICACION" -v qa="$INCLUIR_QA"

paso "Filas por tabla"
total=0
while IFS='|' read -r tabla filas; do
    [[ -z "$tabla" ]] && continue
    printf '    %-28s %10s\n' "$tabla" "$filas"
    total=$((total + filas))
done <<< "$despues"
printf '    %-28s %10s\n' "TOTAL" "$total"

paso "Sondas negativas de seguridad como app_ejecucion"
ejecutar_sql app_ejecucion "$BASE" "$SQL_SONDAS_APP"

paso "Sondas de seguridad como solo_lectura_soporte"
ejecutar_sql solo_lectura_soporte "$BASE" "$SQL_SONDAS_SOPORTE"

paso "Base de datos lista ($PERFIL)"

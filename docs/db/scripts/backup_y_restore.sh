#!/usr/bin/env bash
# AgriNexo / Everfield-SaaS · KAN-24 · Respaldo y simulacro de restauración
# Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
# Bash 4.3+, clientes PostgreSQL 17 locales o dentro de --docker-container.
# Configure PGHOST, PGPORT, PGUSER y PGDATABASE. Use PGPASSFILE o .pgpass.
# Para Neon use el endpoint directo. Para Azure Flexible Server use TLS
# (PGSSLMODE=require o verify-full). El simulacro requiere CREATEDB y acceso a
# la base de mantenimiento indicada en PGMAINTDB (postgres por defecto).
# Puede ejecutar el simulacro por separado en otro servidor.
# En Docker, configure los archivos de credenciales y TLS dentro del contenedor.
# Ejemplos:
#   bash backup_y_restore.sh full-drill --output-dir ./respaldos
#   bash backup_y_restore.sh restore-drill --dump ./ruta/respaldo.dump
set -Eeuo pipefail
umask 077

fallar() {
    fallo_explicito=1
    printf 'FAIL · %s\n' "$*" >&2
    exit 1
}

if [[ ${1:-} == --mode ]]; then shift; fi
modo=${1:-}
case "$modo" in
    backup|restore-drill|full-drill) shift ;;
    *) fallar 'Uso: backup_y_restore.sh [--mode] {backup|restore-drill|full-drill} [--output-dir ruta] [--dump ruta] [--docker-container nombre]' ;;
esac

directorio_salida="$HOME/.agrinexo/respaldos"
contenedor=
archivo=
while (( $# )); do
    [[ $# -ge 2 && -n $2 ]] || fallar "Falta el valor de $1."
    case "$1" in
        --output-dir) directorio_salida=$2 ;;
        --dump) archivo=$2 ;;
        --docker-container) contenedor=$2 ;;
        *) fallar "Opción desconocida $1." ;;
    esac
    shift 2
done

if [[ $modo == restore-drill ]]; then
    [[ -n $archivo ]] || fallar 'Indique --dump para el simulacro.'
else
    [[ -z $archivo ]] || fallar 'Use --dump únicamente con restore-drill.'
    [[ -n ${PGDATABASE:-} ]] || fallar 'Configure PGDATABASE con la base de origen.'
fi

host=${PGHOST:-}
case ${host,,} in
    ''|localhost|127.0.0.1|::1|/*) ;;
    *) export PGSSLMODE=${PGSSLMODE:-require} ;;
esac
base_mantenimiento=${PGMAINTDB:-postgres}
export PGCONNECT_TIMEOUT=${PGCONNECT_TIMEOUT:-10}
export PGCLIENTENCODING=UTF8

opciones_docker=()
if [[ -n $contenedor ]]; then
    [[ $contenedor =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || fallar 'Nombre de contenedor inválido.'
    command -v docker >/dev/null || fallar 'Docker no está disponible.'
    for variable in PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD \
                    PGSSLMODE PGCONNECT_TIMEOUT PGCLIENTENCODING; do
        if [[ -v $variable ]]; then
            opciones_docker+=(--env "$variable")
        fi
    done
else
    for programa in psql pg_dump pg_restore; do
        command -v "$programa" >/dev/null || fallar "Falta $programa."
    done
fi

if command -v sha256sum >/dev/null; then
    comando_sha256=(sha256sum)
elif command -v shasum >/dev/null; then
    comando_sha256=(shasum -a 256)
else
    fallar 'Se requiere sha256sum o shasum.'
fi

cliente() {
    if [[ -n $contenedor ]]; then
        docker exec -i "${opciones_docker[@]}" "$contenedor" "$@"
    else
        "$@"
    fi
}

sql() {
    cliente psql -X -qAt -w -v ON_ERROR_STOP=1 "$@"
}

temporal=
scratch=
entrada=
salida=
pid_snapshot=
etapa=preparacion
limpiar() {
    local estado=$?
    set +e
    if [[ -n $entrada ]]; then exec {entrada}>&-; fi
    if [[ -n $salida ]]; then exec {salida}<&-; fi
    if [[ -n $pid_snapshot ]]; then wait "$pid_snapshot"; fi
    if [[ -n $scratch ]] && ! sql --dbname="$base_mantenimiento" -c "DROP DATABASE IF EXISTS $scratch WITH (FORCE)"; then
        printf 'FAIL · No se pudo eliminar la base temporal %s.\n' "$scratch" >&2
        estado=1
    fi
    if [[ -n $temporal ]]; then
        rm -f -- "$temporal/respaldo.dump" "$temporal/respaldo.dump.sha256" "$temporal/respaldo.dump.manifiesto.json"
        rmdir -- "$temporal"
    fi
    if (( estado != 0 )) && [[ -z ${fallo_explicito:-} ]]; then
        printf 'FAIL · Etapa %s, código %s.\n' "$etapa" "$estado" >&2
    fi
    exit "$estado"
}
trap limpiar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Se compara el historial de EF si existe, aparte de las 39 tablas de dominio.
# El inventario de public excluye los objetos de extensiones y los triggers internos.
inventario_sql=$(cat <<'SQL'
WITH tablas AS MATERIALIZED (
    SELECT c.oid, c.relname, n.nspname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d
                      WHERE d.classid = 'pg_catalog.pg_class'::regclass
                        AND d.objid = c.oid AND d.deptype = 'e')
), vistas AS (
    SELECT count(*) AS cantidad
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'v'
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d
                      WHERE d.classid = 'pg_catalog.pg_class'::regclass
                        AND d.objid = c.oid AND d.deptype = 'e')
)
SELECT jsonb_build_object(
    'tablas', (SELECT count(*) FROM tablas WHERE relname <> '__EFMigrationsHistory'),
    'vistas', (SELECT cantidad FROM vistas),
    'triggers', (SELECT count(*) FROM pg_catalog.pg_trigger t
                 JOIN tablas b ON b.oid = t.tgrelid WHERE NOT t.tgisinternal),
    'filas_por_tabla', COALESCE((
        SELECT jsonb_object_agg(relname, (xpath('/table/row/filas/text()',
            query_to_xml(format('SELECT count(*) AS filas FROM %I.%I', nspname, relname),
                         false, false, '')))[1]::text::bigint)
        FROM tablas
    ), '{}'::jsonb)
) AS inventario
SQL
)
manifiesto_sql=$(cat <<SQL
SELECT jsonb_build_object(
    'fecha_utc', to_char(transaction_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'version_postgresql', current_setting('server_version'),
    'inventario', i.inventario
)
FROM ($inventario_sql) i;
SQL
)
paridad_sql=$(cat <<SQL
WITH manifiesto AS (
    SELECT convert_from(decode(:'manifiesto_hex', 'hex'), 'UTF8')::jsonb -> 'inventario' AS esperado
), comparacion AS (
    SELECT m.esperado, i.inventario AS obtenido
    FROM ($inventario_sql) i CROSS JOIN manifiesto m
)
SELECT CASE
    WHEN esperado -> 'tablas' IS DISTINCT FROM '39'::jsonb
      OR esperado -> 'vistas' IS DISTINCT FROM '4'::jsonb
        THEN 'El manifiesto debe registrar 39 tablas de dominio y 4 vistas.'
    WHEN esperado IS DISTINCT FROM obtenido
        THEN format(
            'Paridad fallida. Tablas %s/%s, vistas %s/%s, triggers %s/%s (obtenido/esperado). Tablas con diferencia de filas: %s.',
            obtenido ->> 'tablas', esperado ->> 'tablas',
            obtenido ->> 'vistas', esperado ->> 'vistas',
            obtenido ->> 'triggers', esperado ->> 'triggers',
            COALESCE((
                SELECT string_agg(COALESCE(e.key, o.key), ', ' ORDER BY COALESCE(e.key, o.key))
                FROM jsonb_each(esperado -> 'filas_por_tabla') e
                FULL JOIN jsonb_each(obtenido -> 'filas_por_tabla') o USING (key)
                WHERE e.value IS DISTINCT FROM o.value
            ), 'ninguna')
        )
    ELSE 'OK'
END
FROM comparacion;
SQL
)
vistas_sql=$(cat <<'SQL'
SELECT * FROM public.v_resumen_economico_ciclo LIMIT 1;
SELECT * FROM public.v_posicion_inventario LIMIT 1;
SELECT * FROM public.v_huella_productiva_trazable LIMIT 1;
SELECT * FROM public.v_rendimiento_superficie_ciclo LIMIT 1;
SQL
)

marca=$(date -u +%Y%m%dT%H%M%SZ)
sufijo=$(od -An -N8 -tx1 /dev/urandom | tr -d '[:space:]')

respaldo() {
    etapa=respaldo
    mkdir -p -- "$directorio_salida"
    temporal=$(mktemp -d "$directorio_salida/.kan24.XXXXXXXX")
    local destino="$directorio_salida/agrinexo_${marca}_$sufijo"
    local copia="$temporal/respaldo.dump"
    local snapshot manifiesto fd_entrada fd_salida hash

    # La sesión exporta un snapshot y sigue abierta hasta que termina pg_dump.
    coproc SESION { sql; }
    pid_snapshot=$SESION_PID
    fd_entrada=${SESION[1]}
    fd_salida=${SESION[0]}
    exec {entrada}>&"$fd_entrada" {salida}<&"$fd_salida"
    exec {fd_entrada}>&- {fd_salida}<&-
    printf 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSET LOCAL row_security = off;\nSELECT pg_export_snapshot();\n%s\n' \
        "$manifiesto_sql" >&"$entrada"
    IFS= read -r snapshot <&"$salida"
    IFS= read -r manifiesto <&"$salida"
    snapshot=${snapshot%$'\r'}
    manifiesto=${manifiesto%$'\r'}
    [[ $snapshot =~ ^[0-9A-Fa-f-]+$ && $manifiesto == \{*\} ]] || fallar 'Snapshot o manifiesto inválido.'

    cliente pg_dump -w --format=custom --compress=9 --verbose --snapshot="$snapshot" >"$copia"
    printf 'ROLLBACK;\n\\q\n' >&"$entrada"
    exec {entrada}>&- {salida}<&-
    entrada=
    salida=
    wait "$pid_snapshot"
    pid_snapshot=

    hash=$("${comando_sha256[@]}" <"$copia")
    printf '%s\n' "${hash%% *}" >"$copia.sha256"
    printf '%s\n' "$manifiesto" >"$copia.manifiesto.json"
    mv -- "$temporal" "$destino"
    temporal=
    archivo="$destino/respaldo.dump"
    printf 'PASS · Respaldo %s\n' "$archivo"
}

simulacro() {
    etapa=validacion_sha256
    [[ -f $archivo && -f $archivo.sha256 && -s $archivo.manifiesto.json ]] ||
        fallar 'Se requieren el dump, su SHA-256 y su manifiesto.'
    local esperado obtenido manifiesto_hex resultado
    esperado=$(tr -d '\r\n' <"$archivo.sha256")
    obtenido=$("${comando_sha256[@]}" <"$archivo")
    [[ $esperado =~ ^[a-fA-F0-9]{64}$ && ${esperado,,} == "${obtenido%% *}" ]] ||
        fallar 'El SHA-256 del dump no coincide.'
    manifiesto_hex=$(od -An -v -tx1 "$archivo.manifiesto.json" | tr -d '[:space:]')

    etapa=creacion_temporal
    local nombre="agrinexo_restore_drill_${marca,,}_$sufijo"
    sql --dbname="$base_mantenimiento" -c "CREATE DATABASE $nombre WITH TEMPLATE template0"
    scratch=$nombre
    sql --dbname="$base_mantenimiento" -c "REVOKE CONNECT ON DATABASE $scratch FROM PUBLIC"

    etapa=restauracion
    cliente pg_restore -w --dbname="$scratch" --exit-on-error --no-owner --no-privileges \
        --single-transaction <"$archivo"

    etapa=paridad
    resultado=$(sql --dbname="$scratch" -v "manifiesto_hex=$manifiesto_hex" <<<"$paridad_sql")
    [[ ${resultado%$'\r'} == OK ]] || fallar "$resultado"

    etapa=lectura_de_vistas
    sql --dbname="$scratch" -c "$vistas_sql" >/dev/null

    etapa=eliminacion_temporal
    sql --dbname="$base_mantenimiento" -c "DROP DATABASE $scratch WITH (FORCE)"
    scratch=
    printf 'PASS · SHA-256, 39 tablas, 4 vistas, triggers, filas por tabla y lectura de vistas.\n'
}

case "$modo" in
    backup) respaldo ;;
    restore-drill) simulacro ;;
    full-drill) respaldo; simulacro ;;
esac

-- AgriNexo / Everfield-SaaS · KAN-24 · Optimización de consultas críticas
-- Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
-- Ejecutar con psql -X -f en una base PostgreSQL 17 de QA o en una copia,
-- con permisos de lectura y de bloqueo de fila en saldos_inventario.
-- Comparar antes y después de 08 con los mismos datos y estadísticas actualizadas.
-- Repetir con caché caliente y revisar filas reales, buffers y ordenamientos.
-- Si falta un caso de prueba, su consulta puede devolver cero filas.

\set ON_ERROR_STOP on
\pset pager off

\echo 'A. Consultas críticas del MVP'
BEGIN READ ONLY;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL statement_timeout = '60s';

-- Muestreo fuera de los planes. El valor vacío representa una muestra ausente.
SELECT
    COALESCE((SELECT nombre_usuario_normalizado FROM usuarios
              WHERE estado = 'activo' ORDER BY id LIMIT 1), '') AS usuario,
    COALESCE((SELECT correo_normalizado FROM usuarios
              WHERE estado = 'activo' AND correo_normalizado IS NOT NULL
              ORDER BY id LIMIT 1), '') AS correo,
    COALESCE((SELECT encode(hash_token, 'hex') FROM sesiones_usuario
              WHERE fecha_revocacion IS NULL AND fecha_expiracion > now()
              ORDER BY fecha_expiracion, id LIMIT 1), '') AS token,
    COALESCE((SELECT organizacion_id::text FROM cosechas WHERE estado = 'confirmado'
              ORDER BY organizacion_id LIMIT 1),
             (SELECT id::text FROM organizaciones ORDER BY fecha_creacion, id LIMIT 1), '') AS org,
    COALESCE((SELECT organizacion_id::text FROM fincas WHERE esta_activo
              ORDER BY organizacion_id LIMIT 1), '') AS org_fincas,
    COALESCE((SELECT organizacion_id::text FROM ciclos_produccion WHERE estado = 'activo'
              ORDER BY organizacion_id LIMIT 1), '') AS org_ciclos
\gset

SELECT COALESCE(m.organizacion_id::text, '') AS org_rbac,
       COALESCE(m.usuario_id::text, '') AS usuario_rbac
FROM (VALUES (1)) AS muestra(n)
LEFT JOIN LATERAL (
    SELECT m.organizacion_id, m.usuario_id
    FROM membresias_organizacion m
    JOIN organizaciones o ON o.id = m.organizacion_id AND o.estado = 'activo'
    WHERE m.estado = 'activo'
    ORDER BY m.organizacion_id, m.usuario_id
    LIMIT 1
) m ON true
\gset

SELECT COALESCE(h.organizacion_id::text, '') AS org_cosecha,
       COALESCE(h.ciclo_produccion_id::text, '') AS ciclo_cosecha,
       COALESCE(h.lote_id::text, '') AS lote
FROM (VALUES (1)) AS muestra(n)
LEFT JOIN LATERAL (
    SELECT h.organizacion_id, h.ciclo_produccion_id, l.id AS lote_id
    FROM cosechas h
    JOIN lotes_cosecha l ON (l.organizacion_id, l.cosecha_id) = (h.organizacion_id, h.id)
    WHERE h.estado = 'confirmado'
    ORDER BY h.organizacion_id, h.fecha_cosecha DESC, h.id, l.id
    LIMIT 1
) h ON true
\gset

SELECT COALESCE(l.organizacion_id::text, '') AS org_labores,
       COALESCE(l.ciclo_produccion_id::text, '') AS ciclo_labores,
       COALESCE((l.fecha_inicio_real - interval '90 days')::text, '') AS desde
FROM (VALUES (1)) AS muestra(n)
LEFT JOIN LATERAL (
    SELECT u.organizacion_id, u.ciclo_produccion_id, l.fecha_inicio_real
    FROM unidades_ciclo u
    JOIN labores_campo l ON (l.organizacion_id, l.unidad_ciclo_id) = (u.organizacion_id, u.id)
    WHERE l.fecha_inicio_real IS NOT NULL
    ORDER BY l.fecha_inicio_real DESC, l.id
    LIMIT 1
) l ON true
\gset

-- El plan genérico conserva los parámetros de identidad fuera del informe.
SET LOCAL plan_cache_mode = force_generic_plan;

\echo '01. Inicio de sesión por identidad normalizada'
PREPARE kan24_inicio_sesion(text, text) AS
SELECT id, estado, hash_contrasena, fin_bloqueo, conteo_intentos_fallidos
FROM usuarios
WHERE nombre_usuario_normalizado = $1 OR correo_normalizado = $2;

EXPLAIN (ANALYZE, BUFFERS)
EXECUTE kan24_inicio_sesion(NULLIF(:'usuario', ''), NULLIF(:'correo', ''));

\echo '02. Sesión activa por hash y vigencia'
-- hash_token es el nombre físico del hash del token de sesión.
PREPARE kan24_sesion(bytea) AS
SELECT s.usuario_id, s.ticket_sesion, s.fecha_expiracion
FROM sesiones_usuario s
JOIN usuarios u ON u.id = s.usuario_id AND u.estado = 'activo'
WHERE s.hash_token = $1 AND s.fecha_revocacion IS NULL AND s.fecha_expiracion > now();

EXPLAIN (ANALYZE, BUFFERS)
EXECUTE kan24_sesion(decode(NULLIF(:'token', ''), 'hex'));

DEALLOCATE kan24_inicio_sesion;
DEALLOCATE kan24_sesion;
SET LOCAL plan_cache_mode = auto;

\echo '03. Resolución RBAC por usuario y organización'
EXPLAIN (ANALYZE, BUFFERS)
SELECT m.id AS membresia_id, r.codigo AS rol,
       array_agg(p.codigo ORDER BY p.codigo) FILTER (WHERE p.codigo IS NOT NULL) AS permisos
FROM membresias_organizacion m
JOIN organizaciones o ON o.id = m.organizacion_id AND o.estado = 'activo'
JOIN roles r ON r.id = m.rol_id
LEFT JOIN permisos_rol rp ON rp.rol_id = r.id
LEFT JOIN permisos p ON p.id = rp.permiso_id
WHERE m.organizacion_id = NULLIF(:'org_rbac', '')::uuid
  AND m.usuario_id = NULLIF(:'usuario_rbac', '')::uuid
  AND m.estado = 'activo'
GROUP BY m.id, r.codigo;

\echo '04. Fincas activas con sus unidades productivas activas'
EXPLAIN (ANALYZE, BUFFERS)
SELECT f.id, f.nombre, f.valor_area, f.unidad_area_id,
       COALESCE(u.unidades, '[]'::jsonb) AS unidades
FROM fincas f
LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.nombre, 'codigo', u.codigo)
                     ORDER BY u.nombre, u.id) AS unidades
    FROM unidades_productivas u
    WHERE u.organizacion_id = f.organizacion_id AND u.finca_id = f.id AND u.esta_activo
) u ON true
WHERE f.organizacion_id = NULLIF(:'org_fincas', '')::uuid AND f.esta_activo
ORDER BY f.nombre, f.id;

\echo '05. Ciclos activos, cultivo principal y superficie asignada'
-- El esquema carece de un marcador de cultivo principal. El tablero toma el
-- cultivo con mayor superficie convertible a m² y desempata por ID.
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.id, c.nombre, c.fecha_inicio_prevista, datos.cultivo_principal, datos.superficie_m2
FROM ciclos_produccion c
LEFT JOIN LATERAL (
    SELECT (array_agg(s.nombre ORDER BY s.area_m2 DESC, s.cultivo_id)
               FILTER (WHERE s.area_m2 IS NOT NULL))[1]
               AS cultivo_principal,
           CASE WHEN bool_and(s.area_completa) THEN sum(s.area_m2) END AS superficie_m2
    FROM (
        SELECT cu.cultivo_id, ca.nombre,
               sum(cu.valor_area_asignada * um.numerador_factor /
                   NULLIF(um.denominador_factor, 0)) AS area_m2,
               bool_and(cu.valor_area_asignada IS NOT NULL AND um.numerador_factor IS NOT NULL
                        AND um.denominador_factor IS NOT NULL) AS area_completa
        FROM unidades_ciclo uc
        JOIN cultivos_unidad_ciclo cu ON (cu.organizacion_id, cu.unidad_ciclo_id) =
                                         (uc.organizacion_id, uc.id)
        JOIN cultivos ca ON (ca.organizacion_id, ca.id) = (cu.organizacion_id, cu.cultivo_id)
        LEFT JOIN unidades_medida um ON (um.organizacion_id, um.id) =
                                        (cu.organizacion_id, cu.unidad_area_asignada_id)
                                    AND um.dimension = 'area'
        WHERE (uc.organizacion_id, uc.ciclo_produccion_id) = (c.organizacion_id, c.id)
        GROUP BY cu.cultivo_id, ca.nombre
    ) s
) datos ON true
WHERE c.organizacion_id = NULLIF(:'org_ciclos', '')::uuid AND c.estado = 'activo'
ORDER BY c.fecha_inicio_prevista, c.id;

\echo '06. Historial ejecutado con insumos y mano de obra de un ciclo'
EXPLAIN (ANALYZE, BUFFERS)
SELECT l.id, l.tipo_labor, l.estado, l.fecha_inicio_real,
       COALESCE(i.insumos, '[]'::jsonb) AS insumos,
       COALESCE(m.mano_obra, '[]'::jsonb) AS mano_obra
FROM unidades_ciclo uc
JOIN labores_campo l ON (l.organizacion_id, l.unidad_ciclo_id) = (uc.organizacion_id, uc.id)
LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('articulo_id', i.articulo_catalogo_id,
                      'cantidad', i.cantidad, 'unidad_medida_id', i.unidad_medida_id)
                     ORDER BY i.id) AS insumos
    FROM insumos_labor i
    WHERE (i.organizacion_id, i.labor_campo_id) = (l.organizacion_id, l.id)
) i ON true
LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('cantidad_trabajadores', m.cantidad_trabajadores,
                      'horas_persona', m.horas_persona) ORDER BY m.id) AS mano_obra
    FROM mano_obra_labor m
    WHERE (m.organizacion_id, m.labor_campo_id) = (l.organizacion_id, l.id)
) m ON true
WHERE uc.organizacion_id = NULLIF(:'org_labores', '')::uuid
  AND uc.ciclo_produccion_id = NULLIF(:'ciclo_labores', '')::uuid
  AND l.unidad_ciclo_id IS NOT NULL
  AND l.fecha_inicio_real >= NULLIF(:'desde', '')::timestamptz
ORDER BY l.fecha_inicio_real DESC, l.id;

\echo '07. Cosechas confirmadas y lotes clasificados de un ciclo'
EXPLAIN (ANALYZE, BUFFERS)
SELECT h.id, h.codigo_cosecha, h.fecha_cosecha, l.id AS lote_cosecha_id,
       l.codigo_lote, l.grado_calidad, l.clasificacion_calibre, l.cantidad_comercializable
FROM cosechas h
JOIN lotes_cosecha l ON (l.organizacion_id, l.cosecha_id) = (h.organizacion_id, h.id)
WHERE h.organizacion_id = NULLIF(:'org_cosecha', '')::uuid
  AND h.ciclo_produccion_id = NULLIF(:'ciclo_cosecha', '')::uuid
  AND h.estado = 'confirmado'
ORDER BY h.fecha_cosecha DESC, h.id, l.id;

ROLLBACK;

\echo '08. Bloqueo de un saldo para despacho'
BEGIN READ WRITE;
SET LOCAL lock_timeout = '1s';
SET LOCAL statement_timeout = '5s';
SELECT COALESCE(s.organizacion_id::text, '') AS org_saldo,
       COALESCE(s.id::text, '') AS saldo_id
FROM (VALUES (1)) AS muestra(n)
LEFT JOIN LATERAL (
    SELECT organizacion_id, id
    FROM public.saldos_inventario
    ORDER BY (cantidad_disponible > 0) DESC, id
    LIMIT 1
) s ON true
\gset

-- Un saldo ocupado puede abortar solo este diagnóstico. ROLLBACK libera el
-- bloqueo inmediatamente y ON_ERROR_STOP vuelve a regir para el resto.
\set ON_ERROR_STOP off
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, cantidad_existencia, cantidad_disponible
FROM public.saldos_inventario
WHERE organizacion_id = NULLIF(:'org_saldo', '')::uuid AND id = NULLIF(:'saldo_id', '')::uuid
FOR UPDATE;
\if :ERROR
    \echo 'El diagnóstico de bloqueo falló. Revise el error de PostgreSQL.'
\endif
ROLLBACK;
\set ON_ERROR_STOP on

BEGIN READ ONLY;
SET LOCAL statement_timeout = '60s';

\echo '09. Resumen económico por organización'
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.v_resumen_economico_ciclo
WHERE organizacion_id = NULLIF(:'org', '')::uuid;

\echo '10. Posición de inventario por organización'
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.v_posicion_inventario
WHERE organizacion_id = COALESCE(NULLIF(:'org_saldo', ''), NULLIF(:'org', ''))::uuid;

\echo '11. Huella productiva por organización y lote'
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.v_huella_productiva_trazable
WHERE organizacion_id = NULLIF(:'org_cosecha', '')::uuid AND lote_cosecha_id = NULLIF(:'lote', '')::uuid;

\echo '12. Rendimiento por superficie de una organización'
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.v_rendimiento_superficie_ciclo
WHERE organizacion_id = NULLIF(:'org', '')::uuid;

ROLLBACK;

\echo 'B. Monitoreo de la base de datos'
SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_stat_statements')
       AND current_setting('pg_stat_statements.track', true) IS NOT NULL
       AS kan24_estadisticas_disponibles
\gset

\if :kan24_estadisticas_disponibles
    SELECT format($consulta$
        WITH base AS (
            SELECT queryid, calls, total_exec_time, mean_exec_time, rows, query
            FROM %I.pg_stat_statements
            WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
        ), principales AS (
            (SELECT 'tiempo_total' AS criterio, * FROM base ORDER BY total_exec_time DESC LIMIT 10)
            UNION ALL
            (SELECT 'tiempo_medio' AS criterio, * FROM base ORDER BY mean_exec_time DESC LIMIT 10)
        )
        SELECT * FROM principales
        ORDER BY criterio, CASE WHEN criterio = 'tiempo_total' THEN total_exec_time ELSE mean_exec_time END DESC
    $consulta$, n.nspname)
    FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pg_stat_statements'
    \gexec
\else
    \echo 'Se omite pg_stat_statements. Requiere la extensión instalada y precargada.'
\endif

\echo 'Escaneos secuenciales, escaneos por índice y tuplas muertas'
SELECT relname AS tabla, seq_scan, idx_scan,
       round(100.0 * seq_scan / NULLIF(seq_scan + idx_scan, 0), 2) AS pct_secuenciales,
       n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze
FROM pg_stat_user_tables WHERE schemaname = 'public'
ORDER BY n_dead_tup DESC, relname;

\echo 'Índices con hasta cinco escaneos desde el último reinicio de estadísticas'
SELECT i.relname AS tabla, i.indexrelname AS indice, i.idx_scan, i.last_idx_scan,
       pg_size_pretty(pg_relation_size(i.indexrelid)) AS tamano, p.indisunique AS es_unico
FROM pg_stat_user_indexes i JOIN pg_index p ON p.indexrelid = i.indexrelid
WHERE i.schemaname = 'public' AND i.idx_scan <= 5
ORDER BY i.idx_scan, pg_relation_size(i.indexrelid) DESC;

\echo 'Espacio de tablas e índices'
SELECT relname AS tabla, pg_size_pretty(pg_table_size(relid)) AS datos,
       pg_size_pretty(pg_indexes_size(relid)) AS indices, pg_size_pretty(pg_total_relation_size(relid)) AS total
FROM pg_stat_user_tables WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(relid) DESC;

\echo 'Conexiones activas, consultas de más de un minuto y sesiones ociosas en transacción'
SELECT pid, usename, application_name, state, wait_event_type, wait_event,
       clock_timestamp() - query_start AS tiempo_consulta, clock_timestamp() - xact_start AS tiempo_transaccion,
       state = 'active' AND query_start < clock_timestamp() - interval '1 minute' AS consulta_larga,
       left(query, 300) AS consulta
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
  AND (state = 'active' OR state LIKE 'idle in transaction%')
ORDER BY query_start NULLS LAST;

\echo 'Esperas de bloqueo en la base actual'
SELECT a.pid, a.usename, l.locktype, l.mode, l.relation::regclass AS relacion,
       clock_timestamp() - l.waitstart AS duracion_espera, pg_blocking_pids(a.pid) AS pid_bloqueadores
FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
WHERE NOT l.granted AND a.datname = current_database()
ORDER BY l.waitstart;

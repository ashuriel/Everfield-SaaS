-- =============================================================================
-- AgriNexo / Everfield-SaaS — KAN-23 / KAN-24
-- Script 00 (variante Neon): Roles y privilegios base de PostgreSQL 17 en Neon
-- Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
--
-- Ejecutar como: neondb_owner sobre el endpoint directo de Neon (nunca pooler),
--   conectado a la base de datos de la aplicación (por defecto neondb).
--
-- Credenciales: los tres roles se crean NOLOGIN y SIN contraseña. Ninguna
--   contraseña, real ni de ejemplo, vive en este archivo. Antes del primer
--   inicio de sesión, el administrador obtiene el secreto del gestor de
--   secretos (Azure Key Vault / GitHub Secrets) y habilita el acceso sin
--   exponer claves en argumentos de proceso:
--       \password migrador_bd
--       ALTER ROLE migrador_bd LOGIN;
--   init_db_local.ps1 / init_db_local.sh automatizan este paso por stdin.
--
-- Idempotencia: puede ejecutarse varias veces. Verifica deriva de atributos
--   elevados y reaplica privilegios y límites sobre current_database().
-- =============================================================================

BEGIN;

-- 1) Roles (NOLOGIN inicial, sin contraseñas en código)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'migrador_bd') THEN
        CREATE ROLE migrador_bd NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_ejecucion') THEN
        CREATE ROLE app_ejecucion NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'solo_lectura_soporte') THEN
        CREATE ROLE solo_lectura_soporte NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT
            CONNECTION LIMIT 3;
    END IF;
END
$$;

-- 2) Deriva de atributos: aborta si algún rol adquirió privilegios elevados
DO $$
DECLARE
    r record;
    hallazgos text[] := '{}';
BEGIN
    FOR r IN
        SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
        FROM pg_roles
        WHERE rolname IN ('migrador_bd', 'app_ejecucion', 'solo_lectura_soporte')
    LOOP
        IF r.rolsuper       THEN hallazgos := hallazgos || (r.rolname || ': SUPERUSER'); END IF;
        IF r.rolcreatedb    THEN hallazgos := hallazgos || (r.rolname || ': CREATEDB'); END IF;
        IF r.rolcreaterole  THEN hallazgos := hallazgos || (r.rolname || ': CREATEROLE'); END IF;
        IF r.rolreplication THEN hallazgos := hallazgos || (r.rolname || ': REPLICATION'); END IF;
        IF r.rolbypassrls AND r.rolname IN ('app_ejecucion', 'solo_lectura_soporte') THEN
            hallazgos := hallazgos || (r.rolname || ': BYPASSRLS');
        END IF;
    END LOOP;

    IF cardinality(hallazgos) > 0 THEN
        RAISE EXCEPTION 'ABORTADO: roles con atributos elevados no permitidos: %',
            array_to_string(hallazgos, ', ')
            USING ERRCODE = 'insufficient_privilege',
                  HINT = 'Corrija con ALTER ROLE <rol> NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS y repita.';
    END IF;
END
$$;

-- 3) Base y esquema sobre current_database(): migrador_bd posee todos los objetos
DO $$
DECLARE
    base_actual text := current_database();
BEGIN
    EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', base_actual);
    EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO migrador_bd', base_actual);
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_ejecucion', base_actual);
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO solo_lectura_soporte', base_actual);
END
$$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;   -- valor por defecto en PostgreSQL 15+
GRANT USAGE, CREATE ON SCHEMA public TO migrador_bd;
GRANT USAGE ON SCHEMA public TO app_ejecucion;
GRANT USAGE ON SCHEMA public TO solo_lectura_soporte;

-- 4) Límites por base de datos (aplican también a conexiones del pooler Neon)
DO $$
DECLARE
    base_actual text := current_database();
BEGIN
    EXECUTE format('ALTER ROLE app_ejecucion IN DATABASE %I SET statement_timeout = %L', base_actual, '15s');
    EXECUTE format('ALTER ROLE app_ejecucion IN DATABASE %I SET lock_timeout = %L', base_actual, '5s');
    EXECUTE format('ALTER ROLE app_ejecucion IN DATABASE %I SET idle_in_transaction_session_timeout = %L', base_actual, '30s');
    EXECUTE format('ALTER ROLE app_ejecucion IN DATABASE %I SET search_path = public', base_actual);

    EXECUTE format('ALTER ROLE solo_lectura_soporte IN DATABASE %I SET statement_timeout = %L', base_actual, '15s');
    EXECUTE format('ALTER ROLE solo_lectura_soporte IN DATABASE %I SET lock_timeout = %L', base_actual, '5s');
    EXECUTE format('ALTER ROLE solo_lectura_soporte IN DATABASE %I SET idle_in_transaction_session_timeout = %L', base_actual, '30s');
    EXECUTE format('ALTER ROLE solo_lectura_soporte IN DATABASE %I SET search_path = public', base_actual);
    EXECUTE format('ALTER ROLE solo_lectura_soporte IN DATABASE %I SET default_transaction_read_only = on', base_actual);

    EXECUTE format('ALTER ROLE migrador_bd IN DATABASE %I SET search_path = public', base_actual);
END
$$;

COMMIT;

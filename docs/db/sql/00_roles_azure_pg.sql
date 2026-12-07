-- =============================================================================
-- AgriNexo / Everfield-SaaS — KAN-24
-- Script 00 (variante Azure): Roles y privilegios base de PostgreSQL 17
--   en Azure Database for PostgreSQL – Servidor flexible
-- Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
--
-- Contexto: las APIs se despliegan en Azure y la base puede residir en Neon
--   (00_roles_neon.sql) o en Azure Flexible Server (este script). Ambos scripts
--   dejan el mismo modelo de roles para que 01..05 se ejecuten sin cambios.
--   Este script no depende del proveedor y es el que usan init_db_local.* en
--   todos los perfiles porque es idempotente.
--
-- Ejecutar como: el administrador del servidor flexible (miembro de
--   azure_pg_admin), conectado a la base de datos de la aplicación.
--
-- Base de datos: por convención se llama "agrinexo". El script NO tiene el
--   nombre escrito en duro: aplica los privilegios y los parámetros por base
--   (ALTER ROLE ... IN DATABASE) sobre current_database(). Si la base de su
--   ambiente se llama distinto, conéctese a esa base antes de ejecutar.
--
-- Credenciales: los tres roles se crean NOLOGIN y SIN contraseña. Ninguna
--   contraseña, real ni de ejemplo, vive en este archivo. Antes del primer
--   inicio de sesión de la aplicación o de las migraciones, el administrador
--   obtiene el secreto del gestor de secretos (Azure Key Vault) y habilita el
--   acceso desde una sesión que no guarde historial, por ejemplo:
--       \password migrador_bd          -- psql pide la clave sin mostrarla
--       ALTER ROLE migrador_bd LOGIN;
--   init_db_local.ps1 / init_db_local.sh hacen ese paso por stdin con las
--   claves que reciben por variables de entorno.
--
-- Idempotencia: puede ejecutarse varias veces.
--   * Los roles se crean solo si no existen. Si ya existen, el script verifica
--     que no hayan adquirido atributos elevados (SUPERUSER, CREATEDB,
--     CREATEROLE, REPLICATION; BYPASSRLS en app_ejecucion y
--     solo_lectura_soporte) y aborta con un error si encuentra alguno.
--   * No cambia LOGIN ni contraseñas de roles existentes.
--   * Los REVOKE / GRANT de base y esquema y los ALTER ROLE ... IN DATABASE
--     SET se aplican en cada ejecución.
-- =============================================================================

BEGIN;

-- 1) Roles
--    migrador_bd          : dueño de todos los objetos; ejecuta migraciones EF Core.
--    app_ejecucion        : rol de la API en tiempo de ejecución (mínimo privilegio).
--    solo_lectura_soporte : consultas de diagnóstico de soporte, siempre en solo lectura.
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

-- 2) Deriva de atributos: un rol existente con privilegios elevados detiene el script.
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

-- 3) Base de datos y esquema public sobre current_database(), en cada ejecución.
--    Nadie conecta por defecto; cada rol recibe solo lo necesario y
--    migrador_bd crea (y por tanto posee) todos los objetos.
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

REVOKE CREATE ON SCHEMA public FROM PUBLIC;   -- valor por defecto desde PostgreSQL 15; se deja explícito
GRANT USAGE, CREATE ON SCHEMA public TO migrador_bd;
GRANT USAGE ON SCHEMA public TO app_ejecucion;
GRANT USAGE ON SCHEMA public TO solo_lectura_soporte;

-- 4) Límites de sesión por base de datos (aplican también vía PgBouncer).
--    ALTER ROLE ... IN DATABASE limita el ajuste a current_database(), de modo
--    que otras bases del mismo servidor no heredan estos valores.
--    migrador_bd conserva solo el search_path; los scripts 01..05 fijan además
--    SET LOCAL search_path = public en cada transacción.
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

-- 5) Privilegios de lectura de soporte sobre tablas y vistas.
--    Las tablas aún no existen al ejecutar este script; migrador_bd (su dueño)
--    otorga SELECT después de aplicar 01..04 con una lista explícita de tablas,
--    columnas y vistas. Ver docs/db/scripts/init_db_local.* (paso "privilegios
--    de soporte"), que excluye sesiones_usuario, claves_idempotencia,
--    "__EFMigrationsHistory" y las columnas de credenciales de usuarios.

-- 6) Verificación rápida (solo lectura)
SELECT r.rolname,
       r.rolcanlogin,
       r.rolsuper,
       r.rolcreatedb,
       r.rolcreaterole,
       r.rolreplication,
       r.rolbypassrls,
       r.rolconnlimit,
       s.setconfig AS parametros_en_esta_base
FROM pg_roles r
LEFT JOIN pg_db_role_setting s
       ON s.setrole = r.oid
      AND s.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
WHERE r.rolname IN ('migrador_bd', 'app_ejecucion', 'solo_lectura_soporte')
ORDER BY r.rolname;

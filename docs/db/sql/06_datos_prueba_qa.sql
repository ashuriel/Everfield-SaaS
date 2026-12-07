-- =============================================================================
-- AgriNexo / Everfield-SaaS — KAN-24
-- Script 06: Datos de prueba realistas para Dev / QA / Test (39 tablas)
-- Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
-- Prerrequisito: 00 (roles), 01, 02, 03, 04 y 05_catalogos_semilla.sql
-- Ejecutar como: migrador_bd (dueño de los objetos)
--
-- *****************************************************************************
-- *  ADVERTENCIA: SCRIPT EXCLUSIVO PARA AMBIENTES DE DESARROLLO, QA Y PRUEBAS. *
-- *  NUNCA DEBE EJECUTARSE EN PRODUCCIÓN.                                     *
-- *  Contiene usuarios, credenciales ficticias y transacciones simuladas.      *
-- *****************************************************************************
--
-- Salvaguarda de sesión (lista positiva): el bloque inicial aborta la
--   transacción y no escribe nada salvo que se cumplan TODAS estas condiciones:
--   (a) la sesión lo autoriza explícitamente: agrinexo.permitir_datos_qa = 'si';
--   (b) el nombre de la base NO contiene prod, produccion, staging, stage,
--       alpha, beta ni live;
--   (c) la base es de desarrollo o pruebas: su nombre contiene dev, qa, local,
--       test o prueba, o la sesión declara agrinexo.entorno = local | dev | qa;
--   (d) si la sesión declara agrinexo.entorno, debe ser local, dev o qa.
--   Una base sin marca (por ejemplo agrinexo_staging o agrinexo) falla.
--   Ejemplo:
--     PGOPTIONS='-c agrinexo.permitir_datos_qa=si -c agrinexo.entorno=local' \
--       psql -v ON_ERROR_STOP=1 -d agrinexo -f 06_datos_prueba_qa.sql
--   Los ambientes productivos pueden reforzarlo a nivel de base:
--   ALTER DATABASE <base> SET agrinexo.entorno = 'produccion';
--
-- Escenario (República Dominicana, dos organizaciones aisladas):
--   Org 1  Finca Valle del Cibao SRL  — La Vega / San Francisco de Macorís.
--          Policultivo plátano + cacao + yuca, tareas dominicanas, quintales y
--          racimos, ventas en DOP y USD.
--   Org 2  Agropecuaria Azua Sur SRL  — Azua. Tomate industrial y cebolla en
--          hectáreas y kilogramos, costos en DOP y USD.
--
-- Idempotencia (ejecutable dos veces seguidas sin cambios ni errores):
--   * Todos los identificadores son UUIDv7 deterministas con prefijo 0194b000.
--     El segundo grupo identifica la tabla (0001 usuarios, 0002 organizaciones...).
--   * Toda inserción usa ON CONFLICT DO NOTHING.
--   * Las transiciones de ciclo solo se aplican si el ciclo no tiene aún eventos
--     de transición (estado_anterior IS NOT NULL), por lo que el trigger
--     registrar_estado_ciclo nunca duplica eventos.
--   * El único UPDATE (enlace lotes_cosecha -> movimiento de entrada) filtra
--     movimiento_inventario_id IS NULL.
--   * Las dos sesiones QA activas vencen en now() + 30 días; si ya existen y
--     siguen activas, ON CONFLICT renueva solo fecha_expiracion para que las
--     consultas de 07 encuentren una sesión vigente en cualquier fecha. Las
--     sesiones revocadas o vencidas conservan sus fechas fijas.
--   * Nunca se hace UPDATE / DELETE sobre tablas de solo inserción
--     (auditoria_membresias, registros_auditoria, eventos_estado_ciclo,
--     movimientos_inventario).
-- =============================================================================

BEGIN;

SET LOCAL search_path = public;

-- -----------------------------------------------------------------------------
-- 0. Salvaguardas y prerrequisitos
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    base     text := current_database();
    entorno  text := lower(btrim(coalesce(current_setting('agrinexo.entorno', true), '')));
    permitir text := lower(btrim(coalesce(current_setting('agrinexo.permitir_datos_qa', true), '')));
BEGIN
    IF permitir <> 'si' THEN
        RAISE EXCEPTION 'ABORTADO: 06_datos_prueba_qa.sql requiere agrinexo.permitir_datos_qa = ''si'' en la sesión (base=%).',
            base
            USING ERRCODE = 'insufficient_privilege',
                  HINT = 'PGOPTIONS=''-c agrinexo.permitir_datos_qa=si -c agrinexo.entorno=local'' solo en Dev/QA/Test.';
    END IF;

    IF base ~* '(prod|produccion|staging|stage|alpha|beta|live)' THEN
        RAISE EXCEPTION 'ABORTADO: la base % no es de Dev/QA/Test.', base
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF entorno <> '' AND entorno NOT IN ('local', 'dev', 'qa') THEN
        RAISE EXCEPTION 'ABORTADO: agrinexo.entorno = % no admite datos QA (base=%).', entorno, base
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT (base ~* '(dev|qa|local|test|prueba)' OR entorno IN ('local', 'dev', 'qa')) THEN
        RAISE EXCEPTION 'ABORTADO: la base % no está marcada como Dev/QA/Test (nombre con dev, qa, local, test o prueba, o agrinexo.entorno = local | dev | qa).',
            base
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF to_regclass('public.detalles_venta') IS NULL
       OR to_regclass('public.v_rendimiento_superficie_ciclo') IS NULL THEN
        RAISE EXCEPTION 'Faltan objetos del esquema: ejecute 01..04 antes de 06.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.roles WHERE id = '0193a000-0000-7000-8000-000000000001')
       OR NOT EXISTS (SELECT 1 FROM public.roles WHERE id = '0193a000-0000-7000-8000-000000000002')
       OR NOT EXISTS (SELECT 1 FROM public.estandares_medida WHERE codigo = 'tarea_do') THEN
        RAISE EXCEPTION 'Faltan catálogos semilla: ejecute 05_catalogos_semilla.sql antes de 06.';
    END IF;
END
$$;

-- Funciones auxiliares de sesión (pg_temp: desaparecen al cerrar la conexión).

-- Resuelve el id de una unidad de medida por organización y código.
CREATE OR REPLACE FUNCTION pg_temp.um(p_org uuid, p_codigo text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $f$
DECLARE
    v_id uuid;
BEGIN
    SELECT id INTO v_id
    FROM public.unidades_medida
    WHERE organizacion_id = p_org AND codigo = p_codigo;
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'Unidad % no aprovisionada para la organización %', p_codigo, p_org;
    END IF;
    RETURN v_id;
END
$f$;

-- Aplica una cadena de transiciones de estado a un ciclo una sola vez.
-- Si el ciclo ya registra algún evento de transición, no hace nada.
CREATE OR REPLACE FUNCTION pg_temp.aplicar_transiciones(
    p_org uuid, p_ciclo uuid, p_actor uuid, p_pasos jsonb)
RETURNS integer
LANGUAGE plpgsql
AS $f$
DECLARE
    paso jsonb;
    aplicados integer := 0;
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.eventos_estado_ciclo e
        WHERE e.organizacion_id = p_org
          AND e.ciclo_produccion_id = p_ciclo
          AND e.estado_anterior IS NOT NULL
    ) THEN
        RETURN 0;
    END IF;

    FOR paso IN SELECT value FROM jsonb_array_elements(p_pasos) LOOP
        UPDATE public.ciclos_produccion
        SET estado            = paso->>'estado',
            motivo_estado     = paso->>'motivo',
            usuario_estado_id = p_actor
        WHERE organizacion_id = p_org
          AND id = p_ciclo;
        aplicados := aplicados + 1;
    END LOOP;

    RETURN aplicados;
END
$f$;

-- =============================================================================
-- DOMINIO 1 — Identidad, organizaciones, membresías, sesiones y gobernanza
-- =============================================================================

-- 1.1 usuarios (identidad global)
INSERT INTO public.usuarios
    (id, nombre_usuario, nombre_usuario_normalizado, correo, correo_normalizado,
     correo_confirmado, numero_telefono, telefono_confirmado, nombre_visible,
     hash_contrasena, sello_seguridad, mfa_habilitado, estado, fecha_deshabilitacion,
     es_personal_plataforma, puede_crear_organizaciones, fecha_ultimo_acceso)
VALUES
    ('0194b000-0001-7000-8000-000000000001', 'rmartinez', 'RMARTINEZ',
     'rmartinez@valledelcibao.example', 'RMARTINEZ@VALLEDELCIBAO.EXAMPLE', true,
     '+18095550101', true, 'Ramón Martínez',
     'AQAAAAIAAYagAAAAEQA-HASH-FICTICIO-QA-0001', 'qa-sello-0001', true, 'activo', NULL,
     false, true, '2026-12-05 08:12:00-04'),
    ('0194b000-0001-7000-8000-000000000002', 'ygarcia', 'YGARCIA',
     'ygarcia@valledelcibao.example', 'YGARCIA@VALLEDELCIBAO.EXAMPLE', true,
     '+18295550102', true, 'Yokasta García',
     'AQAAAAIAAYagAAAAEQA-HASH-FICTICIO-QA-0002', 'qa-sello-0002', false, 'activo', NULL,
     false, false, '2026-12-04 17:40:00-04'),
    ('0194b000-0001-7000-8000-000000000003', 'jperez', 'JPEREZ',
     'jperez@valledelcibao.example', 'JPEREZ@VALLEDELCIBAO.EXAMPLE', true,
     NULL, false, 'Juan Pérez',
     'AQAAAAIAAYagAAAAEQA-HASH-FICTICIO-QA-0003', 'qa-sello-0003', false, 'deshabilitado',
     '2026-07-31 18:00:00-04', false, false, '2026-07-30 16:05:00-04'),
    ('0194b000-0001-7000-8000-000000000004', 'mfernandez', 'MFERNANDEZ',
     'mfernandez@azuasur.example', 'MFERNANDEZ@AZUASUR.EXAMPLE', true,
     '+18495550104', true, 'Milagros Fernández',
     'AQAAAAIAAYagAAAAEQA-HASH-FICTICIO-QA-0004', 'qa-sello-0004', true, 'activo', NULL,
     false, true, '2026-12-05 07:30:00-04'),
    ('0194b000-0001-7000-8000-000000000005', 'lrosario', 'LROSARIO',
     'lrosario@azuasur.example', 'LROSARIO@AZUASUR.EXAMPLE', true,
     '+18095550105', false, 'Luis Rosario',
     'AQAAAAIAAYagAAAAEQA-HASH-FICTICIO-QA-0005', 'qa-sello-0005', false, 'activo', NULL,
     false, false, '2026-12-06 06:02:00-04'),
    ('0194b000-0001-7000-8000-000000000006', 'soporte.plataforma', 'SOPORTE.PLATAFORMA',
     'soporte@agrinexo.example', 'SOPORTE@AGRINEXO.EXAMPLE', true,
     NULL, false, 'Soporte AgriNexo',
     'AQAAAAIAAYagAAAAEQA-HASH-FICTICIO-QA-0006', 'qa-sello-0006', true, 'activo', NULL,
     true, false, '2026-11-18 10:15:00-04'),
    ('0194b000-0001-7000-8000-000000000007', 'crodriguez', 'CRODRIGUEZ',
     'crodriguez@valledelcibao.example', 'CRODRIGUEZ@VALLEDELCIBAO.EXAMPLE', false,
     NULL, false, 'Carlos Rodríguez',
     NULL, 'qa-sello-0007', false, 'activo', NULL,
     false, false, NULL)
ON CONFLICT DO NOTHING;

-- 1.2 organizaciones (tenants)
INSERT INTO public.organizaciones
    (id, nombre, tipo_organizacion, estado, estado_configuracion,
     fecha_configuracion_completada, codigo_pais, zona_horaria, moneda_predeterminada,
     modo_tenancy, ubicacion_datos, version_esquema, codigo_plan, creado_por_usuario_id)
VALUES
    ('0194b000-0002-7000-8000-000000000001', 'Finca Valle del Cibao SRL', 'agroempresa',
     'activo', 'completado', '2025-01-12 09:00:00-04', 'DO', 'America/Santo_Domingo', 'DOP',
     'compartido', 'compartido-base', 'kan-23', 'alpha_productor',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0002-7000-8000-000000000002', 'Agropecuaria Azua Sur SRL', 'productor',
     'activo', 'completado', '2025-04-03 10:30:00-04', 'DO', 'America/Santo_Domingo', 'DOP',
     'compartido', 'compartido-base', 'kan-23', 'alpha_productor',
     '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- 1.3 Unidades estándar por organización (función oficial de aprovisionamiento)
SELECT public.aprovisionar_unidades_estandar(o.id)
FROM public.organizaciones o
WHERE o.id IN ('0194b000-0002-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000002')
ORDER BY o.id;

-- Unidad propia de la Org 1: racimo de plátano (conteo, sin factor de conversión)
INSERT INTO public.unidades_medida
    (id, organizacion_id, origen_datos, estandar_id, codigo, nombre, dimension,
     numerador_factor, denominador_factor)
VALUES
    ('0194b000-0010-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'manual', NULL, 'racimo', 'Racimo de plátano', 'conteo', NULL, NULL)
ON CONFLICT DO NOTHING;

-- 1.4 membresias_organizacion
INSERT INTO public.membresias_organizacion
    (id, organizacion_id, usuario_id, rol_id, estado, invitado_por_usuario_id,
     fecha_activacion, fecha_desactivacion, desactivado_por_usuario_id)
VALUES
    -- Org 1
    ('0194b000-0003-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0001-7000-8000-000000000001', '0193a000-0000-7000-8000-000000000001',
     'activo', NULL, '2025-01-10 08:00:00-04', NULL, NULL),
    ('0194b000-0003-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0001-7000-8000-000000000002', '0193a000-0000-7000-8000-000000000002',
     'activo', '0194b000-0001-7000-8000-000000000001', '2025-01-15 09:20:00-04', NULL, NULL),
    ('0194b000-0003-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0001-7000-8000-000000000003', '0193a000-0000-7000-8000-000000000002',
     'inactivo', '0194b000-0001-7000-8000-000000000001', '2025-02-01 08:00:00-04',
     '2026-07-31 18:00:00-04', '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0003-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0001-7000-8000-000000000007', '0193a000-0000-7000-8000-000000000002',
     'invitado', '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL),
    -- Org 2
    ('0194b000-0003-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0001-7000-8000-000000000004', '0193a000-0000-7000-8000-000000000001',
     'activo', NULL, '2025-04-01 08:00:00-04', NULL, NULL),
    ('0194b000-0003-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0001-7000-8000-000000000005', '0193a000-0000-7000-8000-000000000002',
     'activo', '0194b000-0001-7000-8000-000000000004', '2025-04-05 07:45:00-04', NULL, NULL),
    -- Usuaria con membresía en dos tenants (asesora técnica también en Azua)
    ('0194b000-0003-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0001-7000-8000-000000000002', '0193a000-0000-7000-8000-000000000002',
     'activo', '0194b000-0001-7000-8000-000000000004', '2025-06-10 11:00:00-04', NULL, NULL)
ON CONFLICT DO NOTHING;

-- 1.5 auditoria_membresias (solo inserción)
INSERT INTO public.auditoria_membresias
    (id, organizacion_id, membresia_id, usuario_actor_id, accion, rol_anterior_id,
     rol_nuevo_id, estado_previo, estado_nuevo, motivo, id_correlacion, fecha_ocurrencia)
VALUES
    ('0194b000-0004-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000001', '0194b000-0001-7000-8000-000000000001',
     'creado', NULL, '0193a000-0000-7000-8000-000000000001', NULL, 'activo',
     'Alta del propietario al crear la organización', 'qa-corr-0001', '2025-01-10 08:00:00-04'),
    ('0194b000-0004-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000002', '0194b000-0001-7000-8000-000000000001',
     'invitado', NULL, '0193a000-0000-7000-8000-000000000002', NULL, 'invitado',
     NULL, 'qa-corr-0002', '2025-01-14 15:10:00-04'),
    ('0194b000-0004-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000002', '0194b000-0001-7000-8000-000000000002',
     'aceptado', NULL, NULL, 'invitado', 'activo',
     NULL, 'qa-corr-0003', '2025-01-15 09:20:00-04'),
    ('0194b000-0004-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000003', '0194b000-0001-7000-8000-000000000001',
     'creado', NULL, '0193a000-0000-7000-8000-000000000001', NULL, 'activo',
     'Encargado de finca durante la temporada 2025', 'qa-corr-0004', '2025-02-01 08:00:00-04'),
    ('0194b000-0004-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000003', '0194b000-0001-7000-8000-000000000001',
     'cambio_rol', '0193a000-0000-7000-8000-000000000001', '0193a000-0000-7000-8000-000000000002',
     'activo', 'activo', 'Fin de la temporada alta; pasa a rol operativo', 'qa-corr-0005',
     '2025-11-30 17:00:00-04'),
    ('0194b000-0004-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000003', '0194b000-0001-7000-8000-000000000001',
     'desactivado', NULL, NULL, 'activo', 'inactivo',
     'Finalizó el contrato de temporada', 'qa-corr-0006', '2026-07-31 18:00:00-04'),
    ('0194b000-0004-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0003-7000-8000-000000000004', '0194b000-0001-7000-8000-000000000001',
     'invitado', NULL, '0193a000-0000-7000-8000-000000000002', NULL, 'invitado',
     NULL, 'qa-corr-0007', '2026-12-02 10:00:00-04'),
    ('0194b000-0004-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0003-7000-8000-000000000005', '0194b000-0001-7000-8000-000000000004',
     'creado', NULL, '0193a000-0000-7000-8000-000000000001', NULL, 'activo',
     'Alta de la propietaria al crear la organización', 'qa-corr-0008', '2025-04-01 08:00:00-04'),
    ('0194b000-0004-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0003-7000-8000-000000000006', '0194b000-0001-7000-8000-000000000004',
     'invitado', NULL, '0193a000-0000-7000-8000-000000000002', NULL, 'invitado',
     NULL, 'qa-corr-0009', '2025-04-04 16:00:00-04'),
    ('0194b000-0004-7000-8000-00000000000a', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0003-7000-8000-000000000006', '0194b000-0001-7000-8000-000000000005',
     'aceptado', NULL, NULL, 'invitado', 'activo',
     NULL, 'qa-corr-0010', '2025-04-05 07:45:00-04'),
    ('0194b000-0004-7000-8000-00000000000b', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0003-7000-8000-000000000007', '0194b000-0001-7000-8000-000000000004',
     'invitado', NULL, '0193a000-0000-7000-8000-000000000002', NULL, 'invitado',
     'Asesoría técnica en manejo integrado de plagas', 'qa-corr-0011', '2025-06-09 09:00:00-04'),
    ('0194b000-0004-7000-8000-00000000000c', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0003-7000-8000-000000000007', '0194b000-0001-7000-8000-000000000002',
     'aceptado', NULL, NULL, 'invitado', 'activo',
     NULL, 'qa-corr-0012', '2025-06-10 11:00:00-04')
ON CONFLICT DO NOTHING;

-- 1.6 sesiones_usuario (hash SHA-256 de 32 bytes; ticket opaco)
-- Sesiones activas: vencen relativo a now() y se renuevan en cada ejecución
-- mientras sigan sin revocar.
INSERT INTO public.sesiones_usuario AS s
    (id, usuario_id, hash_token, ticket_sesion, fecha_creacion, fecha_ultima_renovacion,
     fecha_expiracion, fecha_revocacion, motivo_revocacion, ip_cliente, agente_usuario)
VALUES
    ('0194b000-0005-7000-8000-000000000001', '0194b000-0001-7000-8000-000000000001',
     sha256(convert_to('qa-token-sesion-0001', 'UTF8')),
     convert_to('qa-ticket-sesion-0001', 'UTF8'),
     '2026-12-01 08:00:00-04', '2026-12-05 08:12:00-04', now() + interval '30 days',
     NULL, NULL, '190.166.10.21', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Everfield-QA'),
    ('0194b000-0005-7000-8000-000000000004', '0194b000-0001-7000-8000-000000000004',
     sha256(convert_to('qa-token-sesion-0004', 'UTF8')),
     convert_to('qa-ticket-sesion-0004', 'UTF8'),
     '2026-12-05 07:30:00-04', NULL, now() + interval '30 days',
     NULL, NULL, '200.88.14.3', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Everfield-QA')
ON CONFLICT (id) DO UPDATE
    SET fecha_expiracion = EXCLUDED.fecha_expiracion
    WHERE s.fecha_revocacion IS NULL;

-- Sesiones revocadas o vencidas: fechas fijas en el pasado del escenario.
INSERT INTO public.sesiones_usuario
    (id, usuario_id, hash_token, ticket_sesion, fecha_creacion, fecha_ultima_renovacion,
     fecha_expiracion, fecha_revocacion, motivo_revocacion, ip_cliente, agente_usuario)
VALUES
    ('0194b000-0005-7000-8000-000000000002', '0194b000-0001-7000-8000-000000000002',
     sha256(convert_to('qa-token-sesion-0002', 'UTF8')),
     convert_to('qa-ticket-sesion-0002', 'UTF8'),
     '2026-11-20 05:45:00-04', '2026-11-20 14:10:00-04', '2026-12-20 05:45:00-04',
     '2026-11-20 18:30:00-04', 'cierre_sesion', '152.166.40.7',
     'Mozilla/5.0 (Linux; Android 14) Everfield-QA'),
    ('0194b000-0005-7000-8000-000000000003', '0194b000-0001-7000-8000-000000000003',
     sha256(convert_to('qa-token-sesion-0003', 'UTF8')),
     convert_to('qa-ticket-sesion-0003', 'UTF8'),
     '2026-07-30 07:00:00-04', NULL, '2026-08-29 07:00:00-04',
     '2026-07-31 18:00:00-04', 'usuario_deshabilitado', '152.166.40.9',
     'Mozilla/5.0 (Linux; Android 13) Everfield-QA')
ON CONFLICT DO NOTHING;

-- 1.7 adjuntos (clave con prefijo <organizacion_id>/ y SHA-256 de 32 bytes si está almacenado)
INSERT INTO public.adjuntos
    (id, organizacion_id, proposito, proveedor_almacenamiento, contenedor_almacenamiento,
     clave_almacenamiento, nombre_archivo_original, tipo_contenido, tamano_bytes, sha256,
     estado, origen, fecha_captura, subido_por_usuario_id, fecha_eliminacion,
     eliminado_por_usuario_id)
VALUES
    ('0194b000-0006-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'evidencia', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/evidencias/2026/03/0194b000-0006-7000-8000-000000000001.jpg',
     'siembra_platano_parcela_a.jpg', 'image/jpeg', 2457600,
     sha256(convert_to('qa-adjunto-0001', 'UTF8')), 'disponible', 'manual',
     '2026-03-15 09:10:00-04', '0194b000-0001-7000-8000-000000000002', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'foto', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/incidencias/2026/08/0194b000-0006-7000-8000-000000000002.jpg',
     'sigatoka_negra_hoja_4.jpg', 'image/jpeg', 1835008,
     sha256(convert_to('qa-adjunto-0002', 'UTF8')), 'disponible', 'manual',
     '2026-08-12 08:25:00-04', '0194b000-0001-7000-8000-000000000002', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'archivo_importacion', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/importaciones/2026/09/0194b000-0006-7000-8000-000000000003.csv',
     'labores_poda_cacao_2026-09.csv', 'text/csv', 4812,
     sha256(convert_to('qa-adjunto-0003', 'UTF8')), 'disponible', 'manual',
     NULL, '0194b000-0001-7000-8000-000000000001', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'documento', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/documentos/2026/03/0194b000-0006-7000-8000-000000000004.pdf',
     'factura_flete_yuca_0312.pdf', 'application/pdf', 248320,
     sha256(convert_to('qa-adjunto-0004', 'UTF8')), 'disponible', 'manual',
     NULL, '0194b000-0001-7000-8000-000000000001', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     'evidencia', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/evidencias/2026/11/0194b000-0006-7000-8000-000000000005.jpg',
     'cosecha_platano_2026-11-20.jpg', 'image/jpeg', 3145728,
     sha256(convert_to('qa-adjunto-0005', 'UTF8')), 'disponible', 'manual',
     '2026-11-20 13:40:00-04', '0194b000-0001-7000-8000-000000000002', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     'foto', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/evidencias/2026/12/0194b000-0006-7000-8000-000000000006.jpg',
     'poda_cacao_lote_1.jpg', 'image/jpeg', 2097152,
     NULL, 'pendiente_carga', 'manual',
     '2026-12-06 07:15:00-04', '0194b000-0001-7000-8000-000000000002', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001',
     'documento', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000001/documentos/2026/05/0194b000-0006-7000-8000-000000000007.pdf',
     'cotizacion_duplicada.pdf', 'application/pdf', 102400,
     sha256(convert_to('qa-adjunto-0007', 'UTF8')), 'eliminado', 'manual',
     NULL, '0194b000-0001-7000-8000-000000000001', '2026-05-20 10:00:00-04',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0006-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000002',
     'evidencia', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000002/evidencias/2026/11/0194b000-0006-7000-8000-000000000008.jpg',
     'cosecha_tomate_sector_norte.jpg', 'image/jpeg', 2883584,
     sha256(convert_to('qa-adjunto-0008', 'UTF8')), 'disponible', 'manual',
     '2026-11-28 12:30:00-04', '0194b000-0001-7000-8000-000000000005', NULL, NULL),
    ('0194b000-0006-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000002',
     'foto', 'azure_blob', 'agrinexo-adjuntos-qa',
     '0194b000-0002-7000-8000-000000000002/incidencias/2026/10/0194b000-0006-7000-8000-000000000009.jpg',
     'mosca_blanca_enves_hoja.jpg', 'image/jpeg', 1572864,
     sha256(convert_to('qa-adjunto-0009', 'UTF8')), 'disponible', 'manual',
     '2026-10-20 09:05:00-04', '0194b000-0001-7000-8000-000000000005', NULL, NULL)
ON CONFLICT DO NOTHING;

-- 1.8 lotes_importacion (CSV de labores de poda: 3 filas, 2 válidas, 1 con error)
INSERT INTO public.lotes_importacion
    (id, organizacion_id, tipo_entidad, version_plantilla, formato_archivo, adjunto_origen_id,
     nombre_archivo_original, sha256_archivo, mapeo_columnas, estado, total_filas,
     filas_validas, filas_con_error, filas_confirmadas, creado_por_usuario_id,
     confirmado_lote_por_usuario_id, fecha_confirmacion_lote)
VALUES
    ('0194b000-0007-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'labores_campo', 1, 'csv', '0194b000-0006-7000-8000-000000000003',
     'labores_poda_cacao_2026-09.csv', sha256(convert_to('qa-adjunto-0003', 'UTF8')),
     '{"fecha": "fecha_inicio_real", "hora_fin": "fecha_fin_real", "parcela": "unidad_ciclo_id", "tipo": "tipo_labor", "observaciones": "notas"}'::jsonb,
     'confirmado_lote', 3, 2, 1, 2, '0194b000-0001-7000-8000-000000000001',
     '0194b000-0001-7000-8000-000000000001', '2026-09-20 16:00:00-04')
ON CONFLICT DO NOTHING;

-- 1.9 errores_importacion
INSERT INTO public.errores_importacion
    (id, organizacion_id, lote_importacion_id, numero_fila, nombre_columna, severidad,
     codigo_error, mensaje, valor_crudo)
VALUES
    ('0194b000-0008-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0007-7000-8000-000000000001', 3, 'fecha', 'error', 'fecha.formato_invalido',
     'La fecha "31/09/2026" no existe en el calendario.', '31/09/2026'),
    ('0194b000-0008-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0007-7000-8000-000000000001', 2, 'observaciones', 'advertencia',
     'texto.recortado', 'La observación supera 500 caracteres y se recortó.', NULL)
ON CONFLICT DO NOTHING;

-- 1.10 claves_idempotencia
INSERT INTO public.claves_idempotencia
    (id, organizacion_id, operacion, clave_idempotencia, hash_solicitud,
     solicitado_por_usuario_id, estado, bloqueado_hasta, codigo_estado_respuesta,
     cuerpo_respuesta, tipo_recurso, recurso_id, fecha_creacion, fecha_completado,
     fecha_expiracion)
VALUES
    ('0194b000-0009-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'cosechas.registrar', 'qa-cos-pla-2026-001', sha256(convert_to('qa-solicitud-0001', 'UTF8')),
     '0194b000-0001-7000-8000-000000000002', 'completado', NULL, 201,
     '{"id": "0194b000-0022-7000-8000-000000000001", "codigo_cosecha": "COS-PLA-2026-001"}'::jsonb,
     'cosecha', '0194b000-0022-7000-8000-000000000001',
     '2026-11-20 15:00:00-04', '2026-11-20 15:00:02-04', '2026-11-27 15:00:00-04'),
    ('0194b000-0009-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'ventas.confirmar', 'qa-vta-2026-0003', sha256(convert_to('qa-solicitud-0002', 'UTF8')),
     '0194b000-0001-7000-8000-000000000001', 'completado', NULL, 200,
     '{"id": "0194b000-0029-7000-8000-000000000003", "estado": "confirmado"}'::jsonb,
     'venta', '0194b000-0029-7000-8000-000000000003',
     '2026-11-22 11:00:00-04', '2026-11-22 11:00:01-04', '2026-11-29 11:00:00-04'),
    ('0194b000-0009-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'ventas.confirmar', 'qa-vta-2026-0004-reintento', sha256(convert_to('qa-solicitud-0003', 'UTF8')),
     '0194b000-0001-7000-8000-000000000001', 'fallido', NULL, 409,
     '{"error": "version_fila_desactualizada"}'::jsonb,
     'venta', '0194b000-0029-7000-8000-000000000004',
     '2026-10-25 14:00:00-04', '2026-10-25 14:00:01-04', '2026-11-01 14:00:00-04'),
    ('0194b000-0009-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'inventario.movimientos.registrar', 'qa-mov-ajuste-platano-01',
     sha256(convert_to('qa-solicitud-0004', 'UTF8')),
     '0194b000-0001-7000-8000-000000000002', 'en_progreso', '2026-12-06 09:00:30-04', NULL,
     NULL, NULL, NULL,
     '2026-12-06 09:00:00-04', NULL, '2026-12-13 09:00:00-04'),
    ('0194b000-0009-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     'cosechas.registrar', 'qa-cos-tom-2026-001', sha256(convert_to('qa-solicitud-0005', 'UTF8')),
     '0194b000-0001-7000-8000-000000000005', 'completado', NULL, 201,
     '{"id": "0194b000-0022-7000-8000-000000000007", "codigo_cosecha": "COS-TOM-2026-001"}'::jsonb,
     'cosecha', '0194b000-0022-7000-8000-000000000007',
     '2026-11-28 17:00:00-04', '2026-11-28 17:00:02-04', '2026-12-05 17:00:00-04')
ON CONFLICT DO NOTHING;

-- =============================================================================
-- DOMINIO 2 — Fincas, unidades productivas, cultivos, ciclos y labores
-- =============================================================================

-- 2.1 fincas
INSERT INTO public.fincas
    (id, organizacion_id, nombre, usuario_responsable_id, localidad, valor_area,
     unidad_area_id, latitud, longitud, esta_activo)
VALUES
    ('0194b000-0011-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'Finca El Higüero', '0194b000-0001-7000-8000-000000000001', 'Jima Abajo, La Vega',
     450, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 19.1312, -70.3845, true),
    ('0194b000-0011-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'Finca Los Cacaotales', '0194b000-0001-7000-8000-000000000002',
     'Cenoví, San Francisco de Macorís, Duarte',
     300, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 19.2531, -70.3284, true),
    ('0194b000-0011-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000002',
     'Finca Llano de Azua', '0194b000-0001-7000-8000-000000000004', 'Las Charcas, Azua',
     25, pg_temp.um('0194b000-0002-7000-8000-000000000002', 'ha'), 18.4512, -70.6230, true),
    ('0194b000-0011-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'Finca La Ceiba (arrendamiento vencido)', '0194b000-0001-7000-8000-000000000001',
     'Rincón, La Vega', NULL, NULL, NULL, NULL, false)
ON CONFLICT DO NOTHING;

-- 2.2 unidades_productivas
INSERT INTO public.unidades_productivas
    (id, organizacion_id, finca_id, unidad_padre_id, codigo, nombre, clase_unidad,
     tipo_unidad, valor_area, unidad_area_id, latitud, longitud, texto_geojson, esta_activo)
VALUES
    ('0194b000-0012-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', NULL, 'parcela_a', 'Parcela A — Plátano',
     'fisica', 'parcela', 120, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'),
     19.1320, -70.3851,
     '{"type":"Polygon","coordinates":[[[-70.3870,19.1305],[-70.3832,19.1305],[-70.3832,19.1335],[-70.3870,19.1335],[-70.3870,19.1305]]]}',
     true),
    ('0194b000-0012-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', NULL, 'parcela_b', 'Parcela B — Yuca',
     'fisica', 'parcela', 80, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'),
     19.1298, -70.3820, NULL, true),
    ('0194b000-0012-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000002', NULL, 'lote_cacao_1', 'Lote Cacao 1',
     'fisica', 'lote', 200, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'),
     19.2540, -70.3290, NULL, true),
    ('0194b000-0012-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000002', NULL, 'vivero_cacao', 'Vivero de cacao',
     'logica', 'vivero', NULL, NULL, NULL, NULL, NULL, true),
    ('0194b000-0012-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0011-7000-8000-000000000003', NULL, 'sector_norte', 'Sector Norte — Tomate',
     'fisica', 'sector', 10, pg_temp.um('0194b000-0002-7000-8000-000000000002', 'ha'),
     18.4530, -70.6241, NULL, true),
    ('0194b000-0012-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0011-7000-8000-000000000003', NULL, 'sector_sur', 'Sector Sur — Cebolla',
     'fisica', 'sector', 8, pg_temp.um('0194b000-0002-7000-8000-000000000002', 'ha'),
     18.4490, -70.6222, NULL, true)
ON CONFLICT DO NOTHING;

-- Subunidad (jerarquía padre-hijo dentro de la misma finca y tenant)
INSERT INTO public.unidades_productivas
    (id, organizacion_id, finca_id, unidad_padre_id, codigo, nombre, clase_unidad,
     tipo_unidad, valor_area, unidad_area_id, esta_activo)
VALUES
    ('0194b000-0012-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0012-7000-8000-000000000001',
     'bloque_a1', 'Bloque A1 (sublote de Parcela A)', 'fisica', 'sublote', 60,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), true)
ON CONFLICT DO NOTHING;

-- 2.3 cultivos
INSERT INTO public.cultivos
    (id, organizacion_id, codigo, nombre, nombre_cientifico, unidad_produccion_id)
VALUES
    ('0194b000-0013-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'platano', 'Plátano', 'Musa AAB', pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo')),
    ('0194b000-0013-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'cacao', 'Cacao', 'Theobroma cacao', pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do')),
    ('0194b000-0013-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'yuca', 'Yuca', 'Manihot esculenta', pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do')),
    ('0194b000-0013-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000002',
     'tomate_industrial', 'Tomate industrial', 'Solanum lycopersicum',
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg')),
    ('0194b000-0013-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     'cebolla', 'Cebolla', 'Allium cepa', pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'))
ON CONFLICT DO NOTHING;

-- 2.4 variedades_cultivo
INSERT INTO public.variedades_cultivo
    (id, organizacion_id, cultivo_id, codigo, nombre, notas)
VALUES
    ('0194b000-0014-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0013-7000-8000-000000000001', 'barahonero', 'Barahonero',
     'Plátano macho de racimo grande, preferido en el mercado local.'),
    ('0194b000-0014-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0013-7000-8000-000000000001', 'fhia_21', 'FHIA-21',
     'Híbrido tolerante a sigatoka negra; se usa como sombra temporal del cacao.'),
    ('0194b000-0014-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0013-7000-8000-000000000002', 'hispaniola', 'Trinitario (Hispaniola fermentado)',
     'Cacao fermentado de exportación.'),
    ('0194b000-0014-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0013-7000-8000-000000000003', 'machetazo', 'Machetazo', NULL),
    ('0194b000-0014-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0013-7000-8000-000000000004', 'rio_grande', 'Río Grande',
     'Tomate tipo pera para pasta industrial.'),
    ('0194b000-0014-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0013-7000-8000-000000000005', 'texas_grano_502', 'Texas Early Grano 502', NULL)
ON CONFLICT DO NOTHING;

-- 2.5 ciclos_produccion (todos nacen en 'planificado'; el trigger registra el evento inicial)
INSERT INTO public.ciclos_produccion
    (id, organizacion_id, codigo, nombre, estado, usuario_estado_id, clonado_de_ciclo_id,
     fecha_inicio_prevista, fecha_fin_prevista, notas)
VALUES
    ('0194b000-0015-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'pl_2026_a', 'Plátano Parcela A 2026', 'planificado', '0194b000-0001-7000-8000-000000000001',
     NULL, '2026-03-01', '2027-04-30', 'Siembra a 2.5 x 2.5 m; cosecha escalonada.'),
    ('0194b000-0015-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'yu_2025_b', 'Yuca Parcela B 2025-B', 'planificado', '0194b000-0001-7000-8000-000000000001',
     NULL, '2025-06-01', '2026-03-31', NULL),
    ('0194b000-0015-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'ca_2026', 'Cacao Lote 1 — campaña 2026', 'planificado', '0194b000-0001-7000-8000-000000000002',
     NULL, '2026-01-01', '2026-12-31', 'Policultivo: cacao con plátano FHIA-21 como sombra.'),
    ('0194b000-0015-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     'hort_2026_inv', 'Hortalizas invierno 2026 — tomate y cebolla', 'planificado',
     '0194b000-0001-7000-8000-000000000004', NULL, '2026-09-15', '2027-03-31', NULL),
    ('0194b000-0015-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     'ceb_2027_a', 'Cebolla 2027-A', 'planificado', '0194b000-0001-7000-8000-000000000004',
     NULL, '2027-01-15', '2027-05-31', 'Planificado; aún sin unidades asignadas.')
ON CONFLICT DO NOTHING;

-- Ciclo clonado del ciclo cerrado de yuca (requiere que el origen exista)
INSERT INTO public.ciclos_produccion
    (id, organizacion_id, codigo, nombre, estado, usuario_estado_id, clonado_de_ciclo_id,
     fecha_inicio_prevista, fecha_fin_prevista, notas)
VALUES
    ('0194b000-0015-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'yu_2026_a', 'Yuca Parcela B 2026-A (clon de 2025-B)', 'planificado',
     '0194b000-0001-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000002',
     '2026-05-01', '2027-02-28', NULL)
ON CONFLICT DO NOTHING;

-- 2.6 Transiciones de estado siguiendo la máquina de estados de registrar_estado_ciclo.
--     Se aplican una sola vez por ciclo (ver pg_temp.aplicar_transiciones).
DO $$
BEGIN
    -- Plátano 2026: planificado -> activo -> suspendido -> activo -> en_cosecha
    PERFORM pg_temp.aplicar_transiciones(
        '0194b000-0002-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
        '0194b000-0001-7000-8000-000000000001',
        '[{"estado": "activo"},
          {"estado": "suspendido", "motivo": "Tormenta tropical: anegamiento de la Parcela A"},
          {"estado": "activo"},
          {"estado": "en_cosecha"}]'::jsonb);

    -- Yuca 2025-B (ciclo completo): planificado -> activo -> en_cosecha -> cosechado -> cerrado
    PERFORM pg_temp.aplicar_transiciones(
        '0194b000-0002-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000002',
        '0194b000-0001-7000-8000-000000000001',
        '[{"estado": "activo"}, {"estado": "en_cosecha"}, {"estado": "cosechado"},
          {"estado": "cerrado", "motivo": "Cosecha final vendida y costos conciliados"}]'::jsonb);

    -- Yuca 2026-A (clon): planificado -> cancelado
    PERFORM pg_temp.aplicar_transiciones(
        '0194b000-0002-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000003',
        '0194b000-0001-7000-8000-000000000001',
        '[{"estado": "cancelado", "motivo": "Sequía prolongada: se pospone la siembra por falta de agua de riego"}]'::jsonb);

    -- Cacao 2026: planificado -> activo
    PERFORM pg_temp.aplicar_transiciones(
        '0194b000-0002-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000004',
        '0194b000-0001-7000-8000-000000000002',
        '[{"estado": "activo"}]'::jsonb);

    -- Hortalizas Azua: planificado -> activo
    PERFORM pg_temp.aplicar_transiciones(
        '0194b000-0002-7000-8000-000000000002', '0194b000-0015-7000-8000-000000000005',
        '0194b000-0001-7000-8000-000000000004',
        '[{"estado": "activo"}]'::jsonb);
END
$$;

-- 2.7 unidades_ciclo
INSERT INTO public.unidades_ciclo
    (id, organizacion_id, ciclo_produccion_id, unidad_productiva_id)
VALUES
    ('0194b000-0016-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0015-7000-8000-000000000001', '0194b000-0012-7000-8000-000000000001'),
    ('0194b000-0016-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0015-7000-8000-000000000002', '0194b000-0012-7000-8000-000000000002'),
    ('0194b000-0016-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0015-7000-8000-000000000003', '0194b000-0012-7000-8000-000000000002'),
    ('0194b000-0016-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0015-7000-8000-000000000004', '0194b000-0012-7000-8000-000000000004'),
    ('0194b000-0016-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0015-7000-8000-000000000005', '0194b000-0012-7000-8000-000000000006'),
    ('0194b000-0016-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0015-7000-8000-000000000005', '0194b000-0012-7000-8000-000000000007')
ON CONFLICT DO NOTHING;

-- 2.8 cultivos_unidad_ciclo (incluye policultivo cacao + plátano de sombra)
INSERT INTO public.cultivos_unidad_ciclo
    (id, organizacion_id, unidad_ciclo_id, cultivo_id, variedad_cultivo_id,
     fecha_establecimiento, metodo_establecimiento, valor_area_asignada,
     unidad_area_asignada_id, fraccion_asignada, densidad_plantas_m2,
     fecha_cosecha_estimada, valor_rendimiento_estimado, unidad_rendimiento_estimado_id)
VALUES
    ('0194b000-0017-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0016-7000-8000-000000000001', '0194b000-0013-7000-8000-000000000001',
     '0194b000-0014-7000-8000-000000000001', '2026-03-15', 'siembra_cormo', 120,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 1, 0.1600,
     '2026-11-15', 12000, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo')),
    ('0194b000-0017-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0016-7000-8000-000000000002', '0194b000-0013-7000-8000-000000000003',
     '0194b000-0014-7000-8000-000000000004', '2025-06-05', 'siembra_estaca', 80,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 1, 1.0000,
     '2026-03-01', 2000, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do')),
    ('0194b000-0017-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0016-7000-8000-000000000003', '0194b000-0013-7000-8000-000000000003',
     '0194b000-0014-7000-8000-000000000004', NULL, 'siembra_estaca', 80,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 1, 1.0000,
     NULL, 2000, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do')),
    ('0194b000-0017-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0016-7000-8000-000000000004', '0194b000-0013-7000-8000-000000000002',
     '0194b000-0014-7000-8000-000000000003', '2019-05-20', 'trasplante_injerto', 170,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 0.85, 0.1100,
     '2026-10-15', 160, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do')),
    ('0194b000-0017-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0016-7000-8000-000000000004', '0194b000-0013-7000-8000-000000000001',
     '0194b000-0014-7000-8000-000000000002', '2025-11-10', 'siembra_cormo', 30,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'tarea_do'), 0.15, 0.0400,
     '2026-12-15', 700, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo')),
    ('0194b000-0017-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0016-7000-8000-000000000005', '0194b000-0013-7000-8000-000000000004',
     '0194b000-0014-7000-8000-000000000005', '2026-09-20', 'trasplante', 10,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'ha'), 1, 2.5000,
     '2026-11-25', 700000, pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg')),
    ('0194b000-0017-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0016-7000-8000-000000000006', '0194b000-0013-7000-8000-000000000005',
     '0194b000-0014-7000-8000-000000000006', '2026-10-01', 'trasplante', 8,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'ha'), 1, 35.0000,
     '2027-02-15', 200000, pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'))
ON CONFLICT DO NOTHING;

-- 2.9 labores_campo (ubicación XOR: unidad_ciclo_id o unidad_productiva_id)
INSERT INTO public.labores_campo
    (id, organizacion_id, origen_datos, lote_importacion_id, unidad_productiva_id,
     unidad_ciclo_id, tipo_labor, estado, usuario_actor_id, fecha_inicio_planificada,
     fecha_fin_planificada, fecha_inicio_real, fecha_fin_real, fecha_confirmacion,
     confirmado_por_usuario_id, notas, latitud, longitud)
VALUES
    -- Org 1 · Plátano 2026
    ('0194b000-0018-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000001', 'siembra', 'confirmado',
     '0194b000-0001-7000-8000-000000000002', '2026-03-15 06:30:00-04', '2026-03-17 17:00:00-04',
     '2026-03-15 07:00:00-04', '2026-03-17 16:30:00-04', '2026-03-18 09:00:00-04',
     '0194b000-0001-7000-8000-000000000001',
     'Siembra de cormos de plátano barahonero a 2.5 x 2.5 m con enmienda de cal agrícola.',
     19.1320, -70.3851),
    ('0194b000-0018-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000001', 'fertilizacion', 'completado',
     '0194b000-0001-7000-8000-000000000002', '2026-06-10 07:00:00-04', '2026-06-10 12:00:00-04',
     '2026-06-10 07:00:00-04', '2026-06-10 11:30:00-04', NULL, NULL,
     'Urea 46 % al pie de la planta (100 g por planta).', NULL, NULL),
    ('0194b000-0018-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000001', 'proteccion_cultivo', 'confirmado',
     '0194b000-0001-7000-8000-000000000002', '2026-08-20 06:00:00-04', '2026-08-20 10:00:00-04',
     '2026-08-20 06:00:00-04', '2026-08-20 10:00:00-04', '2026-08-20 15:00:00-04',
     '0194b000-0001-7000-8000-000000000001',
     'Aspersión de propiconazol contra sigatoka negra.', NULL, NULL),
    ('0194b000-0018-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     '0194b000-0012-7000-8000-000000000003', NULL, 'inspeccion', 'planificado',
     '0194b000-0001-7000-8000-000000000002', '2026-12-10 07:00:00-04', '2026-12-10 09:00:00-04',
     NULL, NULL, NULL, NULL, 'Muestreo de severidad de sigatoka en el Bloque A1.', NULL, NULL),
    ('0194b000-0018-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000001', 'cosecha', 'completado',
     '0194b000-0001-7000-8000-000000000002', '2026-11-20 06:00:00-04', '2026-11-20 14:00:00-04',
     '2026-11-20 06:00:00-04', '2026-11-20 14:00:00-04', NULL, NULL,
     'Primera cosecha escalonada de racimos.', 19.1320, -70.3851),
    -- Org 1 · Yuca 2025-B
    ('0194b000-0018-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000002', 'cosecha', 'confirmado',
     '0194b000-0001-7000-8000-000000000002', '2026-03-02 06:00:00-04', '2026-03-03 16:00:00-04',
     '2026-03-02 06:00:00-04', '2026-03-03 15:00:00-04', '2026-03-03 18:00:00-04',
     '0194b000-0001-7000-8000-000000000001', 'Arranque manual y ensacado de yuca.', NULL, NULL),
    -- Org 1 · Yuca 2026-A cancelada
    ('0194b000-0018-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000001', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000003', 'siembra', 'cancelado',
     '0194b000-0001-7000-8000-000000000001', '2026-05-05 06:30:00-04', '2026-05-07 17:00:00-04',
     NULL, NULL, NULL, NULL, 'Cancelada junto con el ciclo por sequía.', NULL, NULL),
    -- Org 1 · Cacao (dos filas confirmadas desde el lote de importación)
    ('0194b000-0018-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001', 'importado',
     '0194b000-0007-7000-8000-000000000001', NULL, '0194b000-0016-7000-8000-000000000004',
     'mantenimiento', 'completado', '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, '2026-09-12 07:00:00-04', '2026-09-12 12:00:00-04', NULL, NULL,
     'Poda sanitaria y remoción de mazorcas enfermas.', NULL, NULL),
    ('0194b000-0018-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001', 'importado',
     '0194b000-0007-7000-8000-000000000001', NULL, '0194b000-0016-7000-8000-000000000004',
     'mantenimiento', 'completado', '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, '2026-09-14 07:00:00-04', '2026-09-14 12:00:00-04', NULL, NULL,
     'Poda de chupones.', NULL, NULL),
    -- Org 2 · Hortalizas Azua
    ('0194b000-0018-7000-8000-00000000000a', '0194b000-0002-7000-8000-000000000002', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000005', 'fertilizacion', 'completado',
     '0194b000-0001-7000-8000-000000000005', '2026-10-05 06:00:00-04', '2026-10-05 09:00:00-04',
     '2026-10-05 06:00:00-04', '2026-10-05 09:00:00-04', NULL, NULL,
     'Fertirriego con nitrato de calcio por goteo.', NULL, NULL),
    ('0194b000-0018-7000-8000-00000000000b', '0194b000-0002-7000-8000-000000000002', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000005', 'cosecha', 'completado',
     '0194b000-0001-7000-8000-000000000005', '2026-11-28 06:00:00-04', '2026-11-28 16:00:00-04',
     '2026-11-28 06:00:00-04', '2026-11-28 16:00:00-04', NULL, NULL,
     'Primer pase de cosecha de tomate industrial.', 18.4530, -70.6241),
    ('0194b000-0018-7000-8000-00000000000c', '0194b000-0002-7000-8000-000000000002', 'manual', NULL,
     NULL, '0194b000-0016-7000-8000-000000000006', 'riego', 'en_progreso',
     '0194b000-0001-7000-8000-000000000005', '2026-12-06 06:00:00-04', '2026-12-06 10:00:00-04',
     '2026-12-06 06:00:00-04', NULL, NULL, NULL,
     'Riego por goteo en cebolla (turno de la mañana).', NULL, NULL)
ON CONFLICT DO NOTHING;

-- 2.10 mano_obra_labor (trabajador usuario => 1 persona; cuadrilla => nombre_participante)
INSERT INTO public.mano_obra_labor
    (id, organizacion_id, labor_campo_id, usuario_trabajador_id, nombre_participante,
     cantidad_trabajadores, horas_persona, monto_jornal_diario, monto_costo_mano_obra,
     codigo_moneda)
VALUES
    ('0194b000-001a-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000001', NULL, 'Cuadrilla Los Peralta', 6, 144, 1200, 21600, 'DOP'),
    ('0194b000-001a-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000002', '0194b000-0001-7000-8000-000000000002', NULL, 1, 4.5,
     NULL, NULL, NULL),
    ('0194b000-001a-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000003', NULL, 'Cuadrilla de fumigación Jima', 3, 12, 1200, 1800, 'DOP'),
    ('0194b000-001a-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000005', NULL, 'Cuadrilla Jima Abajo', 10, 160, 1100, 22000, 'DOP'),
    ('0194b000-001a-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000008', NULL, 'Cuadrilla Los Peralta', 5, 40, 1200, 6000, 'DOP'),
    ('0194b000-001a-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000006', NULL, 'Brigada de poda Cenoví', 4, 20, 1000, 2500, 'DOP'),
    ('0194b000-001a-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0018-7000-8000-00000000000b', NULL, 'Cuadrilla Las Charcas', 15, 150, 900, 13500, 'DOP'),
    ('0194b000-001a-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0018-7000-8000-00000000000a', '0194b000-0001-7000-8000-000000000005', NULL, 1, 3,
     NULL, NULL, NULL)
ON CONFLICT DO NOTHING;

-- 2.11 incidencias_operativas
INSERT INTO public.incidencias_operativas
    (id, organizacion_id, unidad_productiva_id, unidad_ciclo_id, tipo_incidencia, fenomeno,
     fecha_ocurrencia, fecha_fin, usuario_autor_id, descripcion, latitud, longitud)
VALUES
    ('0194b000-001b-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001', NULL,
     '0194b000-0016-7000-8000-000000000001', 'enfermedad',
     'Sigatoka negra (Pseudocercospora fijiensis)', '2026-08-12 08:00:00-04',
     '2026-08-20 10:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'Severidad grado 3 en hojas 4 a 6; se programa aspersión de propiconazol.', 19.1322, -70.3849),
    ('0194b000-001b-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', NULL, 'evento_adverso', 'Tormenta tropical',
     '2026-09-03 18:00:00-04', '2026-09-10 08:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'Anegamiento y volcamiento de cerca del 4 % de las plantas; ciclo suspendido una semana.',
     NULL, NULL),
    ('0194b000-001b-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001', NULL,
     '0194b000-0016-7000-8000-000000000004', 'enfermedad', 'Mazorca negra (Phytophthora palmivora)',
     '2026-09-10 09:30:00-04', NULL, '0194b000-0001-7000-8000-000000000002',
     'Incidencia del 8 % de mazorcas en el Lote Cacao 1 tras las lluvias.', NULL, NULL),
    ('0194b000-001b-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000002', NULL,
     '0194b000-0016-7000-8000-000000000005', 'plaga', 'Mosca blanca (Bemisia tabaci)',
     '2026-10-20 08:45:00-04', '2026-10-27 17:00:00-04', '0194b000-0001-7000-8000-000000000005',
     'Población moderada en el envés; se instalan trampas amarillas.', 18.4531, -70.6240)
ON CONFLICT DO NOTHING;

-- 2.12 evidencias_operacion (propietario XOR: labor o incidencia)
INSERT INTO public.evidencias_operacion
    (id, organizacion_id, labor_campo_id, incidencia_operativa_id, adjunto_id,
     vinculado_por_usuario_id)
VALUES
    ('0194b000-001c-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000001', NULL, '0194b000-0006-7000-8000-000000000001',
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-001c-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     NULL, '0194b000-001b-7000-8000-000000000001', '0194b000-0006-7000-8000-000000000002',
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-001c-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000008', NULL, '0194b000-0006-7000-8000-000000000005',
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-001c-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000002',
     NULL, '0194b000-001b-7000-8000-000000000004', '0194b000-0006-7000-8000-000000000009',
     '0194b000-0001-7000-8000-000000000005'),
    ('0194b000-001c-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0018-7000-8000-00000000000b', NULL, '0194b000-0006-7000-8000-000000000008',
     '0194b000-0001-7000-8000-000000000005')
ON CONFLICT DO NOTHING;

-- =============================================================================
-- DOMINIO 3 — Cosecha, inventario inmutable, costos y ventas
-- =============================================================================

-- 3.1 ubicaciones_inventario (máximo un predeterminado activo por finca)
INSERT INTO public.ubicaciones_inventario
    (id, organizacion_id, finca_id, codigo, nombre, tipo_ubicacion, direccion_referencia,
     es_predeterminada, creado_por_usuario_id)
VALUES
    ('0194b000-0020-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', 'ALM-HIGUERO', 'Almacén de insumos El Higüero',
     'almacen', 'Casa de la finca, entrada principal', true, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0020-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', 'ACO-HIGUERO', 'Centro de acopio El Higüero',
     'acopio_campo', 'Enramada junto al camino vecinal', false, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0020-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000002', 'SEC-CACAO', 'Fermentadora y secadero de cacao',
     'galpon_almacen', 'Galpón con cajones de fermentación y marquesinas', true,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0020-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0011-7000-8000-000000000003', 'ALM-AZUA', 'Almacén Llano de Azua',
     'almacen', NULL, true, '0194b000-0001-7000-8000-000000000004'),
    ('0194b000-0020-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0011-7000-8000-000000000003', 'EMP-AZUA', 'Empacadora Las Charcas',
     'empacadora', NULL, false, '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- 3.2 articulos_catalogo
INSERT INTO public.articulos_catalogo
    (id, organizacion_id, sku, nombre, descripcion, tipo_articulo, categoria,
     unidad_predeterminada_id, cultivo_id, variedad_cultivo_id, ubicacion_predeterminada_id,
     controla_lotes, controla_vencimiento, umbral_stock_minimo, costo_unitario_referencia,
     codigo_moneda, creado_por_usuario_id)
VALUES
    ('0194b000-0021-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'INS-UREA-46', 'Urea 46 % (saco de 100 lb)', NULL, 'insumo', 'fertilizante',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), NULL, NULL,
     '0194b000-0020-7000-8000-000000000001', true, false, 5, 2450, 'DOP',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0021-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'INS-PROPI-25', 'Propiconazol 25 % EC', 'Fungicida sistémico para sigatoka.', 'insumo',
     'fungicida', pg_temp.um('0194b000-0002-7000-8000-000000000001', 'l'), NULL, NULL,
     '0194b000-0020-7000-8000-000000000001', true, true, 4, 1850, 'DOP',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0021-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'INS-CAL-AG', 'Cal agrícola', NULL, 'insumo', 'enmienda',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), NULL, NULL,
     '0194b000-0020-7000-8000-000000000001', false, false, 6, 450, 'DOP',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0021-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'PRD-PLA-BAR', 'Plátano barahonero (racimo)', NULL, 'producto_agricola', 'platano',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     '0194b000-0013-7000-8000-000000000001', '0194b000-0014-7000-8000-000000000001',
     '0194b000-0020-7000-8000-000000000002', true, false, NULL, NULL, 'DOP',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0021-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     'PRD-YUC-FRE', 'Yuca fresca', NULL, 'producto_agricola', 'yuca',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     '0194b000-0013-7000-8000-000000000003', '0194b000-0014-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', true, false, NULL, NULL, 'DOP',
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0021-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     'PRD-CAC-HIS', 'Cacao en grano Hispaniola (fermentado y seco)', NULL, 'producto_agricola',
     'cacao', pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     '0194b000-0013-7000-8000-000000000002', '0194b000-0014-7000-8000-000000000003',
     '0194b000-0020-7000-8000-000000000003', true, true, NULL, NULL, 'DOP',
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0021-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     'INS-NITCA', 'Nitrato de calcio soluble', NULL, 'insumo', 'fertilizante',
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), NULL, NULL,
     '0194b000-0020-7000-8000-000000000004', true, false, 100, 85, 'DOP',
     '0194b000-0001-7000-8000-000000000004'),
    ('0194b000-0021-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000002',
     'PRD-TOM-IND', 'Tomate industrial Río Grande', NULL, 'producto_agricola', 'tomate',
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'),
     '0194b000-0013-7000-8000-000000000004', '0194b000-0014-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000005', true, false, NULL, NULL, 'DOP',
     '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- 3.3 categorias_costo
INSERT INTO public.categorias_costo
    (id, organizacion_id, codigo, nombre, categoria_canonica, descripcion,
     es_predeterminada_sistema, creado_por_usuario_id)
VALUES
    ('0194b000-0026-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'insumos', 'Insumos agrícolas', 'insumo', NULL, true, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0026-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'mano_obra', 'Mano de obra', 'mano_obra', NULL, true, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0026-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'transporte', 'Transporte y fletes', 'transporte', NULL, false, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0026-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'maquinaria', 'Maquinaria y preparación de terreno', 'maquinaria', NULL, false,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0026-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     'servicios', 'Servicios técnicos y certificaciones', 'servicios', NULL, false,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0026-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     'combustible', 'Combustible', 'combustible', NULL, false, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0026-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     'insumos', 'Insumos agrícolas', 'insumo', NULL, true, '0194b000-0001-7000-8000-000000000004'),
    ('0194b000-0026-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000002',
     'mano_obra', 'Mano de obra', 'mano_obra', NULL, true, '0194b000-0001-7000-8000-000000000004'),
    ('0194b000-0026-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000002',
     'semillas', 'Semillas y plántulas importadas', 'insumo', NULL, false,
     '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- 3.4 compradores
INSERT INTO public.compradores
    (id, organizacion_id, codigo_comprador, nombre_visible, tipo_comprador,
     tipo_identificacion_operativa, numero_identificacion_operativa, nombre_contacto,
     telefono, correo, direccion, notas_condiciones_comerciales, creado_por_usuario_id)
VALUES
    ('0194b000-0028-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     'CLI-ALMONTE', 'Distribuidora Hermanos Almonte', 'mayorista', 'rnc', '130456789',
     'Rafael Almonte', '+1 809-555-0142', 'compras@almonte.example', 'Mercado Nuevo, Santo Domingo',
     'Crédito a 15 días; descuento por volumen.', '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0028-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     'CLI-CACEXP', 'Cacao Export Caribe SRL', 'exportador', 'rnc', '131987654',
     'Ana Polanco', '+1 809-555-0177', 'calidad@cacaoexport.example', 'San Francisco de Macorís',
     'Precio en USD referenciado a bolsa; castigo por humedad.', '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0028-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     'CLI-SUPCIBAO', 'Supermercados Cadena del Cibao', 'minorista', 'rnc', '101223344',
     'Departamento de frescos', '+1 809-555-0190', NULL, 'Av. Pedro A. Rivera, La Vega',
     'Pago 50 % contra entrega y 50 % a 30 días.', '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0028-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     'CLI-ANUNEZ', 'Altagracia Núñez', 'individual', 'cedula', '402-0000000-1',
     NULL, '+1 829-555-0111', NULL, 'Jima Abajo, La Vega', NULL,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0028-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000002',
     'CLI-PROTOSUR', 'Procesadora de Tomate del Sur', 'agroindustria', 'rnc', '132554433',
     'Recepción de materia prima', '+1 809-555-0160', 'recepcion@protosur.example', 'Azua de Compostela',
     'Pago a 30 días; descuento por fruta fuera de grado.', '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- 3.5 cosechas (totales = suma exacta de sus lotes)
INSERT INTO public.cosechas
    (id, organizacion_id, finca_id, ciclo_produccion_id, unidad_productiva_id,
     cultivo_unidad_ciclo_id, labor_campo_id, codigo_cosecha, tipo_cosecha, estado,
     fecha_cosecha, cantidad_total_reportada, unidad_medida_id, usuario_responsable_id,
     notas, adjunto_evidencia_id, fecha_confirmacion, confirmado_por_usuario_id,
     fecha_anulacion, anulado_por_usuario_id, motivo_anulacion, clave_idempotencia_id,
     creado_por_usuario_id)
VALUES
    -- Plátano: dos cortes parciales confirmados, uno anulado y uno pendiente de aprobación
    ('0194b000-0022-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0017-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000008', 'COS-PLA-2026-001', 'parcial', 'confirmado',
     '2026-11-20 14:00:00-04', 1850, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     '0194b000-0001-7000-8000-000000000002', 'Primer corte escalonado.',
     '0194b000-0006-7000-8000-000000000005', '2026-11-20 15:00:02-04',
     '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL,
     '0194b000-0009-7000-8000-000000000001', '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0022-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0017-7000-8000-000000000001',
     NULL, 'COS-PLA-2026-002', 'parcial', 'confirmado',
     '2026-12-01 13:00:00-04', 1420, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     '0194b000-0001-7000-8000-000000000002', 'Segundo corte.', NULL, '2026-12-01 16:00:00-04',
     '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0022-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0017-7000-8000-000000000001',
     NULL, 'COS-PLA-2026-001-DUP', 'parcial', 'anulado',
     '2026-11-20 14:00:00-04', 1850, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     '0194b000-0001-7000-8000-000000000002', 'Captura duplicada desde el móvil sin conexión.',
     NULL, NULL, NULL, '2026-11-21 08:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'Registro duplicado de la cosecha COS-PLA-2026-001', NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0022-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0017-7000-8000-000000000001',
     NULL, 'COS-PLA-2026-003', 'parcial', 'pendiente_aprobacion',
     '2026-12-06 12:00:00-04', 300, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     '0194b000-0001-7000-8000-000000000002', 'Pendiente de validación del administrador.',
     NULL, NULL, NULL, NULL, NULL, NULL, NULL, '0194b000-0001-7000-8000-000000000002'),
    -- Yuca 2025-B: cosecha final
    ('0194b000-0022-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000002',
     '0194b000-0012-7000-8000-000000000002', '0194b000-0017-7000-8000-000000000002',
     '0194b000-0018-7000-8000-000000000005', 'COS-YUC-2026-001', 'final', 'confirmado',
     '2026-03-03 15:00:00-04', 1960, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     '0194b000-0001-7000-8000-000000000002', 'Cosecha final del ciclo.', NULL,
     '2026-03-03 18:00:00-04', '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    -- Cacao 2026: cosecha parcial (grano seco)
    ('0194b000-0022-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000002', '0194b000-0015-7000-8000-000000000004',
     '0194b000-0012-7000-8000-000000000004', '0194b000-0017-7000-8000-000000000004',
     NULL, 'COS-CAC-2026-001', 'parcial', 'confirmado',
     '2026-10-15 16:00:00-04', 42, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     '0194b000-0001-7000-8000-000000000002', 'Grano fermentado 6 días y secado al sol.', NULL,
     '2026-10-16 09:00:00-04', '0194b000-0001-7000-8000-000000000002', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    -- Org 2: tomate industrial
    ('0194b000-0022-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0011-7000-8000-000000000003', '0194b000-0015-7000-8000-000000000005',
     '0194b000-0012-7000-8000-000000000006', '0194b000-0017-7000-8000-000000000006',
     '0194b000-0018-7000-8000-00000000000b', 'COS-TOM-2026-001', 'parcial', 'confirmado',
     '2026-11-28 16:00:00-04', 84000, pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'),
     '0194b000-0001-7000-8000-000000000005', 'Primer pase, fruta pintona a madura.',
     '0194b000-0006-7000-8000-000000000008', '2026-11-28 17:00:02-04',
     '0194b000-0001-7000-8000-000000000004', NULL, NULL, NULL,
     '0194b000-0009-7000-8000-000000000005', '0194b000-0001-7000-8000-000000000005')
ON CONFLICT DO NOTHING;

-- 3.6 lotes_cosecha (comercializable + rechazada + merma = producida)
INSERT INTO public.lotes_cosecha
    (id, organizacion_id, cosecha_id, articulo_catalogo_id, ubicacion_destino_id, codigo_lote,
     grado_calidad, clasificacion_calibre, clasificacion_condicion, unidad_medida_id,
     factor_conversion_unidad, cantidad_producida, cantidad_comercializable, cantidad_rechazada,
     cantidad_merma, motivo_merma, disposicion_merma, fecha_vencimiento, notas,
     creado_por_usuario_id)
VALUES
    ('0194b000-0023-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0022-7000-8000-000000000001', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', 'LT-PLA-2601-PRI', 'primera', 'grande', 'verde_hecho',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 1, 1200, 1180, 20, 0,
     'Racimos con dedos maltratados en el transporte interno', 'alimento_animal', NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0023-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0022-7000-8000-000000000001', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', 'LT-PLA-2601-SEG', 'segunda', 'mediano', 'verde_hecho',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 1, 650, 610, 15, 25,
     'Racimos con daño foliar por sigatoka', 'alimento_animal', NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0023-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0022-7000-8000-000000000002', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', 'LT-PLA-2602-PRI', 'primera', 'grande', 'verde_hecho',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 1, 1420, 1400, 0, 20,
     'Maduración prematura en campo', 'autoconsumo', NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0023-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0022-7000-8000-000000000004', '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', 'LT-YUC-2601', 'primera', NULL, 'fresca',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 1, 1960, 1880, 50, 30,
     'Raíces con pudrición y daño mecánico', 'alimento_animal', NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0023-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0022-7000-8000-000000000005', '0194b000-0021-7000-8000-000000000006',
     '0194b000-0020-7000-8000-000000000003', 'LT-CAC-2601', 'hispaniola_fermentado', NULL,
     'humedad_7_pct', pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 1,
     42, 41.5, 0, 0.5, 'Granos vanos y pizarrosos', 'descartado', '2027-10-15', NULL,
     '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0023-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0022-7000-8000-000000000007', '0194b000-0021-7000-8000-000000000008',
     '0194b000-0020-7000-8000-000000000005', 'LT-TOM-2601', 'industrial', NULL, 'pintón_maduro',
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), 1, 84000, 81500, 1800, 700,
     'Fruta sobremadura y rajada', 'compost', NULL, NULL,
     '0194b000-0001-7000-8000-000000000005')
ON CONFLICT DO NOTHING;

-- 3.7 saldos_inventario (estado final = suma de los movimientos del libro mayor)
INSERT INTO public.saldos_inventario
    (id, organizacion_id, articulo_catalogo_id, ubicacion_id, lote_cosecha_id,
     codigo_lote_proveedor, nombre_proveedor, fecha_vencimiento, unidad_medida_id,
     cantidad_existencia, cantidad_reservada, cantidad_bloqueada, umbral_stock_minimo,
     costo_unitario_promedio, codigo_moneda, fecha_ultimo_movimiento)
VALUES
    -- Org 1 · insumos
    ('0194b000-0024-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000001', '0194b000-0020-7000-8000-000000000001', NULL,
     'AGC-2605-118', 'Agroservicios del Cibao', NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     18, 0, 0, 5, 2450, 'DOP', '2026-06-10 07:00:00-04'),
    ('0194b000-0024-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000002', '0194b000-0020-7000-8000-000000000001', NULL,
     'PROP-2607-044', 'Agroservicios del Cibao', '2028-07-31',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'l'),
     12, 0, 2, NULL, 1850, 'DOP', '2026-08-20 06:00:00-04'),
    ('0194b000-0024-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000003', '0194b000-0020-7000-8000-000000000001', NULL,
     NULL, NULL, NULL, pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     5, 0, 0, NULL, 450, 'DOP', '2026-03-15 07:00:00-04'),
    -- Org 1 · productos por lote de cosecha
    ('0194b000-0024-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000004', '0194b000-0020-7000-8000-000000000002',
     '0194b000-0023-7000-8000-000000000001', NULL, NULL, NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     180, 0, 0, NULL, NULL, 'DOP', '2026-11-22 09:00:00-04'),
    ('0194b000-0024-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000004', '0194b000-0020-7000-8000-000000000002',
     '0194b000-0023-7000-8000-000000000002', NULL, NULL, NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     0, 0, 0, NULL, NULL, 'DOP', '2026-11-22 09:00:00-04'),
    ('0194b000-0024-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000004', '0194b000-0020-7000-8000-000000000002',
     '0194b000-0023-7000-8000-000000000003', NULL, NULL, NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     1365, 200, 0, 100, NULL, 'DOP', '2026-12-04 08:00:00-04'),
    ('0194b000-0024-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000005', '0194b000-0020-7000-8000-000000000002',
     '0194b000-0023-7000-8000-000000000004', NULL, NULL, NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     0, 0, 0, NULL, NULL, 'DOP', '2026-03-12 10:00:00-04'),
    ('0194b000-0024-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0021-7000-8000-000000000006', '0194b000-0020-7000-8000-000000000003',
     '0194b000-0023-7000-8000-000000000005', NULL, NULL, '2027-10-15',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     1.5, 0, 0, NULL, NULL, 'DOP', '2026-10-25 10:00:00-04'),
    -- Org 2
    ('0194b000-0024-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0021-7000-8000-000000000007', '0194b000-0020-7000-8000-000000000004', NULL,
     'NC-2609-07', 'Fertilizantes del Sur', NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'),
     350, 0, 0, NULL, 85, 'DOP', '2026-10-05 06:00:00-04'),
    ('0194b000-0024-7000-8000-00000000000a', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0021-7000-8000-000000000008', '0194b000-0020-7000-8000-000000000005',
     '0194b000-0023-7000-8000-000000000006', NULL, NULL, NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'),
     1500, 0, 0, NULL, NULL, 'DOP', '2026-11-29 08:00:00-04')
ON CONFLICT DO NOTHING;

-- 3.8 movimientos_inventario (libro mayor inmutable; saldo_anterior + variación = saldo_posterior)
INSERT INTO public.movimientos_inventario
    (id, organizacion_id, saldo_inventario_id, articulo_catalogo_id, ubicacion_id,
     lote_cosecha_id, tipo_movimiento, cantidad, variacion_cantidad, unidad_medida_id,
     saldo_anterior, saldo_posterior, costo_unitario, costo_total, codigo_moneda,
     tipo_origen, origen_id, motivo, clave_idempotencia, clave_idempotencia_id,
     fecha_ocurrencia, ejecutado_por_usuario_id, origen_datos)
VALUES
    -- Urea: compra 30 qq, consumo 12 qq -> 18
    ('0194b000-0025-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000001', '0194b000-0021-7000-8000-000000000001',
     '0194b000-0020-7000-8000-000000000001', NULL, 'entrada', 30, 30,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 0, 30, 2450, 73500, 'DOP',
     'recepcion_compra', NULL, 'Compra de 30 sacos de urea 46 %', 'qa-mov-0001', NULL,
     '2026-06-05 10:00:00-04', '0194b000-0001-7000-8000-000000000001', 'manual'),
    ('0194b000-0025-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000001', '0194b000-0021-7000-8000-000000000001',
     '0194b000-0020-7000-8000-000000000001', NULL, 'consumo', 12, -12,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 30, 18, 2450, 29400, 'DOP',
     'labor_campo', '0194b000-0018-7000-8000-000000000002', 'Consumo en fertilización de la Parcela A',
     'qa-mov-0002', NULL, '2026-06-10 07:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'derivado_sistema'),
    -- Propiconazol: compra 20 l, consumo 8 l -> 12
    ('0194b000-0025-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000002', '0194b000-0021-7000-8000-000000000002',
     '0194b000-0020-7000-8000-000000000001', NULL, 'entrada', 20, 20,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'l'), 0, 20, 1850, 37000, 'DOP',
     'recepcion_compra', NULL, 'Compra de 20 litros de propiconazol', 'qa-mov-0003', NULL,
     '2026-08-15 11:00:00-04', '0194b000-0001-7000-8000-000000000001', 'manual'),
    ('0194b000-0025-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000002', '0194b000-0021-7000-8000-000000000002',
     '0194b000-0020-7000-8000-000000000001', NULL, 'consumo', 8, -8,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'l'), 20, 12, 1850, 14800, 'DOP',
     'labor_campo', '0194b000-0018-7000-8000-000000000003', 'Consumo en aspersión contra sigatoka',
     'qa-mov-0004', NULL, '2026-08-20 06:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'derivado_sistema'),
    -- Cal agrícola: compra 10, ajuste erróneo +2 (luego revertido), consumo 5 -> 5
    ('0194b000-0025-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000003', '0194b000-0021-7000-8000-000000000003',
     '0194b000-0020-7000-8000-000000000001', NULL, 'entrada', 10, 10,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 0, 10, 450, 4500, 'DOP',
     'recepcion_compra', NULL, 'Compra de 10 quintales de cal agrícola', 'qa-mov-0005', NULL,
     '2026-03-10 09:00:00-04', '0194b000-0001-7000-8000-000000000001', 'manual'),
    ('0194b000-0025-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000003', '0194b000-0021-7000-8000-000000000003',
     '0194b000-0020-7000-8000-000000000001', NULL, 'ajuste_entrada', 2, 2,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 10, 12, NULL, NULL, 'DOP',
     'ajuste_manual', NULL, 'Ajuste digitado por error (quintales duplicados)', 'qa-mov-0006', NULL,
     '2026-03-12 08:00:00-04', '0194b000-0001-7000-8000-000000000002', 'manual'),
    -- Plátano lote LT-PLA-2601-PRI: entrada 1180, despacho 1000 -> 180
    ('0194b000-0025-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000004', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000001',
     'entrada_cosecha', 1180, 1180,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 0, 1180, NULL, NULL, 'DOP',
     'lote_cosecha', '0194b000-0023-7000-8000-000000000001', 'Entrada de cosecha COS-PLA-2026-001 (primera)',
     'qa-mov-0009', '0194b000-0009-7000-8000-000000000001',
     '2026-11-20 15:00:00-04', '0194b000-0001-7000-8000-000000000002', 'derivado_sistema'),
    ('0194b000-0025-7000-8000-00000000000a', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000004', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000001',
     'despacho_venta', 1000, -1000,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 1180, 180, NULL, NULL, 'DOP',
     'detalle_venta', '0194b000-002a-7000-8000-000000000003', 'Despacho venta VTA-2026-0003 línea 1',
     'qa-mov-0010', '0194b000-0009-7000-8000-000000000002',
     '2026-11-22 09:00:00-04', '0194b000-0001-7000-8000-000000000001', 'derivado_sistema'),
    -- Plátano lote LT-PLA-2601-SEG: entrada 610, despacho 610 -> 0
    ('0194b000-0025-7000-8000-00000000000b', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000005', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000002',
     'entrada_cosecha', 610, 610,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 0, 610, NULL, NULL, 'DOP',
     'lote_cosecha', '0194b000-0023-7000-8000-000000000002', 'Entrada de cosecha COS-PLA-2026-001 (segunda)',
     'qa-mov-0011', NULL, '2026-11-20 15:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'derivado_sistema'),
    ('0194b000-0025-7000-8000-00000000000c', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000005', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000002',
     'despacho_venta', 610, -610,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 610, 0, NULL, NULL, 'DOP',
     'detalle_venta', '0194b000-002a-7000-8000-000000000004', 'Despacho venta VTA-2026-0003 línea 2',
     'qa-mov-0012', NULL, '2026-11-22 09:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'derivado_sistema'),
    -- Plátano lote LT-PLA-2602-PRI: entrada 1400, merma 35 -> 1365 (200 reservados)
    ('0194b000-0025-7000-8000-00000000000d', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000006', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000003',
     'entrada_cosecha', 1400, 1400,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 0, 1400, NULL, NULL, 'DOP',
     'lote_cosecha', '0194b000-0023-7000-8000-000000000003', 'Entrada de cosecha COS-PLA-2026-002',
     'qa-mov-0013', NULL, '2026-12-01 16:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'derivado_sistema'),
    ('0194b000-0025-7000-8000-00000000000e', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000006', '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000003',
     'merma', 35, -35,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'), 1400, 1365, NULL, NULL, 'DOP',
     'ajuste_manual', NULL, 'Maduración prematura en el centro de acopio', 'qa-mov-0014', NULL,
     '2026-12-04 08:00:00-04', '0194b000-0001-7000-8000-000000000002', 'manual'),
    -- Yuca lote LT-YUC-2601: entrada 1880, despachos 1200 y 400, ajuste -30, merma -250 -> 0
    ('0194b000-0025-7000-8000-00000000000f', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000007', '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     'entrada_cosecha', 1880, 1880,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 0, 1880, NULL, NULL, 'DOP',
     'lote_cosecha', '0194b000-0023-7000-8000-000000000004', 'Entrada de cosecha COS-YUC-2026-001',
     'qa-mov-0015', NULL, '2026-03-03 18:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'derivado_sistema'),
    ('0194b000-0025-7000-8000-000000000010', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000007', '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     'despacho_venta', 1200, -1200,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 1880, 680, NULL, NULL, 'DOP',
     'detalle_venta', '0194b000-002a-7000-8000-000000000001', 'Despacho venta VTA-2026-0001 línea 1',
     'qa-mov-0016', NULL, '2026-03-04 09:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'derivado_sistema'),
    ('0194b000-0025-7000-8000-000000000011', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000007', '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     'despacho_venta', 400, -400,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 680, 280, NULL, NULL, 'DOP',
     'detalle_venta', '0194b000-002a-7000-8000-000000000002', 'Despacho venta VTA-2026-0002 línea 1',
     'qa-mov-0017', NULL, '2026-03-06 08:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'derivado_sistema'),
    ('0194b000-0025-7000-8000-000000000012', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000007', '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     'ajuste_salida', 30, -30,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 280, 250, NULL, NULL, 'DOP',
     'conteo_inventario', NULL, 'Faltante detectado en conteo físico', 'qa-mov-0018', NULL,
     '2026-03-08 17:00:00-04', '0194b000-0001-7000-8000-000000000002', 'manual'),
    ('0194b000-0025-7000-8000-000000000013', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000007', '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     'merma', 250, -250,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 250, 0, NULL, NULL, 'DOP',
     'ajuste_manual', NULL, 'Deterioro poscosecha (yuca perecedera no colocada)', 'qa-mov-0019', NULL,
     '2026-03-12 10:00:00-04', '0194b000-0001-7000-8000-000000000001', 'manual'),
    -- Cacao lote LT-CAC-2601: entrada 41.5, despacho 40 -> 1.5
    ('0194b000-0025-7000-8000-000000000014', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000008', '0194b000-0021-7000-8000-000000000006',
     '0194b000-0020-7000-8000-000000000003', '0194b000-0023-7000-8000-000000000005',
     'entrada_cosecha', 41.5, 41.5,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 0, 41.5, NULL, NULL, 'DOP',
     'lote_cosecha', '0194b000-0023-7000-8000-000000000005', 'Entrada de cosecha COS-CAC-2026-001',
     'qa-mov-0020', NULL, '2026-10-16 09:00:00-04', '0194b000-0001-7000-8000-000000000002',
     'derivado_sistema'),
    ('0194b000-0025-7000-8000-000000000015', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000008', '0194b000-0021-7000-8000-000000000006',
     '0194b000-0020-7000-8000-000000000003', '0194b000-0023-7000-8000-000000000005',
     'despacho_venta', 40, -40,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 41.5, 1.5, NULL, NULL, 'DOP',
     'detalle_venta', '0194b000-002a-7000-8000-000000000005', 'Despacho venta VTA-2026-0004 línea 1',
     'qa-mov-0021', NULL, '2026-10-25 10:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'derivado_sistema'),
    -- Org 2 · nitrato de calcio: compra 500 kg, consumo 150 kg -> 350
    --   (misma clave 'qa-mov-0001' que la Org 1: la unicidad es por tenant)
    ('0194b000-0025-7000-8000-000000000016', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0024-7000-8000-000000000009', '0194b000-0021-7000-8000-000000000007',
     '0194b000-0020-7000-8000-000000000004', NULL, 'entrada', 500, 500,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), 0, 500, 85, 42500, 'DOP',
     'recepcion_compra', NULL, 'Compra de 20 sacos de 25 kg de nitrato de calcio', 'qa-mov-0001', NULL,
     '2026-09-30 10:00:00-04', '0194b000-0001-7000-8000-000000000004', 'manual'),
    ('0194b000-0025-7000-8000-000000000017', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0024-7000-8000-000000000009', '0194b000-0021-7000-8000-000000000007',
     '0194b000-0020-7000-8000-000000000004', NULL, 'consumo', 150, -150,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), 500, 350, 85, 12750, 'DOP',
     'labor_campo', '0194b000-0018-7000-8000-00000000000a', 'Consumo en fertirriego del tomate',
     'qa-mov-0002', NULL, '2026-10-05 06:00:00-04', '0194b000-0001-7000-8000-000000000005',
     'derivado_sistema'),
    -- Org 2 · tomate lote LT-TOM-2601: entrada 81 500, despacho 80 000 -> 1 500
    ('0194b000-0025-7000-8000-000000000018', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0024-7000-8000-00000000000a', '0194b000-0021-7000-8000-000000000008',
     '0194b000-0020-7000-8000-000000000005', '0194b000-0023-7000-8000-000000000006',
     'entrada_cosecha', 81500, 81500,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), 0, 81500, NULL, NULL, 'DOP',
     'lote_cosecha', '0194b000-0023-7000-8000-000000000006', 'Entrada de cosecha COS-TOM-2026-001',
     'qa-mov-0003', '0194b000-0009-7000-8000-000000000005',
     '2026-11-28 17:00:00-04', '0194b000-0001-7000-8000-000000000005', 'derivado_sistema'),
    ('0194b000-0025-7000-8000-000000000019', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0024-7000-8000-00000000000a', '0194b000-0021-7000-8000-000000000008',
     '0194b000-0020-7000-8000-000000000005', '0194b000-0023-7000-8000-000000000006',
     'despacho_venta', 80000, -80000,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), 81500, 1500, NULL, NULL, 'DOP',
     'detalle_venta', '0194b000-002a-7000-8000-000000000008', 'Despacho venta VTA-2026-0001 (Azua) línea 1',
     'qa-mov-0004', NULL, '2026-11-29 08:00:00-04', '0194b000-0001-7000-8000-000000000004',
     'derivado_sistema')
ON CONFLICT DO NOTHING;

-- Movimientos que referencian a otro movimiento (reversión) y consumo posterior de cal.
-- Se insertan en una sentencia aparte porque dependen del ajuste anterior.
INSERT INTO public.movimientos_inventario
    (id, organizacion_id, saldo_inventario_id, articulo_catalogo_id, ubicacion_id,
     lote_cosecha_id, tipo_movimiento, cantidad, variacion_cantidad, unidad_medida_id,
     saldo_anterior, saldo_posterior, costo_unitario, costo_total, codigo_moneda,
     tipo_origen, origen_id, reversion_de_movimiento_id, motivo, clave_idempotencia,
     fecha_ocurrencia, ejecutado_por_usuario_id, origen_datos)
VALUES
    ('0194b000-0025-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000003', '0194b000-0021-7000-8000-000000000003',
     '0194b000-0020-7000-8000-000000000001', NULL, 'reversion', 2, -2,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 12, 10, NULL, NULL, 'DOP',
     'reversion', '0194b000-0025-7000-8000-000000000006', '0194b000-0025-7000-8000-000000000006',
     'Reversión del ajuste digitado por error', 'qa-mov-0007',
     '2026-03-12 08:30:00-04', '0194b000-0001-7000-8000-000000000001', 'manual'),
    ('0194b000-0025-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0024-7000-8000-000000000003', '0194b000-0021-7000-8000-000000000003',
     '0194b000-0020-7000-8000-000000000001', NULL, 'consumo', 5, -5,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 10, 5, 450, 2250, 'DOP',
     'labor_campo', '0194b000-0018-7000-8000-000000000001', NULL,
     'Enmienda con cal agrícola en la siembra', 'qa-mov-0008',
     '2026-03-15 07:00:00-04', '0194b000-0001-7000-8000-000000000002', 'derivado_sistema')
ON CONFLICT DO NOTHING;

-- 3.9 Enlace trazable lote de cosecha -> movimiento de entrada (FR-029).
--     Único UPDATE del script: solo actúa cuando el enlace aún está vacío.
UPDATE public.lotes_cosecha AS l
SET movimiento_inventario_id = v.movimiento_id,
    modificado_por_usuario_id = v.usuario_id
FROM (VALUES
    ('0194b000-0002-7000-8000-000000000001'::uuid, '0194b000-0023-7000-8000-000000000001'::uuid,
     '0194b000-0025-7000-8000-000000000009'::uuid, '0194b000-0001-7000-8000-000000000002'::uuid),
    ('0194b000-0002-7000-8000-000000000001', '0194b000-0023-7000-8000-000000000002',
     '0194b000-0025-7000-8000-00000000000b', '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0002-7000-8000-000000000001', '0194b000-0023-7000-8000-000000000003',
     '0194b000-0025-7000-8000-00000000000d', '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0002-7000-8000-000000000001', '0194b000-0023-7000-8000-000000000004',
     '0194b000-0025-7000-8000-00000000000f', '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0002-7000-8000-000000000001', '0194b000-0023-7000-8000-000000000005',
     '0194b000-0025-7000-8000-000000000014', '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0002-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000006',
     '0194b000-0025-7000-8000-000000000018', '0194b000-0001-7000-8000-000000000005')
) AS v (organizacion_id, lote_id, movimiento_id, usuario_id)
WHERE l.organizacion_id = v.organizacion_id
  AND l.id = v.lote_id
  AND l.movimiento_inventario_id IS NULL;

-- 3.10 insumos_labor (cada insumo enlazado a su movimiento de consumo)
INSERT INTO public.insumos_labor
    (id, organizacion_id, labor_campo_id, articulo_catalogo_id, cantidad, unidad_medida_id,
     movimiento_inventario_id)
VALUES
    ('0194b000-0019-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000002', '0194b000-0021-7000-8000-000000000001', 12,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     '0194b000-0025-7000-8000-000000000002'),
    ('0194b000-0019-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000003', '0194b000-0021-7000-8000-000000000002', 8,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'l'),
     '0194b000-0025-7000-8000-000000000004'),
    ('0194b000-0019-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000001', '0194b000-0021-7000-8000-000000000003', 5,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     '0194b000-0025-7000-8000-000000000008'),
    ('0194b000-0019-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0018-7000-8000-00000000000a', '0194b000-0021-7000-8000-000000000007', 150,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'),
     '0194b000-0025-7000-8000-000000000017')
ON CONFLICT DO NOTHING;

-- 3.11 ventas (operativas no fiscales; total = subtotal - descuento; pagado <= total)
INSERT INTO public.ventas
    (id, organizacion_id, finca_id, comprador_id, codigo_referencia_interna, estado,
     estado_cumplimiento, estado_pago, fecha_venta, codigo_moneda, monto_subtotal,
     monto_descuento, monto_total, monto_pagado_reportado, notas_pago, notas,
     usuario_responsable_id, fecha_confirmacion, confirmado_por_usuario_id,
     fecha_cancelacion, cancelado_por_usuario_id, motivo_cancelacion, clave_idempotencia_id,
     creado_por_usuario_id)
VALUES
    ('0194b000-0029-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0028-7000-8000-000000000003',
     'VTA-2026-0001', 'confirmado', 'entregado', 'parcial', '2026-03-04 10:00:00-04', 'DOP',
     1740000, 40000, 1700000, 1000000, 'Transferencia del 50 % contra entrega.',
     'Yuca fresca para góndola.', '0194b000-0001-7000-8000-000000000001',
     '2026-03-04 10:30:00-04', '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0029-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0028-7000-8000-000000000004',
     'VTA-2026-0002', 'confirmado', 'entregado', 'pagado', '2026-03-06 08:00:00-04', 'DOP',
     600000, 0, 600000, 600000, 'Efectivo.', NULL, '0194b000-0001-7000-8000-000000000001',
     '2026-03-06 08:15:00-04', '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0029-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0028-7000-8000-000000000001',
     'VTA-2026-0003', 'confirmado', 'entregado', 'pagado', '2026-11-22 09:00:00-04', 'DOP',
     237000, 7000, 230000, 230000, 'Transferencia bancaria.',
     'Descuento comercial por volumen en la cabecera.', '0194b000-0001-7000-8000-000000000001',
     '2026-11-22 11:00:01-04', '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, NULL, '0194b000-0009-7000-8000-000000000002', '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0029-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000002', '0194b000-0028-7000-8000-000000000002',
     'VTA-2026-0004', 'confirmado', 'entregado', 'pagado', '2026-10-25 10:00:00-04', 'USD',
     11400, 400, 11000, 11000, 'Transferencia internacional.',
     'Castigo de USD 400 por humedad de 7.5 %.', '0194b000-0001-7000-8000-000000000002',
     '2026-10-25 14:05:00-04', '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, NULL, NULL, '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0029-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0028-7000-8000-000000000001',
     'VTA-2026-0005', 'cancelado', 'no_aplica', 'no_registrado', '2026-12-02 09:00:00-04', 'DOP',
     24000, 0, 24000, 0, NULL, NULL, '0194b000-0001-7000-8000-000000000001',
     NULL, NULL, '2026-12-02 15:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'El comprador desistió del pedido antes del despacho', NULL,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0029-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0011-7000-8000-000000000001', '0194b000-0028-7000-8000-000000000004',
     'VTA-2026-0006', 'borrador', 'pendiente_despacho', 'no_registrado', '2026-12-06 09:00:00-04',
     'DOP', 34000, 0, 34000, 0, NULL, 'Reserva de 200 racimos del lote LT-PLA-2602-PRI.',
     '0194b000-0001-7000-8000-000000000002', NULL, NULL, NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000002'),
    -- Org 2 (mismo código interno que la Org 1: la unicidad es por tenant)
    ('0194b000-0029-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0011-7000-8000-000000000003', '0194b000-0028-7000-8000-000000000005',
     'VTA-2026-0001', 'confirmado', 'entregado', 'pendiente', '2026-11-29 08:00:00-04', 'DOP',
     1480000, 30000, 1450000, 0, 'Crédito a 30 días.',
     'Descuento por fruta fuera de grado en la recepción.', '0194b000-0001-7000-8000-000000000004',
     '2026-11-29 12:00:00-04', '0194b000-0001-7000-8000-000000000004',
     NULL, NULL, NULL, NULL, '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- 3.12 detalles_venta (subtotal = ROUND(cantidad * precio, 4) - descuento de línea)
INSERT INTO public.detalles_venta
    (id, organizacion_id, venta_id, numero_linea, articulo_catalogo_id, ubicacion_id,
     lote_cosecha_id, ciclo_produccion_id, movimiento_inventario_id, unidad_medida_id,
     cantidad, precio_unitario, monto_descuento_linea, monto_subtotal, notas)
VALUES
    ('0194b000-002a-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000001', 1, '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     '0194b000-0015-7000-8000-000000000002', '0194b000-0025-7000-8000-000000000010',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     1200, 1450, 0, 1740000, NULL),
    ('0194b000-002a-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000002', 1, '0194b000-0021-7000-8000-000000000005',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000004',
     '0194b000-0015-7000-8000-000000000002', '0194b000-0025-7000-8000-000000000011',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     400, 1500, 0, 600000, NULL),
    ('0194b000-002a-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000003', 1, '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000001',
     '0194b000-0015-7000-8000-000000000001', '0194b000-0025-7000-8000-00000000000a',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     1000, 165, 0, 165000, 'Plátano de primera.'),
    ('0194b000-002a-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000003', 2, '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000002',
     '0194b000-0015-7000-8000-000000000001', '0194b000-0025-7000-8000-00000000000c',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     610, 120, 1200, 72000, 'Plátano de segunda; descuento de línea por calibre.'),
    ('0194b000-002a-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000004', 1, '0194b000-0021-7000-8000-000000000006',
     '0194b000-0020-7000-8000-000000000003', '0194b000-0023-7000-8000-000000000005',
     '0194b000-0015-7000-8000-000000000004', '0194b000-0025-7000-8000-000000000015',
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'),
     40, 285, 0, 11400, 'Cacao Hispaniola fermentado.'),
    ('0194b000-002a-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000005', 1, '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000003',
     '0194b000-0015-7000-8000-000000000001', NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     150, 160, 0, 24000, 'Línea de venta cancelada (sin despacho).'),
    ('0194b000-002a-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0029-7000-8000-000000000006', 1, '0194b000-0021-7000-8000-000000000004',
     '0194b000-0020-7000-8000-000000000002', '0194b000-0023-7000-8000-000000000003',
     '0194b000-0015-7000-8000-000000000001', NULL,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'racimo'),
     200, 170, 0, 34000, 'Borrador: inventario reservado, pendiente de despacho.'),
    ('0194b000-002a-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0029-7000-8000-000000000007', 1, '0194b000-0021-7000-8000-000000000008',
     '0194b000-0020-7000-8000-000000000005', '0194b000-0023-7000-8000-000000000006',
     '0194b000-0015-7000-8000-000000000005', '0194b000-0025-7000-8000-000000000019',
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'),
     80000, 18.50, 0, 1480000, 'Tomate industrial para pasta.')
ON CONFLICT DO NOTHING;

-- 3.13 costos_operativos (cargos confirmados, reversión, anulación y monedas DOP/USD)
INSERT INTO public.costos_operativos
    (id, organizacion_id, categoria_costo_id, finca_id, unidad_productiva_id,
     ciclo_produccion_id, labor_campo_id, articulo_catalogo_id, movimiento_inventario_id,
     tipo_asiento, reversion_de_costo_id, estado, fecha_incurrido, descripcion, cantidad,
     unidad_medida_id, costo_unitario, monto, codigo_moneda, alcance_asignacion,
     base_prorrateo, usuario_responsable_id, adjunto_evidencia_id, fecha_anulacion,
     anulado_por_usuario_id, motivo_anulacion, creado_por_usuario_id)
VALUES
    -- Org 1 · Plátano 2026
    ('0194b000-0027-7000-8000-000000000001', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000001', '0194b000-0011-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000002', '0194b000-0021-7000-8000-000000000001',
     '0194b000-0025-7000-8000-000000000002', 'cargo', NULL, 'confirmado',
     '2026-06-10 11:30:00-04', 'Urea 46 % aplicada en la Parcela A', 12,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 2450, 29400, 'DOP',
     'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000002', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000001', '0194b000-0011-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000003', '0194b000-0021-7000-8000-000000000002',
     '0194b000-0025-7000-8000-000000000004', 'cargo', NULL, 'confirmado',
     '2026-08-20 10:00:00-04', 'Propiconazol para control de sigatoka', 8,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'l'), 1850, 14800, 'DOP',
     'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000003', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000001', '0194b000-0011-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000001', '0194b000-0015-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000001', '0194b000-0021-7000-8000-000000000003',
     '0194b000-0025-7000-8000-000000000008', 'cargo', NULL, 'confirmado',
     '2026-03-15 07:00:00-04', 'Cal agrícola en la siembra', 5,
     pg_temp.um('0194b000-0002-7000-8000-000000000001', 'quintal_do'), 450, 2250, 'DOP',
     'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000004', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000002', '0194b000-0011-7000-8000-000000000001',
     NULL, '0194b000-0015-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000001', NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-03-17 17:00:00-04', 'Jornales de siembra (6 personas x 3 días)', NULL, NULL, NULL,
     21600, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000005', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000002', '0194b000-0011-7000-8000-000000000001',
     NULL, '0194b000-0015-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000003', NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-08-20 10:00:00-04', 'Jornales de fumigación', NULL, NULL, NULL,
     1800, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000006', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000002', '0194b000-0011-7000-8000-000000000001',
     NULL, '0194b000-0015-7000-8000-000000000001',
     '0194b000-0018-7000-8000-000000000008', NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-11-20 14:00:00-04', 'Jornales de cosecha de plátano', NULL, NULL, NULL,
     6000, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-00000000000e', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000006', '0194b000-0011-7000-8000-000000000001',
     NULL, '0194b000-0015-7000-8000-000000000001', NULL, NULL, NULL, 'cargo', NULL, 'anulado',
     '2026-09-01 09:00:00-04', 'Combustible de la bomba de riego', NULL, NULL, NULL,
     2000, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000002', NULL,
     '2026-09-02 08:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'Registrado en el ciclo equivocado', '0194b000-0001-7000-8000-000000000002'),
    -- Org 1 · Yuca 2025-B (ciclo cerrado)
    ('0194b000-0027-7000-8000-000000000007', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000002', '0194b000-0011-7000-8000-000000000001',
     NULL, '0194b000-0015-7000-8000-000000000002',
     '0194b000-0018-7000-8000-000000000005', NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-03-03 15:00:00-04', 'Jornales de cosecha de yuca', NULL, NULL, NULL,
     22000, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000008', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000003', '0194b000-0011-7000-8000-000000000001',
     NULL, '0194b000-0015-7000-8000-000000000002', NULL, NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-03-04 06:00:00-04', 'Flete de yuca a La Vega (camión de 10 t)', NULL, NULL, NULL,
     18500, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001',
     '0194b000-0006-7000-8000-000000000004', NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-000000000009', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000004', '0194b000-0011-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000002', '0194b000-0015-7000-8000-000000000002',
     NULL, NULL, NULL, 'cargo', NULL, 'confirmado',
     '2025-05-25 08:00:00-04', 'Arado y rastra de la Parcela B', NULL, NULL, NULL,
     15000, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000001'),
    ('0194b000-0027-7000-8000-00000000000a', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000004', '0194b000-0011-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000002', '0194b000-0015-7000-8000-000000000002',
     NULL, NULL, NULL, 'cargo', NULL, 'revertido',
     '2025-05-26 08:00:00-04', 'Arado y rastra de la Parcela B (pago duplicado)', NULL, NULL, NULL,
     15000, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000001', NULL,
     '2025-06-02 09:00:00-04', '0194b000-0001-7000-8000-000000000001',
     'Pago duplicado de la factura 0045 del contratista', '0194b000-0001-7000-8000-000000000001'),
    -- Org 1 · Cacao 2026 y costos compartidos
    ('0194b000-0027-7000-8000-00000000000c', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000005', '0194b000-0011-7000-8000-000000000002',
     NULL, '0194b000-0015-7000-8000-000000000004', NULL, NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-07-15 10:00:00-04', 'Certificación orgánica y de comercio justo del cacao', NULL, NULL,
     NULL, 350, 'USD', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000002', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0027-7000-8000-00000000000d', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000002', '0194b000-0011-7000-8000-000000000002',
     NULL, '0194b000-0015-7000-8000-000000000004',
     '0194b000-0018-7000-8000-000000000006', NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-09-12 12:00:00-04', 'Jornales de poda sanitaria del cacao', NULL, NULL, NULL,
     2500, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000002', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000002'),
    ('0194b000-0027-7000-8000-00000000000f', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000005', NULL, NULL, NULL, NULL, NULL, NULL, 'cargo', NULL,
     'confirmado', '2026-11-30 17:00:00-04', 'Asesoría agronómica mensual (noviembre)', NULL,
     NULL, NULL, 12000, 'DOP', 'compartido_organizacion', 'proporcion_area',
     '0194b000-0001-7000-8000-000000000001', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000001'),
    -- Org 2 · Hortalizas Azua
    ('0194b000-0027-7000-8000-000000000010', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0026-7000-8000-000000000007', '0194b000-0011-7000-8000-000000000003',
     '0194b000-0012-7000-8000-000000000006', '0194b000-0015-7000-8000-000000000005',
     '0194b000-0018-7000-8000-00000000000a', '0194b000-0021-7000-8000-000000000007',
     '0194b000-0025-7000-8000-000000000017', 'cargo', NULL, 'confirmado',
     '2026-10-05 09:00:00-04', 'Nitrato de calcio en fertirriego', 150,
     pg_temp.um('0194b000-0002-7000-8000-000000000002', 'kg'), 85, 12750, 'DOP',
     'directo', 'ninguno', '0194b000-0001-7000-8000-000000000004', NULL, NULL, NULL, NULL,
     '0194b000-0001-7000-8000-000000000004'),
    ('0194b000-0027-7000-8000-000000000011', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0026-7000-8000-000000000008', '0194b000-0011-7000-8000-000000000003',
     NULL, '0194b000-0015-7000-8000-000000000005',
     '0194b000-0018-7000-8000-00000000000b', NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-11-28 16:00:00-04', 'Jornales de cosecha de tomate', NULL, NULL, NULL,
     13500, 'DOP', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000004', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000004'),
    ('0194b000-0027-7000-8000-000000000012', '0194b000-0002-7000-8000-000000000002',
     '0194b000-0026-7000-8000-000000000009', '0194b000-0011-7000-8000-000000000003',
     '0194b000-0012-7000-8000-000000000006', '0194b000-0015-7000-8000-000000000005',
     NULL, NULL, NULL, 'cargo', NULL, 'confirmado',
     '2026-09-10 10:00:00-04', 'Semilla híbrida de tomate industrial (importada)', NULL, NULL,
     NULL, 2400, 'USD', 'directo', 'ninguno', '0194b000-0001-7000-8000-000000000004', NULL, NULL,
     NULL, NULL, '0194b000-0001-7000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- Asiento de reversión del pago duplicado (referencia al cargo revertido)
INSERT INTO public.costos_operativos
    (id, organizacion_id, categoria_costo_id, finca_id, unidad_productiva_id,
     ciclo_produccion_id, tipo_asiento, reversion_de_costo_id, estado, fecha_incurrido,
     descripcion, monto, codigo_moneda, alcance_asignacion, base_prorrateo,
     usuario_responsable_id, creado_por_usuario_id)
VALUES
    ('0194b000-0027-7000-8000-00000000000b', '0194b000-0002-7000-8000-000000000001',
     '0194b000-0026-7000-8000-000000000004', '0194b000-0011-7000-8000-000000000001',
     '0194b000-0012-7000-8000-000000000002', '0194b000-0015-7000-8000-000000000002',
     'reversion', '0194b000-0027-7000-8000-00000000000a', 'confirmado', '2025-06-02 09:00:00-04',
     'Reversión del pago duplicado de arado y rastra', -15000, 'DOP', 'directo', 'ninguno',
     '0194b000-0001-7000-8000-000000000001', '0194b000-0001-7000-8000-000000000001')
ON CONFLICT DO NOTHING;

-- 3.14 registros_auditoria (solo inserción; un evento de alcance plataforma)
INSERT INTO public.registros_auditoria
    (id, alcance, organizacion_id, tipo_entidad, entidad_id, version_entidad, accion,
     tipo_actor, usuario_actor_id, origen, motivo, cambios, lote_importacion_id,
     id_correlacion, ip_cliente, fecha_ocurrencia)
VALUES
    ('0194b000-000a-7000-8000-000000000001', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'organizacion', '0194b000-0002-7000-8000-000000000001', 1, 'organizacion.creada',
     'usuario', '0194b000-0001-7000-8000-000000000001', 'manual', NULL,
     '{"nombre": {"nuevo": "Finca Valle del Cibao SRL"}, "moneda_predeterminada": {"nuevo": "DOP"}}'::jsonb,
     NULL, 'qa-corr-0101', '190.166.10.21', '2025-01-10 08:00:00-04'),
    ('0194b000-000a-7000-8000-000000000002', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'lote_importacion', '0194b000-0007-7000-8000-000000000001', 2, 'importacion.lote_confirmado',
     'importacion', '0194b000-0001-7000-8000-000000000001', 'importacion', NULL,
     '{"filas_confirmadas": 2, "filas_con_error": 1}'::jsonb,
     '0194b000-0007-7000-8000-000000000001', 'qa-corr-0102', '190.166.10.21',
     '2026-09-20 16:00:00-04'),
    ('0194b000-000a-7000-8000-000000000003', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'cosecha', '0194b000-0022-7000-8000-000000000003', 1, 'anulado',
     'usuario', '0194b000-0001-7000-8000-000000000001', 'manual',
     'Registro duplicado de la cosecha COS-PLA-2026-001',
     '{"estado": {"anterior": "borrador", "nuevo": "anulado"}}'::jsonb,
     NULL, 'qa-corr-0103', '190.166.10.21', '2026-11-21 08:00:00-04'),
    ('0194b000-000a-7000-8000-000000000004', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'ciclo_produccion', '0194b000-0015-7000-8000-000000000003', 2, 'ciclo_produccion.cancelado',
     'usuario', '0194b000-0001-7000-8000-000000000001', 'manual',
     'Sequía prolongada: se pospone la siembra por falta de agua de riego',
     '{"estado": {"anterior": "planificado", "nuevo": "cancelado"}}'::jsonb,
     NULL, 'qa-corr-0104', '190.166.10.21', '2026-05-03 09:00:00-04'),
    ('0194b000-000a-7000-8000-000000000005', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'saldo_inventario', NULL, NULL, 'soporte.acceso_lectura',
     'soporte', '0194b000-0001-7000-8000-000000000006', 'manual',
     'Ticket SUP-1042: verificación de saldos de inventario solicitada por el administrador',
     NULL, NULL, 'qa-corr-0105', '10.20.0.15', '2026-11-18 10:15:00-04'),
    ('0194b000-000a-7000-8000-000000000006', 'plataforma', NULL,
     'respaldo', NULL, NULL, 'plataforma.respaldo_verificado',
     'sistema', NULL, 'sistema', NULL,
     '{"punto_restauracion": "2026-12-06T03:00:00-04:00", "resultado": "correcto"}'::jsonb,
     NULL, 'qa-corr-0106', NULL, '2026-12-06 03:30:00-04'),
    ('0194b000-000a-7000-8000-000000000007', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'venta', '0194b000-0029-7000-8000-000000000003', 1, 'venta.confirmada',
     'usuario', '0194b000-0001-7000-8000-000000000001', 'manual', NULL,
     '{"estado": {"anterior": "borrador", "nuevo": "confirmado"}, "monto_total": 230000}'::jsonb,
     NULL, 'qa-corr-0107', '190.166.10.21', '2026-11-22 11:00:01-04'),
    ('0194b000-000a-7000-8000-000000000008', 'organizacion', '0194b000-0002-7000-8000-000000000001',
     'membresia_organizacion', '0194b000-0003-7000-8000-000000000003', 3, 'membresia.desactivada',
     'usuario', '0194b000-0001-7000-8000-000000000001', 'manual', 'Finalizó el contrato de temporada',
     '{"estado": {"anterior": "activo", "nuevo": "inactivo"}}'::jsonb,
     NULL, 'qa-corr-0006', '190.166.10.21', '2026-07-31 18:00:00-04'),
    ('0194b000-000a-7000-8000-000000000009', 'organizacion', '0194b000-0002-7000-8000-000000000002',
     'organizacion', '0194b000-0002-7000-8000-000000000002', 1, 'organizacion.creada',
     'usuario', '0194b000-0001-7000-8000-000000000004', 'manual', NULL,
     '{"nombre": {"nuevo": "Agropecuaria Azua Sur SRL"}}'::jsonb,
     NULL, 'qa-corr-0201', '200.88.14.3', '2025-04-01 08:00:00-04'),
    ('0194b000-000a-7000-8000-00000000000a', 'organizacion', '0194b000-0002-7000-8000-000000000002',
     'venta', '0194b000-0029-7000-8000-000000000007', 1, 'venta.confirmada',
     'usuario', '0194b000-0001-7000-8000-000000000004', 'manual', NULL,
     '{"estado": {"anterior": "borrador", "nuevo": "confirmado"}, "monto_total": 1450000}'::jsonb,
     NULL, 'qa-corr-0202', '200.88.14.3', '2026-11-29 12:00:00-04')
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 4. Aserciones de coherencia (abortan la transacción si algo no cuadra)
-- =============================================================================
DO $$
DECLARE
    qa_orgs constant uuid[] := ARRAY[
        '0194b000-0002-7000-8000-000000000001'::uuid,
        '0194b000-0002-7000-8000-000000000002'::uuid];
    n bigint;
    tabla text;
    tablas_vacias text[] := '{}';
BEGIN
    -- 4.1 Saldo = suma de movimientos y coincide con el último saldo_posterior
    SELECT count(*) INTO n
    FROM public.saldos_inventario s
    LEFT JOIN LATERAL (
        SELECT coalesce(sum(m.variacion_cantidad), 0) AS suma,
               (array_agg(m.saldo_posterior ORDER BY m.fecha_ocurrencia DESC, m.id DESC))[1] AS ultimo
        FROM public.movimientos_inventario m
        WHERE m.organizacion_id = s.organizacion_id AND m.saldo_inventario_id = s.id
    ) x ON true
    WHERE s.organizacion_id = ANY (qa_orgs)
      AND (s.cantidad_existencia <> x.suma OR s.cantidad_existencia <> coalesce(x.ultimo, 0));
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.1: % saldos no coinciden con su libro mayor', n;
    END IF;

    -- 4.2 Continuidad del libro mayor: saldo_anterior = saldo_posterior del movimiento previo
    SELECT count(*) INTO n
    FROM (
        SELECT m.saldo_anterior,
               lag(m.saldo_posterior, 1, 0::numeric) OVER (
                   PARTITION BY m.organizacion_id, m.saldo_inventario_id
                   ORDER BY m.fecha_ocurrencia, m.id) AS previo
        FROM public.movimientos_inventario m
        WHERE m.organizacion_id = ANY (qa_orgs)
    ) t
    WHERE t.saldo_anterior <> t.previo;
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.2: % movimientos rompen la continuidad del saldo', n;
    END IF;

    -- 4.3 Cosechas con lotes: suma de cantidad_producida = cantidad_total_reportada
    SELECT count(*) INTO n
    FROM (
        SELECT c.id
        FROM public.cosechas c
        JOIN public.lotes_cosecha l ON l.organizacion_id = c.organizacion_id AND l.cosecha_id = c.id
        WHERE c.organizacion_id = ANY (qa_orgs)
        GROUP BY c.id, c.cantidad_total_reportada
        HAVING sum(l.cantidad_producida) <> c.cantidad_total_reportada
    ) t;
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.3: % cosechas cuyo total no cuadra con sus lotes', n;
    END IF;

    -- 4.4 Cada lote confirmado entra a inventario por su cantidad comercializable
    SELECT count(*) INTO n
    FROM public.lotes_cosecha l
    JOIN public.cosechas c ON c.organizacion_id = l.organizacion_id AND c.id = l.cosecha_id
    LEFT JOIN public.movimientos_inventario m
           ON m.organizacion_id = l.organizacion_id AND m.id = l.movimiento_inventario_id
    WHERE l.organizacion_id = ANY (qa_orgs)
      AND c.estado = 'confirmado'
      AND (m.id IS NULL OR m.tipo_movimiento <> 'entrada_cosecha'
           OR m.cantidad <> l.cantidad_comercializable OR m.lote_cosecha_id <> l.id);
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.4: % lotes sin entrada de inventario coherente', n;
    END IF;

    -- 4.5 Subtotal de cabecera de venta = suma de subtotales de línea
    SELECT count(*) INTO n
    FROM public.ventas v
    LEFT JOIN LATERAL (
        SELECT coalesce(sum(d.monto_subtotal), 0) AS suma
        FROM public.detalles_venta d
        WHERE d.organizacion_id = v.organizacion_id AND d.venta_id = v.id
    ) x ON true
    WHERE v.organizacion_id = ANY (qa_orgs) AND v.monto_subtotal <> x.suma;
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.5: % ventas con subtotal distinto a sus líneas', n;
    END IF;

    -- 4.6 Línea despachada = movimiento despacho_venta por la misma cantidad y lote
    SELECT count(*) INTO n
    FROM public.detalles_venta d
    JOIN public.movimientos_inventario m
      ON m.organizacion_id = d.organizacion_id AND m.id = d.movimiento_inventario_id
    WHERE d.organizacion_id = ANY (qa_orgs)
      AND (m.tipo_movimiento <> 'despacho_venta' OR m.cantidad <> d.cantidad
           OR m.origen_id <> d.id OR m.lote_cosecha_id IS DISTINCT FROM d.lote_cosecha_id);
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.6: % líneas de venta con despacho incoherente', n;
    END IF;

    -- 4.7 Ciclos: último evento = estado actual y versiones 1..version_fila sin huecos
    --     (un evento por versión: eventos = versiones distintas = version_fila).
    SELECT count(*) INTO n
    FROM public.ciclos_produccion c
    LEFT JOIN LATERAL (
        SELECT (array_agg(e.estado_destino ORDER BY e.version_fila_ciclo DESC))[1] AS ultimo,
               count(*) AS eventos,
               count(DISTINCT e.version_fila_ciclo) AS versiones,
               min(e.version_fila_ciclo) AS min_version,
               max(e.version_fila_ciclo) AS max_version
        FROM public.eventos_estado_ciclo e
        WHERE e.organizacion_id = c.organizacion_id AND e.ciclo_produccion_id = c.id
    ) x ON true
    WHERE c.organizacion_id = ANY (qa_orgs)
      AND (x.ultimo IS DISTINCT FROM c.estado
           OR x.eventos <> c.version_fila
           OR x.versiones <> c.version_fila
           OR x.min_version IS DISTINCT FROM 1
           OR x.max_version IS DISTINCT FROM c.version_fila);
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.7: % ciclos con historial de estados incoherente', n;
    END IF;

    -- 4.8 Saldos de insumos: consumo de labor enlazado al mismo artículo y cantidad
    SELECT count(*) INTO n
    FROM public.insumos_labor i
    JOIN public.movimientos_inventario m
      ON m.organizacion_id = i.organizacion_id AND m.id = i.movimiento_inventario_id
    WHERE i.organizacion_id = ANY (qa_orgs)
      AND (m.tipo_movimiento <> 'consumo' OR m.cantidad <> i.cantidad
           OR m.articulo_catalogo_id <> i.articulo_catalogo_id OR m.origen_id <> i.labor_campo_id);
    IF n > 0 THEN
        RAISE EXCEPTION 'Aserción 4.8: % insumos de labor sin consumo coherente', n;
    END IF;

    -- 4.9 Las 39 tablas del modelo tienen al menos una fila
    FOREACH tabla IN ARRAY ARRAY[
        'usuarios', 'sesiones_usuario', 'organizaciones', 'roles', 'permisos', 'permisos_rol',
        'membresias_organizacion', 'auditoria_membresias', 'adjuntos', 'lotes_importacion',
        'errores_importacion', 'claves_idempotencia', 'registros_auditoria',
        'estandares_medida', 'unidades_medida', 'fincas', 'unidades_productivas', 'cultivos',
        'variedades_cultivo', 'ciclos_produccion', 'unidades_ciclo', 'eventos_estado_ciclo',
        'cultivos_unidad_ciclo', 'labores_campo', 'insumos_labor', 'mano_obra_labor',
        'incidencias_operativas', 'evidencias_operacion',
        'ubicaciones_inventario', 'articulos_catalogo', 'cosechas', 'lotes_cosecha',
        'saldos_inventario', 'movimientos_inventario', 'categorias_costo', 'costos_operativos',
        'compradores', 'ventas', 'detalles_venta']
    LOOP
        EXECUTE format('SELECT count(*) FROM public.%I', tabla) INTO n;
        IF n = 0 THEN
            tablas_vacias := tablas_vacias || tabla;
        END IF;
    END LOOP;
    IF cardinality(tablas_vacias) > 0 THEN
        RAISE EXCEPTION 'Aserción 4.9: tablas sin datos: %', tablas_vacias;
    END IF;

    -- 4.10 Aislamiento: ambas organizaciones tienen datos operativos propios
    SELECT count(DISTINCT organizacion_id) INTO n
    FROM public.ventas WHERE organizacion_id = ANY (qa_orgs);
    IF n <> 2 THEN
        RAISE EXCEPTION 'Aserción 4.10: se esperaban ventas en las dos organizaciones QA';
    END IF;

    RAISE NOTICE 'Datos QA verificados: 39 tablas pobladas y aserciones 4.1-4.10 correctas.';
END
$$;

COMMIT;

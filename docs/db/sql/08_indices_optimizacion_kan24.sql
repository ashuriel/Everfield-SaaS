-- AgriNexo / Everfield-SaaS · KAN-24 · Índices para consultas críticas
-- Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
-- Aplicar después de 01 a 04. Comparar los planes de 07 antes y después, con los
-- mismos datos, estadísticas y parámetros. CREATE INDEX bloquea las escrituras.
-- En entornos compartidos o en servicio (Staging, Alpha y Producción), aplique
-- estos índices mediante una migración revisada con CREATE INDEX CONCURRENTLY
-- IF NOT EXISTS para permitir las escrituras durante la creación. Ejecute cada
-- sentencia fuera de un bloque de transacción (suppressTransaction: true en EF Core).

BEGIN;
SET LOCAL search_path = public;

-- Auditoría de las 39 tablas y las cuatro vistas
-- Identidad y administración (13): usuarios y sesiones_usuario tienen claves
-- únicas de búsqueda. Organizaciones, roles, permisos, permisos_rol y
-- membresias_organizacion cubren RBAC con PK, claves únicas y membresías activas.
-- auditoria_membresias, registros_auditoria, adjuntos, lotes_importacion,
-- errores_importacion y claves_idempotencia ya cubren sus rutas operativas.
-- Operaciones (15): estandares_medida, unidades_medida, fincas, cultivos,
-- variedades_cultivo, ciclos_produccion, unidades_ciclo, eventos_estado_ciclo,
-- cultivos_unidad_ciclo, insumos_labor, mano_obra_labor, incidencias_operativas
-- y evidencias_operacion ya tienen claves o índices para los accesos del MVP.
-- Los huecos aparecen en unidades_productivas y labores_campo.
-- Comercial e inventario (11): ubicaciones_inventario, articulos_catalogo,
-- cosechas, lotes_cosecha, saldos_inventario, movimientos_inventario,
-- categorias_costo, costos_operativos, compradores, ventas y detalles_venta
-- ya tienen índices por organización para filtros, uniones o claves de negocio.
-- v_resumen_economico_ciclo ya dispone de claves por ciclo en cosechas,
-- costos_operativos y detalles_venta. El FULL JOIN sobre COALESCE puede impedir
-- que el filtro externo de organización alcance las agregaciones.
-- v_posicion_inventario usa las claves de organización e ID para sus uniones.
-- v_huella_productiva_trazable ya tiene un índice parcial de detalles por lote.
-- v_rendimiento_superficie_ciclo aprovecha claves por ciclo y unidad de ciclo.
-- Un índice adicional no elimina el trabajo de agregación de estas vistas.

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

COMMIT;

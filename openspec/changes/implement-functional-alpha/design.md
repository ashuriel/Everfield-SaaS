# Design

## Context

El monolito ASP.NET Core ya integra identidad y organizaciones con EF Core y Neon. La migración aplicada contiene ocho tablas. KAN-23 y KAN-24 aportan el esquema agrícola de referencia, catálogos, vistas, datos QA y herramientas operativas. El bootstrap actual de Testcontainers aún presupone que el script de roles habilita LOGIN.

## Goals / Non-Goals

**Goals:** Entregar operaciones, transacciones y lectura agrícola verificables, con pruebas de aislamiento, consistencia, trazabilidad y reconciliación.

**Non-Goals:** Cambiar el proveedor de identidad, el alojamiento de la API o el alcance de la tarea 5.3 de la base backend.

## Decisions

1. Aplicar migraciones EF Core incrementales desde la línea base de ocho tablas. Mapear dependencias de soporte del dominio 1 antes del DDL agrícola que las referencia. Separar estructura agrícola, operaciones, transacciones y vistas según sus dependencias. Contrastar índices, permisos, triggers y datos semilla con KAN-23/KAN-24. Usar los scripts de inicialización completa para entornos desechables y verificar la ruta de actualización en una base que ya tenga la migración inicial.
2. Xintao prepara las migraciones y pruebas con el DBA. El líder implementa endpoints y servicios. Las dos líneas avanzan en paralelo con un acuerdo de claves, estados y contratos por bloque. El bootstrap de pruebas habilita LOGIN y asigna credenciales temporales al rol de migración y al de aplicación únicamente en el contenedor.
3. Reutilizar el contexto de organización y consultar permisos vigentes. Las claves, consultas, operaciones y exportaciones se acotan por organización. Usar Problem Details según las convenciones de la API existente.
4. Validar primero fincas, unidades, cultivos y ciclos. Actividades e insumos usan esos identificadores. Compradores se pueden desarrollar en paralelo. Antes de implementar confirmaciones de cosecha, inventario y ventas, acordar estados, unidad de medida, redondeo, transacción, idempotencia y correcciones conforme al PRD.
5. Evaluar las cuatro vistas de referencia como fuentes de lectura. Para cada indicador registrar fórmula, unidad, filtros y estados incluidos. Verificar consultas y exportaciones con conjuntos pequeños de resultados calculables a mano.
6. El frontend consume los contratos del líder. La validación de Azure y Neon puede avanzar antes de que Luis entregue la versión de Vercel Preview. La aceptación final requiere probar los procesos funcionales desde el frontend.

## Risks / Trade-offs

- El DDL completo y la base ya migrada tienen distintos puntos de partida. Probar desde cero y desde la línea base antes de aplicar en Neon.
- La confirmación concurrente y los reintentos pueden duplicar movimientos o desajustar saldos. Probar concurrencia, rollback e idempotencia contra PostgreSQL.
- El repositorio revisado no contiene el PRD completo. Las fórmulas, transiciones y formatos aún por confirmar se resuelven con el PRD vigente antes de implementar o aceptar cada flujo afectado.
- La entrega final depende de la disponibilidad del frontend. Mantener evidencia de API y base de datos mientras se prepara la validación integrada.

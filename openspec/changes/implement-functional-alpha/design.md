# Design

## Context

El monolito ASP.NET Core ya integra identidad y organizaciones con EF Core y Neon. La migración aplicada contiene ocho tablas. KAN-23 y KAN-24 aportan el esquema agrícola de referencia, catálogos, vistas, datos QA y herramientas operativas. Las tareas 1.1 y 1.2 verificaron en Testcontainers los roles de prueba y los datos de dos organizaciones.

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

### Estructura agrícola de KAN-26 (tareas 2.1 y 2.2)

El [contrato del primer bloque](first-block-contract.md) recoge las decisiones de
producto y las dependencias de datos. Los [escenarios de operaciones agrícolas](specs/agricultural-operations/spec.md)
definen la aceptación. La [interfaz HTTP](../../../docs/openapi/agriculture.v1.json)
se verifica contra el documento generado por el host.

- **Demostración local.** En Development, la sesión agrícola en memoria comparte
  con identidad el bloqueo que protege la consulta de membresía y la operación.
  Los datos se separan por organización y se pierden al detener el proceso.
  El perfil PostgreSQL mantiene deshabilitadas las rutas agrícolas hasta
  integrar 2.1. Nunca debe recurrir al almacenamiento temporal de la demo.
- **Autorización.** Resolver el actor de la sesión y los permisos vigentes en
  el servidor. Obtener las fincas a través de las unidades del ciclo. Para
  editar asociaciones, comprobar tanto las actuales como las propuestas.
  Aplicar el alcance completo antes de filtrar resultados por finca y verificar
  la delegación de reapertura por separado. Validar CSRF en cada escritura.
- **Integración con PostgreSQL.** Usar los mapeos de 2.1 y el contexto de
  organización existente. Para cambiar un padre, bloquear la finca y recorrer
  los ancestros en la misma transacción. Para cambios de estado, comprobar
  `version_fila`, enviar el actor autenticado y el motivo al motor y dejar
  que el trigger registre el único evento persistente. Una versión obsoleta
  requiere volver a leer el recurso antes de reintentar.
- **Verificación.** Repetir los recorridos HTTP en PostgreSQL 17 desechable
  desde una base vacía y desde la migración inicial. Comprobar que los datos
  sobreviven al reinicio y que un fallo revierte el cambio y su evento juntos.

## Risks / Trade-offs

- El DDL completo y la base ya migrada tienen distintos puntos de partida. Probar desde cero y desde la línea base antes de aplicar en Neon.
- La confirmación concurrente y los reintentos pueden duplicar movimientos o desajustar saldos. Probar concurrencia, rollback e idempotencia contra PostgreSQL.
- El repositorio revisado no contiene el PRD completo. Las fórmulas, transiciones y formatos aún por confirmar se resuelven con el PRD vigente antes de implementar o aceptar cada flujo afectado.
- La entrega final depende de la disponibilidad del frontend. Mantener evidencia de API y base de datos mientras se prepara la validación integrada.

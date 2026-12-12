# Tasks

## 1. Preparación paralela

- [x] 1.1 Xintao adapta el bootstrap de Testcontainers a los roles NOLOGIN de KAN-24. Verificar el inicio de sesión con ambos roles de prueba y la suite existente.
- [x] 1.2 Xintao y DBA preparan datos QA reproducibles para dos organizaciones y prueban la línea base de ocho tablas.
- [x] 1.3 Líder y Xintao contrastan el PRD vigente con las claves, estados y contratos del primer bloque. Registrar diferencias concretas antes de implementar la operación afectada.
  - [Contrato del primer bloque](first-block-contract.md) contrastado con el PRD y el SAD aprobados. El PO confirmó el cierre de la revisión con Xintao y el DBA. La migración y el contrato HTTP se desarrollan en 2.1 y 2.2.

## 2. Fincas, cultivos y operación

- [ ] 2.1 Xintao y DBA preparan la migración incremental de las dependencias del dominio 1 y del dominio 2 con restricciones, índices, catálogos y permisos. Probar desde cero y desde la línea base.
- [ ] 2.2 Líder desarrolla las APIs de fincas, unidades productivas, cultivos y ciclos según el contrato acordado en 1.3. Puede avanzar en paralelo con 2.1.
  - Los [requisitos de estructura agrícola](specs/agricultural-operations/spec.md) de FR-004, FR-007–010 y FR-014–017 están disponibles en la demostración local en memoria. Las [pruebas HTTP](../../../tests/Everfield.Api.Tests/AgricultureTests.cs) verifican el [contrato OpenAPI](../../../docs/openapi/agriculture.v1.json), la estructura, los permisos, el policultivo, las versiones y las transiciones auditadas.
  - Verificación local del 12 de diciembre de 2026. Compilación correcta y 34 pruebas superadas sin omisiones, incluidas 13 agrícolas. Recorrido HTTPS con sesión y CSRF desde la configuración en borrador hasta un ciclo activo con tres eventos.
  - PostgreSQL 17 validó la base de identidad. Para cerrar 2.2, integrar los mapeos y permisos de 2.1 según el [contrato acordado](first-block-contract.md) y repetir los recorridos en Testcontainers, incluida la reversión transaccional.
- [ ] 2.3 Líder incorpora las operaciones de campo de Alpha sobre las entidades de 2.2.
  - FR-020 y FR-021. Registrar y consultar labores con responsable, fechas, estado, insumos, participantes, horas e importes operativos.
  - FR-022. Registrar notas e incidencias, con autor, fecha, GPS opcional y evidencias privadas vinculadas a la labor o incidencia.
  - FR-034 y FR-035. Adelantar de 3.3 el catálogo de insumos de prueba, la disponibilidad y el consumo por confirmación. Verificar reintentos, concurrencia y rechazo por saldo insuficiente.
  - [Escenarios de aceptación](specs/agricultural-operations/spec.md), [OpenAPI](../../../docs/openapi/agriculture.v1.json) y [pruebas de campo](../../../tests/Everfield.Api.Tests/FieldWorkTests.cs). Verificación local del 12 de diciembre de 2026 con 43 pruebas superadas sin omisiones, 9 nuevas. Por HTTPS se verificaron el consumo único al reintentar y la recuperación de una imagen idéntica a la enviada.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 64 comprobaciones de las 49 solicitudes del Runner de Postman en la demo local, incluida la regresión de 2.2. La carga y la descarga de imágenes se verificaron por separado.
  - Pendiente de persistencia. Conectar 2.1 y el almacenamiento privado de evidencias, sustituir los saldos sintéticos por los movimientos de 3.2 y 3.3 y verificar en 2.4 el aislamiento y la reversión transaccional. El adelanto de consumos en memoria no cierra 3.3.
- [ ] 2.4 Xintao y líder verifican en PostgreSQL los flujos de 2.2 y 2.3, la trazabilidad y el rechazo de referencias ajenas.

## 3. Producción, inventario, costos y ventas

- [ ] 3.1 Líder, Xintao y DBA revisan el PRD para acordar estados, unidades, redondeo, correcciones, idempotencia y límites de transacción de cada confirmación.
  - Revisar cosechas, clasificación y mermas (FR-026–029), catálogo y movimientos (FR-032–035), costos por ciclo (FR-039–041), compradores y ventas (FR-044–046). Contrastar las reglas del PRD y el SAD con KAN-23 y el consumo provisional de 2.3.
  - El 12 de diciembre de 2026 el PO precisó el origen de la cosecha, la transición explícita a «Cosechado» y el denominador de FR-041. Ver [revisión contractual](design.md#revisión-contractual-de-la-tarea-31) y [criterios de aceptación](specs/agricultural-transactions/spec.md).
  - Pendiente de revisión técnica con Xintao y el DBA. Acordar versiones e idempotencia, precisión de conversiones, vínculos de origen y reglas de reversión antes de implementar.
- [ ] 3.2 Xintao y DBA preparan la migración incremental del dominio 3 con sus dependencias, restricciones y privilegios. Líder puede avanzar en paralelo con el catálogo de compradores una vez acordado su contrato.
- [ ] 3.3 Líder implementa producción, cosecha e inventario, y después vincula costos y ventas conforme a 3.1.
- [ ] 3.4 Xintao y líder verifican la cadena cosecha → existencias → venta y su conciliación con costos. Probar concurrencia, rollback, reintentos, correcciones trazables y aislamiento.

## 4. Indicadores, reportes y exportaciones

- [ ] 4.1 Xintao y DBA preparan en paralelo datos con resultados esperados. Líder acuerda fórmulas, unidades, filtros, estados y formatos con el PRD vigente.
- [ ] 4.2 Xintao y DBA validan e incorporan por migración las vistas aplicables. Líder implementa los servicios y APIs de indicadores, dashboards, reportes y exportación sobre los contratos acordados.
- [ ] 4.3 Xintao y líder comparan los resultados con el cálculo de referencia y prueban filtros, permisos y equivalencia de consulta y exportación.

## 5. Integración y entrega

- [ ] 5.1 Líder publica OpenAPI y evidencia de cada flujo. Xintao y DBA verifican las migraciones revisadas sobre Neon de integración y ejecutan las pruebas HTTP contra Azure.
- [ ] 5.2 Tras el despliegue de Luis y la verificación de la conectividad de frontend, Luis, líder y Xintao ejecutan los flujos de Alpha desde Vercel Preview, incluidos indicadores y exportaciones.
- [ ] 5.3 Registrar evidencia contra los criterios de KAN-26 y el PRD. Cerrar cuando APIs y servicios estén implementados, documentados, probados e integrados con base de datos y frontend.

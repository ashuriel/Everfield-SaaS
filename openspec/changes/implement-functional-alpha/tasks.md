# Tasks

## Entrega de responsabilidad técnica

El 12 de diciembre de 2026 Xintao registró la entrega de Aníbal y su autorización para asumir las decisiones y la ejecución técnica pendientes de KAN-26 como Tech Lead, Backend y DBA. Se conserva la autoría de la demo y la confirmación del PO. Luis mantiene sus intervenciones como Frontend y PO. Véase el [registro de decisiones](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026).

## 1. Preparación paralela

- [x] 1.1 Xintao adapta el bootstrap de Testcontainers a los roles NOLOGIN de KAN-24. Verificar el inicio de sesión con ambos roles de prueba y la suite existente.
- [x] 1.2 Xintao preparan datos QA reproducibles para dos organizaciones y prueban la línea base de ocho tablas.
- [x] 1.3 Líder y Xintao contrastan el PRD vigente con las claves, estados y contratos del primer bloque. Registrar diferencias concretas antes de implementar la operación afectada.
  - [Contrato del primer bloque](first-block-contract.md) contrastado con el PRD v1.0 confirmado como referencia de trabajo y el SAD v1.0. El PO confirmó el cierre de la revisión con Xintao. La migración y el contrato HTTP se desarrollan en 2.1 y 2.2.

## 2. Fincas, cultivos y operación

- [ ] 2.1 Xintao completa el esquema y los mapeos de persistencia del primer bloque según el contrato cerrado en 1.3.
  - [x] Incorporar el rol `farm_manager`, alcance versionado y permiso de reapertura por finca. Verificar en PostgreSQL las referencias por organización, la revocación tras cambio de rol o desactivación y que la reactivación no recupere permisos anteriores.
  - [x] Registrar el reemplazo de alcances en `auditoria_alcances_finca` dentro de la misma transacción. La migración local `20261212150000_FarmScopeAudit` protege el historial de modificaciones y el servicio conserva actor, versión y permisos antes y después.
  - [x] Migración base `20261211200000_AgriculturalOperations` aplicada en Neon `integration`. Verificada desde cero y desde la línea base en PostgreSQL 17, con 25 tablas en integración, conteos de identidad y membresías conservados y lectura del catálogo con `app_ejecucion`. Véase el [contrato de base de datos](../../../docs/db/KAN-26_Contrato_BD_Operaciones_Alpha.md).
  - [ ] Completar las [intervenciones de persistencia y operación](#persistencia-y-operación), incluidos el alcance por finca, `canReopen`, `expectsHarvest` y los mapeos EF necesarios para 2.2 y 2.3.
  - [x] Mapear en EF Core las tablas existentes de labores, mano de obra, insumos, incidencias, evidencias y adjuntos. Las [pruebas de PostgreSQL 17](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) verifican lectura de labor e insumo, persistencia de mano de obra y evidencia privada con un único propietario.
  - El 12 de diciembre de 2026 se aplicaron en Neon `integration` las migraciones `20261212090000_CycleHarvestExpectation` y `20261212100000_AgriculturalReferenceIntegrity`. Se verificaron el historial EF, las tres restricciones validadas y los permisos de `app_ejecucion`: lectura y actualización de ciclos y solo lectura de su auditoría.
- [ ] 2.2 Xintao integra con PostgreSQL las APIs de fincas, unidades productivas, cultivos y ciclos entregadas por Aníbal.
  - [x] Integrar en PostgreSQL `listFarms`, `getFarm`, `getFarmScopes` y `replaceFarmScopes`. El host muestra estas operaciones en OpenAPI y usa el catálogo de identidad y el alcance por finca.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - Los [requisitos de estructura agrícola](specs/agricultural-operations/spec.md) de FR-004, FR-007–010 y FR-014–017 están disponibles en la demostración local en memoria. Las [pruebas HTTP](../../../tests/Everfield.Api.Tests/AgricultureTests.cs) verifican el [contrato OpenAPI](../../../docs/openapi/agriculture.v1.json), la estructura, los permisos, el policultivo, las versiones y las transiciones auditadas.
  - Verificación local del 12 de diciembre de 2026. Compilación correcta y 34 pruebas superadas sin omisiones, incluidas 13 agrícolas. Recorrido HTTPS con sesión y CSRF desde la configuración en borrador hasta un ciclo activo con tres eventos.
  - PostgreSQL 17 validó la base de identidad. Para cerrar 2.2, integrar los [mapeos y permisos de 2.1](#persistencia-y-operación) según el [contrato acordado](first-block-contract.md) y repetir los recorridos en Testcontainers, incluida la reversión transaccional.
- [ ] 2.3 Xintao integra con PostgreSQL las operaciones de campo de Alpha entregadas por Aníbal.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - FR-020 y FR-021. Registrar y consultar labores con responsable, fechas, estado, insumos, participantes, horas e importes operativos.
  - FR-022. Registrar notas e incidencias, con autor, fecha, GPS opcional y evidencias privadas vinculadas a la labor o incidencia.
  - FR-034 y FR-035. Adelantar de 3.3 el catálogo de insumos de prueba, la disponibilidad y el consumo por confirmación. Verificar reintentos, concurrencia y rechazo por saldo insuficiente.
  - [Escenarios de aceptación](specs/agricultural-operations/spec.md), [OpenAPI](../../../docs/openapi/agriculture.v1.json) y [pruebas de campo](../../../tests/Everfield.Api.Tests/FieldWorkTests.cs). Verificación local del 12 de diciembre de 2026 con 43 pruebas superadas sin omisiones, 9 nuevas. Por HTTPS se verificaron el consumo único al reintentar y la recuperación de una imagen idéntica a la enviada.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 64 comprobaciones de las 49 solicitudes del Runner de Postman en la demo local, incluida la regresión de 2.2. La carga y la descarga de imágenes se verificaron por separado.
  - Integrar [persistencia y evidencias](#persistencia-y-operación) y sustituir los saldos sintéticos por los [movimientos de 3.2 y 3.3](#transacciones-y-costos). El adelanto de consumos en memoria no cierra 3.3.
- [ ] 2.4 Xintao verifica en PostgreSQL los flujos de 2.2 y 2.3, la trazabilidad y el rechazo de referencias ajenas.
  - [x] Verificar por HTTP en PostgreSQL la lectura de fincas, el aislamiento entre organizaciones, una asignación válida, el rechazo de versión obsoleta, la auditoría y la revocación con sesión vigente. Evidencia en [pruebas de integración](../../../tests/Everfield.Api.Tests/IdentitySessionTests.cs). La cuenta de encargado se aprovisiona en el fixture.
  - [Fixture y casos de validación](../../../docs/db/KAN-26_QA_Operaciones_Alpha.md) disponibles. Ejecutar los casos HTTP cuando los endpoints agrícolas estén integrados con PostgreSQL.

### Persistencia y operación

Las acciones aplican al [contrato del primer bloque](first-block-contract.md),
al [diseño de labores](design.md#labores-e-insumos-tarea-23) y a los
[escenarios de operación](specs/agricultural-operations/spec.md). Contrastar
la [migración inicial](../../../docs/db/sql/EF_InitialIdentity_Idempotent.sql)
con los dominios [1](../../../docs/db/sql/01_dominio1_identidad_multitenant.sql)
y [2](../../../docs/db/sql/02_dominio2_fincas_ciclos_operaciones.sql) de KAN-23.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Resuelto | Xintao · DBA | 2.1 · KAN-23 | Validada la migración base con sus dependencias, índices, catálogos y permisos. | Xintao registró en la revisión del 12 de diciembre de 2026 la [migración base](../../../docs/db/KAN-26_Contrato_BD_Operaciones_Alpha.md) y la comprobación con el rol de aplicación en Neon `integration`. |
| Resuelto | Xintao · Backend | 2.1 · KAN-23 | Generados la migración SQL versionada de las dependencias y el script incremental. | Xintao registró en la revisión del 12 de diciembre de 2026 la verificación desde cero y desde la línea base de [la migración](../../../docs/db/KAN-26_Contrato_BD_Operaciones_Alpha.md). Los mapeos de la API siguen en las intervenciones por requisito. |
| Resuelto | Xintao · DBA | 2.1 · FR-004, FR-017 | Xintao verificó el 12 de diciembre de 2026 las migraciones locales de alcance, revocación y auditoría de reemplazo. | Las [pruebas PostgreSQL](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) verifican revocación y pertenencia. Las [pruebas HTTP](../../../tests/Everfield.Api.Tests/IdentitySessionTests.cs) confirman la auditoría. La delegación parcial en ciclos se valida en las tareas de Backend. |
| Pendiente | Xintao · Backend | 2.1 → 2.2 · FR-004, FR-017 | Mapear los permisos acordados y su revocación con la membresía vigente. Resolver todas las fincas vía unidades del ciclo. | Probar dos fincas, acceso parcial, reapertura delegada y revocación con sesión vigente. |
| Pendiente | Xintao · Backend | 2.1 → 2.3 · FR-007, FR-008 | Alinear el estado de configuración de la organización con los pasos visibles en `GET /setup`. Mapear responsable, área y GPS de la finca. | Reanudar el alta tras reiniciar y bloquear labores si se pierde la última unidad activa accesible. |
| Pendiente | Xintao · DBA | 2.1 · FR-009, FR-010, FR-014–016 | La migración local `20261212100000_AgriculturalReferenceIntegrity` exige padre en la misma finca y variedad del cultivo mediante claves foráneas compuestas. Queda revisar las asignaciones ciclo–unidad y sus límites con el servicio. | [Pruebas locales](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) en PostgreSQL 17: actualización idempotente y reversión, rechazo de ambas referencias incoherentes y aceptación de un segundo cultivo sin variedad. Suite: 66 aprobadas. |
| Pendiente | Xintao · Backend | 2.1 → 2.2 · FR-009, FR-010, FR-014–016 | EF Core ya mapea fincas, unidades, cultivos, variedades, `unidades_ciclo` y `cultivos_unidad_ciclo`. Falta integrar los mapeos en el servicio PostgreSQL y aplicar el bloqueo de jerarquía acordado en el diseño. | La [suite PostgreSQL](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) verificó el recorrido por las seis tablas con claves de organización y actualización de GPS con incremento de versión. Quedan las pruebas HTTP de padres cíclicos, borrador incompleto, policultivo y activación sin área. |
| Resuelto | Xintao · DBA | 2.1 · FR-016, FR-017 | La migración local `20261212090000_CycleHarvestExpectation` incorpora `espera_cosecha` con valor inicial verdadero y protege las transiciones sin duplicar el trigger de auditoría. | Verificación local con Docker y PostgreSQL 17: [pruebas de migración](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) cubren actualización idempotente, cierre con y sin cosecha, eventos y reversión. Suite: 66 aprobadas. Pendientes el mapeo de Backend y la aplicación en integración. |
| Pendiente | Xintao · Backend | 2.1 → 2.2 · FR-017 | EF Core ya mapea `expectsHarvest`, `version_fila`, actor, motivo y los eventos del trigger. Falta usar los mapeos en la sesión agrícola de PostgreSQL y traducir el conflicto de concurrencia a HTTP 409. | El 12 de diciembre de 2026 las [pruebas PostgreSQL](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) verificaron el valor desde otro contexto, el rechazo de la versión obsoleta y la lectura del evento del trigger. Falta repetir desde HTTP tras reiniciar el host. |
| Resuelto | Xintao · DBA | 2.1 · FR-020–022 | El 12 de diciembre de 2026 se definió `usuario_responsable_id` como referencia a la membresía de la organización, separada de actor y confirmador. La migración local `20261212110000_FieldWorkResponsibleMember` conserva nulos de registros anteriores. | [Pruebas en PostgreSQL](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs): actualización y recarga del responsable, rechazo de una membresía ajena y rechazo de evidencias con dos propietarios. Pendiente aplicar la migración en integración. |
| Pendiente | Xintao · Backend | 2.1 → 2.3 · FR-020–022 | Integrar los mapeos de labores, responsable, participantes, insumos, incidencias y evidencias en la sesión agrícola persistente. Verificar membresía activa al asignar responsable y mantener la selección exclusiva de unidad independiente o `unidad_ciclo_id`. | Recuperar fechas, importes, autoría y notas tras reiniciar. Rechazar relaciones ajenas y conservar el historial. |
| Pendiente | Xintao · Tech Lead | 2.3 · FR-022, SAD §7 | Definir la integración del almacenamiento privado y los límites de archivos. Los límites de la demo son provisionales. | Verificar la descarga íntegra y la denegación tras revocar el acceso, sin URL pública. |
| Pendiente | Xintao · Backend | 2.4 · FR-004, FR-020–022, FR-034–035 | Repetir las pruebas HTTP en Testcontainers con dos organizaciones. Para consumos persistentes se requieren 3.2 y 3.3. | Aportar resultados de aislamiento, reinicio y reversión ante fallos, separados de la evidencia en memoria. |

## 3. Producción, inventario, costos y ventas

- [x] 3.1 Xintao revisa y registra los acuerdos de estados, unidades, redondeo, correcciones, idempotencia y límites de transacción.
  - Revisar cosechas, clasificación y mermas (FR-026–029), catálogo y movimientos (FR-032–035), costos por ciclo (FR-039–041), compradores y ventas (FR-044–046). Contrastar las reglas del PRD y el SAD con KAN-23 y el consumo provisional de 2.3.
  - El 12 de diciembre de 2026 el PO precisó el origen de la cosecha, la transición explícita a «Cosechado» y el denominador de FR-041. Ver [revisión contractual](design.md#revisión-contractual-de-la-tarea-31) y [criterios de aceptación](specs/agricultural-transactions/spec.md).
  - El 12 de diciembre de 2026 el PO confirmó los cargos automáticos de mano de obra y su atribución al ciclo (FR-021, FR-039–041). El Systems Architect confirmó los encabezados para las rutas nuevas y la conservación de los contratos de 2.2 y 2.3.
  - Xintao cerró la revisión técnica con la delegación de Aníbal. Véase el [registro de decisiones](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). La ejecución de 3.2–3.4 se verifica por separado.
- [ ] 3.2 Xintao prepara y valida la migración incremental del dominio 3 con sus dependencias, restricciones y privilegios.
  - [x] Migrar localmente las once tablas del dominio 3 con privilegios, referencias de insumos, saldo de origen, razón de conversión exacta y cargo único por línea de mano de obra. La [prueba de migración](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) verifica la aplicación idempotente, restricciones, privilegios y rollback sin pérdida de organizaciones. Quedan los mapeos y las comprobaciones integrales de 3.2–3.4.
  - [x] Migrar localmente `claves_idempotencia` como dependencia de dominio 3. Las [pruebas PostgreSQL](../../../tests/Everfield.Api.Tests/AgriculturalOperationsMigrationTests.cs) verifican claves de 255 caracteres, formato, unicidad, plazo inicial de siete días y privilegios sin borrado para el rol de aplicación. Quedan las tablas de dominio 3 y el consumo y la depuración del recibo por el servicio.
  - Aplicar los acuerdos de 3.1 según las [intervenciones de migración](#transacciones-y-costos).
- [ ] 3.3 Xintao integra con PostgreSQL la API de producción, cosecha, inventario, costos y ventas entregada por Aníbal.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - El PO autorizó el 12 de diciembre de 2026 avanzar con toda la API en memoria usando los acuerdos de 3.1 como provisionales. Los acuerdos de 3.1 se registraron tras la entrega técnica. La persistencia corresponde a 3.2 y la verificación integrada a 3.4.
  - FR-004, FR-026–029 y FR-032–035. Unificar saldos, seleccionar explícitamente cada lote de insumo y acotar las operaciones por rol y finca. FR-039–041 y FR-044–046. Registrar cargos, compradores y ventas con existencias obligatorias. Ver [aceptación](specs/agricultural-transactions/spec.md).
  - Implementación local de 3.3 completada en memoria. [OpenAPI agrícola](../../../docs/openapi/agriculture.v1.json) contrastado con el host. Las [pruebas de transacciones](../../../tests/Everfield.Api.Tests/TransactionTests.cs) cubren cosecha, lotes, saldos, costos por ciclo, compradores, ventas, anulaciones, concurrencia, permisos y reintentos.
  - Verificación del 12 de diciembre de 2026. Compilación correcta y 55 pruebas xUnit superadas, 12 nuevas y ninguna omitida. PostgreSQL desechable cubre la base existente. Las rutas agrícolas se probaron en memoria y quedan deshabilitadas en el perfil PostgreSQL.
  - [Recorrido local](../../../README.md#probar-la-cadena-de-cosecha-y-venta-de-la-tarea-33) ejecutado con cliente HTTPS y scripts de las colecciones. Pasaron 45 comprobaciones de 36 solicitudes en 2.2, 64 de 49 en 2.3 y 95 de 64 en 3.3.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 95 comprobaciones de la colección 3.3 en Postman contra la demo local en memoria. Para cerrar 3.3 queda integrar la API con la persistencia de 2.1 y 3.2.
- [ ] 3.4 Xintao verifica en PostgreSQL la cadena cosecha → existencias → venta y su conciliación con costos, concurrencia, rollback, reintentos y aislamiento.
  - Registrar los resultados en [transacciones y costos](#transacciones-y-costos).

### Transacciones y costos

Revisar las [propuestas técnicas](design.md#revisión-contractual-de-la-tarea-31)
contra el [contrato de persistencia](../../../docs/db/KAN-23_Contrato_Persistencia_Backend.md),
el [dominio 3](../../../docs/db/sql/03_dominio3_cosecha_inventario_ventas.sql)
y los [escenarios de aceptación](specs/agricultural-transactions/spec.md).
Las filas de 3.1 solicitan decisiones técnicas. Las de 3.2 y 3.4 dependen de
los acuerdos aplicables.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Resuelto | Xintao · DBA | 3.1 · FR-026–029 | Revisión DBA del 12 de diciembre de 2026: exigir asignación coherente, finca derivada de la unidad y causa y disposición para rechazo o merma, según el [diseño](design.md#revisión-de-persistencia-y-acuerdos-técnicos-pendientes). | Validar en 3.2–3.4: Descartar combinaciones incompatibles y cuadrar el total reportado con la clasificación de los lotes. |
| Resuelto | Xintao · Tech Lead | 3.1 · FR-017, FR-026–029 | Confirmación atómica de cosecha, asignación válida y entrada única por lote comercializable. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Una entrada por lote comercializable, ninguna por cantidad cero y cambio a «Cosechado» solo por acción explícita. |
| Resuelto | Xintao · DBA | 3.1 · FR-029, FR-034, FR-045 | Revisión DBA del 12 de diciembre de 2026: conservar la razón exacta usada en el lote y revertir la cantidad registrada. Comparación del [diseño](design.md#revisión-de-persistencia-y-acuerdos-técnicos-pendientes): 453,5924 kg con la razón exacta, frente a 453,5920 kg con el factor de seis decimales. | Validar en 3.2–3.4: Comparar 1 000 lb con el catálogo y documentar la precisión elegida para reproducir el movimiento. |
| Resuelto | Xintao · Tech Lead | 3.1 · FR-029, FR-034, FR-045 | Redondeo a cuatro decimales por línea o lote, descuento general una sola vez y reversión del valor registrado. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Comparar .NET y PostgreSQL con las cantidades y los precios del diseño, incluidos empates y conversiones a cero. |
| Resuelto | Xintao · DBA | 3.1 · FR-021, FR-039–041 | Revisión DBA del 12 de diciembre de 2026: FK por organización y línea de mano de obra, índice único parcial para cargos y conservación del índice de reversión única. Véase el [diseño](design.md#revisión-de-persistencia-y-acuerdos-técnicos-pendientes). | Validar en 3.2–3.4: Permitir dos cuadrillas con igual importe y rechazar el cargo repetido de una misma línea. |
| Resuelto | Xintao · Tech Lead | 3.1 · FR-021, FR-034, FR-039–041 | Confirmación atómica de labor, consumos y cargos. Atribución al ciclo solo si existe. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Un insumo sin precio solo afecta existencias. Un costo sin ciclo permanece en la unidad. Un fallo revierte todo. |
| Resuelto | Xintao · DBA | 3.1 · KAN-23, SAD §7 | Vigencia de la respuesta de siete días. Conservar referencia y huella al depurar el cuerpo. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Documentar el plazo y cómo preservar referencias y unicidad tras expirar la respuesta. |
| Resuelto | Xintao · Tech Lead | 3.1 · KAN-23, KAN-28 | Mantener HTTP 412 para If-Match y HTTP 409 para conflictos de negocio en 3.3. Conservar 2.2 y 2.3. Validar acceso antes de consultar el recibo. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Distinguir versión obsoleta, repetición idéntica con la versión original, contenido distinto y acceso revocado. Mantener 2.2 y 2.3. |
| Resuelto | Xintao · DBA | 3.1 · FR-029, FR-032–035, FR-045 | Conservar índices únicos por origen y reversión, y extenderlos a consumos por línea. Registrar contrapartidas en la misma transacción. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Dos claves distintas no duplican el efecto. Las transferencias conservan el total y la reversión no deja saldo negativo. |
| Resuelto | Xintao · Tech Lead | 3.1 · FR-029, FR-032–035, FR-045 | Bloquear origen y saldos en orden estable. Actualizar condicionalmente el disponible y aplicar rollback completo ante un fallo. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Conciliar dos ventas concurrentes y comprobar que una anulación sin saldo no produce efectos parciales. |
| Resuelto | Xintao · DBA | 3.1 · FR-044–046 | Revisión DBA del 12 de diciembre de 2026: conservar código único por organización, identificación en par completo y referencias de ventas tras desactivar. Validar actividad al seleccionar en ventas nuevas. Véase el [diseño](design.md#revisión-de-persistencia-y-acuerdos-técnicos-pendientes). | Validar en 3.2–3.4: Código único por organización, identificación completa si se informa e historial conservado tras desactivar. |
| Resuelto | Xintao · Tech Lead | 3.1 · FR-044–046 | Mantener el contrato OpenAPI de compradores y exigir un comprador activo para nuevas ventas. [Decisión del 12 de diciembre](design.md#registro-de-decisiones-de-31--12-de-diciembre-de-2026). | Validar en 3.2–3.4: Registrar el acuerdo que habilita el trabajo paralelo de 3.2, incluidas las reglas de selección e historial. |
| Pendiente | Xintao · Backend | 3.2 · KAN-23 | Generar los mapeos y la migración EF del dominio 3 según 3.1. Incorporar las claves de idempotencia y las referencias diferidas de `insumos_labor` al catálogo y a movimientos. | Entregar SQL incremental y resultados de actualización desde 2.1 con claves de organización y privilegios. |
| Pendiente | Xintao · DBA | 3.2 · FR-034, FR-045 | Verificar cómo identificar el saldo y lote elegidos en cada insumo antes de confirmar la labor y exigir origen de stock en cada detalle de venta. | Recuperar dos selecciones del mismo artículo tras reiniciar. Rechazar ventas sin saldo identificado. |
| Pendiente | Xintao · Backend | 3.2 · FR-004, FR-034, FR-045 | Mapear la selección de saldo por línea a artículo, ubicación y lote. Aplicar los permisos de 3.3 al integrar PostgreSQL. | Confirmar consumos de dos lotes y denegar la gestión comercial y los ajustes al Farm Manager. |
| Pendiente | Xintao · DBA | 3.2 · KAN-23 | Actualizar las referencias de esquema afectadas por los acuerdos y revisar el SQL generado por Backend. | Registrar la comparación de restricciones, índices, tipos y permisos con los acuerdos de 3.1. |
| Pendiente | Xintao · Backend | 3.4 · FR-021, FR-026–046 de Alpha | Ejecutar los escenarios de transacciones en PostgreSQL y la regresión de 2.2 y 2.3. | Adjuntar resultados de reintentos, concurrencia, reversión, aislamiento y conciliación con y sin ciclo. |

## 4. Indicadores, reportes y exportaciones

- [x] 4.1 Xintao prepara datos con resultados esperados. El líder documenta las fórmulas, unidades, filtros, estados y formatos acordados.
  - KAN-26 · FR-041, FR-051–053 y exportación tabular de INT-001. El PO acordó cortes históricos por evento, costos y ventas separados, costos compartidos sin prorrateo y exportación operativa para Farm Manager. Ver [criterios](specs/agricultural-reporting/spec.md) y [diseño](design.md#consultas-de-la-sección-4).
  - Los [datos sintéticos y aserciones reproducibles](../../../tests/Everfield.Api.Tests/ReportingTests.cs) sirven de referencia para 4.2 y 4.3. En junio, 100 kg = 85 comercializables + 10 rechazados + 5 de merma. El saldo es 85 − 5 = 80 kg, el costo unitario es 850 ÷ 85 = 10 DOP/kg y el ingreso es 5 × 30 = 150 DOP. Al anular en julio, el saldo abre con 80 kg, suma 5 y resta 85 para cerrar en cero. El costo y el ingreso de julio son −850 y −150 DOP, sin cambiar el cierre de junio. Los casos de referencia incluyen acceso limitado por finca, revocación y exportación.
- [ ] 4.2 Xintao integra las consultas y servicios persistentes de indicadores, dashboards, reportes y exportación.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - API del líder implementada en Development con datos en memoria. El [contrato agrícola](../../../docs/openapi/agriculture.v1.json) incluye panel, ciclos, producción, insumos, inventario, costos, ventas e historial con trazabilidad. JSON, CSV, XLSX y PDF comparten filtros, permisos y totales. Margen y rendimiento por superficie quedan fuera de Alpha.
- [ ] 4.3 Xintao verifica cálculos, filtros, permisos y equivalencia de consulta y exportación sobre datos persistentes.
  - [x] Validar cálculos, cierres, filtros, permisos y exportaciones en la demo local con los datos de 4.1.
  - Comprobar 100 kg producidos, 85 comercializables, 10 rechazados y 5 de merma. Con 850 DOP de costos y venta de 5 kg a 30 DOP, esperar 10 DOP/kg, ingreso de 150 DOP y saldo de 80 kg. Anular al mes siguiente y conciliar ambos cierres.
  - Verificación local del 12 de diciembre de 2026. Las [pruebas de reportes](../../../tests/Everfield.Api.Tests/ReportingTests.cs) y [transacciones](../../../tests/Everfield.Api.Tests/TransactionTests.cs) cubren el ejemplo, cortes, permisos, descuentos, monedas, medidas y descargas. Pasaron las 63 pruebas de la suite completa. El [recorrido local](../../../README.md#probar-el-panel-y-las-descargas-de-la-sección-4) pasó 119 comprobaciones sobre 76 solicitudes con cliente HTTPS.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 119 comprobaciones de la colección 4.2 en Postman contra la demo local en memoria. La prueba con PostgreSQL cubrió identidad. Sigue pendiente conciliar los reportes agrícolas con los datos persistentes.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Pendiente | Xintao · DBA | 4.2 · FR-041 | Revisar [v_resumen_economico_ciclo](../../../docs/db/sql/04_vistas_y_privilegios.sql) con costos netos por moneda, ciclo explícito y producción comercializable confirmada. | 850 DOP entre 85 kg da 10 DOP/kg. Devolver nulo con causa si faltan datos o se mezclan unidades sin conversión. |
| Pendiente | Xintao · Backend | 4.2–4.3 · FR-041 | Integrar la vista validada por migración y conciliar los [indicadores y exportaciones](specs/agricultural-reporting/spec.md) usando los datos de 4.1. | Comparar consulta y exportación con los datos de referencia, incluidos costos sin ciclo y acceso restringido. |
| Pendiente | Xintao · DBA | 4.2 · FR-051–053 | Validar en [KAN-23](../../../docs/db/KAN-23_Contrato_Persistencia_Backend.md) eventos, asignaciones y saldos al corte con ámbito por finca. | Demostrar que la anulación posterior conserva el cierre anterior y que un costo común no se duplica. |
| Pendiente | Xintao · Backend | 4.2–4.3 · FR-051–053 | Incorporar por migración las consultas temporales validadas y conciliar el [contrato](../../../docs/openapi/agriculture.v1.json) con datos aislados. | Repetir cierres, revocación y exportaciones contra PostgreSQL sin exponer ventas al encargado. |

## 5. Integración y entrega

- [ ] 5.1 Xintao mantiene OpenAPI y la evidencia de cada flujo, verifica las migraciones en Neon de integración y ejecuta las pruebas HTTP contra Azure.
  - [x] Versionar los contratos OpenAPI y documentar la evidencia reproducible de los flujos locales por perfil.
  - Contratos revisados y [evidencia local](#evidencia-local-de-51) preparada para publicación en el repositorio. Sigue abierta la comprobación de los flujos agrícolas persistentes en Neon y Azure.
- [ ] 5.2 Xintao y Luis verifican los flujos de Alpha desde Vercel Preview cuando esté disponible, incluidos indicadores y exportaciones.
  - Depende de la [verificación de Vercel Preview de la base backend](../establish-backend-foundation/tasks.md#5-integración-y-entrega).
- [ ] 5.3 Registrar evidencia contra los criterios de KAN-26 y el PRD. Cerrar cuando APIs y servicios estén implementados, documentados, probados e integrados con base de datos y frontend.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Pendiente | Xintao · DBA | 5.1 · KAN-23 | Con autorización explícita para Neon de integración, verificar la secuencia de migraciones revisadas y los permisos de ejecución. | Registrar versiones y resultado de la revisión sin credenciales. |
| Pendiente | Xintao · Backend | 5.1–5.2 · KAN-26 | Contrastar la API de Azure con OpenAPI y repetir con Luis los flujos desde Preview cuando esté disponible. | Registrar por separado resultados HTTP y de navegador. Las escrituras en entornos compartidos y los despliegues requieren autorización explícita. |
| Pendiente | Luis Sánchez · PO | 5.3 · FR-012 e INT-001 | Identificar con Xintao el ticket y responsable de la [importación tabular de Alpha](../define-alpha-frontend-design/specs/onboarding-farm-structure-ui/spec.md#requirement-importación-tabular-inicial). El PRD v1.0 la incluye y el alcance de API de [KAN-26](proposal.md) cubre la exportación. | Enlazar la decisión y el contrato de importación cuando exista. Verificar por separado el mapeo, la previsualización y el rechazo por fila. |

### Evidencia local de 5.1

El 12 de diciembre de 2026 se contrastaron los [contratos por perfil](../../../README.md#qué-contrato-usar) con `/openapi/v1.json` en Development. El [YAML](../../../docs/openapi/identity-organizations.v1.yaml) cubre 12 operaciones con PostgreSQL y 11 en memoria. Solo PostgreSQL permite crear organizaciones. Solo la demo admite asignar `farm_manager`. El [JSON agrícola](../../../docs/openapi/agriculture.v1.json) coincide con las 78 operaciones y 70 esquemas agrícolas de la demo. El host documenta además `GET /api/v1/status` en ambos perfiles.

| Flujo y requisito del PRD v1.0 | Operaciones de referencia en OpenAPI | Evidencia reproducible |
| --- | --- | --- |
| Base · FR-001–004 | `login`, `getSession`, `listOrganizations`, `addMembership`, `changeMembershipRole`, `deactivateMembership`, `logout` | [Sesión y membresías](../../../tests/Everfield.Api.Tests/IdentitySessionTests.cs) con cuentas existentes, revocación y aislamiento |
| 2.2 · FR-004, FR-007–010, FR-014–017 | `getSetup`, `createFarm`, `createProductionUnit`, `createCrop`, `createVariety`, `replaceFarmScopes`, `createCycle`, `transitionCycle` | [Configuración, permisos, versiones, policultivo y transiciones](../../../tests/Everfield.Api.Tests/AgricultureTests.cs) |
| 2.3 · FR-020–022, FR-034–035 | `createActivity`, `confirmActivity`, `createIncident`, `attachIncidentEvidence`, `downloadIncidentEvidence` | [Consumo único, saldo insuficiente y adjuntos privados](../../../tests/Everfield.Api.Tests/FieldWorkTests.cs) |
| 3.3 · FR-026–029, FR-032–035 | `confirmHarvest`, `voidHarvest`, `listStockBalances`, `postStockMovement`, `reverseStockMovement` | [Clasificación, lotes, movimientos y reversión](../../../tests/Everfield.Api.Tests/TransactionTests.cs) |
| 3.3 · FR-039–041, FR-044–046 | `createCost`, `assignCost`, `reverseCost`, `getCycleCostSummary`, `createBuyer`, `listSales`, `confirmSale`, `cancelSale` | [Cargos por moneda, ventas, concurrencia y reintentos](../../../tests/Everfield.Api.Tests/TransactionTests.cs) |
| 4.2 · FR-041, FR-051–053, exportación de INT-001 | `getAgriculturalDashboard`, `getAgriculturalReport`, `exportAgriculturalReport` | [Cierres, trazabilidad, autorización y archivos CSV, XLSX y PDF](../../../tests/Everfield.Api.Tests/ReportingTests.cs) |

Compilación sin errores ni advertencias. Pasaron las 63 pruebas de la [suite con PostgreSQL 17 desechable](../../../README.md#validar-la-migración-inicial-de-postgresql), sin omisiones. PostgreSQL cubrió la base inicial y la API agrícola usó memoria. Las ejecuciones de Postman confirmadas por el PO fueron 45/45 (2.2), 64/64 (2.3), 95/95 (3.3) y 119/119 (4.2). Comparten pasos de preparación y regresión. Los resultados se registran por recorrido.

Para completar 5.1, adjuntar la versión desplegada, las migraciones verificadas y los resultados HTTP por flujo en integración. Las comprobaciones de navegador corresponden a 5.2.

# Tasks

## 1. Preparación paralela

- [x] 1.1 Xintao adapta el bootstrap de Testcontainers a los roles NOLOGIN de KAN-24. Verificar el inicio de sesión con ambos roles de prueba y la suite existente.
- [x] 1.2 Xintao preparan datos QA reproducibles para dos organizaciones y prueban la línea base de ocho tablas.
- [x] 1.3 Líder y Xintao contrastan el PRD vigente con las claves, estados y contratos del primer bloque. Registrar diferencias concretas antes de implementar la operación afectada.
  - [Contrato del primer bloque](first-block-contract.md) contrastado con el PRD v1.0 confirmado como referencia de trabajo y el SAD v1.0. El PO confirmó el cierre de la revisión con Xintao. La migración y el contrato HTTP se desarrollan en 2.1 y 2.2.

## 2. Fincas, cultivos y operación

- [ ] 2.1 Xintao completa el esquema y los mapeos de persistencia del primer bloque según el contrato cerrado en 1.3.
  - [x] Migración base `20261211200000_AgriculturalOperations` aplicada en Neon `integration`. Verificada desde cero y desde la línea base en PostgreSQL 17, con 25 tablas en integración, conteos de identidad y membresías conservados y lectura del catálogo con `app_ejecucion`. Véase el [contrato de base de datos](../../../docs/db/KAN-26_Contrato_BD_Operaciones_Alpha.md).
  - [ ] Completar las [intervenciones de persistencia y operación](#persistencia-y-operación), incluidos el alcance por finca, `canReopen`, `expectsHarvest` y los mapeos EF necesarios para 2.2 y 2.3.
- [ ] 2.2 Líder desarrolla las APIs de fincas, unidades productivas, cultivos y ciclos según el contrato acordado en 1.3. Puede avanzar en paralelo con 2.1.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - Los [requisitos de estructura agrícola](specs/agricultural-operations/spec.md) de FR-004, FR-007–010 y FR-014–017 están disponibles en la demostración local en memoria. Las [pruebas HTTP](../../../tests/Everfield.Api.Tests/AgricultureTests.cs) verifican el [contrato OpenAPI](../../../docs/openapi/agriculture.v1.json), la estructura, los permisos, el policultivo, las versiones y las transiciones auditadas.
  - Verificación local del 12 de diciembre de 2026. Compilación correcta y 34 pruebas superadas sin omisiones, incluidas 13 agrícolas. Recorrido HTTPS con sesión y CSRF desde la configuración en borrador hasta un ciclo activo con tres eventos.
  - PostgreSQL 17 validó la base de identidad. Para cerrar 2.2, integrar los [mapeos y permisos de 2.1](#persistencia-y-operación) según el [contrato acordado](first-block-contract.md) y repetir los recorridos en Testcontainers, incluida la reversión transaccional.
- [ ] 2.3 Líder incorpora las operaciones de campo de Alpha sobre las entidades de 2.2.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - FR-020 y FR-021. Registrar y consultar labores con responsable, fechas, estado, insumos, participantes, horas e importes operativos.
  - FR-022. Registrar notas e incidencias, con autor, fecha, GPS opcional y evidencias privadas vinculadas a la labor o incidencia.
  - FR-034 y FR-035. Adelantar de 3.3 el catálogo de insumos de prueba, la disponibilidad y el consumo por confirmación. Verificar reintentos, concurrencia y rechazo por saldo insuficiente.
  - [Escenarios de aceptación](specs/agricultural-operations/spec.md), [OpenAPI](../../../docs/openapi/agriculture.v1.json) y [pruebas de campo](../../../tests/Everfield.Api.Tests/FieldWorkTests.cs). Verificación local del 12 de diciembre de 2026 con 43 pruebas superadas sin omisiones, 9 nuevas. Por HTTPS se verificaron el consumo único al reintentar y la recuperación de una imagen idéntica a la enviada.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 64 comprobaciones de las 49 solicitudes del Runner de Postman en la demo local, incluida la regresión de 2.2. La carga y la descarga de imágenes se verificaron por separado.
  - Integrar [persistencia y evidencias](#persistencia-y-operación) y sustituir los saldos sintéticos por los [movimientos de 3.2 y 3.3](#transacciones-y-costos). El adelanto de consumos en memoria no cierra 3.3.
- [ ] 2.4 Xintao y líder verifican en PostgreSQL los flujos de 2.2 y 2.3, la trazabilidad y el rechazo de referencias ajenas.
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
| Pendiente | Xintao · DBA | 2.1 · FR-004, FR-017 | Definir cómo persistir `farm_manager`, alcance por finca, delegación de `canReopen`, revocación y auditoría. | Una delegación parcial no habilita reapertura. Cambiar de rol o desactivar la membresía invalida las asignaciones anteriores. |
| Pendiente | Xintao · Backend | 2.1 → 2.2 · FR-004, FR-017 | Mapear los permisos acordados y su revocación con la membresía vigente. Resolver todas las fincas vía unidades del ciclo. | Probar dos fincas, acceso parcial, reapertura delegada y revocación con sesión vigente. |
| Pendiente | Xintao · Backend | 2.1 → 2.3 · FR-007, FR-008 | Alinear el estado de configuración de la organización con los pasos visibles en `GET /setup`. Mapear responsable, área y GPS de la finca. | Reanudar el alta tras reiniciar y bloquear labores si se pierde la última unidad activa accesible. |
| Pendiente | Xintao · DBA | 2.1 · FR-009, FR-010, FR-014–016 | Revisar restricciones de padre en la misma finca, variedad del cultivo y asignaciones ciclo–unidad. Identificar qué valida el servicio. | Rechazar referencias incoherentes y permitir dos cultivos superpuestos y ciclos simultáneos. |
| Pendiente | Xintao · Backend | 2.1 → 2.2 · FR-009, FR-010, FR-014–016 | Mapear unidades físicas y lógicas, variedades, `unidades_ciclo` y `cultivos_unidad_ciclo`. Coordinar el bloqueo de jerarquía con el líder. | Probar padres cíclicos, borrador incompleto, policultivo y activación sin área cuando corresponda. |
| Pendiente | Xintao · DBA | 2.1 · FR-016, FR-017 | Definir la persistencia de `expectsHarvest` con valor inicial verdadero y revisar el trigger de transiciones y sus privilegios. | Validar cierre desde activo solo sin cosecha prevista y un único evento por transición válida. |
| Pendiente | Xintao · Backend | 2.1 → 2.2 · FR-017 | Mapear `expectsHarvest`, `version_fila`, actor y motivo. Leer los eventos generados por el trigger. | Conservar el valor tras reinicio. Una versión obsoleta devuelve 409 y no añade eventos. |
| Pendiente | Xintao · DBA | 2.1 · FR-020–022 | Aclarar dónde conservar responsable, autor e historial de la labor. El DDL distingue `usuario_actor_id` y confirmador, sin campo separado para responsable. Revisar el vínculo exclusivo de cada evidencia. | Reconstruir una labor creada, asignada y confirmada por personas distintas. Rechazar archivos con dos propietarios. |
| Pendiente | Xintao · Backend | 2.1 → 2.3 · FR-020–022 | Mapear labores, participantes, insumos, incidencias y metadatos de evidencias. Guardar la unidad independiente o `unidad_ciclo_id` según corresponda. | Recuperar fechas, importes, autoría y notas tras reiniciar. Rechazar relaciones ajenas y conservar el historial. |
| Pendiente | Xintao · Tech Lead | 2.3 · FR-022, SAD §7 | Acordar con el líder la integración del almacenamiento privado y los límites de archivos. Los límites de la demo son provisionales. | Verificar con el líder la descarga íntegra y la denegación tras revocar el acceso, sin URL pública. |
| Pendiente | Xintao · Backend | 2.4 · FR-004, FR-020–022, FR-034–035 | Repetir con el líder las pruebas HTTP en Testcontainers con dos organizaciones. Para consumos persistentes se requieren 3.2 y 3.3. | Aportar resultados de aislamiento, reinicio y reversión ante fallos, separados de la evidencia en memoria. |

## 3. Producción, inventario, costos y ventas

- [ ] 3.1 Líder, Xintao revisan el PRD para acordar estados, unidades, redondeo, correcciones, idempotencia y límites de transacción de cada confirmación.
  - Revisar cosechas, clasificación y mermas (FR-026–029), catálogo y movimientos (FR-032–035), costos por ciclo (FR-039–041), compradores y ventas (FR-044–046). Contrastar las reglas del PRD y el SAD con KAN-23 y el consumo provisional de 2.3.
  - El 12 de diciembre de 2026 el PO precisó el origen de la cosecha, la transición explícita a «Cosechado» y el denominador de FR-041. Ver [revisión contractual](design.md#revisión-contractual-de-la-tarea-31) y [criterios de aceptación](specs/agricultural-transactions/spec.md).
  - El 12 de diciembre de 2026 el PO confirmó los cargos automáticos de mano de obra y su atribución al ciclo (FR-021, FR-039–041). El Systems Architect confirmó los encabezados para las rutas nuevas y la conservación de los contratos de 2.2 y 2.3.
  - Para cerrar 3.1, registrar la resolución de las [intervenciones de revisión técnica](#transacciones-y-costos) de 3.1 y enlazar los acuerdos de arquitectura del Decision Log. La ejecución de 3.2–3.4 se verifica por separado.
- [ ] 3.2 Xintao preparan la migración incremental del dominio 3 con sus dependencias, restricciones y privilegios. Líder puede avanzar en paralelo con el catálogo de compradores una vez acordado su contrato.
  - Aplicar los acuerdos de 3.1 según las [intervenciones de migración](#transacciones-y-costos).
- [ ] 3.3 Líder implementa producción, cosecha e inventario, y después vincula costos y ventas conforme a 3.1.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - El PO autorizó el 12 de diciembre de 2026 avanzar con toda la API en memoria usando los acuerdos de 3.1 como provisionales. Las revisiones de 3.1 siguen abiertas. La persistencia corresponde a 3.2 y la verificación integrada a 3.4.
  - FR-004, FR-026–029 y FR-032–035. Unificar saldos, seleccionar explícitamente cada lote de insumo y acotar las operaciones por rol y finca. FR-039–041 y FR-044–046. Registrar cargos, compradores y ventas con existencias obligatorias. Ver [aceptación](specs/agricultural-transactions/spec.md).
  - Implementación local de 3.3 completada en memoria. [OpenAPI agrícola](../../../docs/openapi/agriculture.v1.json) contrastado con el host. Las [pruebas de transacciones](../../../tests/Everfield.Api.Tests/TransactionTests.cs) cubren cosecha, lotes, saldos, costos por ciclo, compradores, ventas, anulaciones, concurrencia, permisos y reintentos.
  - Verificación del 12 de diciembre de 2026. Compilación correcta y 55 pruebas xUnit superadas, 12 nuevas y ninguna omitida. PostgreSQL desechable cubre la base existente. Las rutas agrícolas se probaron en memoria y quedan deshabilitadas en el perfil PostgreSQL.
  - [Recorrido local](../../../README.md#probar-la-cadena-de-cosecha-y-venta-de-la-tarea-33) ejecutado con cliente HTTPS y scripts de las colecciones. Pasaron 45 comprobaciones de 36 solicitudes en 2.2, 64 de 49 en 2.3 y 95 de 64 en 3.3.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 95 comprobaciones de la colección 3.3 en Postman contra la demo local en memoria. Para cerrar 3.3 queda integrar la API con la persistencia de 2.1 y 3.2.
- [ ] 3.4 Xintao y líder verifican la cadena cosecha → existencias → venta y su conciliación con costos. Probar concurrencia, rollback, reintentos, correcciones trazables y aislamiento.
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
| Pendiente | Xintao · DBA | 3.1 · FR-026–029 | Definir las restricciones de cosecha para ciclo, unidad, finca derivada y cultivo, y exigir causa y disposición ante rechazo o merma. | Descartar combinaciones incompatibles y cuadrar el total reportado con la clasificación de los lotes. |
| Pendiente | Xintao · Tech Lead | 3.1 · FR-017, FR-026–029 | Validar con el líder cómo resolver la asignación y confirmar la cosecha y sus entradas en una transacción. | Una entrada por lote comercializable, ninguna por cantidad cero y cambio a «Cosechado» solo por acción explícita. |
| Pendiente | Xintao · DBA | 3.1 · FR-029, FR-034, FR-045 | Resolver la pérdida de precisión de `factor_conversion_unidad` y cómo conservar la razón de conversión. | Comparar 1 000 lb con el catálogo y documentar la precisión elegida para reproducir el movimiento. |
| Pendiente | Xintao · Tech Lead | 3.1 · FR-029, FR-034, FR-045 | Acordar con el líder el redondeo por lote o línea, los descuentos y la reversión por los valores registrados. | Comparar .NET y PostgreSQL con las cantidades y los precios del diseño, incluidos empates y conversiones a cero. |
| Pendiente | Xintao · DBA | 3.1 · FR-021, FR-039–041 | Validar cómo enlazar `costos_operativos` y `mano_obra_labor` y garantizar un cargo por línea y una reversión por cargo. | Permitir dos cuadrillas con igual importe y rechazar el cargo repetido de una misma línea. |
| Pendiente | Xintao · Tech Lead | 3.1 · FR-021, FR-034, FR-039–041 | Validar con el líder la transacción de labor, consumos y cargos y la asignación al ciclo de la labor. | Un insumo sin precio solo afecta existencias. Un costo sin ciclo permanece en la unidad. Un fallo revierte todo. |
| Pendiente | Xintao · DBA | 3.1 · KAN-23, SAD §7 | Acordar conservación y depuración de `claves_idempotencia` considerando las referencias `ON DELETE RESTRICT`. | Documentar el plazo y cómo preservar referencias y unicidad tras expirar la respuesta. |
| Pendiente | Xintao · Tech Lead | 3.1 · KAN-23, KAN-28 | Resolver con el Systems Architect, frontend y QA la discrepancia 409/412 para `If-Match` y acordar la huella y el orden de validación de reintentos. | Distinguir versión obsoleta, repetición idéntica con la versión original, contenido distinto y acceso revocado. Mantener 2.2 y 2.3. |
| Pendiente | Xintao · DBA | 3.1 · FR-029, FR-032–035, FR-045 | Revisar unicidad por origen, saldos, transferencias y contrapartidas en `movimientos_inventario`. | Dos claves distintas no duplican el efecto. Las transferencias conservan el total y la reversión no deja saldo negativo. |
| Pendiente | Xintao · Tech Lead | 3.1 · FR-029, FR-032–035, FR-045 | Acordar el orden de bloqueos, actualización condicionada del disponible, guardados EF y límites de las anulaciones. | Conciliar dos ventas concurrentes y comprobar que una anulación sin saldo no produce efectos parciales. |
| Pendiente | Xintao · DBA | 3.1 · FR-044–046 | Contrastar el catálogo de compradores con las restricciones de código, identificación y referencias de ventas. | Código único por organización, identificación completa si se informa e historial conservado tras desactivar. |
| Pendiente | Xintao · Tech Lead | 3.1 · FR-044–046 | Validar con el líder el contrato de alta, consulta, edición y desactivación de compradores y el uso en ventas. | Registrar el acuerdo que habilita el trabajo paralelo de 3.2, incluidas las reglas de selección e historial. |
| Pendiente | Xintao · Backend | 3.2 · KAN-23 | Generar los mapeos y la migración EF del dominio 3 según 3.1. Incorporar las claves de idempotencia y las referencias diferidas de `insumos_labor` al catálogo y a movimientos. | Entregar SQL incremental y resultados de actualización desde 2.1 con claves de organización y privilegios. |
| Pendiente | Xintao · DBA | 3.2 · FR-034, FR-045 | Verificar cómo identificar el saldo y lote elegidos en cada insumo antes de confirmar la labor y exigir origen de stock en cada detalle de venta. | Recuperar dos selecciones del mismo artículo tras reiniciar. Rechazar ventas sin saldo identificado. |
| Pendiente | Xintao · Backend | 3.2 · FR-004, FR-034, FR-045 | Mapear la selección de saldo por línea a artículo, ubicación y lote. Aplicar los permisos de 3.3 al integrar PostgreSQL. | Confirmar consumos de dos lotes y denegar la gestión comercial y los ajustes al Farm Manager. |
| Pendiente | Xintao · DBA | 3.2 · KAN-23 | Actualizar las referencias de esquema afectadas por los acuerdos y revisar el SQL generado por Backend. | Registrar la comparación de restricciones, índices, tipos y permisos con los acuerdos de 3.1. |
| Pendiente | Xintao · Backend | 3.4 · FR-021, FR-026–046 de Alpha | Ejecutar con el líder los escenarios de transacciones en PostgreSQL y la regresión de 2.2 y 2.3. | Adjuntar resultados de reintentos, concurrencia, reversión, aislamiento y conciliación con y sin ciclo. |

## 4. Indicadores, reportes y exportaciones

- [ ] 4.1 Xintao preparan en paralelo datos con resultados esperados. Líder acuerda fórmulas, unidades, filtros, estados y formatos con el PRD vigente.
  - KAN-26 · FR-041, FR-051–053 y exportación tabular de INT-001. El PO acordó cortes históricos por evento, costos y ventas separados, costos compartidos sin prorrateo y exportación operativa para Farm Manager. Ver [criterios](specs/agricultural-reporting/spec.md) y [diseño](design.md#consultas-de-la-sección-4).
- [ ] 4.2 Xintao validan e incorporan por migración las vistas aplicables. Líder implementa los servicios y APIs de indicadores, dashboards, reportes y exportación sobre los contratos acordados.
  - [x] El líder entregó la implementación de API en la demo local. La integración y las verificaciones pendientes se indican abajo.
  - API del líder implementada en Development con datos en memoria. El [contrato agrícola](../../../docs/openapi/agriculture.v1.json) incluye panel, ciclos, producción, insumos, inventario, costos, ventas e historial con trazabilidad. JSON, CSV, XLSX y PDF comparten filtros, permisos y totales. Margen y rendimiento por superficie quedan fuera de Alpha.
- [ ] 4.3 Xintao y líder comparan los resultados con el cálculo de referencia y prueban filtros, permisos y equivalencia de consulta y exportación.
  - Comprobar 100 kg producidos, 85 comercializables, 10 rechazados y 5 de merma. Con 850 DOP de costos y venta de 5 kg a 30 DOP, esperar 10 DOP/kg, ingreso de 150 DOP y saldo de 80 kg. Anular al mes siguiente y conciliar ambos cierres.
  - Verificación local del 12 de diciembre de 2026. Las [pruebas de reportes](../../../tests/Everfield.Api.Tests/ReportingTests.cs) y [transacciones](../../../tests/Everfield.Api.Tests/TransactionTests.cs) cubren el ejemplo, cortes, permisos, descuentos, monedas, medidas y descargas. Pasaron las 63 pruebas de la suite completa. El [recorrido local](../../../README.md#probar-el-panel-y-las-descargas-de-la-sección-4) pasó 119 comprobaciones sobre 76 solicitudes con cliente HTTPS.
  - El 12 de diciembre de 2026 el PO confirmó que pasaron las 119 comprobaciones de la colección 4.2 en Postman contra la demo local en memoria. La prueba con PostgreSQL cubrió identidad. Sigue pendiente conciliar los reportes agrícolas con los datos persistentes.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Pendiente | Xintao · DBA | 4.1–4.2 · FR-041 | Revisar [v_resumen_economico_ciclo](../../../docs/db/sql/04_vistas_y_privilegios.sql) con costos netos por moneda, ciclo explícito y producción comercializable confirmada. | 850 DOP entre 85 kg da 10 DOP/kg. Devolver nulo con causa si faltan datos o se mezclan unidades sin conversión. |
| Pendiente | Xintao · Backend | 4.1–4.3 · FR-041 | Preparar datos de referencia e integrar la vista validada por migración. Conciliar con el líder los [indicadores y exportaciones](specs/agricultural-reporting/spec.md). | Comparar consulta y exportación con los datos de referencia, incluidos costos sin ciclo y acceso restringido. |
| Pendiente | Xintao · DBA | 4.1–4.2 · FR-051–053 | Validar en [KAN-23](../../../docs/db/KAN-23_Contrato_Persistencia_Backend.md) eventos, asignaciones y saldos al corte con ámbito por finca. | Demostrar que la anulación posterior conserva el cierre anterior y que un costo común no se duplica. |
| Pendiente | Xintao · Backend | 4.2–4.3 · FR-051–053 | Incorporar por migración las consultas temporales validadas y conciliar el [contrato](../../../docs/openapi/agriculture.v1.json) con datos aislados. | Repetir cierres, revocación y exportaciones contra PostgreSQL sin exponer ventas al encargado. |

## 5. Integración y entrega

- [ ] 5.1 Líder publica OpenAPI y evidencia de cada flujo. Xintao verifican las migraciones revisadas sobre Neon de integración y ejecutan las pruebas HTTP contra Azure.
  - Líder · Contratos revisados y [evidencia local](#evidencia-local-de-51) preparada para publicación en el repositorio. Sigue abierta la comprobación de los flujos agrícolas persistentes en Neon y Azure.
- [ ] 5.2 Tras el despliegue de Luis y la verificación de la conectividad de frontend, Luis, líder y Xintao ejecutan los flujos de Alpha desde Vercel Preview, incluidos indicadores y exportaciones.
  - Depende de la [verificación de Vercel Preview de la base backend](../establish-backend-foundation/tasks.md#5-integración-y-entrega).
- [ ] 5.3 Registrar evidencia contra los criterios de KAN-26 y el PRD. Cerrar cuando APIs y servicios estén implementados, documentados, probados e integrados con base de datos y frontend.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Pendiente | Xintao · DBA | 5.1 · KAN-23 | Con autorización explícita para Neon de integración, verificar la secuencia de migraciones revisadas y los permisos de ejecución. | Registrar versiones y resultado de la revisión sin credenciales. |
| Pendiente | Xintao · Backend | 5.1–5.2 · KAN-26 | Contrastar la API de Azure con OpenAPI y repetir con el líder y Luis los flujos desde Preview cuando esté disponible. | Registrar por separado resultados HTTP y de navegador. Las escrituras en entornos compartidos y los despliegues requieren autorización explícita. |
| Pendiente | Luis Sánchez · PO | 5.3 · FR-012 e INT-001 | Identificar con el líder el ticket y responsable de la [importación tabular de Alpha](../define-alpha-frontend-design/specs/onboarding-farm-structure-ui/spec.md#requirement-importación-tabular-inicial). El PRD v1.0 la incluye y el alcance de API de [KAN-26](proposal.md) cubre la exportación. | Enlazar la decisión y el contrato de importación cuando exista. Verificar por separado el mapeo, la previsualización y el rechazo por fila. |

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

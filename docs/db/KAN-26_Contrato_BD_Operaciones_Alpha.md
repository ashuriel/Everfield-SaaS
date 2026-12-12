# KAN-26 — Contrato de base de datos de operaciones Alpha

## Alcance y despliegue

La migración `20261211200000_AgriculturalOperations` agrega 17 tablas sobre
`20261205214256_InitialIdentity`: dos dependencias de identidad y las 15
tablas del Dominio 2. Los catálogos de medida, las restricciones, los
triggers, los índices y los permisos se instalan en la misma transacción.
El [DDL congelado](../../src/Everfield.Api/Infrastructure/Persistence/Migrations/AgriculturalOperations.sql)
se ejecuta mediante EF Core y conserva el historial de migraciones. El
script de instalación completa de KAN-24 se reserva para ambientes de QA
desechables que se inicializan por esa otra vía.

Para actualizar la rama de integración, ejecutar el
[script incremental idempotente](sql/EF_AgriculturalOperations_Idempotent.sql)
con `migrador_bd` por el endpoint directo. Antes de ejecutarlo, verificar
que la base ya registre `20261205214256_InitialIdentity`. El backend continúa
usando `app_ejecucion` por el endpoint pooled con TLS y `VerifyFull`.
El SQL usa las funciones base `actualizar_fila()` e `impedir_mutacion()`,
instaladas por la migración inicial.

El esquema agrícola de este incremento se administra desde SQL versionado
en migraciones EF Core. Al agregar los mapeos de las APIs, mapear las tablas
existentes explícitamente y excluir su creación de las migraciones generadas
automáticamente, por ejemplo con `ExcludeFromMigrations()`. Los cambios
físicos posteriores de estas tablas se gestionan en la misma secuencia EF
Core mediante SQL de migración.

## Tablas y reglas que debe respetar la API

| Tabla | Responsabilidad y restricciones |
| --- | --- |
| `adjuntos` | Metadatos de un objeto externo por organización. La ubicación lógica, el hash y el estado permiten rastrear el archivo. |
| `lotes_importacion` | Registra el lote, su archivo fuente y su estado. Su FK compuesta exige que el adjunto pertenezca a la misma organización. |
| `estandares_medida` | Catálogo global de nueve estándares. El rol de la API solo lee. Si la unidad no tiene factor, evitar conversiones implícitas. |
| `unidades_medida` | Catálogo por organización. El código es único por organización y se admite una unidad por estándar en cada organización. |
| `fincas` | Nombre, localidad y responsable obligatorios en BD. Área y GPS admiten ausencia. Cuando se informa área o GPS, deben completarse los pares correspondientes. |
| `unidades_productivas` | Finca obligatoria, clase física o lógica y código único por finca. Padre opcional. El servicio valida que pertenezca a la misma finca y evita ciclos en la jerarquía. |
| `cultivos` | Catálogo por organización con código único y referencia obligatoria a una unidad de producción de su organización. |
| `variedades_cultivo` | Variedades por cultivo, con código único dentro de cada cultivo. |
| `ciclos_produccion` | Código único por organización, fechas previstas, estado y actor del cambio. El trigger valida transiciones y escribe el historial. |
| `unidades_ciclo` | Relación entre ciclo y unidad, única para cada par dentro de la organización. |
| `cultivos_unidad_ciclo` | Asignaciones de cultivos y variedades a una unidad del ciclo. La clave evita duplicados incluso con variedad nula. Área, fracción y estimaciones admiten reglas según el tipo de producción. |
| `eventos_estado_ciclo` | Historial generado por trigger, con estados anterior y destino, actor, motivo y versión del ciclo. La API solo lee. |
| `labores_campo` | Actividad con ubicación operativa, estado y fechas planificadas y reales. Las restricciones de ejecución y confirmación dependen del estado. |
| `insumos_labor` | Insumo y cantidad por labor, con unidad de medida. Las FK a artículos de catálogo y movimientos de inventario se agregan en 3.2, junto con sus tablas destino. |
| `mano_obra_labor` | Registra el recurso de trabajo y su relación con una labor. |
| `incidencias_operativas` | Registra incidencias con contexto productivo, fecha y autor. |
| `evidencias_operacion` | Vincula un adjunto a una labor o incidencia de la misma organización. |

## Aislamiento, auditoría y catálogos

- Resolver el tenant y los permisos desde la sesión y filtrar consultas por
  `organizacion_id`. Las FK compuestas bloquean referencias entre
  organizaciones. El servicio valida las referencias al mismo cultivo,
  finca o dimensión de medida cuando la FK solo garantiza pertenencia al
  tenant. Las reglas vigentes de permisos se consultan en el catálogo RBAC.
- Las tablas de operación registran origen y, cuando corresponde, lote de
  importación. Los triggers incrementan `version_fila` y actualizan la
  fecha de modificación. El rol de la API no puede editar la bitácora de
  ciclos ni ejecutar directamente las funciones internas de sus triggers.
- La migración aprovisiona las unidades estándar para las organizaciones
  existentes. Para altas posteriores, el flujo que habilita el catálogo
  invoca `public.aprovisionar_unidades_estandar(uuid)` después de validar el
  ámbito de la organización. La función se puede volver a ejecutar.
- Los índices parciales de KAN-24 se crean al instalar tablas nuevas y
  vacías. Cubren las unidades activas por finca y el historial ejecutado
  por unidad de ciclo.

## Decisiones para confirmar con el líder en 1.3

- **Campos obligatorios de la API.** El DDL exige responsable en finca y
  unidad de producción en cultivo. Confirmar si la API exige el área, que
  admite nulos en BD, y los campos agronómicos de hidroponía, vivero y
  otras unidades.
- **Estado público del ciclo.** El DDL distingue `en_cosecha`, `cosechado` y
  `cerrado`. Confirmar cómo se corresponden con `cosecha` y `completado`
  del PRD, y qué permiso permite `cerrado → activo`.
- **Identidad y motivo del cambio.** El trigger requiere motivo al suspender
  o cancelar y al reabrir un ciclo cerrado. El actor viene de la sesión y
  se pasa mediante `usuario_estado_id` o contexto transaccional
  `app.usuario_id`. El cliente no elige el actor.
- **Policultivo y relaciones.** Confirmar la política de áreas o fracciones,
  el ciclo con unidad lógica y la matriz de campos aplicables. Validar
  variedad del cultivo, jerarquía de finca y dimensión adecuada de la
  unidad antes de persistir.

Ver el [contraste PRD y DDL](../../openspec/changes/implement-functional-alpha/first-block-contract.md).

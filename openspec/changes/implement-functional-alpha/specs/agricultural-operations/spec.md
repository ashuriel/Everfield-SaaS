# Operaciones agrícolas

## Purpose

Gestionar la estructura de producción y registrar las labores y los insumos de una organización.
La [tarea 2.2](../../tasks.md) cubre la estructura, los permisos y los ciclos del
[primer bloque de KAN-26](../../first-block-contract.md). Las labores y los insumos
corresponden a la tarea 2.3.

## ADDED Requirements

### Requirement: Configuración inicial

La API SHALL conservar los pasos guardados y calcular la disponibilidad para registrar labores según la estructura activa accesible al usuario (FR-007).

#### Scenario: Reanudar el alta
- **WHEN** un administrador guarda una finca y una unidad activa y vuelve a iniciar sesión sin haber registrado cultivos
- **THEN** recupera los datos guardados y la configuración en borrador identifica el cultivo como único paso pendiente

#### Scenario: Completar o perder un requisito
- **WHEN** la organización activa tiene un cultivo activo en su catálogo y una finca activa accesible con al menos una unidad activa
- **THEN** la configuración se indica como completada y vuelve a borrador si se desactiva la última unidad disponible

### Requirement: Estructura agrícola

La API SHALL permitir al administrador gestionar fincas y a los usuarios autorizados gestionar sus unidades físicas y lógicas con identificadores estables (FR-008, FR-009).

#### Scenario: Alta de finca sin ubicación exacta
- **WHEN** el administrador indica nombre, localidad y un responsable con membresía activa, sin superficie ni GPS
- **THEN** la API crea la finca y conserva su identificador al añadir después la superficie o las coordenadas

#### Scenario: Datos de finca inválidos
- **WHEN** falta un campo obligatorio, el responsable carece de membresía activa, la superficie carece de una unidad de área válida o las coordenadas están incompletas o fuera de rango
- **THEN** la API rechaza la operación sin guardar cambios parciales

#### Scenario: Jerarquía de unidades
- **WHEN** se propone un padre de otra finca, la propia unidad o uno de sus descendientes
- **THEN** la API rechaza el enlace y conserva la jerarquía anterior

### Requirement: Catálogo de cultivos

La API SHALL mantener por organización los cultivos, sus unidades de medida de producción y sus variedades (FR-010).

#### Scenario: Cultivos con distintas medidas
- **WHEN** el administrador registra un cultivo en kilogramos y otro por unidad y añade una variedad al primero
- **THEN** cada cultivo conserva su medida y solo el primero permite consultar o asignar esa variedad

### Requirement: Planificación y policultivo

La API SHALL vincular cada ciclo con una o más unidades productivas y cada cultivo con su unidad dentro del ciclo (FR-014, FR-015).

#### Scenario: Planificación de un ciclo
- **WHEN** un usuario autorizado guarda una campaña con dos parcelas o con una unidad lógica sin parcela física
- **THEN** puede consultar el ciclo, su estado y las asignaciones de cada unidad, y la API determina las fincas a partir de esas unidades

#### Scenario: Cultivos y ciclos simultáneos
- **WHEN** una unidad tiene dos cultivos intercalados con una fracción de 0,75 cada uno y participa en otro ciclo activo
- **THEN** la API admite la superposición y conserva las asignaciones independientes

#### Scenario: Asignación inconsistente
- **WHEN** una asignación repite cultivo y variedad en la misma unidad del ciclo, usa una variedad de otro cultivo o informa una fracción incompatible con el área asignada y la superficie conocida
- **THEN** la API rechaza el plan completo y conserva la versión anterior si existe

### Requirement: Datos agronómicos y activación

La API SHALL admitir datos agronómicos incompletos en borrador y validar cada asignación al activar el ciclo según las reglas del primer bloque (FR-016).

#### Scenario: Completar un borrador
- **WHEN** falta un cultivo por unidad, el método o la fecha de establecimiento de una asignación, o falta la fecha estimada de cosecha en un ciclo que prevé cosechar
- **THEN** la activación falla sin cambiar el estado ni el historial y el usuario puede completar el plan

#### Scenario: Producción sin superficie de terreno
- **WHEN** se activa un ciclo de hidroponía, vivero o invernadero con los datos aplicables completos
- **THEN** la API admite la activación sin superficie asignada ni densidad por metro cuadrado

### Requirement: Transiciones y trazabilidad

La API SHALL validar cada transición explícita y registrar en el mismo cambio el actor autenticado, la fecha, la versión, el estado anterior, el destino y el motivo cuando corresponda (FR-017).

#### Scenario: Cierre según la expectativa de cosecha
- **WHEN** el usuario consulta los destinos permitidos desde activo
- **THEN** un ciclo con cosecha prevista requiere pasar por `cosechado` antes de `cerrado`, mientras que uno sin cosecha admite el cierre directo y excluye los estados de cosecha

#### Scenario: Cambio inválido
- **WHEN** se intenta una transición fuera del flujo permitido, se intenta editar el plan después de la activación o se omite el motivo exigido para suspender, cancelar o reabrir
- **THEN** el estado, la versión y los eventos permanecen intactos

#### Scenario: Reapertura delegada
- **WHEN** el administrador o un Farm Manager con permiso explícito de reapertura en todas las fincas aporta un motivo válido para reabrir un ciclo cerrado
- **THEN** la API lo devuelve a `activo` y registra un único evento de reapertura

#### Scenario: Delegación incompleta
- **WHEN** un Farm Manager puede consultar el ciclo cerrado pero carece del permiso de reapertura en alguna de sus fincas
- **THEN** la API omite la reapertura de los destinos permitidos y devuelve HTTP 403 si se solicita directamente

### Requirement: Concurrencia en modificaciones

La API SHALL exigir la versión vigente al editar recursos, sustituir asignaciones de fincas o cambiar el estado de un ciclo.

#### Scenario: Escrituras simultáneas o reintento con versión anterior
- **WHEN** dos solicitudes válidas intentan modificar el mismo registro con la misma versión
- **THEN** solo una se aplica y la otra recibe HTTP 409 sin sobrescribir el resultado ni duplicar eventos

### Requirement: Aislamiento operativo

La API SHALL verificar en cada solicitud la organización activa, la membresía vigente, la acción y el acceso a todas las fincas afectadas (FR-004).

#### Scenario: Referencia ajena
- **WHEN** una solicitud intenta consultar o modificar un recurso de otra organización o de una finca fuera del alcance del actor
- **THEN** la API devuelve HTTP 404 sin revelar datos ni modificar el recurso

#### Scenario: Ciclo con acceso parcial
- **WHEN** un Farm Manager solo tiene acceso a una de las dos fincas de un ciclo
- **THEN** la API excluye el ciclo de los listados y deniega el detalle, el historial, la edición y las transiciones, incluso al filtrar por la finca autorizada

#### Scenario: Asignación de fincas
- **WHEN** el administrador asigna una finca a un Farm Manager con membresía activa
- **THEN** el Farm Manager puede gestionar las unidades y ciclos de esa finca, pero recibe HTTP 403 si intenta modificar la finca o concederse permisos

#### Scenario: Revocación de permisos
- **WHEN** el administrador retira una finca, cambia el rol o desactiva la membresía de un Farm Manager
- **THEN** las solicitudes posteriores de la misma sesión respetan el cambio y reactivar la membresía o restituir el rol no recupera las asignaciones revocadas

### Requirement: Actividades e insumos

La API SHALL registrar labores por unidad, con ciclo opcional, tipo canónico,
responsable, fechas, estado y líneas de insumos y mano de obra (FR-020, FR-021).

#### Scenario: Configuración incompleta
- **WHEN** un usuario autorizado intenta registrar una labor sin haber completado la configuración mínima de FR-007
- **THEN** la API rechaza el alta sin guardar la labor ni sus líneas

#### Scenario: Registro de una labor
- **WHEN** un usuario autorizado registra una actividad y sus insumos sobre un ciclo y una unidad válidos
- **THEN** la API permite recuperar las cantidades, unidades, fechas y referencias registradas

#### Scenario: Labor independiente
- **WHEN** se registra mantenimiento en una unidad activa sin especificar ciclo
- **THEN** la labor queda vinculada solo a esa unidad y se puede localizar por fecha, tipo y estado

#### Scenario: Planificación y ejecución
- **WHEN** se planifica una labor en un ciclo planificado o programado
- **THEN** el usuario puede guardar la fecha prevista y registrar la ejecución con fecha real una vez el ciclo esté activo o en cosecha

#### Scenario: Cancelación antes de confirmar
- **WHEN** el encargado cancela una labor pendiente de confirmación
- **THEN** queda un registro del cambio, la labor ya no admite edición ni confirmación y las existencias quedan intactas

#### Scenario: Unidad ajena al ciclo
- **WHEN** la unidad seleccionada no pertenece al ciclo indicado o se intenta retirar del plan una unidad con labores
- **THEN** la API rechaza la modificación y conserva los vínculos anteriores

#### Scenario: Pérdida del alcance
- **WHEN** un encargado pierde acceso a una de las fincas del ciclo después de registrar una labor
- **THEN** la labor deja de aparecer en sus listados y la sesión anterior tampoco permite consultarla, editarla ni confirmarla

#### Scenario: Datos de ejecución inválidos
- **WHEN** el responsable no es miembro activo, las fechas están invertidas, un insumo tiene cantidad no positiva o unidad incompatible, o una línea de mano de obra es inválida
- **THEN** la operación falla sin modificar la labor, su versión ni sus líneas

#### Scenario: Trabajo individual y por cuadrilla
- **WHEN** se añade a una labor un miembro identificado y una cuadrilla por nombre con número de trabajadores, horas-persona e importes en moneda indicada
- **THEN** el detalle conserva ambas contribuciones sin recalcular el importe declarado ni duplicarlo en costos

### Requirement: Incidencias y evidencias privadas

La API SHALL conservar notas de labor, incidencias de una unidad o pareja
ciclo–unidad y evidencias de cada registro con autor, fecha y GPS opcional
(FR-022). Cada archivo pertenece a una sola labor o incidencia.

#### Scenario: Incidencia sin GPS
- **WHEN** el usuario autorizado registra una incidencia con tipo, fecha y descripción y adjunta dos fotografías válidas
- **THEN** puede consultar la incidencia sin coordenadas y recuperar ambas evidencias con su autor y fecha

#### Scenario: Evento adverso incompleto
- **WHEN** se declara un evento adverso sin fenómeno o una incidencia cuyo fin precede a su inicio
- **THEN** se rechaza el registro sin guardar datos

#### Scenario: Evidencia inválida
- **WHEN** el archivo está vacío, excede el tamaño permitido o su contenido no corresponde al tipo admitido
- **THEN** se rechaza la carga y no se registra una evidencia

#### Scenario: Archivo fuera de alcance
- **WHEN** una solicitud procede de otra organización, indica otro registro o usa un permiso revocado
- **THEN** la API impide obtener metadatos y bytes de la evidencia sin revelar su existencia

### Requirement: Confirmación de labores

La API SHALL conservar el actor y la fecha de confirmación y descontar cada
línea de insumo una sola vez, sin generar saldos negativos (FR-034, FR-035).

#### Scenario: Confirmación y reintento
- **WHEN** se confirma una labor completada y se repite la misma solicitud autorizada
- **THEN** se recupera el mismo resultado con una sola salida por línea y sin duplicar consumos ni auditoría

#### Scenario: Confirmaciones concurrentes
- **WHEN** dos labores intentan consumir al mismo tiempo un saldo que solo alcanza para una
- **THEN** solo una se confirma y el saldo final coincide con el consumo de esa labor

#### Scenario: Disponibilidad insuficiente
- **WHEN** la suma de líneas para algún insumo supera su cantidad disponible
- **THEN** la API comunica el disponible y conserva la labor completada y todos los saldos anteriores

#### Scenario: Protección del historial
- **WHEN** se intenta reemplazar una labor confirmada o reutilizar una clave de confirmación con otra labor o versión
- **THEN** la API rechaza la solicitud sin alterar el registro ni los consumos

### Requirement: Consulta agregada y alta de labor
La API SHALL listar unidades autorizadas por organización con filtros de finca y actividad y aceptar una clave opcional al crear una labor.

#### Scenario: Alta repetida
- **WHEN** se repite la misma solicitud con Idempotency-Key y permiso vigente
- **THEN** se devuelve la misma labor sin duplicar insumos ni participantes

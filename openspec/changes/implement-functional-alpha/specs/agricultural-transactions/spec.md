## Purpose

Mantener coherentes la producción, la cosecha, las existencias, los costos y las ventas.

## ADDED Requirements

### Requirement: Acceso a transacciones por finca
La API SHALL limitar al Farm Manager a gestionar cosechas, costos y consumos
por labor y consultar saldos de sus fincas. Solo el administrador SHALL gestionar
catálogo, ubicaciones, movimientos manuales, compradores y ventas (FR-004).

#### Scenario: Encargado con alcance parcial
- **WHEN** un encargado tiene acceso a una finca pero carece de acceso a otra del mismo ciclo
- **THEN** no accede a la producción ni a los costos del ciclo, y tampoco puede ajustar inventario ni consultar ventas

### Requirement: Producción y existencias
La API SHALL registrar cosechas parciales y finales con ciclo, unidad productiva
vinculada, fecha, responsable, cantidad y unidad de medida. SHALL deducir la finca
de la unidad y validar el cultivo en policultivo (FR-026). La clasificación por
categoría, calidad, tamaño o condición SHALL conservar el balance por lote y
la causa y disposición de rechazos y mermas (FR-027, FR-028, FR-029).

#### Scenario: Origen de la cosecha
- **WHEN** falta el ciclo o la unidad, la unidad no pertenece al ciclo o el cultivo es ambiguo o ajeno a la asignación
- **THEN** se rechaza el registro sin alterar producción ni inventario

#### Scenario: Cosechas sucesivas
- **WHEN** en un ciclo se confirman dos cosechas parciales de 40 y 60 kg y una final de 20 kg
- **THEN** se acumulan 120 kg producidos y el estado del ciclo se conserva hasta que un usuario autorizado solicite la transición a «Cosechado»

#### Scenario: Confirmación de cosecha
- **WHEN** de 100 kg producidos en un lote se clasifican 85 kg comercializables, 10 kg rechazados y 5 kg de merma con causa y disposición
- **THEN** al confirmar se registra una única entrada de 85 kg vinculada al lote y la cosecha

#### Scenario: Clasificación incompleta
- **WHEN** los lotes no suman el total reportado, un lote no cuadra o faltan causa o disposición de una merma o rechazo
- **THEN** se identifica la discrepancia y se impide confirmar sin modificar existencias

#### Scenario: Cosecha sin producto comercializable
- **WHEN** se confirma un lote íntegramente clasificado como rechazo o merma con su justificación
- **THEN** se conserva la producción declarada sin crear un movimiento de entrada por cero

### Requirement: Catálogo y movimientos de inventario
La API SHALL gestionar artículos por organización con categoría, unidad, estado
y ubicación (FR-032). Cada recepción, consumo, ajuste, merma, transferencia o
salida SHALL conservar cantidad, unidad, actor, fecha, motivo y referencia
de origen, sin permitir saldos negativos (FR-033, FR-034, FR-035).

#### Scenario: Artículo de doble propósito
- **WHEN** un producto cosechado se usa también como insumo de una labor
- **THEN** se mantiene una sola identidad de catálogo y la confirmación de la labor descuenta el consumo una sola vez por línea

#### Scenario: Transferencia entre ubicaciones
- **WHEN** un usuario autorizado transfiere 5 kg disponibles de una ubicación a otra
- **THEN** quedan vinculadas una salida y una entrada de 5 kg y se conserva el total del artículo

#### Scenario: Selección manual de dos lotes
- **WHEN** se consumen dos lotes del mismo artículo en dos líneas de una labor
- **THEN** se descuenta exactamente la cantidad indicada de cada saldo elegido sin repartir automáticamente el consumo

### Requirement: Costos derivados de la confirmación de labores
Al confirmar una labor, la API SHALL registrar junto con los consumos un
único cargo por línea de mano de obra con `totalCost` positivo, por el total
declarado en su moneda y con el ciclo de la labor si existe (FR-021, FR-034,
FR-039). Un insumo sin precio SHALL afectar únicamente a las existencias.

#### Scenario: Dos líneas con igual importe y reintento
- **WHEN** se confirma una labor de un ciclo con dos cuadrillas de 500 DOP cada una y se reintenta la confirmación
- **THEN** el ciclo acumula exactamente 1 000 DOP en dos cargos, cada uno vinculado a su línea original

#### Scenario: Jornal sin total e insumo sin precio
- **WHEN** se confirma una labor con solo horas y jornal de referencia y se consumen 2 kg de un insumo sin precio
- **THEN** se conservan los datos de trabajo y se descuentan 2 kg sin generar cargos

#### Scenario: Confirmación con saldo insuficiente
- **WHEN** una labor con mano de obra por 500 DOP requiere más insumos de los disponibles
- **THEN** la labor queda sin confirmar y se conservan intactos los saldos y los costos

### Requirement: Costos operativos por ciclo
La API SHALL vincular cada costo operativo a una labor, ciclo o unidad con
categoría, importe, moneda, fecha, responsable y fuente (FR-039, FR-040).
SHALL calcular el «Costo por unidad comercializable» por ciclo y moneda con
los costos operativos netos atribuidos al ciclo y sus cosechas confirmadas (FR-041).

#### Scenario: Costo de unidad sin ciclo
- **WHEN** se registra un costo de la unidad o se confirma una labor sin ciclo en una unidad con un único ciclo activo
- **THEN** el costo permanece en la unidad y se excluye del indicador hasta que tenga un ciclo explícito

#### Scenario: Cantidad comercializable como denominador
- **WHEN** un ciclo tiene costos netos de 850 DOP y de los 100 kg producidos hay 85 kg comercializables
- **THEN** el indicador es 10 DOP/kg y permite identificar los costos y cosechas usados

#### Scenario: Datos insuficientes
- **WHEN** faltan costos confirmados, la cantidad comercializable es nula o cero o las unidades de cosecha no son homogéneas
- **THEN** el indicador devuelve un valor nulo y explica la causa

### Requirement: Compradores y venta simple
La API SHALL mantener un directorio de compradores con identificación operativa,
contacto y condiciones comerciales (FR-044). Cada venta simple SHALL registrar
comprador, fecha, producto, cantidad, precio y saldo de inventario por línea,
con historial consultable (FR-045, FR-046).

#### Scenario: Venta sin saldo identificado
- **WHEN** una venta solo identifica un ciclo sin seleccionar las existencias de cada línea
- **THEN** se rechaza la venta y se mantienen intactos los saldos

#### Scenario: Confirmación de venta
- **WHEN** se confirma una venta de 5 kg a 30 DOP/kg sin descuentos con 85 kg disponibles
- **THEN** se registran 150 DOP y una salida vinculada a la línea que deja 80 kg disponibles

#### Scenario: Historial comercial
- **WHEN** un comprador tiene varias ventas y se filtra por comprador, producto y período
- **THEN** se pueden reconstruir fechas, cantidades y precios de las ventas coincidentes de la organización

### Requirement: Integridad de las operaciones
Las operaciones vinculadas SHALL mantener la consistencia de saldos y registros históricos al fallar, reintentarse o corregirse.
Las rutas nuevas de 3.3 SHALL usar `Idempotency-Key` en comandos de efecto
único y `ETag` e `If-Match` para controlar la versión de recursos existentes.

#### Scenario: Edición concurrente en una ruta nueva
- **WHEN** una persona envía en `If-Match` el `ETag` de una venta en borrador que otra persona ya modificó
- **THEN** la API rechaza la edición y conserva la versión más reciente

#### Scenario: Compatibilidad con la edición de ciclos de 2.2
- **WHEN** un cliente de 2.2 envía una versión obsoleta en el cuerpo al editar un ciclo
- **THEN** la API conserva la respuesta 409 y mantiene el ciclo sin cambios

#### Scenario: Compatibilidad con la confirmación de labores de 2.3
- **WHEN** un cliente de 2.3 confirma una labor con `version` e `idempotencyKey` en el cuerpo
- **THEN** la API mantiene el contrato de confirmación sin exigir los encabezados nuevos de 3.3

#### Scenario: Reintento de una confirmación
- **WHEN** un usuario autorizado repite una confirmación exitosa en la misma organización con la misma clave, recurso, versión original y contenido
- **THEN** obtiene el resultado anterior sin duplicar movimientos, costos ni ventas

#### Scenario: Reutilización de clave con contenido distinto
- **WHEN** se cambia la solicitud conservando organización, operación y clave
- **THEN** se informa un conflicto y se conserva íntegro el resultado original

#### Scenario: Acceso ajeno o revocado
- **WHEN** alguien intenta confirmar o recuperar un resultado de otra organización o pierde acceso a una finca afectada antes de reintentar
- **THEN** se deniega el acceso sin revelar el resultado ni modificar registros

#### Scenario: Salidas concurrentes
- **WHEN** dos ventas simultáneas requieren cada una 7 kg de los mismos 10 kg disponibles
- **THEN** solo una se confirma, quedan 3 kg y la otra informa del déficit sin aplicar salidas parciales

### Requirement: Correcciones trazables
Los cambios que afecten registros históricos SHALL conservar su origen y seguir las reglas de corrección del PRD.

#### Scenario: Reversión de una operación confirmada
- **WHEN** se autoriza y completa la reversión de un movimiento o cargo
- **THEN** se conserva el original y queda una única compensación vinculada con actor, fecha y motivo

#### Scenario: Anulación sin saldo suficiente
- **WHEN** se intenta anular una entrada de cosecha de 85 kg y solo quedan 80 kg disponibles
- **THEN** se explica el faltante y se conservan la cosecha confirmada y sus movimientos

#### Scenario: Integridad del lote tras la anulación
- **WHEN** tras anular la cosecha se intenta ingresar producto por ajuste al saldo de uno de sus lotes
- **THEN** se rechaza la operación sin reactivar el saldo ni reutilizar el código de lote de la organización

#### Scenario: Fallo parcial
- **WHEN** falla un cambio vinculado antes de completar la confirmación
- **THEN** se revierten los efectos de la operación y permanecen coherentes los registros anteriores

### Requirement: Integración persistente con KAN-29
La API SHALL generar códigos de lote omitidos y referencias internas de venta únicas y estables, conservar el saldo por línea y el costo por trabajador y recuperar los resultados después de reiniciar.

#### Scenario: Reintento y compensación
- **WHEN** se repite una confirmación o falla una línea
- **THEN** se recupera el recibo original autorizado o se revierte toda la operación fallida

#### Scenario: Encargado consulta movimientos
- **WHEN** solicita el historial operativo de sus fincas
- **THEN** puede ver actor, saldo del lote y total del artículo en su ámbito sin ventas, compradores, reversiones comerciales ni acceso a altas del catálogo

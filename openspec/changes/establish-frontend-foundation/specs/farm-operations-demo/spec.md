# Spec Delta

## Purpose

Permitir demostrar el recorrido del Functional Alpha (fincas, unidades productivas, cultivos, ciclos, labor, cosecha, inventario y venta) sobre un contrato borrador alineado con el DDL agrícola, que el backend pueda revisar e implementar sin que el frontend tenga que rehacer pantallas.

## ADDED Requirements

### Requirement: Contrato borrador de operaciones agrícolas

La aplicación web SHALL incluir `apps/web/contracts/farm-operations.draft.yaml`, marcado como borrador e insumo para la tarea 2.2 de `implement-functional-alpha`, con todas sus rutas bajo `/api/v1/organizations/{organizationId}`, errores en Problem Details y las cabeceras `X-CSRF-Token` e `Idempotency-Key` en las escrituras.

#### Scenario: Validación del contrato
- **WHEN** se valida el documento con una herramienta de OpenAPI 3
- **THEN** no hay errores y cada operación declara sus respuestas 401, 403 y 404

#### Scenario: Valor desconocido en el contrato
- **WHEN** un indicador no puede calcularse
- **THEN** el contrato lo representa como `null` acompañado de un motivo, nunca como 0

### Requirement: Valores de dominio iguales al DDL

Los estados, tipos, clases y códigos de unidad del contrato y de la simulación SHALL usar exactamente los valores de las restricciones del DDL (`02_dominio2_fincas_ciclos_operaciones.sql`, `03_dominio3_cosecha_inventario_ventas.sql` y `05_catalogos_semilla.sql`), y la interfaz SHALL mostrarlos con etiquetas en español.

#### Scenario: Estados del ciclo
- **WHEN** el contrato describe el estado de un ciclo
- **THEN** admite solo `borrador`, `planificado`, `programado`, `activo`, `en_cosecha`, `cosechado`, `suspendido`, `cerrado`, `archivado` y `cancelado`

#### Scenario: Etiqueta visible
- **WHEN** la interfaz muestra un ciclo en estado `en_cosecha` o `cerrado`
- **THEN** la etiqueta dice "Cosecha" o "Completado", respectivamente, con su ícono, según el contrato del primer bloque

#### Scenario: Unidad de medida
- **WHEN** la simulación devuelve una cantidad en `quintal_do`
- **THEN** la interfaz la muestra con la abreviatura "qq"

### Requirement: Datos simulados por organización

La simulación SHALL sembrar para cada organización de prueba una finca con una unidad productiva física y una lógica, dos cultivos con distintas unidades de producción, un ciclo `activo` de plátano asociado a una unidad, insumos con existencias y un comprador, y MUST NOT devolver datos de una organización al consultar otra.

#### Scenario: Aislamiento entre organizaciones
- **WHEN** se registra una cosecha en `org-1` y luego se consulta el inventario de `org-2`
- **THEN** el inventario de `org-2` no incluye esa cosecha

#### Scenario: Recurso de otra organización
- **WHEN** se pide en `org-2` el ciclo sembrado de `org-1`
- **THEN** la simulación responde 404

#### Scenario: Recarga de la página
- **WHEN** la persona recarga el navegador
- **THEN** la simulación vuelve a los datos sembrados

### Requirement: Panel de inicio

La pantalla de inicio SHALL mostrar el ciclo activo, la producción, las existencias, los costos registrados, los ingresos, el costo por unidad y el margen parcial de la organización, con la fórmula de cada indicador calculado.

#### Scenario: Ciclo sin cosecha
- **WHEN** el ciclo tiene costos pero ninguna cosecha
- **THEN** el costo por unidad muestra "Datos insuficientes" con "Falta registrar una cosecha"

#### Scenario: Margen parcial
- **WHEN** hay costos y ventas pero falta vender parte de lo cosechado
- **THEN** el margen se rotula como "parcial" e indica qué falta

### Requirement: Fincas y unidades productivas de solo lectura

La sección Finca SHALL listar las fincas con localidad y área con su unidad, y el detalle de una finca SHALL listar sus unidades productivas con nombre, código, clase ("Física" o "Lógica"), tipo y número de ciclos activos.

#### Scenario: Finca sin área informada
- **WHEN** una finca no tiene área
- **THEN** la interfaz muestra "Sin área registrada" y no muestra 0

#### Scenario: Unidad lógica
- **WHEN** se muestra una unidad de clase `logica` y tipo `vivero`
- **THEN** la fila dice "Lógica · Vivero"

### Requirement: Ciclos de solo lectura

La sección Finca SHALL listar los ciclos con nombre, cultivos, unidades, estado y fecha de inicio prevista, y el detalle del ciclo SHALL mostrar sus unidades con los cultivos asignados (área o fracción), sus labores, cosechas, costos e ingresos.

#### Scenario: Detalle del ciclo
- **WHEN** la persona abre el ciclo de plátano
- **THEN** ve su estado con texto e ícono, la unidad con el cultivo asignado y los totales de cosecha, costos e ingresos con su unidad

#### Scenario: Policultivo en una unidad
- **WHEN** una unidad del ciclo tiene dos cultivos asignados
- **THEN** el detalle muestra ambos en la misma unidad, sin presentarlos como conflicto

### Requirement: Catálogo de cultivos

Los formularios y detalles que muestran cultivos SHALL tomarlos del catálogo de la organización con nombre, variedad cuando exista y unidad de producción.

#### Scenario: Cultivo con su unidad
- **WHEN** se muestra el cultivo aguacate con unidad de producción `unidad`
- **THEN** sus cantidades cosechadas se rotulan en "unidades", mientras las de plátano (`quintal_do`) se rotulan en "qq"

### Requirement: Registro de labor

El formulario de labor SHALL permitir elegir tipo (valores de `tipo_labor`), ciclo y unidad del ciclo, fecha y responsable, añadir insumos con cantidad y unidad, y venir con el ciclo activo más reciente y la fecha de hoy preseleccionados.

#### Scenario: Labor rápida
- **WHEN** la persona abre Registrar → Labor y solo elige el tipo
- **THEN** puede guardar, y la confirmación ofrece "Registrar otra"

#### Scenario: Insumo insuficiente
- **WHEN** la cantidad de un insumo supera las existencias y la API responde con el disponible
- **THEN** el campo muestra el disponible y la labor no se registra

### Requirement: Registro de cosecha con merma

El formulario de cosecha SHALL pedir ciclo, fecha, tipo (`parcial` o `final`), cantidad producida y su reparto en comercializable, rechazada y merma, exigir motivo cuando haya rechazo o merma, y no permitir confirmar si el reparto no suma lo producido.

#### Scenario: La suma no cuadra
- **WHEN** comercializable, rechazada y merma no suman lo producido
- **THEN** la diferencia aparece con ícono y texto y "Confirmar cosecha" no envía nada

#### Scenario: Cosecha confirmada
- **WHEN** la persona confirma una cosecha válida
- **THEN** ve "Entró al inventario" con la cantidad comercializable y un enlace al movimiento `entrada_cosecha`

### Requirement: Inventario y movimientos

La sección Inventario SHALL listar las existencias de productos e insumos con cantidad y unidad, y el detalle de cada artículo SHALL mostrar sus movimientos con fecha, tipo en español, cantidad, autor y referencia de origen.

#### Scenario: Entrada por cosecha
- **WHEN** se abre el detalle del producto cosechado tras confirmar una cosecha
- **THEN** el primer movimiento es "Entrada por cosecha" con enlace a su origen

#### Scenario: Inventario vacío
- **WHEN** la organización no tiene existencias
- **THEN** la pantalla explica que aparecen al registrar una cosecha

### Requirement: Registro de venta

El formulario de venta SHALL pedir producto del inventario, cantidad, precio por unidad, fecha y comprador, mostrar el disponible y el total antes de confirmar, y no permitir confirmar una cantidad mayor al disponible.

#### Scenario: Venta confirmada
- **WHEN** la persona confirma una venta con existencias suficientes
- **THEN** ve el ingreso registrado, el inventario baja una sola vez con un movimiento `despacho_venta` y la venta aparece en la lista de ventas

#### Scenario: Cantidad mayor al disponible
- **WHEN** la cantidad supera lo disponible
- **THEN** el campo muestra el disponible y "Confirmar venta" no envía nada

#### Scenario: Comprobante interno
- **WHEN** se muestra la venta registrada
- **THEN** lleva la leyenda "Comprobante interno, no es factura fiscal"

### Requirement: Lista de ventas

La sección Ventas SHALL listar las ventas con fecha, producto, cantidad, comprador e importe, de la más reciente a la más antigua.

#### Scenario: Sin ventas
- **WHEN** no hay ventas
- **THEN** la pantalla muestra el estado vacío con "Registrar venta"

### Requirement: Escenarios de error simulados

En desarrollo y pruebas, la simulación SHALL permitir forzar respuestas 403, 404, 412, 500, sin conexión, lista vacía y respuesta lenta para comprobar cada estado de página.

#### Scenario: Forzar conflicto
- **WHEN** se activa el escenario de conflicto y se confirma una venta
- **THEN** la simulación responde 412 y la pantalla muestra el estado de conflicto

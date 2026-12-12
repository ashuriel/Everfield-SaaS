# Spec Delta

## Purpose

Permitir demostrar el recorrido del Functional Alpha (configuración inicial, fincas, unidades productivas, cultivos, ciclos, labor, cosecha, inventario y venta) sobre la API agrícola publicada por Backend (`docs/openapi/agriculture.v1.json`), con pantallas aisladas de la forma de sus DTO.

## ADDED Requirements

### Requirement: Consumo de la API agrícola publicada

La aplicación web SHALL consumir las operaciones agrícolas de `docs/openapi/agriculture.v1.json` (rutas `/api/v1/organizations/{organizationId}/...`) con tipos generados de ese archivo, y MUST NOT mantener un contrato agrícola propio. Las escrituras SHALL enviar `X-CSRF-Token`, e `Idempotency-Key` e `If-Match` donde el contrato los declara.

#### Scenario: Tipos al día
- **WHEN** se ejecuta `npm run api:check`
- **THEN** los tipos de `src/api/generated/agriculture.ts` coinciden con los generados de `agriculture.v1.json`

#### Scenario: Valor desconocido
- **WHEN** la API devuelve un indicador con `value` nulo y un código en `missing`
- **THEN** la interfaz muestra "Datos insuficientes" con el motivo en español, nunca 0

#### Scenario: Registro en dos pasos
- **WHEN** la persona confirma una cosecha o una venta
- **THEN** la aplicación crea el borrador con una `Idempotency-Key` y lo confirma con otra clave y `If-Match` de la versión del borrador, y un reintento reutiliza ambas claves sin duplicar el registro

### Requirement: Valores de dominio iguales al DDL

Los estados, tipos, clases y códigos de unidad que usa la interfaz SHALL ser los literales que publica la API (los del DDL y del contrato del primer bloque), y la interfaz SHALL mostrarlos con etiquetas en español. Un valor que la interfaz no conoce MUST mostrarse con una etiqueta legible sin romper la pantalla.

#### Scenario: Estados del ciclo
- **WHEN** la interfaz etiqueta el estado de un ciclo
- **THEN** reconoce `borrador`, `planificado`, `programado`, `activo`, `en_cosecha`, `cosechado`, `suspendido`, `cerrado`, `archivado` y `cancelado`

#### Scenario: Etiqueta visible
- **WHEN** la interfaz muestra un ciclo en estado `en_cosecha` o `cerrado`
- **THEN** la etiqueta dice "Cosecha" o "Completado", respectivamente, con su ícono, según el contrato del primer bloque

#### Scenario: Unidad de medida
- **WHEN** la API devuelve una cantidad cuyo `unitId` corresponde a la unidad `quintal_do` de la organización
- **THEN** la interfaz la muestra con la abreviatura "qq"

### Requirement: Configuración inicial

La aplicación SHALL ofrecer una pantalla de configuración inicial que use `GET setup` para mostrar qué falta y permita crear lo mínimo del recorrido: finca, unidad productiva, cultivo con su producto de inventario, ciclo activo y comprador. Inicio y los formularios que no pueden usarse por falta de configuración SHALL enlazar a ella.

#### Scenario: Organización vacía
- **WHEN** quien administra entra en una organización sin finca, unidad ni cultivo
- **THEN** Inicio ofrece "Completar la configuración" y la pantalla marca esos pasos como "Pendiente"

#### Scenario: Recorrido mínimo
- **WHEN** quien administra crea finca, unidad productiva, cultivo, ciclo y comprador desde la pantalla
- **THEN** cada paso pasa a "Listo", el ciclo queda `activo` y la pantalla indica que ya se pueden registrar labores, cosechas y ventas

#### Scenario: Paso de administración
- **WHEN** una persona con rol `farm_manager` abre la configuración y falta la finca o el cultivo
- **THEN** el paso indica que lo crea quien administra la organización

### Requirement: Datos simulados para pruebas

La simulación de pruebas SHALL reproducir el contrato de `agriculture.v1.json` y sembrar en `org-1` una finca con una unidad física y una lógica, dos cultivos con distintas unidades de producción, un ciclo `activo` de plátano con una cosecha confirmada, insumos, un costo y compradores; SHALL poder empezar con organizaciones vacías como la API real, y MUST NOT devolver datos de una organización al consultar otra.

#### Scenario: Aislamiento entre organizaciones
- **WHEN** se registra una cosecha en `org-1` y luego se consulta el inventario de `org-2`
- **THEN** el inventario de `org-2` no incluye esa cosecha

#### Scenario: Rol sin acceso agrícola
- **WHEN** una persona con rol `member` pide las fincas de la organización
- **THEN** la simulación responde 403, como la API real

#### Scenario: Organización vacía
- **WHEN** se activa la opción de datos vacíos
- **THEN** `GET setup` informa `farm`, `productionUnit` y `crop` como pasos pendientes

### Requirement: Panel de inicio

La pantalla de inicio SHALL mostrar el ciclo activo, la producción, las existencias, los costos registrados, los ingresos, el costo por unidad y el margen parcial de la organización, con la fórmula de cada indicador calculado.

#### Scenario: Ciclo sin cosecha
- **WHEN** el ciclo tiene costos pero ninguna cosecha
- **THEN** el costo por unidad muestra "Datos insuficientes" con "Falta registrar una cosecha"

#### Scenario: Margen parcial
- **WHEN** hay costos y ventas pero falta vender parte de lo cosechado
- **THEN** el margen se rotula como "parcial" e indica qué falta

### Requirement: Fincas y unidades productivas

La sección Finca SHALL listar las fincas con localidad y área con su unidad, y el detalle de una finca SHALL listar sus unidades productivas con nombre, código, clase ("Física" o "Lógica"), tipo y número de ciclos activos.

#### Scenario: Finca sin área informada
- **WHEN** una finca no tiene área
- **THEN** la interfaz muestra "Sin área registrada" y no muestra 0

#### Scenario: Unidad lógica
- **WHEN** se muestra una unidad de clase `logica` y tipo `vivero`
- **THEN** la fila dice "Lógica · Vivero"

### Requirement: Ciclos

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

El formulario de labor SHALL permitir elegir tipo (valores de `tipo_labor`), ciclo y unidad del ciclo, fecha y responsable (por defecto, la persona de la sesión), añadir insumos de la finca de la unidad (`activity-inputs`) con cantidad y unidad, y venir con el ciclo activo más reciente y la fecha de hoy preseleccionados. La labor SHALL registrarse completada y confirmarse, de modo que consuma los insumos.

#### Scenario: Labor rápida
- **WHEN** la persona abre Registrar → Labor y solo elige el tipo
- **THEN** puede guardar, y la confirmación ofrece "Registrar otra"

#### Scenario: Insumo insuficiente
- **WHEN** la cantidad de un insumo supera las existencias y la API responde con el disponible
- **THEN** el campo muestra el disponible y la labor no se registra

### Requirement: Registro de cosecha con merma

El formulario de cosecha SHALL pedir ciclo, fecha, tipo (`parcial` o `final`), cantidad producida y su reparto en comercializable, rechazada y merma, exigir motivo y destino (`disposition`) cuando haya rechazo o merma, y no permitir confirmar si el reparto no suma lo producido. La parte comercializable SHALL entrar como producto del cultivo en una ubicación de la finca, con un código de lote que genera la aplicación.

#### Scenario: La suma no cuadra
- **WHEN** comercializable, rechazada y merma no suman lo producido
- **THEN** la diferencia aparece con ícono y texto y "Confirmar cosecha" no envía nada

#### Scenario: Falta el producto del cultivo
- **WHEN** el cultivo de la unidad no tiene producto de inventario
- **THEN** el formulario avisa y enlaza a la configuración inicial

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

El formulario de venta SHALL pedir producto del inventario, cantidad, precio por unidad, fecha y comprador, mostrar el disponible y el total antes de confirmar, y no permitir confirmar una cantidad mayor al disponible. La cantidad SHALL repartirse entre los saldos del producto.

#### Scenario: Venta confirmada
- **WHEN** la persona confirma una venta con existencias suficientes
- **THEN** ve el ingreso registrado, el inventario baja una sola vez con un movimiento `despacho_venta` y la venta aparece en la lista de ventas

#### Scenario: Cantidad mayor al disponible
- **WHEN** la cantidad supera lo disponible
- **THEN** el campo muestra el disponible y "Confirmar venta" no envía nada

#### Scenario: Sin compradores
- **WHEN** la organización no tiene compradores activos
- **THEN** el formulario explica que hace falta uno y enlaza a la configuración inicial

#### Scenario: Comprobante interno
- **WHEN** se muestra la venta registrada
- **THEN** lleva la leyenda "Comprobante interno, no es factura fiscal"

### Requirement: Lista de ventas

La sección Ventas SHALL listar las ventas con fecha, producto, cantidad, comprador e importe, de la más reciente a la más antigua.

#### Scenario: Sin ventas
- **WHEN** no hay ventas
- **THEN** la pantalla muestra el estado vacío con "Registrar venta"

### Requirement: Escenarios de error simulados

En desarrollo y pruebas, la simulación SHALL permitir forzar respuestas 403, 404, 412, 500, sin conexión, lista vacía y respuesta lenta para comprobar cada estado de página, también delante de la API real.

#### Scenario: Forzar conflicto
- **WHEN** se activa el escenario de conflicto y se confirma una venta
- **THEN** la simulación responde 412 y la pantalla muestra el estado de conflicto

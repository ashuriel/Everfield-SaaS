# Cosecha e inventario

## Purpose

Registrar cada cosecha con su clasificación y merma, y ver cómo entra al inventario sin duplicados (FR-026, FR-027, FR-028, FR-029, FR-032, FR-033, FR-035).

## ADDED Requirements

### Requirement: Registro de cosecha

La interfaz SHALL pedir el ciclo y una unidad productiva vinculada, mostrar la finca deducida y solicitar el cultivo en policultivo. Para cada cosecha parcial o final SHALL registrar cantidad, unidad de medida, fecha y responsable.

#### Scenario: Unidad con policultivo
- **WHEN** la unidad seleccionada tiene varios cultivos en ese ciclo
- **THEN** la interfaz ofrece solo los cultivos asignados a esa unidad en el ciclo y exige elegir uno

#### Scenario: Cosecha parcial
- **WHEN** la persona registra una cosecha parcial
- **THEN** el ciclo sigue activo o en cosecha y la producción acumulada se actualiza sin cerrarlo

#### Scenario: Cosecha final
- **WHEN** la persona confirma la cosecha final
- **THEN** se actualiza la producción y el paso a «Cosechado» permanece como acción separada para quien tenga permiso y una transición válida

### Requirement: Clasificación y merma

La interfaz SHALL pedir la separación entre comercializable, rechazada y merma, SHALL exigir causa y disposición para la merma y la parte rechazada, y SHALL verificar que la suma coincida con lo producido.

#### Scenario: La suma no coincide
- **WHEN** comercializable, rechazada y merma no suman lo producido
- **THEN** la interfaz muestra la diferencia en rojo con texto y no permite confirmar hasta corregirla

#### Scenario: Merma o rechazo sin justificar
- **WHEN** hay merma o rechazo y falta la causa o la disposición
- **THEN** la interfaz señala el campo pendiente e impide confirmar hasta completarlo

### Requirement: Entrada a inventario trazable

La interfaz SHALL mostrar las entradas generadas por los lotes con cantidad comercializable positiva y su vínculo a la cosecha de origen, y MUST NOT crear una segunda entrada al editar la cosecha.

#### Scenario: Confirmación de cosecha
- **WHEN** la persona confirma una cosecha con un lote comercializable
- **THEN** la interfaz muestra "Entró al inventario" con la cantidad comercializable y un enlace al movimiento

#### Scenario: Cosecha sin entrada de inventario
- **WHEN** se confirma una cosecha sin cantidad comercializable
- **THEN** la interfaz confirma el registro y explica que no entró producto al inventario

#### Scenario: Edición de una cosecha confirmada
- **WHEN** la persona corrige la cantidad de una cosecha confirmada
- **THEN** la interfaz presenta el ajuste con motivo y no una entrada nueva

### Requirement: Existencias y movimientos

La interfaz SHALL mostrar las existencias de insumos y de productos cosechados con cantidad y unidad, y el historial de movimientos con cantidad, actor, fecha, motivo y referencia.

#### Scenario: Movimiento que dejaría saldo negativo
- **WHEN** el servidor rechaza un movimiento por saldo negativo
- **THEN** la interfaz explica el disponible actual y las opciones permitidas

#### Scenario: Sin existencias
- **WHEN** el inventario está vacío
- **THEN** la interfaz explica que las existencias aparecen al registrar una cosecha o recibir insumos

#### Scenario: Insumos de varios lotes
- **WHEN** se usa un artículo de doble propósito en una labor
- **THEN** la persona ve lote y saldo en cada opción y selecciona una línea por lote

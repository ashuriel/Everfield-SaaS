# Cosecha e inventario

## Purpose

Registrar cada cosecha con su clasificación y merma, y ver cómo entra al inventario sin duplicados (FR-026, FR-027, FR-028, FR-029, FR-032, FR-033, FR-035).

## ADDED Requirements

### Requirement: Registro de cosecha

La interfaz SHALL permitir registrar una cosecha parcial o final por ciclo o unidad, con cantidad, unidad, fecha y responsable.

#### Scenario: Cosecha parcial
- **WHEN** la persona registra una cosecha parcial
- **THEN** el ciclo sigue activo o en cosecha y la producción acumulada se actualiza sin cerrarlo

### Requirement: Clasificación y merma

La interfaz SHALL pedir la separación entre comercializable, rechazada y merma, SHALL exigir un motivo para la merma y la parte rechazada, y SHALL verificar que la suma coincida con lo producido.

#### Scenario: La suma no coincide
- **WHEN** comercializable, rechazada y merma no suman lo producido
- **THEN** la interfaz muestra la diferencia en rojo con texto y no permite confirmar hasta corregirla

#### Scenario: Merma sin motivo
- **WHEN** hay merma pero no motivo
- **THEN** el campo motivo queda marcado como obligatorio

### Requirement: Entrada a inventario trazable

La interfaz SHALL mostrar, al confirmar una cosecha, la entrada de inventario generada con enlace a la cosecha de origen, y MUST NOT crear una segunda entrada al editar la cosecha.

#### Scenario: Confirmación de cosecha
- **WHEN** la persona confirma una cosecha
- **THEN** la interfaz muestra "Entró al inventario" con la cantidad comercializable y un enlace al movimiento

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

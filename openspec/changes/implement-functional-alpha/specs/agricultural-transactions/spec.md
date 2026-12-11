## Purpose

Mantener coherentes la producción, la cosecha, las existencias, los costos y las ventas.

## ADDED Requirements

### Requirement: Producción y existencias
La API SHALL registrar producción, cosechas y movimientos de inventario según el PRD.

#### Scenario: Confirmación de cosecha
- **WHEN** un usuario confirma una cosecha que genera entradas de inventario
- **THEN** se registran los efectos de la confirmación de forma atómica y trazable

### Requirement: Costos, compradores y ventas
La API SHALL gestionar compradores, costos operativos y ventas con las referencias exigidas por el PRD.

#### Scenario: Confirmación de venta
- **WHEN** un usuario confirma una venta con salida de inventario
- **THEN** la venta y la salida se aplican de forma consistente según las reglas de existencia y estado

### Requirement: Integridad de las operaciones
Las operaciones vinculadas SHALL mantener la consistencia de saldos y registros históricos al fallar, reintentarse o corregirse.

#### Scenario: Reintento de una confirmación
- **WHEN** se reintenta la misma operación identificada como idempotente
- **THEN** no se duplican movimientos, costos ni ventas y se conserva la trazabilidad

### Requirement: Correcciones trazables
Los cambios que afecten registros históricos SHALL conservar su origen y seguir las reglas de corrección del PRD.

#### Scenario: Fallo parcial
- **WHEN** falla un cambio vinculado antes de completar la confirmación
- **THEN** se revierten los efectos de la operación y permanecen coherentes los registros anteriores

# Costos operativos y ventas

## Purpose

Mostrar cuánto cuesta producir y cuánto se vendió, de forma descriptiva y sin parecer contabilidad ni facturación (FR-039, FR-040, FR-041, FR-044, FR-045, FR-046).

## ADDED Requirements

### Requirement: Registro de costos operativos

La interfaz SHALL permitir registrar un costo con categoría (insumo, mano de obra, maquinaria, combustible, transporte, servicios, mantenimiento u otro), importe, fecha y vínculo a una actividad, ciclo o unidad.

#### Scenario: Costo ligado a un ciclo
- **WHEN** la persona registra un costo
- **THEN** debe elegir al menos un ciclo, actividad o unidad y la interfaz lo muestra en el detalle de ese ciclo

### Requirement: Etiquetado no contable

La interfaz SHALL etiquetar los importes como "costos operativos registrados" y MUST NOT presentar estados contables, ni facturas fiscales, ni recomendaciones crediticias.

#### Scenario: Comprobante de venta
- **WHEN** se muestra o exporta el comprobante de una venta
- **THEN** lleva la leyenda "Comprobante interno, no es factura fiscal"

### Requirement: Costo por ciclo explicable

La interfaz SHALL mostrar el costo acumulado por moneda y el indicador «Costo por unidad comercializable» con su fórmula. SHALL explicar qué dato falta cuando el indicador no pueda calcularse.

#### Scenario: Cálculo con rechazo y merma
- **WHEN** un ciclo acumula 850 DOP de costo operativo neto y 85 kg comercializables de 100 kg producidos en cosechas confirmadas
- **THEN** la interfaz muestra «Costo por unidad comercializable» con el cálculo 850 DOP ÷ 85 kg = 10 DOP/kg

#### Scenario: Ciclo con costos y sin cosecha
- **WHEN** no hay cosechas confirmadas
- **THEN** el indicador muestra "Datos insuficientes" y explica que falta una cosecha confirmada

#### Scenario: Cosecha sin denominador válido
- **WHEN** la cantidad comercializable es cero o se mezclan unidades sin conversión consolidada
- **THEN** se muestra "Datos insuficientes" con la causa correspondiente y se mantiene visible el costo acumulado

### Requirement: Directorio de compradores

La interfaz SHALL permitir registrar un comprador con nombre, contacto y condiciones básicas y ver su historial de ventas.

#### Scenario: Comprador nuevo durante una venta
- **WHEN** el comprador no existe al registrar una venta
- **THEN** la persona puede crearlo sin salir del formulario de venta

### Requirement: Venta simple

La interfaz SHALL permitir registrar una venta con producto, cantidad, precio, fecha, comprador y origen en inventario, y SHALL mostrar el stock disponible antes de confirmar.

#### Scenario: Venta confirmada
- **WHEN** la persona confirma una venta con stock suficiente
- **THEN** la interfaz muestra el ingreso, el descuento de inventario único y el vínculo a la producción de origen

#### Scenario: Cantidad mayor al stock
- **WHEN** la cantidad supera lo disponible
- **THEN** la interfaz muestra el disponible y no permite confirmar

#### Scenario: Doble toque en confirmar
- **WHEN** la persona toca dos veces "Confirmar venta"
- **THEN** se registra una sola venta

### Requirement: Historial de ventas y precios

La interfaz SHALL listar ventas con filtros por fecha, producto y comprador y mostrar el precio por unidad en el tiempo.

#### Scenario: Sin ventas
- **WHEN** no hay ventas en el filtro
- **THEN** la interfaz muestra un estado vacío con la acción "Registrar venta"

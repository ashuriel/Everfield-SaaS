## Purpose

Permitir analizar y exportar resultados agrícolas verificables a partir de los registros de cada organización.

## ADDED Requirements

### Requirement: Indicadores y dashboards
Los indicadores SHALL calcularse desde registros autorizados con las fórmulas, unidades y filtros aprobados para Alpha.

#### Scenario: Reconciliación de un indicador
- **WHEN** se consulta un indicador para un ciclo con datos conocidos
- **THEN** el resultado coincide con el cálculo de referencia y respeta los filtros

### Requirement: Reportes y exportaciones
La API SHALL generar reportes y exportaciones según el formato y los campos aprobados, con las mismas restricciones de acceso que las consultas.

#### Scenario: Exportación filtrada
- **WHEN** un usuario autorizado exporta un reporte filtrado para su organización
- **THEN** la salida contiene los registros permitidos y coincide con la consulta equivalente

### Requirement: Panel agrícola y costo comercializable (FR-051 y FR-041)
El panel SHALL mostrar ciclos activos y labores pendientes al cierre, labores confirmadas, producción y desglose, existencias por artículo, costos y ventas separados. Cada cifra identifica período, fórmula, unidad, fuentes y datos faltantes.

#### Scenario: Costo por unidad comercializable
- **WHEN** se confirman 100 kg con 85 comercializables, 10 rechazados, 5 de merma y 850 DOP en cargos del ciclo
- **THEN** el indicador da 10 DOP/kg, y vender 5 kg a 30 DOP registra 150 DOP y deja 80 kg

#### Scenario: Datos incompletos
- **WHEN** faltan cargos o producción comercializable o se mezclan unidades sin conversión
- **THEN** el costo unitario es nulo con causa y se separan monedas y medidas

#### Scenario: Costo común
- **WHEN** un cargo solo indica un ciclo de varias fincas
- **THEN** cuenta una vez en la organización y el ciclo completo y queda fuera de subtotales por finca o unidad con aviso de asignación pendiente

### Requirement: Consultas al cierre e historial (FR-052 y FR-053)
La API SHALL consultar ciclos por unidad, producción por lote, insumos consumidos, inventario, costos, ventas e historial de la organización. El historial conserva autor, fuente, fecha y correcciones incluso para ciclos cerrados.

#### Scenario: Anulación posterior
- **WHEN** se confirma en junio y se anula o revierte en julio
- **THEN** junio conserva el efecto y julio refleja su inverso, con saldo inicial más entradas menos salidas igual al cierre

#### Scenario: Encargado con alcance parcial
- **WHEN** un Farm Manager consulta o exporta
- **THEN** solo accede a operaciones e inventario agregado de fincas asignadas, sin ventas, compradores, ingresos ni eventos comerciales y sin ciclos parcialmente autorizados

#### Scenario: Revocación
- **WHEN** se retira el alcance o la membresía
- **THEN** la siguiente consulta y descarga respetan la revocación

### Requirement: Exportación por formato (FR-052 y parte de exportación de INT-001)
Cada formato SHALL usar la misma consulta autorizada, versión, fecha de generación, filtros, unidades, registros y totales del reporte.

#### Scenario: Archivos de intercambio
- **WHEN** se descarga CSV, XLSX o PDF
- **THEN** los textos se conservan como datos sin ejecutar fórmulas y el PDF pagina el detalle y los totales

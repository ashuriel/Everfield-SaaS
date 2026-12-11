# Panel, reportes y trazabilidad

## Purpose

Responder de un vistazo qué se produjo, qué hay disponible, cuánto se gastó y qué se vendió, con cifras que coinciden con los registros confirmados (FR-051, FR-052, FR-053, OUT-01, OUT-04).

## ADDED Requirements

### Requirement: Panel de estado

La interfaz SHALL presentar un panel con ciclos activos, labores pendientes, producción, existencias, costos e ingresos de la organización activa y de la finca filtrada.

#### Scenario: Cifras consistentes
- **WHEN** se muestra una cifra del panel
- **THEN** coincide con la suma de los registros confirmados bajo el mismo filtro

#### Scenario: Organización recién creada
- **WHEN** no hay datos
- **THEN** el panel muestra los pasos para empezar en lugar de gráficos vacíos con ceros

### Requirement: Indicadores explicables

La interfaz SHALL mostrar con cada indicador su período, unidad, fórmula y completitud de datos, y MUST NOT mostrar cero para un dato faltante.

#### Scenario: Margen parcial
- **WHEN** faltan costos o ingresos
- **THEN** el margen se marca como parcial, indica qué falta y no se presenta como definitivo

### Requirement: Reportes exportables

La interfaz SHALL permitir generar reportes por ciclo, producción, insumos, inventario y ventas en PDF, CSV o XLSX mostrando período, unidad, totales y fecha de generación.

#### Scenario: Exportación con error
- **WHEN** la generación del reporte falla
- **THEN** la interfaz muestra un error con la opción de reintentar y conserva los filtros elegidos

### Requirement: Historial rastreable

La interfaz SHALL permitir navegar desde una cifra hasta el registro de origen, mostrando autor, fecha y fuente.

#### Scenario: Del indicador al registro
- **WHEN** la persona toca el total de cosecha de un ciclo
- **THEN** ve la lista de cosechas con autor y fecha

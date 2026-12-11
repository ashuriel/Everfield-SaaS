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

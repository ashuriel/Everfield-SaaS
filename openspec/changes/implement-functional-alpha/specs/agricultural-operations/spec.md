## Purpose

Gestionar la estructura de producción y registrar las labores y los insumos de una organización.

## ADDED Requirements

### Requirement: Estructura agrícola
La API SHALL permitir gestionar fincas, unidades productivas, cultivos y ciclos conforme al PRD.

#### Scenario: Planificación de un ciclo
- **WHEN** un usuario autorizado registra la estructura y asocia un ciclo con unidades y cultivos válidos de su organización
- **THEN** la API conserva las relaciones y permite consultar el ciclo y su estado

### Requirement: Actividades e insumos
La API SHALL registrar actividades e insumos con sus referencias productivas y conservar la trazabilidad histórica.

#### Scenario: Registro de una labor
- **WHEN** un usuario autorizado registra una actividad y sus insumos sobre un ciclo y una unidad válidos
- **THEN** la API permite recuperar las cantidades, unidades, fechas y referencias registradas

### Requirement: Aislamiento operativo
La API SHALL acotar la autorización y los recursos agrícolas a la organización de la solicitud.

#### Scenario: Referencia ajena
- **WHEN** una operación referencia un recurso de otra organización
- **THEN** la API responde con el error de ámbito y no devuelve ni modifica datos ajenos

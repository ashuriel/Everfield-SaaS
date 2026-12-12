# Proposal

## Why

KAN-26 lleva Everfield desde la base de identidad y organizaciones hasta un Functional Alpha que permite operar y verificar los procesos agrícolas del PRD.

## What Changes

- Incorporar fincas, unidades productivas, cultivos, ciclos, labores, insumos, mano de obra, incidencias y evidencias.
- Integrar producción, cosechas, inventario, costos, compradores y ventas con trazabilidad e integridad.
- Exponer indicadores, dashboards, reportes y exportaciones con alcance por organización.
- Validar el esquema incremental, los flujos HTTP y su integración con el frontend.

## Capabilities

### New Capabilities

- `agricultural-operations`: Estructura agrícola, ciclos, labores con insumos y mano de obra, incidencias y evidencias privadas.
- `agricultural-transactions`: Producción, cosechas, inventario, costos y ventas, incluido el catálogo de compradores.
- `agricultural-reporting`: Indicadores, dashboards, reportes y exportaciones.

### Modified Capabilities

## Impact

El líder implementa la lógica de negocio y las APIs. Xintao asume la administración de la base de datos, incluidas la configuración, las migraciones y su ejecución en integración, los datos QA y la validación del esquema. Luis implementa y despliega la integración de frontend. La verificación de Vercel Preview de la base backend se mantiene en la tarea 5.3 de `establish-backend-foundation`.

El cambio agrega servicios y contratos al monolito .NET existente, migraciones EF Core sobre la base de ocho tablas y pruebas en PostgreSQL. Los cálculos, formatos y reglas de negocio se contrastarán con el PRD antes de cerrar sus criterios de aceptación.

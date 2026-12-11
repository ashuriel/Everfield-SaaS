# Proposal

## Why

El Functional Alpha de Everfield necesita una interfaz que permita al productor ejecutar los recorridos UJ-01 (operación agrícola base), UJ-03 (costo y rendimiento por ciclo) y la venta simple de UJ-02. KAN-28 exige flujos, wireframes, prototipo interactivo y un Design System documentado y aprobado, y KAN-29 implementará la interfaz sobre esos diseños. Sin requisitos de interfaz escritos y verificables, el diseño y el código se acordarían de palabra y el backend (hoy limitado a identidad y organizaciones) no tendría una lista clara de lo que el frontend necesita de él.

## What Changes

- Definir los requisitos de interfaz del Alpha como capacidades verificables, derivados de los FR del PRD marcados como ALPHA y de las reglas de integridad del SAD y del modelo de datos.
- Fijar las decisiones de experiencia: navegación móvil-primero, contexto de organización siempre visible, estados obligatorios (carga, error, vacío, éxito, sin permiso, conflicto), reglas de legibilidad en campo y vocabulario agrícola dominicano.
- Producir en Figma el Design System (tokens y componentes), el mapa de pantallas, los flujos, los wireframes y el prototipo navegable del recorrido principal.
- Publicar la lista de necesidades del frontend hacia el backend (campos y operaciones que los contratos actuales no cubren).
- Dejar el diseño listo para que un segundo cambio (`establish-frontend-foundation`) implemente la aplicación web.

Fuera de alcance de este cambio: código de la aplicación, sincronización sin conexión (Beta), pedidos y despacho (Beta), asociaciones, consentimiento y acceso financiero (RC y GA), modo oscuro y el logotipo definitivo.

## Capabilities

### New Capabilities

- `session-organization-ui` — Inicio y cierre de sesión, selección de organización y estados de acceso.
- `app-shell-navigation` — Estructura de navegación, acciones rápidas, estados transversales y reglas de accesibilidad.
- `onboarding-farm-structure-ui` — Alta guiada con borrador, fincas, unidades productivas y catálogo de cultivos.
- `cycles-ui` — Ciclos productivos, policultivo, estados y detalle del ciclo.
- `field-operations-ui` — Labores, insumos, mano de obra, incidencias y evidencias.
- `harvest-inventory-ui` — Cosecha con clasificación y merma, existencias y movimientos de inventario.
- `costs-sales-ui` — Costos operativos, compradores y venta simple.
- `dashboard-reports-import-ui` — Panel de estado, indicadores explicables, reportes exportables e importación tabular.

### Modified Capabilities

## Impact

Entregables en Figma (archivo "Everfield - Diseño MVP") y documentación en `openspec/`. No modifica código del backend. Genera la lista de solicitudes al backend descrita en `design.md`. La aceptación funcional corresponde al Product Owner.

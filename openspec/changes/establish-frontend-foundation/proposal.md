# Proposal

## Why

KAN-29 debe convertir el diseño aprobado en `define-alpha-frontend-design` en una aplicación web que se pueda demostrar el 14 de diciembre de 2026. El backend ya publica sesión, organizaciones y membresías (`docs/openapi/identity-organizations.v1.yaml`). El dominio agrícola tiene DDL de referencia (`docs/db/sql/02_dominio2_fincas_ciclos_operaciones.sql` y `03_dominio3_cosecha_inventario_ventas.sql`), y `implement-functional-alpha` abrió el contrato de su primer bloque (`first-block-contract.md`). El 12 de diciembre Backend publicó la API agrícola en `docs/openapi/agriculture.v1.json` (perfil `integration`, en memoria), con organizaciones que empiezan vacías. Sin una base común (tokens, componentes, cliente de API, estados de error), cada pantalla resolvería por su cuenta la sesión, el CSRF, los errores y el formato de las cifras. Y sin una simulación que hable el mismo idioma que el DDL, cambiar después a la API real obligaría a rehacer pantallas.

## What Changes

- Crear la aplicación web en `apps/web` (React, TypeScript, Vite, React Router, TanStack Query, React Hook Form, Vitest y Playwright, según el SAD).
- Llevar a CSS custom properties los tokens del modo **"Vaina (B)"** del Figma (paleta vaina + flamboyán, Montserrat + Inter, cuerpo de 17 px, controles de 56 px) y construir los componentes base: Button, Field, StatusTag, Figure, Notice, PageState, TopBar, BottomNav, Sheet y Dialog.
- Integrar la API real de sesión, organizaciones y **membresías** (`csrf`, `login`, `session`, `logout`, `organizations`, `organizations/{id}` y `organizations/{id}/memberships/...`) desde el mismo origen, con cookies del navegador, `X-CSRF-Token`, proxy de Vite de `/api/v1` a `https://localhost:7230` y tipos generados con `openapi-typescript`.
- Implementar la pantalla de **miembros** de la organización (listar, añadir un usuario existente, cambiar el rol y desactivar) sobre esa API real. Mostrar el ID de usuario y añadir por ID es una limitación aceptada del Alpha.
- Consumir la API agrícola publicada (`agriculture.v1.json`) con tipos generados. El contrato borrador que la interfaz usó hasta esa publicación (`apps/web/contracts/farm-operations.draft.yaml`) se retira; las diferencias quedan en `design.md` (D13).
- Aislar las pantallas de la forma de los DTO con una capa de adaptadores por dominio, de modo que el paso a la API real solo toque los tipos generados y los adaptadores.
- Implementar el recorrido de demostración: configuración inicial con `GET setup` (finca, unidad productiva, cultivo con su producto, ciclo activo y comprador), fincas, unidades productivas, cultivos y ciclos, formularios de labor, cosecha (con merma, entra al inventario) y venta, inventario con movimientos y panel de inicio.
- Aplicar los cambios del contrato de identidad: renovar el token CSRF después del login y aceptar el rol `farm_manager` («Encargado de finca»).
- Dejar MSW solo para pruebas (toda la API simulada con el contrato real) y para escenarios forzados en desarrollo (403, 412, sin conexión…).
- Implementar los estados transversales: carga, vacío, error con Problem Details y `traceId`, 403, 404, 412 y sin conexión.
- Pruebas: Vitest para componentes, adaptadores y reglas de formato; Playwright para login → organización → inicio → cosecha → venta y para la gestión de miembros, en móvil y escritorio.
- Corregir un punto del diseño del Alpha: el inicio de sesión pide **Usuario** (el contrato usa `username`), no correo.

Fuera de alcance: alta guiada completa, edición de fincas, unidades, cultivos y ciclos, cambios de estado del ciclo distintos de activarlo al crearlo, costos, reportes, importación, crear organización, invitaciones por correo, despliegue en Vercel (sigue pendiente la tarea 5.3 del backend), sincronización sin conexión y cualquier cambio en `src/Everfield.Api`.

## Capabilities

### New Capabilities

- `web-design-system`: tokens visuales y componentes base de la aplicación web, con sus reglas de legibilidad y accesibilidad.
- `web-api-client`: cómo la aplicación web habla con la API: mismo origen, CSRF, tipos generados, Problem Details, ausencia de caché persistente y simulación con MSW.
- `web-session-organization`: inicio y cierre de sesión, selección y cambio de organización y expiración de la sesión sobre la API real.
- `web-organization-members`: consulta y administración de las membresías de la organización activa sobre la API real.
- `web-app-shell`: estructura de navegación (móvil y escritorio), contexto de organización, acción "Registrar" y estados de página compartidos.
- `farm-operations-demo`: consumo de la API agrícola publicada, configuración inicial y pantallas del recorrido de demostración (inicio, fincas y ciclos, labor, cosecha, inventario y venta).

### Modified Capabilities

Ninguna. `openspec/specs` no tiene capacidades archivadas. Las capacidades de `define-alpha-frontend-design` siguen siendo la referencia de interfaz completa y las de `implement-functional-alpha` (`agricultural-operations`, `agricultural-transactions`) la referencia del backend. Este cambio implementa un subconjunto de interfaz y señala en `design.md` dónde las precisa.

## Impact

- Código nuevo en `apps/web` (dependencias npm propias). No modifica `src/Everfield.Api` ni las pruebas .NET.
- Lee `docs/openapi/identity-organizations.v1.yaml` y `docs/openapi/agriculture.v1.json` sin modificarlos.
- Desarrollo local: el servidor de Vite se sirve por HTTPS con el certificado de desarrollo de .NET, porque las cookies `__Host-` exigen `Secure`.
- Solo se crean o modifican archivos en `apps/web/` y en `openspec/changes/establish-frontend-foundation/`. Lo que este cambio necesita de Backend queda en [backend-needs.md](backend-needs.md). Los ajustes a otros cambios de OpenSpec (corrección de "correo" en `define-alpha-frontend-design`) los coordina el equipo, como indica `design.md`.

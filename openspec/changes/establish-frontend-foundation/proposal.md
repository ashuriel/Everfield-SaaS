# Proposal

## Why

KAN-29 debe convertir el diseño aprobado en `define-alpha-frontend-design` en una aplicación web que se pueda demostrar el 14 de diciembre de 2026. El backend ya publica sesión, organizaciones y membresías (`docs/openapi/identity-organizations.v1.yaml`). El dominio agrícola tiene DDL de referencia (`docs/db/sql/02_dominio2_fincas_ciclos_operaciones.sql` y `03_dominio3_cosecha_inventario_ventas.sql`), y `implement-functional-alpha` acaba de abrir el contrato de su primer bloque (`first-block-contract.md`), pero todavía no tiene API. Sin una base común (tokens, componentes, cliente de API, estados de error), cada pantalla resolvería por su cuenta la sesión, el CSRF, los errores y el formato de las cifras. Y sin una simulación que hable el mismo idioma que el DDL, cambiar después a la API real obligaría a rehacer pantallas.

## What Changes

- Crear la aplicación web en `apps/web` (React, TypeScript, Vite, React Router, TanStack Query, React Hook Form, Vitest y Playwright, según el SAD).
- Llevar a CSS custom properties los tokens del modo **"Vaina (B)"** del Figma (paleta vaina + flamboyán, Montserrat + Inter, cuerpo de 17 px, controles de 56 px) y construir los componentes base: Button, Field, StatusTag, Figure, Notice, PageState, TopBar, BottomNav, Sheet y Dialog.
- Integrar la API real de sesión, organizaciones y **membresías** (`csrf`, `login`, `session`, `logout`, `organizations`, `organizations/{id}` y `organizations/{id}/memberships/...`) desde el mismo origen, con cookies del navegador, `X-CSRF-Token`, proxy de Vite de `/api/v1` a `https://localhost:7230` y tipos generados con `openapi-typescript`.
- Implementar la pantalla de **miembros** de la organización (listar, añadir un usuario existente, cambiar el rol y desactivar) sobre esa API real. Mostrar el ID de usuario y añadir por ID es una limitación aceptada del Alpha.
- Redactar el contrato borrador `apps/web/contracts/farm-operations.draft.yaml` con rutas `/api/v1/organizations/{organizationId}/...` y los valores de estados, tipos y unidades del DDL y del contrato del primer bloque. Es un insumo para la tarea 2.2 de `implement-functional-alpha` (APIs del líder de backend), no un contrato acordado. Simularlo con MSW y datos tipados generados del mismo contrato.
- Aislar las pantallas de la forma de los DTO con una capa de adaptadores por dominio, de modo que pasar de MSW a la API real solo toque el contrato, los tipos generados y los adaptadores.
- Implementar el recorrido de demostración: fincas, unidades productivas, cultivos y ciclos sembrados (solo lectura), formularios de labor, cosecha (con merma, entra al inventario) y venta, inventario con movimientos y panel de inicio.
- Implementar los estados transversales: carga, vacío, error con Problem Details y `traceId`, 403, 404, 412 y sin conexión.
- Pruebas: Vitest para componentes, adaptadores y reglas de formato; Playwright para login → organización → inicio → cosecha → venta y para la gestión de miembros, en móvil y escritorio.
- Corregir un punto del diseño del Alpha: el inicio de sesión pide **Usuario** (el contrato usa `username`), no correo.

Fuera de alcance: alta guiada, creación y edición de fincas, unidades, cultivos y ciclos, cambio de estado del ciclo, costos, reportes, importación, crear organización, invitaciones por correo, despliegue en Vercel (sigue pendiente la tarea 5.3 del backend), sincronización sin conexión y cualquier cambio en `src/Everfield.Api`.

## Capabilities

### New Capabilities

- `web-design-system`: tokens visuales y componentes base de la aplicación web, con sus reglas de legibilidad y accesibilidad.
- `web-api-client`: cómo la aplicación web habla con la API: mismo origen, CSRF, tipos generados, Problem Details, ausencia de caché persistente y simulación con MSW.
- `web-session-organization`: inicio y cierre de sesión, selección y cambio de organización y expiración de la sesión sobre la API real.
- `web-organization-members`: consulta y administración de las membresías de la organización activa sobre la API real.
- `web-app-shell`: estructura de navegación (móvil y escritorio), contexto de organización, acción "Registrar" y estados de página compartidos.
- `farm-operations-demo`: contrato borrador de operaciones agrícolas alineado con el DDL y pantallas del recorrido de demostración (inicio, fincas y ciclos, labor, cosecha, inventario y venta).

### Modified Capabilities

Ninguna. `openspec/specs` no tiene capacidades archivadas. Las capacidades de `define-alpha-frontend-design` siguen siendo la referencia de interfaz completa y las de `implement-functional-alpha` (`agricultural-operations`, `agricultural-transactions`) la referencia del backend. Este cambio implementa un subconjunto de interfaz y señala en `design.md` dónde las precisa.

## Impact

- Código nuevo en `apps/web` (dependencias npm propias). No modifica `src/Everfield.Api` ni las pruebas .NET.
- Contrato borrador en `apps/web/contracts/farm-operations.draft.yaml`, dentro de la aplicación web. No se toca `docs/openapi`: si Backend adopta el borrador, lo publica allí.
- Desarrollo local: el servidor de Vite se sirve por HTTPS con el certificado de desarrollo de .NET, porque las cookies `__Host-` exigen `Secure`.
- Solo se crean o modifican archivos en `apps/web/` y en `openspec/changes/establish-frontend-foundation/`. Lo que este cambio necesita de Backend queda en [backend-needs.md](backend-needs.md). Los ajustes a otros cambios de OpenSpec (corrección de "correo" en `define-alpha-frontend-design`) los coordina el equipo, como indica `design.md`.

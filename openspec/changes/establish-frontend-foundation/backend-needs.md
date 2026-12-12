# Necesidades del frontend hacia Backend

Pendientes que `establish-frontend-foundation` (KAN-29) necesita de Backend. Se registran aquí para no editar `implement-functional-alpha` ni archivos de Backend. El equipo los coordina y decide en qué cambio o tarea se atienden. Mientras tanto, la interfaz aplica la solución provisional indicada.

| # | Necesidad | Motivo | Solución provisional en el Alpha | Referencia |
|---|-----------|--------|----------------------------------|------------|
| 1 | Nombre visible de la persona en `GET /api/v1/identity/session` | Encabezado y menú de cuenta; hoy la sesión solo devuelve `userId` | El menú de cuenta muestra "Tu cuenta" | `docs/openapi/identity-organizations.v1.yaml`, esquema `Session` |
| 2 | Indicar en la sesión si la cuenta puede crear organizaciones (`usuarios.puede_crear_organizaciones`) | Mostrar u ocultar "Crear organización" en "Sin organizaciones"; el alta ya existe en `POST /organizations` | No se ofrece "Crear organización"; se explica que se necesita una invitación | Spec `web-session-organization` |
| 3 | Nombre visible y nombre de usuario en `Membership` | Identificar a cada persona en Miembros; hoy solo hay `userId` | Limitación aceptada del Alpha: la lista muestra el ID de usuario | Spec `web-organization-members` |
| 4 | Añadir un miembro por nombre de usuario en lugar de por ID (`AddMembershipRequest`) | Quien administra conoce el usuario (`sin-organizaciones.demo`), no el ID interno (`user-2`) | Limitación aceptada del Alpha: el formulario pide el ID y explica que no se envían correos | Spec `web-organization-members` |
| 5 | Revisión del contrato borrador `apps/web/contracts/farm-operations.draft.yaml` | Insumo para la tarea 2.2 de `implement-functional-alpha` (APIs del líder). Propone rutas `/api/v1/organizations/{organizationId}/...`, DTO, literales del DDL, `Idempotency-Key`, `ETag`/`If-Match` y la transición de estado del ciclo | La interfaz consume el borrador con MSW; los adaptadores aíslan las pantallas de los DTO | `design.md`, D8 y D12 |
| 6 | Tarea 5.3 de `establish-backend-foundation`: reescritura de `/api/v1/*` en Vercel Preview hacia la API de integración | Mismo origen, cookies `__Host-` y `X-CSRF-Token` fuera de local | La demostración del 14 de diciembre es local, con el proxy de Vite hacia `https://localhost:7230` | `design.md`, D10 |

## Cómo cerrar una entrada

Cuando Backend publique el cambio en `docs/openapi`, se regeneran los tipos (`npm run api:types` en `apps/web`), se retira la solución provisional en el adaptador o la pantalla afectada y se marca aquí la entrada con la fecha y el commit o PR correspondiente.

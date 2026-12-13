# Necesidades del frontend hacia Backend

Pendientes que `establish-frontend-foundation` (KAN-29) necesita de Backend. Se registran aquí para no editar `implement-functional-alpha` ni archivos de Backend. El equipo los coordina y decide en qué cambio o tarea se atienden. Mientras tanto, la interfaz aplica la solución provisional indicada.

Desde el 12 de diciembre de 2026 la interfaz consume la API agrícola publicada en `docs/openapi/agriculture.v1.json` (perfil `integration`, en memoria) y el contrato de identidad actualizado. Las entradas que esa publicación cubre están en "Resueltas".

## Pendientes

El 13 de diciembre de 2026 se verificó la API local para 1–4, 10–16 y 18.
Luis integra los cambios y retira las soluciones provisionales según
[las intervenciones](tasks.md#intervenciones). Para 17 se acordó conservar
las altas de catálogo y compradores en administración. El encargado puede
consultar movimientos operativos de sus fincas. La entrada 6 es independiente
de esta entrega. Ver [campos y contratos](../implement-functional-alpha/design.md#acuerdos-de-api-del-13-de-diciembre).

| # | Necesidad | Motivo | Solución provisional en el Alpha | Referencia |
|---|-----------|--------|----------------------------------|------------|
| 1 | Nombre visible de la persona en `GET /api/v1/identity/session` | Encabezado y menú de cuenta; hoy la sesión solo devuelve `userId` | El menú de cuenta muestra "Tu cuenta" | `identity-organizations.v1.yaml`, esquema `Session` |
| 2 | Indicar en la sesión si la cuenta puede crear organizaciones (`usuarios.puede_crear_organizaciones`) | Mostrar u ocultar "Crear organización" en "Sin organizaciones"; el alta ya existe en `POST /organizations` | No se ofrece "Crear organización"; se explica que se necesita una invitación | Spec `web-session-organization` |
| 3 | Nombre visible y nombre de usuario en `Membership` | Identificar a cada persona en Miembros; hoy solo hay `userId` | Limitación aceptada del Alpha: la lista muestra el ID de usuario | Spec `web-organization-members` |
| 4 | Añadir un miembro por nombre de usuario en lugar de por ID (`AddMembershipRequest`) | Quien administra conoce el usuario (`sin-organizaciones.demo`), no el ID interno (`user-2`) | Limitación aceptada del Alpha: el formulario pide el ID y explica que no se envían correos | Spec `web-organization-members` |
| 6 | Tarea 5.3 de `establish-backend-foundation`: reescritura de `/api/v1/*` en Vercel Preview hacia la API de integración | Mismo origen, cookies `__Host-` y `X-CSRF-Token` fuera de local | La demostración es local, con el proxy de Vite hacia `https://localhost:7230` | `design.md`, D10 |
| 10 | Nombre de la persona junto a `actorId` y `responsibleUserId` (movimientos, labores, cosechas, ventas y eventos del ciclo) | Mostrar quién registró cada movimiento y quién es responsable | El movimiento no muestra autor; el responsable es la persona de la sesión | `agriculture.v1.json`: `StockMovement`, `ActivityData`, `HarvestData`, `SaleData` |
| 11 | Número o referencia legible de la venta | El comprobante interno necesita una referencia que se pueda citar | La interfaz muestra `V-` y los seis primeros caracteres del ID | `agriculture.v1.json`: `TradeOfSale` |
| 12 | Consumir `GET inventory/movements` para `farm_manager` sin consultar `GET sales` | El detalle de un artículo muestra su historial a quien gestiona la finca | Quien es `farm_manager` ve "Sin permiso" en el detalle del artículo; el listado de inventario sí funciona | `agriculture.v1.json`: `listStockMovements` |
| 13 | `Idempotency-Key` en `POST activities` | Un reintento tras perder la respuesta puede crear la labor dos veces | La interfaz recuerda la labor creada y en el reintento solo la confirma; si la confirmación rechaza los datos, la cancela antes de crear otra | `agriculture.v1.json`: `createActivity` |
| 14 | Código de lote generado por el servidor, u opcional, en `HarvestLot` | La persona no debería inventar un código para cada cosecha | La interfaz genera `cos_<fecha>_<8 caracteres de la clave>`, único y estable entre reintentos | `agriculture.v1.json`: `HarvestLot.code` |
| 15 | URIs de `type` en Problem Details para existencias insuficientes (409), versión cambiada (412) y CSRF (400) | Distinguir estos casos de otros 409/412 sin depender del texto | La interfaz usa el estado HTTP y las extensiones `available` (objeto `Quantity`), `itemId`, `balanceId` y `shortage` | `agriculture.v1.json`: respuestas 409 y 412 |
| 16 | Consultas agregadas por organización: unidades productivas de todas las fincas y nombres en las respuestas de ciclo, saldo y movimiento | Hoy cada pantalla compone los nombres con varias consultas (`measurement-units`, `farms`, `production-units` por finca, `crops`, `inventory/items`) | Un catálogo por organización, en caché, resuelve los nombres | `apps/web/src/features/farm/api.ts` |
| 17 | Mantener las altas de cultivo, artículo y comprador para administración según la decisión del 13 de diciembre | Hoy solo administración puede crear cultivo, producto y comprador, que el recorrido necesita | "Configuración inicial" indica "Lo crea quien administra la organización." | `agriculture.v1.json`: `createCrop`, `createItem`, `createBuyer` |
| 18 | Saldo total del artículo en el movimiento | `StockMovement.after` es el saldo del lote, no del artículo; cada cosecha entra en su propio lote | El historial muestra el saldo del lote del movimiento | `agriculture.v1.json`: `StockMovement` |

## Resueltas

| # | Necesidad | Resolución | Fecha |
|---|-----------|------------|-------|
| 5 | Revisión del contrato borrador `apps/web/contracts/farm-operations.draft.yaml` | Superado por `docs/openapi/agriculture.v1.json`. El borrador se retiró de `apps/web`: la API real cubre todas las operaciones del recorrido | 2026-12-12 |
| 7 | Endpoint de panel `GET /organizations/{organizationId}/dashboard` | Publicado con filtros `cycleId`, `from`, `to` y `farmId`. El margen parcial lo calcula la interfaz como `income` − `cost` | 2026-12-12 |
| 8 | Esquema `Indicator` con valor nullable, unidad, fórmula y motivo | Publicado como `Indicator { code, value \| null, unit, formula, sourceIds, missing, cycleId, itemId, category }`. `missing` trae el código del motivo (`sin_cosecha_confirmada`, `sin_ventas`, `sin_costos_confirmados`…), que la interfaz traduce | 2026-12-12 |
| 9 | Disponible en el 409 de existencias insuficientes | Publicado como extensión `available` (objeto `Quantity`) con `itemId`, `balanceId` y `shortage`. Los URIs de `type` siguen pendientes (entrada 15) | 2026-12-12 |
| — | Renovar el token CSRF después del login | Paso 4 del flujo de `identity-organizations.v1.yaml`; la interfaz lo pide tras cada login | 2026-12-12 |
| — | Rol `farm_manager` | Aceptado en `Membership.role` (ambos perfiles desde el 13 de diciembre de 2026) | 2026-12-12 |

## Cómo cerrar una entrada

Cuando Backend publique el cambio en `docs/openapi`, se regeneran los tipos (`npm run api:types` en `apps/web`), se retira la solución provisional en el adaptador o la pantalla afectada y la entrada pasa a "Resueltas" con la fecha y el commit o PR correspondiente.

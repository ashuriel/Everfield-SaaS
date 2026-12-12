# Design

## Context

Motivación y alcance: ver [proposal.md](proposal.md). Requisitos: ver `specs/`.

Estado actual:

- No hay frontend en el repositorio. La raíz contiene la solución .NET (`Everfield.slnx`, `src/Everfield.Api`, `tests`), `docs` y `openspec`. Node 26 y npm 11 están disponibles; pnpm no.
- La API publica identidad, organizaciones y membresías ([contrato](../../../docs/openapi/identity-organizations.v1.yaml)). En el perfil `integration` escucha en `https://localhost:7230` con datos en memoria y las cuentas `productor.demo` (admin en `org-1`, member en `org-2`), `sin-organizaciones.demo` (`user-2`) y `administrador.demo` (admin en `org-2`) ([README](../../../README.md)). Ese modo en memoria admite la gestión de membresías.
- Las membresías exigen rol `admin` en la organización. `Membership` expone `id`, `userId`, `role` (`admin` | `member` | `farm_manager`; `farm_manager` solo lo admite la API en memoria) y `active`, sin nombre visible. Alta: `POST` con `userId` y `role` (400, 403, 404, 409). Cambio de rol: `PUT .../role` (409 por cambio concurrente). Desactivación: `DELETE` (204, 409).
- Las cookies son `__Host-Everfield.Session` y `__Host-Everfield.Csrf`, con `Secure` y `SameSite=Lax`. El prefijo `__Host-` exige `Secure`, sin `Domain` y con `Path=/`.
- La sesión solo devuelve `userId`. No hay nombre visible ni permiso de crear organizaciones. Lo que falta de Backend se registra en [backend-needs.md](backend-needs.md).
- Desde el 12 de diciembre, Backend publica la API agrícola en [`agriculture.v1.json`](../../../docs/openapi/agriculture.v1.json) (OpenAPI 3.1, perfil `integration`, datos en memoria por organización). La organización empieza vacía: solo trae las unidades de medida y tres insumos de prueba que se cargan con cada finca. `GET setup` indica qué falta (`farm`, `productionUnit`, `crop`). Solo `admin` y `farm_manager` usan las rutas agrícolas; `member` recibe 403. Ver D13 y D14.
- Antes de esa publicación, el dominio agrícola no tenía API. `implement-functional-alpha` (KAN-26) la implementa: Xintao y el DBA la migración (tarea 2.1) y el líder de backend las APIs (tarea 2.2). La tarea 1.3 está cerrada: el [contrato del primer bloque](../implement-functional-alpha/first-block-contract.md), confirmado por el PO el 12 de diciembre, fija el ámbito `/api/v1/organizations/{organizationId}/...`, identificadores opacos, Problem Details, una operación explícita de transición con destino y motivo, `en_cosecha` para «Cosecha» y `cerrado` para «Completado» (con `cosechado` como estado previo al cierre), permisos evaluados por finca a través de las unidades y registro de labores habilitado solo con la configuración inicial completa (FR-007). Las rutas y los DTO se documentarán en OpenAPI dentro de la tarea 2.2.
- El DDL de referencia ([dominio 2](../../../docs/db/sql/02_dominio2_fincas_ciclos_operaciones.sql), [dominio 3](../../../docs/db/sql/03_dominio3_cosecha_inventario_ventas.sql), [catálogos](../../../docs/db/sql/05_catalogos_semilla.sql)) define los valores que adopta este cambio (ver D8).

Decisiones tomadas con el usuario:

1. En la demostración, fincas, unidades, cultivos y ciclos vienen sembrados y son de solo lectura. Labor, cosecha y venta tienen formulario (11 de diciembre).
2. La demostración se hace en local. MSW solo corre en desarrollo y pruebas. Vercel queda fuera (11 de diciembre).
3. Playwright usa por defecto la simulación completa y puede correr contra la API real con una variable de entorno (11 de diciembre).
4. El campo de inicio de sesión se rotula "Usuario" (11 de diciembre).
5. La paleta es la plantilla B, "Vaina + flamboyán" (modo "Vaina (B)" del Figma). El Figma ya no tiene textos contradictorios (12 de diciembre).
6. Miembros usa la API real de membresías. Fincas, unidades, cultivos y ciclos usan MSW con las rutas del ámbito de organización y los nombres del DDL, para poder cambiar a la API real sin tocar las pantallas (12 de diciembre).
7. Este cambio solo crea o modifica archivos en `apps/web/` y en esta carpeta de OpenSpec. El contrato borrador vive en `apps/web/contracts/` y es un insumo para la tarea 2.2 del líder. Los pendientes de Backend van en [backend-needs.md](backend-needs.md) (12 de diciembre).
8. En Miembros, mostrar el ID de usuario y añadir por ID son limitaciones aceptadas del Alpha. Se aceptan los datos de ejemplo (plátano en `quintal_do`, aguacate en `unidad`) y el orden de recorte de Risks (12 de diciembre).
9. Con la API agrícola publicada, los adaptadores usan la API real y se retira el contrato borrador. MSW queda solo para pruebas y escenarios forzados (403, 412, sin conexión). Como la organización empieza vacía, una pantalla de configuración inicial usa `GET setup` y crea lo mínimo del recorrido: finca, unidad productiva, cultivo y ciclo. El token CSRF se renueva después del login y se acepta el rol `farm_manager` (12 de diciembre). Esto sustituye la decisión 1 (datos sembrados de solo lectura) y la parte agrícola de la 6.

### Fuente de diseño

Archivo de Figma `jCmHY5sdyuOpdYUwGbAsHl`, páginas "Prototipo · Móvil (B · Vaina)" (M01 a M28, 390 × 844) y "Prototipo · Escritorio (B · Vaina)" (D01 a D21, 1440 px), con las variables en el modo "Vaina (B)". Las páginas originales en verde quedan como referencia de estructura, no de color.

## Goals / Non-Goals

**Goals:**

- Base reutilizable para las pantallas que faltan del Alpha: tokens, componentes, cliente de API, sesión, estructura de navegación y estados.
- Un recorrido demostrable y probado de extremo a extremo el 14 de diciembre, más la gestión de miembros sobre la API real.
- Consumir la API agrícola publicada (`agriculture.v1.json`) cambiando solo los tipos generados y los adaptadores, sin cambiar lo que muestran las pantallas.
- Que una organización vacía pueda completar desde la aplicación lo mínimo para el recorrido.

**Non-Goals:**

- Despliegue en Vercel, PWA, service worker y modo sin conexión con cola de sincronización.
- Alta guiada completa, editar fincas, unidades, cultivos y ciclos, cambios de estado del ciclo distintos de activarlo al crearlo, costos, reportes, importación, crear organización e invitaciones por correo. La configuración inicial (D14) solo crea lo mínimo del recorrido.
- Permisos finos por sección en el cliente. La interfaz solo oculta Miembros y los pasos de configuración de administración; lo demás lo decide el 403 de la API.
- Integración continua. No existe un workflow en el repositorio; los comandos quedan listos para añadirlo.

## Decisions

### D1. Aplicación autónoma en `apps/web` con npm

`apps/web` tendrá su propio `package.json` y `package-lock.json`, sin workspace en la raíz. Así la solución .NET no cambia y no se impone pnpm, que no está instalado. Alternativa descartada: un workspace en la raíz. Con una sola aplicación no aporta nada y añade configuración.

```
apps/web/
  src/
    app/            enrutador, proveedores, layout (TopBar, BottomNav, panel Registrar)
    design-system/  tokens.css, fuentes, componentes base e íconos
    api/            cliente, CSRF, errores, generated/ (salida de openapi-typescript)
    domain/         modelos de vista y etiquetas en español de los valores del DDL
    features/
      session/      inicio de sesión, guarda de sesión, cierre
      organizations/selector, contexto de organización
      members/      miembros (API real de membresías)
      dashboard/    inicio
      farm/         fincas, unidades productivas, cultivos y ciclos
      setup/        configuración inicial (GET setup y altas mínimas)
      activities/   labor
      harvests/     cosecha
      inventory/    existencias y movimientos
      sales/        ventas
      */api.ts      consultas y adaptadores DTO → modelo de vista de cada dominio
    lib/            formato (números, monedas, fechas, unidades), borradores
    mocks/          handlers MSW, datos sembrados y escenarios
  e2e/              Playwright
```

Las versiones son las estables vigentes de React, Vite, React Router, TanStack Query, React Hook Form, MSW, Vitest y Playwright, fijadas en `package-lock.json`. TypeScript corre en modo `strict`.

### D2. Tokens del modo "Vaina (B)"

`src/design-system/tokens.css` declara en `:root` las variables con sus nombres de Figma y los valores del modo "Vaina (B)", además de `--color-action-primary-hover`, `--control-height: 56px`, `--touch-min: 48px`, `--layout-max: 1200px` y los estilos de texto como grupos de variables. Se usan CSS Modules por componente y tokens globales. Alternativas descartadas: Tailwind, que duplicaría los tokens en otra configuración, y CSS-in-JS, que añade dependencia y tiempo de ejecución.

| Nombre en la paleta | Variable | Valor | Uso y contraste |
|---|---|---|---|
| Papel | `--color-bg-app` | `#FFFDF9` | Fondo de la aplicación |
| — | `--color-bg-surface` | `#FFFFFF` | Tarjetas, campos y hojas |
| Crema | `--color-bg-subtle` | `#F6EFE6` | Paneles y bandas claras |
| — | `--color-bg-muted` | `#ECE2D4` | Esqueletos y fondos atenuados |
| Tinta | `--color-text-primary` | `#2A1C14` | 16.2:1 sobre papel |
| Texto secundario | `--color-text-secondary` | `#5A4A40` | 8.3:1 sobre papel, 7.4:1 sobre crema |
| — | `--color-text-brand` | `#6B4226` | Enlaces y rótulos de marca, 8.5:1 |
| — | `--color-text-disabled` | `#7D6D62` | Texto deshabilitado |
| Vaina | `--color-bg-dark` / `--color-bg-brand-strong` / `--color-border-brand` / `--color-focus-ring` | `#3A2417` | Barra superior móvil, bandas de resumen, navegación activa y anillo de foco. Blanco encima: 14.5:1 |
| Vaina clara | `--color-text-on-dark-muted` | `#EBD9C7` | Texto secundario sobre vaina, 10.6:1 |
| Borde | `--color-border-default` | `#E9DFD2` | Separadores decorativos (1.3:1, no delimita controles) |
| — | `--color-border-strong` | `#D6C8B6` | Divisores marcados |
| — | `--color-border-input` | `#7A6A5E` | Borde de campos, 5.1:1 sobre papel (≥ 3:1) |
| Flamboyán | `--color-action-primary` | `#C9361E` | Acción principal y "Registrar". Blanco encima: 5.2:1 |
| Flamboyán oscuro | `--color-action-primary-hover` / `--color-text-accent` | `#A92D18` | Hover y presionado (6.8:1) y texto de acento |
| Estandarte | `--color-chart-highlight` | `#F2C14E` | Solo cifras destacadas sobre vaina (8.7:1) |
| Hoja | `--color-chart-2` | `#7A9E4F` | Solo gráficos e indicadores no textuales (3.0:1 sobre papel) |
| Error | `--color-feedback-error-fg` / `-bg` | `#A61B1B` / `#FBE9E7` | 7.4:1 sobre papel |
| — | `--color-feedback-success-fg` / `-bg` | `#3F6A1F` / `#E9F0DF` | 5.5:1 |
| — | `--color-feedback-warning-fg` / `-bg` | `#7A4A05` / `#FDF3DC` | 6.8:1 |
| — | `--color-chart-1`, `-4`, `-5` | `#3A2417`, `#C9361E`, `#8A5A33` | Series de gráficos |

Los valores de las filas con nombre de paleta los fijó el usuario. Los demás se leyeron de las variables de las pantallas "(B · Vaina)" con `get_variable_defs`. Durante la tarea 2.1 se vuelve a extraer el conjunto completo (incluidos `feedback-info`, espaciado y radios) desde esas pantallas. Si una variable de la paleta no aparece con ese nombre en Figma (por ejemplo, la de hoja), se conserva el valor y se anota el nombre real.

Tipografía (sin cambios respecto al Figma): H1 Montserrat 700 28/34; H2 600 22/28; H3 600 19/26; Body/M Inter 17/26; Body/S 15/22; Label/L 600 17/22; Label/M 500 15/20; Caption 14/20; Eyebrow 600 13/18 +4; Numeric/L 700 30/36; Numeric/M 600 20/26. Las fuentes se sirven con `@fontsource`, sin solicitudes a Google Fonts. El punto de corte de 1024 px se expresa como `@media (min-width: 64rem)`.

### D3. Componentes base propios, sin biblioteca de UI

Button, Field, StatusTag, Figure, Notice, PageState, TopBar, BottomNav, Sheet y Dialog se construyen con HTML semántico. Sheet y Dialog usan `<dialog>` con `showModal()`, que ya resuelve la captura del foco, Escape y la capa inerte. Los íconos son el subconjunto necesario del juego "Icono/*" de Figma, exportado como SVG. StatusTag usa el estilo `Eyebrow` (Inter 600 13 px en mayúsculas). Alternativa descartada: Radix o una biblioteca similar. Diez componentes con `<dialog>` nativo no justifican la dependencia.

Figure recibe `value: number | null` con `missingReason` y la formatea con `lib/format`. Formatear `null` o `undefined` nunca produce `0`, y una prueba unitaria lo cubre.

### D4. Cliente de API: `openapi-typescript` + `openapi-fetch`

`npm run api:types` genera `src/api/generated/identity.ts` desde `docs/openapi/identity-organizations.v1.yaml` y `src/api/generated/agriculture.ts` desde `docs/openapi/agriculture.v1.json` (ambos de solo lectura, propiedad de Backend). Los archivos generados se versionan, y `npm run api:check` regenera en un directorio temporal y falla si hay diferencias. Las llamadas de identidad usan `openapi-fetch` con `baseUrl: "/api/v1"`; las agrícolas usan el mismo origen sin prefijo, porque `agriculture.v1.json` declara las rutas completas (`/api/v1/organizations/{organizationId}/...`). Alternativas descartadas: `fetch` con tipos a mano, que la regla del proyecto prohíbe, y generadores de clientes completos (orval, openapi-generator).

Una capa intermedia del cliente:

- Para métodos distintos de GET, pide `GET /identity/csrf` justo antes de la escritura y añade `X-CSRF-Token`. Aplica también a las escrituras de membresías. Tras un login correcto se pide además un token nuevo (paso 4 del contrato de identidad), porque el de la sesión anónima deja de valer.
- Para escrituras agrícolas que lo declaran, añade `Idempotency-Key`, y en las confirmaciones `If-Match` con la versión entre comillas (D13). El formulario genera las claves al abrirse y después de cada éxito, y las reutiliza en los reintentos.
- Convierte toda respuesta que no sea 2xx en un `ApiError` con `status`, `problem` y `traceId`, y todo `TypeError` de red en un error `offline`.
- Usa `credentials: "same-origin"` y nunca toca `document.cookie`.

Los mensajes al usuario salen de una tabla por estado y operación en español (`api/messages.ts`). El `detail` del servidor solo aparece en el detalle técnico plegado. Una prueba de Vitest y una regla de ESLint impiden URLs absolutas hacia la API en `src/`.

### D5. Estado del servidor con TanStack Query, separado por organización

Todas las claves de consulta empiezan por `["org", organizationId, …]`, salvo `["session"]` y `["organizations"]`. Al cambiar de organización o cerrar sesión se llama a `queryClient.clear()` antes de navegar, y las pantallas de organización se montan con `key={organizationId}`. No se usa ningún persistidor. Los reintentos automáticos se desactivan para 4xx y se limitan a uno para red y 5xx. Tras cada escritura de membresías se invalida `["org", id, "memberships"]`.

### D6. Rutas y guardas

React Router en modo datos (`createBrowserRouter`), con rutas en español:

| Ruta | Pantalla (Figma B) |
|---|---|
| `/iniciar-sesion` | M01/M01b, D01 |
| `/organizaciones` | M02, M03, D02 |
| `/o/:organizationId` | Inicio M05, D03 |
| `/o/:organizationId/finca` | M07, D04 |
| `/o/:organizationId/fincas/:farmId` | Unidades productivas M23, D18 |
| `/o/:organizationId/ciclos/:cycleId` | M09, D05 |
| `/o/:organizationId/registrar/labor` | M11/M11b, D14 |
| `/o/:organizationId/registrar/cosecha` | M12/M12b/M13, D06 |
| `/o/:organizationId/inventario` y `/inventario/:itemId` | M15, M16, D07 |
| `/o/:organizationId/ventas` y `/ventas/nueva` | M17, M18, M19, D08, D09 |
| `/o/:organizationId/cuenta` | Cuenta y organización M21, D19 |
| `/o/:organizationId/miembros` | M22, M22b, D17, D17b |
| `/o/:organizationId/configurar` | Configuración inicial (D14; sin pantalla propia en el Figma, usa Card, Field y StatusTag) |

Una guarda de sesión (`GET /identity/session`) protege todo excepto `/iniciar-sesion`. Ante un 401 redirige con `?volver=<ruta>`, y el destino solo se acepta si es una ruta interna que empieza por `/o/` u `/organizaciones`. Una guarda de organización (`GET /organizations/{id}`) protege `/o/:organizationId/*` y deja en contexto el rol propio (`admin` | `member` | `farm_manager`). La entrada "Miembros" del menú de cuenta y de M21 solo aparece con `admin`. La ruta se protege igualmente con el 403 de la API, sin comprobación propia de permisos en el cliente.

Errores de inicio de sesión: un 409 se trata como éxito y se vuelve a consultar la sesión. Un 429 deshabilita "Entrar" según `Retry-After` o, si no viene, durante 30 s. La barra superior muestra "Tu cuenta" y no ofrece "Crear organización" (necesidades 1 y 3).

### D7. Formularios con React Hook Form y borradores por pestaña

React Hook Form, sin librería de esquemas. Los errores 400 del servidor se aplican con `setError` cuando la clave de `errors` coincide con un campo y, si no, con un Notice. Los formularios de labor, cosecha y venta guardan sus valores en `sessionStorage` bajo `everfield.borrador.<userId>.<organizationId>.<formulario>` y los borran al confirmar, al descartar o al cerrar sesión. Las membresías no guardan borrador: el formulario es de dos campos.

### D8. Contrato borrador (retirado)

Hasta el 12 de diciembre, la interfaz simuló las operaciones agrícolas con un contrato borrador propio (`apps/web/contracts/farm-operations.draft.yaml`, OpenAPI 3.0.3) con rutas `/api/v1/organizations/{organizationId}/...`, los literales del DDL como enums, `Idempotency-Key`, `ETag`/`If-Match` y la extensión `available` en el 409. Era un insumo para la tarea 2.2 de `implement-functional-alpha`. Backend publicó `agriculture.v1.json` y el borrador se retiró de `apps/web`, junto con su verificación contra el DDL (`scripts/check-contract.mjs`, Redocly y `contract:check`). Las diferencias están en D13.

Lo que se mantiene del borrador: los valores de estados, tipos y unidades son los del DDL y del contrato del primer bloque (`en_cosecha` «Cosecha», `cerrado` «Completado»). Como la API real los publica como cadenas sin enum, viven en `src/domain/contract.ts` y `src/domain/labels.ts`. Una prueba compara los estados de ciclo con los que enumera la descripción de la transición en `agriculture.v1.json`. Un valor desconocido se muestra con una etiqueta legible y nunca rompe la pantalla.

### D9. MSW: solo pruebas y escenarios forzados

`VITE_API_MOCKS` controla la simulación. Solo se lee en desarrollo y pruebas, y el `import()` de `src/mocks` está detrás de `import.meta.env.DEV`:

| Valor | Uso | Qué responde MSW |
|---|---|---|
| `scenarios` (por defecto en `npm run dev`) | Desarrollo y demostración contra la API real | Solo el escenario forzado activo; todo lo demás va a la API por el proxy |
| `all` | Vitest y Playwright (`npm run dev:e2e`) | Toda la API, con el contrato real y las mismas cuentas e IDs que el perfil `integration` |
| `off` | Contra un backend sin el panel de desarrollo | Nada |

Los handlers del modo `all` usan los tipos de `generated/agriculture.ts` y reproducen las reglas que usa el frontend: recursos `{ id, version, data }`, unidades de medida por id, borrador y confirmación de cosechas y ventas con `Idempotency-Key` e `If-Match` (428 sin él, 412 si la versión cambió), saldos por lote, 409 de existencias con `available` como `Quantity`, labores con `activity-inputs` y confirmación por clave, `GET setup`, panel con indicadores por `code` y 403 para `member`. Datos en memoria por organización:

- **`org-1` (Finca Los Pinos, `productor.demo` admin):** finca "Los Pinos" (Jarabacoa, 40 tareas), unidades `parcela_norte` y `vivero`, cultivos plátano (`quintal_do`) y aguacate (`unidad`), ciclo `platano_2026` activo con una cosecha confirmada (13 qq, 12 comercializables), producto «Plátano barahonero», fertilizante, un costo de RD$ 3,700 y dos compradores. El aguacate no tiene producto, para probar ese paso de la configuración.
- **`org-2` (Cooperativa del Valle, `administrador.demo` admin):** ciclo de papa en cosecha sin cosechas y un costo, para el costo por unidad sin cosecha.
- **Organización vacía:** `localStorage["everfield.datos"] = "vacio"` crea las organizaciones como la API real (solo unidades de medida e insumos de prueba), para probar la configuración inicial.

Escenarios forzados: `?escenario=403|404|412|500|sin-conexion|vacio|lento` o `localStorage["everfield.escenario"]`, con un panel de desarrollo plegable. Afectan a todas las rutas con ámbito de organización (agrícolas y membresías), también delante de la API real.

### D10. Servidor de desarrollo por HTTPS con el certificado de .NET

Las cookies `__Host-` llevan `Secure`. Vite se sirve por HTTPS con el certificado de desarrollo de .NET exportado una vez:

```powershell
dotnet dev-certs https --export-path apps/web/.cert/localhost.pem --format Pem --no-password
```

`vite.config.ts` usa `.cert/localhost.pem` y `.cert/localhost.key` si existen (la carpeta `.cert/` va en `.gitignore`) y, si no, avisa y arranca por HTTP. El proxy `/api/v1` → `https://localhost:7230` usa `secure: false` y `changeOrigin: false`. Alternativa descartada: `@vitejs/plugin-basic-ssl`, que genera un certificado no confiable.

### D11. Pruebas

- **Vitest + Testing Library (jsdom):** componentes base, `lib/format` y `domain/labels`, adaptadores de cada dominio (DTO de `agriculture.v1.json` → modelo de vista), cliente de API (CSRF antes de escribir y después del login, `Idempotency-Key`, `If-Match`, Problem Details y red), guardas, formularios de labor, cosecha y venta, configuración inicial y la pantalla de miembros contra MSW en Node (`msw/node`).
- **Playwright:** proyectos `movil` (Chromium, 390 × 844) y `escritorio` (Chromium, 1440 × 900); `webServer` con `vite --mode e2e` (`VITE_API_MOCKS=all`). Pruebas:
  - Recorrido: `productor.demo` → `org-1` → inicio → cosecha con merma → entrada en inventario → venta → lista de ventas e inventario descontado.
  - Miembros: en `org-1`, añadir `user-2` como `member`, cambiarle el rol y desactivarlo; en `org-2`, sin la entrada en el menú y 403 por enlace directo.
  - Estados: 401 en el inicio de sesión, sin organizaciones, 404 de organización ajena, 412 en la venta y sin conexión.
  - `@axe-core/playwright` en el inicio de sesión, el inicio y miembros.
- **API real:** con `E2E_API=real`, `E2E_USUARIO` y `E2E_CLAVE`, Playwright usa `npm run dev` (modo `scenarios`) y ejecuta el recorrido y miembros contra la API local, después de completar la configuración inicial de `org-1`. Las credenciales nunca se escriben en archivos del repositorio.

### D12. Adaptadores entre DTO y pantallas

Cada `features/<dominio>/api.ts` expone hooks de TanStack Query que devuelven modelos de vista definidos en `src/domain` (por ejemplo, `CycleView` con `statusLabel`, `units[].crops[]` y cantidades ya tipadas con su unidad). Las pantallas y componentes nunca importan `generated/*`, y una regla de ESLint (`no-restricted-imports`) lo impide. El adaptador es el único sitio que conoce los nombres de las propiedades del DTO. Al publicarse `agriculture.v1.json` se regeneraron los tipos y solo se reescribieron los adaptadores: los modelos de vista no cambiaron, y los formularios solo cambiaron en lo que la API pide de más (D13). Alternativa descartada: usar directamente los tipos generados en los componentes. Es menos código hoy, pero ata cada pantalla a nombres que todavía no están acordados.

### D13. API agrícola real (`agriculture.v1.json`)

Diferencias con el borrador y cómo las absorben los adaptadores:

| Tema | Borrador | API real | Adaptador |
|---|---|---|---|
| Rutas | `field-activities`, `items`, `items/{id}/movements`, `units-of-measure` | `activities`, `inventory/items`, `inventory/balances`, `inventory/movements`, `inventory/locations`, `measurement-units`, `setup`, `farms/{id}/activity-inputs` | Hooks por dominio en `features/*/api.ts` |
| Forma | DTO planos con nombres | `{ id, version, data }`; ciclos con `state` y `allowedTransitions`; cosechas y ventas como `Trade { state, data, history }` | Un catálogo por organización (`measurement-units`, `farms`, `production-units` por finca, `crops`) resuelve nombres |
| Unidades | Código (`quintal_do`) | Id de unidad por organización (`unitId`); cantidades `{ value, unitId }` y números o cadenas | `unitCodeOf` y `unitIdOf` traducen; `lib/format` sigue usando el código |
| Ciclo y unidad | `cycleUnitId`, `status`, `statusReason` | `unitId` de la unidad productiva, `state`, eventos con `target` y `reason` | `cycleUnitId` = `unitId`; el motivo sale del último evento |
| Estados y tipos | Enums del DDL | Cadenas sin enum (los mismos literales; cosecha `borrador`/`confirmado`/`anulado`) | Uniones locales en `domain/contract.ts` |
| Cosecha | Un `POST` con `If-Match` del artículo | Borrador (`POST harvests`, `Idempotency-Key`) y `POST harvests/{id}/confirm` con `If-Match` y otra clave; lotes con código, producto, ubicación, un motivo y `disposition` | El formulario genera el código de lote, elige el producto del cultivo y la ubicación de la finca, une los motivos y pide el destino del rechazo y la merma |
| Venta | Un `POST` con artículo e `If-Match` del artículo | Borrador con líneas por saldo (`balanceId`) y confirmación con `If-Match` de la versión del borrador | Reparte la cantidad entre los saldos del producto, de mayor a menor |
| Labor | Insumos por artículo, un `POST` | `POST activities` (sin `Idempotency-Key`) en estado `completado` y `POST activities/{id}/confirm { version, idempotencyKey }`; insumos por saldo de `activity-inputs` | Recuerda la labor creada para que un reintento solo confirme; si la confirmación rechaza los datos, la cancela |
| Panel | `indicators[] { key, completeness, missingReason }` y ciclo activo | `totals[] { code, value, unit, formula, missing, cycleId, itemId }`; códigos `produced`, `closing`, `cost`, `income`, `costPerMarketableUnit`… | El ciclo activo sale de `cycles`; el margen parcial se calcula como `income` − `cost`; `missing` se traduce a un motivo en español |
| Errores | `type` URI; 409 con `available` decimal; 412 en la venta | Sin URIs de `type`; 409 con `available` `Quantity`, `itemId` (saldo), `balanceId` y `shortage`; 412 si cambia la versión y 428 sin `If-Match` | `availableFrom` lee `Quantity`, número o cadena; los formularios se guían por el estado HTTP |
| Permisos | Cualquier miembro | `admin` y `farm_manager`; ventas, compradores, movimientos y altas de finca, cultivo y artículo solo `admin` | La pantalla muestra el 403 común; las listas de ventas degradan a vacío |

Fechas: `date` y `actualStart` son instantes. La interfaz envía la hora actual si el día elegido es hoy (la API rechaza fechas futuras) y, si no, las 12:00 de ese día en la zona `America/Santo_Domingo`. Al mostrar, convierte el instante al día civil de esa zona. Los borradores de cosecha y venta no se muestran en las listas.

### D14. Configuración inicial

`/o/:organizationId/configurar` lee `GET setup` y lo combina con el catálogo, los ciclos, los artículos y los compradores para mostrar, en tarjetas con "Listo" o "Pendiente", lo mínimo del recorrido: finca, unidad productiva, cultivo (los tres de `missingSteps`), producto de inventario del cultivo, ciclo activo y comprador. Cada paso pendiente tiene un formulario mínimo:

- **Finca:** nombre, localidad y área opcional en tareas; responsable = la persona de la sesión. Solo `admin`.
- **Unidad productiva:** finca, nombre, clase, tipo y área opcional; el código se deriva del nombre.
- **Cultivo:** nombre y unidad de producción (qq, kg, lb, unidad o saco). Crea también el producto de inventario (`producto_agricola`, categoría `cosecha`, misma unidad, `cropId`), porque la cosecha lo necesita. Solo `admin`.
- **Producto:** solo aparece si un cultivo no tiene producto. Solo `admin`.
- **Ciclo activo:** nombre, unidad, cultivo, método, fecha de establecimiento y fecha estimada de cosecha. Crea el ciclo en borrador y lo lleva a `planificado` y `activo`.
- **Comprador:** nombre y tipo. Solo se muestra a `admin`, porque compradores y ventas son de administración.

Inicio, los formularios de cosecha y labor sin ciclo activo y la venta sin compradores enlazan a esta pantalla. Quien no administra ve "Lo crea quien administra la organización." en los pasos de administración.

### D15. Identidad visual: surcos, isotipo, login y entrada a la organización

Ideas tomadas del Figma "EverField · MVP, marca y moodboard" (Jordi) y combinadas con la paleta B, sin cambiar tokens de color, cuerpo de 17 px, controles de 56 px, foco visible ni estados con texto. Solo presentación: el flujo, la API y las pruebas de comportamiento no cambian.

- **`<Surcos tono="oscuro|claro">`** (`design-system/components/Surcos.tsx`): 40 líneas onduladas paralelas, giradas −24°, generadas por código con curvas cuadráticas suaves y un desfase por línea para que no parezcan mecánicas. Trazo de 1.5 px (`vector-effect: non-scaling-stroke`). En oscuro, blanco al 14 % sobre vaina; en claro, flamboyán al 15 % sobre crema. Es decorativo (`aria-hidden`) y tiene una deriva muy lenta (90 s) que se anula con `prefers-reduced-motion: reduce`. El contenedor usa la clase global `surcos-host` (posición y apilado) y pone su propio fondo. Sustituye el degradado repetido del login anterior.
- **`<Isotipo>`** (`components/Isotipo.tsx`): todo el logo pasa por él. Lee `src/assets/isotipo.svg` con `import.meta.glob` (no falla si el archivo falta) y, si no existe, dibuja la flor de flamboyán actual. Para cambiar la marca basta con dejar ese archivo.
- **Login:** fondo crema con surcos claros y la tarjeta del formulario al centro (logo, frase de marca, título y campos), sin la banda vaina ni pétalos decorativos.
- **Entrada a la organización** (`app/OrganizationLoading.tsx`): fondo vaina con surcos, isotipo, "Entrando a {organización}", localidad de la primera finca y rol, y una barra de progreso en estandarte (sesión, organización y catálogo agrícola). Contenedor con `role="status"`. Se muestra mientras cargan esos datos y al menos 600 ms (0 ms en Vitest). El catálogo se precarga sin reintento y un error (por ejemplo 403 para `member`) no bloquea la entrada; una vez dentro, la pantalla no vuelve aunque una pantalla recargue datos. El nombre sale de la lista de organizaciones en caché hasta que responde `GET /organizations/{id}`.

### D2b. Tipografía de interfaz detrás de `--font-ui` (aplicada en D18)

`--font-body` pasa a valer `var(--font-ui)`, y `--font-ui` vale `var(--font-inter)`. Montserrat sigue en títulos (`--font-heading`). Se propone **Atkinson Hyperlegible Next** (`@fontsource/atkinson-hyperlegible-next`, subconjunto latino 400, 600 y 700), ya declarada en `index.css`; el navegador no la descarga mientras ningún estilo la use. Para probarla basta con cambiar en `src/design-system/tokens.css` `--font-ui: var(--font-inter);` por `--font-ui: var(--font-atkinson);`, o hacerlo en DevTools sobre `:root`. Antes de adoptarla hay que revisar con el equipo el ancho de las cifras en tablas y el ajuste de líneas en móvil.

### D16. Inicio en escritorio

Desde 1024 px (`useIsDesktop`, `matchMedia('(min-width: 64rem)')`), el Inicio se compone en dos columnas. En móvil se mantiene la composición anterior, en una columna.

- **Banda vaina con surcos** (región "Ciclo actual", la misma que usan las pruebas): saludo según la hora de Santo Domingo ("Buenas tardes. Así va {finca}"; la finca si hay una sola, si no la organización), una frase de resumen generada de los indicadores sin inventar cifras (si falta un dato, la frase lo dice), el ciclo actual con enlace, Producción y Disponible, y a la derecha "Exportar resumen (Excel)": un enlace del mismo origen a `GET reports/cycles/export?format=xlsx`, que ya existe en `agriculture.v1.json`.
- **Columna principal:** "La cuenta del ciclo" (Ingresos − Costos = Margen en grande, con "Datos insuficientes" y el motivo si falta algo, y el costo por unidad debajo); "En qué se va el dinero", una barra apilada de `costByCategory` con una frase según el peso de la categoría principal ("Casi la mitad se va en insumos") y leyenda con importe y porcentaje; y "Ciclos en curso" en una tabla (`<table>` con encabezados).
- **Columna lateral:** "Pide tu atención", pendientes derivados de los datos (configuración incompleta de `setup`, cultivos sin producto de inventario, producto sin vender, ciclos sin costos), y "Bitácora de la finca", con las últimas labores, cosechas y ventas agrupadas por día ("Hoy", "Ayer", fecha). Las ventas solo se piden con rol `admin`.
- **Colores de series** (`--color-series-1…5`): orden fijo por categoría (insumo, mano de obra, maquinaria, combustible; el resto se agrupa en «Otros gastos»), validado con el script de la guía de visualización sobre blanco: vecinos con ΔE ≥ 8 para daltonismo y ≥ 15 para visión normal. El ámbar queda bajo 3:1, así que la leyenda siempre muestra nombre e importe; la barra es `aria-hidden` y la leyenda es la lista accesible.

### D17. Escritorio a lo ancho en Finca y ciclos, Inventario y Ventas

El contenido llega hasta 1200 px (`--layout-max`). En escritorio, las listas largas se muestran como tablas (`components/TableList.tsx`) y un panel lateral de "Resumen" suma lo que ya muestra la página: fincas, área, unidades y ciclos en curso; productos con existencias e insumos sin saldo; total vendido, número de ventas, comprador principal y última venta. En móvil no cambia nada.

`TableList` mantiene la semántica de lista (`ul` con nombre y una fila enlazada por elemento) con aspecto de tabla: la fila de encabezados es visual y cada celda lleva su encabezado como texto oculto para lectores de pantalla. Así no cambian la navegación por teclado ni las pruebas de comportamiento, que buscan esas listas por nombre en móvil y en escritorio. Las tablas nuevas sin pruebas previas (ciclos del Inicio) usan `<table>`.

Vitest renderiza la composición móvil: jsdom 31 evalúa las media queries con 1024 px, así que `src/test/setup.ts` fija un viewport de 390 px para `matchMedia` (una prueba puede pedir otro ancho con `globalThis.__VIEWPORT_WIDTH__`). La composición de escritorio se comprueba en Playwright (proyecto `escritorio`, con axe en el inicio de sesión y el Inicio) y en `HomeDesktop.test.tsx`.

### D18. Marca y superficies

Ajuste de presentación sobre D15–D17; no cambia flujo, API ni pruebas de comportamiento.

- **Isotipo:** `src/assets/isotipo.svg` es el dibujo entregado por Diseño, sin modificar. `<Isotipo>` lo importa directamente (se retira la estrella) y lo usan el logo de la barra superior (32 px), el inicio de sesión (40 px), la pantalla de carga (64 px) y el favicon (`index.html`). Revisión de tamaño: a 32 px se reconoce bien; a 24 px la flor ocupa unos 19 px y estambres y anteras se vuelven ruido; a 16 px es una mancha. Sobre fondo oscuro las anteras y el disco central (#1E1A17) desaparecen, así que con `onDark` se apoya en un disco blanco. No se redibuja: si se necesita una versión simplificada para 16–24 px, la entrega Diseño.
- **Color oscuro:** `--color-bg-dark` pasa a carbón `#1E1A17` (barra superior de móvil, bandas con surcos, pantalla de carga y cabecera de organizaciones). La vaina queda en `--color-vaina` / `--color-bg-brand-strong` para detalles: subrayado de pestaña activa, marca de la barra inferior, botón de cuenta, sello `brand`, foco y la frase de marca del login. `theme-color` = `#1E1A17`.
- **Superficies:** fondo de página `#FAFAF9`; tarjetas, paneles, hojas y diálogos en blanco con borde 1 px `#E7E5E4` (`--color-border-default`) y el radio actual. El crema (`--color-bg-subtle`) queda solo para avisos (`Notice` de información) y "Pide tu atención" (`<Card tone="aviso">`). Hover y deshabilitado usan `--color-bg-muted` neutro `#F5F5F4`. El login también pasa al fondo de página, con los surcos claros.
- **Tipografía:** `--font-ui: var(--font-atkinson)` en toda la interfaz; Montserrat solo en `h1` (títulos de página), el saludo de la banda y el título de la pantalla de carga, que hacen de título de página, y en el logotipo. Las cifras usan números tabulares (`data`, `td`, `th`, `dd`, `output`, `.tabular`); Atkinson Hyperlegible Next incluye `tnum`. Volver a Inter: poner `var(--font-inter)` en `--font-ui`.
- **Títulos de sección:** se elimina el estilo eyebrow (mayúsculas pequeñas, espaciado y color) y sus tokens. Los títulos de tarjeta usan `--text-section-*` (18/24 px, negrita, `text/primary`, mayúsculas y minúsculas normales). Etiquetas de cifras, encabezados de tabla y sellos de estado pasan a mayúsculas y minúsculas normales.
- **Rojo y naranja:** solo en acciones, enlaces y la cifra del margen (`<Figure accent>`, `--color-text-accent`, 6.6:1 sobre blanco). La barra "En qué se va el dinero" cambia a una paleta sin rojo ni naranja (azul, hoja, morado, turquesa, oliva), validada con el script de dataviz: todas ≥ 3:1 sobre blanco; morado–turquesa queda en ΔE 6.2 para deuteranopia, legal con la separación de 2 px y la leyenda con nombre e importe. La vaina no pasa el validador como serie (demasiado oscura y poco saturada), así que en la barra no se usa.
- **Contraste:** axe sin infracciones en inicio de sesión, Inicio y miembros (móvil y escritorio).

## Risks / Trade-offs

- [Plazo de dos días] → El orden de las tareas pone el recorrido de Playwright en marcha temprano. Si hace falta, primero se recorta labor (6.6) y después las acciones de cambio de rol y desactivación de miembros. Listar y añadir se mantienen.
- [La API agrícola puede cambiar mientras está en memoria] → Los adaptadores (D12) concentran el impacto y `npm run api:check` detecta un contrato nuevo.
- [Escrituras en dos pasos] → Si la confirmación falla, el borrador queda en la API. Las claves se reutilizan en el reintento, así que no se duplica; los borradores no se muestran en las listas. Una labor rechazada al confirmar se cancela antes de crear otra.
- [`farm_manager` sin historial de movimientos] → El detalle de un artículo responde 403 para ese rol. Pendiente en [backend-needs.md](backend-needs.md).
- [Listas con aspecto de tabla en escritorio (D17)] → Conservan la semántica de lista para no tocar las pruebas de comportamiento. Pasar a `<table>` real en Finca, Inventario y Ventas es posible, pero obliga a actualizar las pruebas de Playwright del proyecto `escritorio`.
- [Bitácora sin movimientos manuales] → La bitácora usa labores, cosechas y ventas: los movimientos de inventario que generan ya aparecen como su registro, y el historial de movimientos es solo de administración. Los ajustes manuales quedan fuera hasta que la API ofrezca nombres de artículo en el movimiento.
- [El saldo del movimiento es el del lote] → Cada cosecha entra en su lote, así que el historial muestra el saldo del lote, no el total del artículo. Pendiente en [backend-needs.md](backend-needs.md).
- [Estados del ciclo aún abiertos en el PRD (`cosecha`/`completado`)] → Se muestran los diez estados del DDL. Si el acuerdo cambia, solo cambian el contrato y `domain/labels.ts`.
- [La simulación de las pruebas puede divergir de la API real] → Reproduce solo las reglas que el frontend usa, tomadas del contrato y del código del perfil `integration`; la tarea 7.5 ejecuta el recorrido contra la API real.
- [La API de membresías no expone nombre ni usuario y solo admite añadir por ID] → Limitación aceptada del Alpha: la lista muestra el ID y el alta pide el ID. Pendiente en [backend-needs.md](backend-needs.md).
- [Certificado HTTPS no exportado en una máquina] → Vite arranca por HTTP con un aviso, y el README de `apps/web` explica el paso.
- [Módulos sin API] → Hasta el 12 de diciembre, las rutas agrícolas respondían 404 contra la API real y la interfaz mostraba "No encontrado o sin acceso". Con `agriculture.v1.json` el recorrido ya no lo sufre. **Mejora pendiente (no implementada):** cuando se añadan pantallas de módulos que la API aún no publique, mostrar un estado propio del tipo "Este módulo todavía no está conectado", sin "Cambiar de organización". La forma de detectarlo queda por decidir con Backend.

## Migration Plan

No hay datos ni despliegue que migrar. Para revertir, basta con eliminar `apps/web`. La migración al contrato real se hizo el 12 de diciembre (tareas 8.1 a 8.6): `api:types` apunta a `agriculture.v1.json`, el borrador se retiró, los adaptadores se reescribieron y el modo por defecto de desarrollo pasó a `scenarios`. Cuando Backend publique la versión con PostgreSQL, se regeneran los tipos y se corrigen los adaptadores que la compilación señale.

## Open Questions

- ¿Puede `farm_manager` crear cultivos, productos y compradores y ver movimientos? Hoy la API lo reserva a `admin` (filas de "Intervenciones" en `tasks.md`).
- Nombre exacto en Figma de la variable de hoja `#7A9E4F`. Se confirma al extraer los tokens en la tarea 2.1, sin afectar al valor.

## Coordinación fuera de este cambio

Este cambio no modifica archivos fuera de `apps/web/` y de su carpeta de OpenSpec. Quedan para que el equipo los coordine:

- `define-alpha-frontend-design`: su spec `session-organization-ui` dice "correo y contraseña" (este cambio usa "Usuario"), y su tarea 6.2 (ubicación del frontend y proxy) queda resuelta con `apps/web` y el proxy de D10.
- Pendientes de Backend: ver [backend-needs.md](backend-needs.md).

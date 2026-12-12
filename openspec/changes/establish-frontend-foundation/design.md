# Design

## Context

Motivación y alcance: ver [proposal.md](proposal.md). Requisitos: ver `specs/`.

Estado actual:

- No hay frontend en el repositorio. La raíz contiene la solución .NET (`Everfield.slnx`, `src/Everfield.Api`, `tests`), `docs` y `openspec`. Node 26 y npm 11 están disponibles; pnpm no.
- La API publica identidad, organizaciones y membresías ([contrato](../../../docs/openapi/identity-organizations.v1.yaml)). En el perfil `integration` escucha en `https://localhost:7230` con datos en memoria y las cuentas `productor.demo` (admin en `org-1`, member en `org-2`), `sin-organizaciones.demo` (`user-2`) y `administrador.demo` (admin en `org-2`) ([README](../../../README.md)). Ese modo en memoria admite la gestión de membresías.
- Las membresías exigen rol `admin` en la organización. `Membership` expone `id`, `userId`, `role` (`admin` | `member`) y `active`, sin nombre visible. Alta: `POST` con `userId` y `role` (400, 403, 404, 409). Cambio de rol: `PUT .../role` (409 por cambio concurrente). Desactivación: `DELETE` (204, 409).
- Las cookies son `__Host-Everfield.Session` y `__Host-Everfield.Csrf`, con `Secure` y `SameSite=Lax`. El prefijo `__Host-` exige `Secure`, sin `Domain` y con `Path=/`.
- La sesión solo devuelve `userId`. No hay nombre visible ni permiso de crear organizaciones. Lo que falta de Backend se registra en [backend-needs.md](backend-needs.md).
- El dominio agrícola no tiene API. `implement-functional-alpha` (KAN-26) lo implementará: Xintao y el DBA la migración (tarea 2.1) y el líder de backend las APIs (tarea 2.2). La tarea 1.3 está cerrada: el [contrato del primer bloque](../implement-functional-alpha/first-block-contract.md), confirmado por el PO el 12 de diciembre, fija el ámbito `/api/v1/organizations/{organizationId}/...`, identificadores opacos, Problem Details, una operación explícita de transición con destino y motivo, `en_cosecha` para «Cosecha» y `cerrado` para «Completado» (con `cosechado` como estado previo al cierre), permisos evaluados por finca a través de las unidades y registro de labores habilitado solo con la configuración inicial completa (FR-007). Las rutas y los DTO se documentarán en OpenAPI dentro de la tarea 2.2.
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

### Fuente de diseño

Archivo de Figma `jCmHY5sdyuOpdYUwGbAsHl`, páginas "Prototipo · Móvil (B · Vaina)" (M01 a M28, 390 × 844) y "Prototipo · Escritorio (B · Vaina)" (D01 a D21, 1440 px), con las variables en el modo "Vaina (B)". Las páginas originales en verde quedan como referencia de estructura, no de color.

## Goals / Non-Goals

**Goals:**

- Base reutilizable para las pantallas que faltan del Alpha: tokens, componentes, cliente de API, sesión, estructura de navegación y estados.
- Un recorrido demostrable y probado de extremo a extremo el 14 de diciembre, más la gestión de miembros sobre la API real.
- Un contrato borrador alineado con el DDL y con el contrato del primer bloque, como insumo para la tarea 2.2 de `implement-functional-alpha`. Cuando llegue la API real, el frontend solo debe tocar la ruta del YAML en `api:types`, los tipos generados y los adaptadores.

**Non-Goals:**

- Despliegue en Vercel, PWA, service worker y modo sin conexión con cola de sincronización.
- Alta guiada, crear o editar fincas, unidades, cultivos y ciclos, cambio de estado del ciclo, costos, reportes, importación, crear organización e invitaciones por correo.
- Decidir los DTO definitivos del backend: el borrador es una propuesta, no un acuerdo.
- Permisos finos por sección. Solo existen `admin` y `member`, y en este corte solo Miembros depende del rol.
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
      farm/         fincas, unidades productivas, cultivos y ciclos (solo lectura)
      activities/   labor
      harvests/     cosecha
      inventory/    existencias y movimientos
      sales/        ventas
      */api.ts      consultas y adaptadores DTO → modelo de vista de cada dominio
    lib/            formato (números, monedas, fechas, unidades), borradores
    mocks/          handlers MSW, datos sembrados y escenarios
  contracts/        farm-operations.draft.yaml (borrador propio, insumo para Backend)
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

`npm run api:types` genera `src/api/generated/identity.ts` desde `docs/openapi/identity-organizations.v1.yaml` (solo lectura, propiedad de Backend) y `src/api/generated/farm-operations.ts` desde `apps/web/contracts/farm-operations.draft.yaml`. Los archivos generados se versionan, y `npm run api:check` regenera en un directorio temporal y falla si hay diferencias. Las llamadas usan `openapi-fetch` con `baseUrl: "/api/v1"`. Alternativas descartadas: `fetch` con tipos a mano, que la regla del proyecto prohíbe, y generadores de clientes completos (orval, openapi-generator).

Una capa intermedia del cliente:

- Para métodos distintos de GET, pide `GET /identity/csrf` justo antes de la escritura y añade `X-CSRF-Token`. Aplica también a las escrituras de membresías.
- Para escrituras de operaciones agrícolas, añade `Idempotency-Key`. La genera el formulario al abrirse y después de cada éxito, y se reutiliza en los reintentos.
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

Una guarda de sesión (`GET /identity/session`) protege todo excepto `/iniciar-sesion`. Ante un 401 redirige con `?volver=<ruta>`, y el destino solo se acepta si es una ruta interna que empieza por `/o/` u `/organizaciones`. Una guarda de organización (`GET /organizations/{id}`) protege `/o/:organizationId/*` y deja en contexto el rol propio (`admin` | `member`). La entrada "Miembros" del menú de cuenta y de M21 solo aparece con `admin`. La ruta se protege igualmente con el 403 de la API, sin comprobación propia de permisos en el cliente.

Errores de inicio de sesión: un 409 se trata como éxito y se vuelve a consultar la sesión. Un 429 deshabilita "Entrar" según `Retry-After` o, si no viene, durante 30 s. La barra superior muestra "Tu cuenta" y no ofrece "Crear organización" (necesidades 1 y 3).

### D7. Formularios con React Hook Form y borradores por pestaña

React Hook Form, sin librería de esquemas. Los errores 400 del servidor se aplican con `setError` cuando la clave de `errors` coincide con un campo y, si no, con un Notice. Los formularios de labor, cosecha y venta guardan sus valores en `sessionStorage` bajo `everfield.borrador.<userId>.<organizationId>.<formulario>` y los borran al confirmar, al descartar o al cerrar sesión. Las membresías no guardan borrador: el formulario es de dos campos.

### D8. Contrato borrador `apps/web/contracts/farm-operations.draft.yaml` alineado con el DDL

Es OpenAPI 3.0.3, igual que el de identidad. Usa `info.version: 0.1.0-draft`, reutiliza los esquemas de seguridad y declara `x-status: draft` con el texto "Borrador del frontend. Insumo para la tarea 2.2 de implement-functional-alpha; no es el contrato publicado por Backend". Vive en `apps/web/contracts/` porque este cambio no modifica `docs/openapi`. Si el líder lo adopta, lo publica en `docs/openapi` dentro de la tarea 2.2.

Criterio de nombres: rutas y propiedades en inglés y `camelCase`, como el contrato de identidad (`userId`, `role`). Los valores de estados, tipos, clases y unidades son los literales del DDL, sin traducir. Identificadores opacos (`string`). Cantidades y montos como cadenas decimales (`"15200.0000"`). Fechas `YYYY-MM-DD`. El `ETag` sale de `version_fila`. El actor nunca lo envía el cliente: lo pone el servidor desde la sesión.

Rutas bajo `/organizations/{organizationId}` (en la columna Uso, IU = la pantalla la usa en este corte):

| Método y ruta | Tabla del DDL | Uso |
|---|---|---|
| `GET /units-of-measure` | `unidades_medida` | IU: códigos y nombres de unidades |
| `GET /farms`, `GET /farms/{farmId}` | `fincas` | IU |
| `POST /farms` | `fincas` | Propuesta, sin IU |
| `GET /farms/{farmId}/production-units` | `unidades_productivas` | IU |
| `POST /farms/{farmId}/production-units` | `unidades_productivas` | Propuesta, sin IU |
| `GET /crops`, `POST /crops` | `cultivos`, `variedades_cultivo` | IU (`GET`) / propuesta (`POST`) |
| `GET /cycles?farmId&status`, `GET /cycles/{cycleId}` | `ciclos_produccion`, `unidades_ciclo`, `cultivos_unidad_ciclo` | IU |
| `POST /cycles` | ídem | Propuesta, sin IU |
| `POST /cycles/{cycleId}/status-transitions` | `ciclos_produccion`, `eventos_estado_ciclo` | Propuesta según `first-block-contract.md`: `{ targetStatus, reason? }` con `If-Match`; 409 por transición inválida, 412 por versión |
| `GET /field-activities?cycleId`, `POST /field-activities` | `labores_campo`, `insumos_labor` | IU |
| `GET /harvests?cycleId`, `POST /harvests` | `cosechas`, `lotes_cosecha` | IU |
| `GET /inventory/items`, `GET /inventory/items/{itemId}` | `articulos_catalogo`, `saldos_inventario` | IU, con `ETag` |
| `GET /inventory/items/{itemId}/movements` | `movimientos_inventario` | IU |
| `GET /buyers` | `compradores` | IU |
| `GET /sales`, `POST /sales` | `ventas`, `detalles_venta` | IU; `POST` con `If-Match` del artículo y 412 con el disponible actual |
| `GET /dashboard` | vistas de `04_vistas_y_privilegios.sql` | IU: `value` nullable + `missingReason`, `formula`, `period`, `unit`, `completeness` |

Correspondencia de valores (literales del DDL → etiqueta visible):

| Campo del contrato | Columna del DDL | Valores |
|---|---|---|
| `Cycle.status` | `ciclos_produccion.estado` | `borrador` Borrador · `planificado` Planificado · `programado` Programado · `activo` Activo · `en_cosecha` Cosecha · `cosechado` Cosechado · `suspendido` Suspendido · `cerrado` Completado · `archivado` Archivado · `cancelado` Cancelado |
| `ProductionUnit.unitClass` | `clase_unidad` | `fisica` Física · `logica` Lógica |
| `ProductionUnit.unitType` | `tipo_unidad` (texto libre) | Datos sembrados: `parcela`, `lote`, `sector`, `vivero` |
| `FieldActivity.activityType` | `labores_campo.tipo_labor` | `siembra`, `riego`, `fertilizacion`, `proteccion_cultivo`, `inspeccion`, `mantenimiento`, `cosecha`, `general` |
| `FieldActivity.status` | `labores_campo.estado` | `planificado`, `en_progreso`, `completado`, `confirmado`, `cancelado` |
| `FieldActivity.location` | `unidad_productiva_id` XOR `unidad_ciclo_id` | `productionUnitId` o `cycleUnitId`, exactamente uno |
| `Harvest.harvestType` / `status` | `cosechas.tipo_cosecha` / `estado` | `parcial`, `final` / `borrador`, `pendiente_aprobacion`, `confirmado`, `anulado` |
| `InventoryItem.itemType` | `articulos_catalogo.tipo_articulo` | `insumo`, `producto_agricola`, `doble_proposito` |
| `InventoryMovement.movementType` | `movimientos_inventario.tipo_movimiento` | `entrada_cosecha` Entrada por cosecha, `despacho_venta` Salida por venta, `consumo` Consumo en labor, `merma` Merma, `entrada`, `ajuste_entrada`, `ajuste_salida`, `transferencia_*`, `devolucion_*` |
| `InventoryMovement.sourceType` | `tipo_origen` | `lote_cosecha`, `labor_campo`, `detalle_venta`, `reversion` |
| `Sale.status` / `documentClass` | `ventas.estado` / `clasificacion_documento` | `borrador`, `confirmado`, `cancelado` / `interno_no_fiscal` |
| `unit` (todas las cantidades) | `estandares_medida.codigo` | `m2` m², `ha` ha, `tarea_do` tareas, `kg` kg, `lb` lb, `quintal_do` qq, `l` L, `unidad` unidades, `saco` sacos |

Las etiquetas viven en `src/domain/labels.ts`, tipadas con las uniones generadas del contrato. Si el contrato añade un valor nuevo, la compilación falla hasta etiquetarlo. Las existencias insuficientes responden 409 con Problem Details de tipo `https://everfield.app/problems/insufficient-stock` y la extensión `available`. Las respuestas 401, 403 y 404 reutilizan las del contrato de identidad.

Reglas del primer bloque que afectan a la interfaz: las etiquetas «Cosecha» y «Completado» salen del contrato confirmado por el PO. Los permisos por finca significan que una persona con membresía activa puede recibir 403 o 404 en una finca o ciclo concreto, y las pantallas lo tratan con el estado de página común, sin suponer acceso a todas las fincas. Si la API rechaza una labor porque falta la configuración inicial (FR-007), el formulario muestra el Problem Details con su explicación. El alta guiada queda fuera de este cambio, y los datos sembrados tienen la configuración completa.

### D9. MSW: tres modos y escenarios

`VITE_API_MOCKS` controla la simulación. Solo se lee en desarrollo y pruebas, y el `import()` de `src/mocks` está detrás de `import.meta.env.DEV`:

| Valor | Uso | Identidad, organizaciones y membresías | Operaciones agrícolas |
|---|---|---|---|
| `farm` (por defecto en `npm run dev`) | Demostración local | API real por el proxy | MSW |
| `all` | Playwright por defecto y desarrollo sin .NET | MSW (mismas cuentas, organizaciones e IDs que el README) | MSW |
| `off` | Contra un backend real completo | API real | API real |

Los handlers se escriben con los tipos de `generated/farm-operations.ts`. Datos en memoria por organización, que se reinician al recargar:

- **`org-1` (Finca Los Pinos):** finca "Los Pinos" (Jarabacoa, 40 `tarea_do`); unidades `parcela_norte` (`fisica`, `parcela`) y `vivero` (`logica`, `vivero`); cultivos plátano (`quintal_do`) y aguacate (`unidad`); ciclo `platano_2026` en estado `activo` sobre `parcela_norte`; insumos (fertilizante en `saco`) y un comprador.
- **`org-2` (Cooperativa del Valle):** otros datos, para comprobar el aislamiento.

Reglas simuladas: la cosecha crea un movimiento `entrada_cosecha` con la parte comercializable; la venta crea un `despacho_venta`, rechaza con 409 si no alcanza y deduplica por `Idempotency-Key`; la labor crea `consumo` de insumos; un recurso de otra organización responde 404. En modo `all`, los handlers de membresías replican el contrato (403 para `member`, 409 si el usuario ya es miembro activo).

Escenarios forzados: `?escenario=403|404|412|500|sin-conexion|vacio|lento` o `localStorage["everfield.escenario"]`, con un panel de desarrollo plegable. Solo afectan a rutas simuladas.

### D10. Servidor de desarrollo por HTTPS con el certificado de .NET

Las cookies `__Host-` llevan `Secure`. Vite se sirve por HTTPS con el certificado de desarrollo de .NET exportado una vez:

```powershell
dotnet dev-certs https --export-path apps/web/.cert/localhost.pem --format Pem --no-password
```

`vite.config.ts` usa `.cert/localhost.pem` y `.cert/localhost.key` si existen (la carpeta `.cert/` va en `.gitignore`) y, si no, avisa y arranca por HTTP. El proxy `/api/v1` → `https://localhost:7230` usa `secure: false` y `changeOrigin: false`. Alternativa descartada: `@vitejs/plugin-basic-ssl`, que genera un certificado no confiable.

### D11. Pruebas

- **Vitest + Testing Library (jsdom):** componentes base, `lib/format` y `domain/labels`, adaptadores de cada dominio (DTO de ejemplo → modelo de vista), cliente de API (CSRF antes de escribir, `Idempotency-Key`, Problem Details y red), guardas, formularios de cosecha y venta y la pantalla de miembros contra MSW en Node (`msw/node`).
- **Playwright:** proyectos `movil` (Chromium, 390 × 844) y `escritorio` (Chromium, 1440 × 900); `webServer` con `vite --mode e2e` (`VITE_API_MOCKS=all`). Pruebas:
  - Recorrido: `productor.demo` → `org-1` → inicio → cosecha con merma → entrada en inventario → venta → lista de ventas e inventario descontado.
  - Miembros: en `org-1`, añadir `user-2` como `member`, cambiarle el rol y desactivarlo; en `org-2`, sin la entrada en el menú y 403 por enlace directo.
  - Estados: 401 en el inicio de sesión, sin organizaciones, 404 de organización ajena, 412 en la venta y sin conexión.
  - `@axe-core/playwright` en el inicio de sesión, el inicio y miembros.
- **API real:** con `E2E_API=real`, `E2E_USUARIO` y `E2E_CLAVE`, Playwright usa `npm run dev` (modo `farm`) y ejecuta el recorrido y miembros contra la API local. Las credenciales nunca se escriben en archivos del repositorio.

### D12. Adaptadores entre DTO y pantallas

Cada `features/<dominio>/api.ts` expone hooks de TanStack Query que devuelven modelos de vista definidos en `src/domain` (por ejemplo, `CycleView` con `statusLabel`, `units[].crops[]` y cantidades ya tipadas con su unidad). Las pantallas y componentes nunca importan `generated/*`, y una regla de ESLint (`no-restricted-imports`) lo impide. El adaptador es el único sitio que conoce los nombres de las propiedades del DTO. Cuando el líder de backend publique el contrato definitivo, se reemplaza el YAML, se regeneran los tipos y la compilación señala qué adaptadores ajustar. Las pantallas no cambian mientras el significado de los datos se mantenga. Alternativa descartada: usar directamente los tipos generados en los componentes. Es menos código hoy, pero ata cada pantalla a nombres que todavía no están acordados.

## Risks / Trade-offs

- [Plazo de dos días] → El orden de las tareas pone el recorrido de Playwright en marcha temprano. Si hace falta, primero se recorta labor (6.6) y después las acciones de cambio de rol y desactivación de miembros. Listar y añadir se mantienen.
- [El líder de backend puede elegir otros DTO o rutas en la tarea 2.2] → Los adaptadores (D12) concentran el impacto, y los literales del DDL reducen el riesgo de que cambie el significado.
- [Estados del ciclo aún abiertos en el PRD (`cosecha`/`completado`)] → Se muestran los diez estados del DDL. Si el acuerdo cambia, solo cambian el contrato y `domain/labels.ts`.
- [La simulación puede divergir de las reglas reales (merma, existencias, idempotencia)] → Las reglas simuladas se describen en cada operación del YAML para que el backend las confirme o corrija.
- [La API de membresías no expone nombre ni usuario y solo admite añadir por ID] → Limitación aceptada del Alpha: la lista muestra el ID y el alta pide el ID. Pendiente en [backend-needs.md](backend-needs.md).
- [Certificado HTTPS no exportado en una máquina] → Vite arranca por HTTP con un aviso, y el README de `apps/web` explica el paso.
- [Pantallas agrícolas contra la API real] → Con `VITE_API_MOCKS=off` (o cualquier modo que deje pasar las rutas agrícolas al backend), las rutas de fincas, ciclos, inventario, ventas, labores y panel aún no existen en la API y responden 404. La aplicación muestra entonces el estado genérico "No encontrado o sin acceso", que sugiere un problema de permisos. **Mejora pendiente (no implementada en este cambio):** distinguir ese caso y mostrar un estado propio del tipo "Este módulo todavía no está conectado", sin "Cambiar de organización". La forma de detectarlo (lista de módulos conectados por configuración, o un tipo de problema específico del backend) queda por decidir con Backend cuando publique la API de la tarea 2.2 de `implement-functional-alpha`. Mientras tanto, la demostración usa `npm run dev` (modo `farm`) o `npm run dev:mocks`.

## Migration Plan

No hay datos ni despliegue que migrar. Para revertir, basta con eliminar `apps/web`. Cuando el backend publique la API de operaciones y su contrato en `docs/openapi`: apuntar `api:types` a ese archivo, retirar `apps/web/contracts/farm-operations.draft.yaml`, ejecutar `npm run api:types`, corregir los adaptadores que la compilación señale, cambiar el modo por defecto de desarrollo a `off` y retirar los handlers de los dominios ya reales.

## Open Questions

- ¿Revisará el líder de backend el contrato borrador antes del 14? Si no, se presenta como borrador y la revisión queda como pendiente en [backend-needs.md](backend-needs.md).
- Nombre exacto en Figma de la variable de hoja `#7A9E4F`. Se confirma al extraer los tokens en la tarea 2.1, sin afectar al valor.

## Coordinación fuera de este cambio

Este cambio no modifica archivos fuera de `apps/web/` y de su carpeta de OpenSpec. Quedan para que el equipo los coordine:

- `define-alpha-frontend-design`: su spec `session-organization-ui` dice "correo y contraseña" (este cambio usa "Usuario"), y su tarea 6.2 (ubicación del frontend y proxy) queda resuelta con `apps/web` y el proxy de D10.
- Pendientes de Backend: ver [backend-needs.md](backend-needs.md).

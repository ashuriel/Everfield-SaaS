# Everfield · Aplicación web

Frontend del Functional Alpha de Everfield (KAN-29). React + TypeScript + Vite, con React Router, TanStack Query, React Hook Form, MSW, Vitest y Playwright.

El plan, los requisitos y las decisiones están en [`openspec/changes/establish-frontend-foundation`](../../openspec/changes/establish-frontend-foundation/). Lo que la aplicación necesita de Backend está en [`backend-needs.md`](../../openspec/changes/establish-frontend-foundation/backend-needs.md).

## Requisitos

- Node.js 22 o superior y npm (probado con Node 26 y npm 11).
- Para usar la API real: SDK de .NET 10 y el certificado de desarrollo HTTPS de .NET (`dotnet dev-certs https --check`).

Todos los comandos de este documento se ejecutan en PowerShell desde `apps/web`, salvo que se indique otra carpeta.

## Primera vez

1. Instalar las dependencias exactas del `package-lock.json`:

   ```powershell
   npm ci
   ```

2. Exportar el certificado de desarrollo de .NET para servir Vite por HTTPS. Las cookies de la API (`__Host-Everfield.Session` y `__Host-Everfield.Csrf`) llevan `Secure`, así que el frontend debe servirse por HTTPS:

   ```powershell
   dotnet dev-certs https --export-path .cert/localhost.pem --format Pem --no-password
   ```

   Esto crea `.cert/localhost.pem` y `.cert/localhost.key`. La carpeta `.cert/` está en `.gitignore` y nunca se versiona. Si el navegador no confía en el certificado, ejecuta una vez `dotnet dev-certs https --trust` (pide confirmación en Windows).

   Sin estos archivos, `npm run dev` arranca igual por HTTP y muestra un aviso. En ese caso las cookies `Secure` dependen de que el navegador trate `localhost` como origen seguro.

## Arrancar con la API real

1. En otra terminal, desde la **raíz del repositorio**, arrancar la API en el perfil `integration` (datos en memoria). Los pasos completos y las cuentas de prueba están en el [README principal](../../README.md#integración-local-de-identidad-y-organizaciones):

   ```powershell
   $env:DevelopmentIntegration__Password = Read-Host 'Contraseña local de prueba (12 a 256 caracteres)' -MaskInput
   dotnet run --project src/Everfield.Api --launch-profile integration
   ```

   La API escucha en `https://localhost:7230`.

2. En `apps/web`:

   ```powershell
   npm run dev
   ```

3. Abrir `https://localhost:5173`. El servidor de Vite reenvía `/api/v1/*` a `https://localhost:7230`, conservando el origen del frontend para que las cookies queden ligadas a él. El código del navegador solo usa rutas relativas `/api/v1`.

Comprobación rápida del proxy, con la API arrancada:

```powershell
curl.exe -sk https://localhost:5173/api/v1/identity/csrf
```

Debe responder `200` con `{"token":"..."}`.

Cuentas de prueba del modo en memoria (con la contraseña configurada en el paso 1):

| Usuario | Organizaciones |
|---|---|
| `productor.demo` | `org-1` (admin), `org-2` (member) |
| `administrador.demo` | `org-2` (admin) |
| `sin-organizaciones.demo` (`user-2`) | ninguna |

## Comandos

| Comando | Qué hace | Estado |
|---|---|---|
| `npm run dev` | Servidor de desarrollo en `https://localhost:5173` con proxy a la API. Modo de simulación `farm`. | Disponible |
| `npm run dev:mocks` | Igual, pero con todo simulado (modo `all`), sin backend .NET. | Disponible |
| `npm run dev:e2e` | Servidor para Playwright en `http://localhost:5180` (HTTP, modo `all`). | Disponible |
| `npm run build` | Comprueba tipos y compila para producción en `dist/`. La compilación no incluye MSW ni datos simulados. | Disponible |
| `npm run preview` | Sirve `dist/` localmente. | Disponible |
| `npm run typecheck` | Solo comprobación de tipos. | Disponible |
| `npm run lint` | ESLint. | Disponible |
| `npm test` | Pruebas de Vitest una vez (`npm run test:watch` para modo vigilancia). | Disponible |
| `npm run e2e` | Pruebas de Playwright en móvil (390 × 844) y escritorio (1440 × 900). Arranca `dev:e2e` si no está en marcha. Ver "Pruebas de extremo a extremo". | Disponible |
| `npm run api:types` | Genera los tipos de `src/api/generated/` desde `../../docs/openapi/identity-organizations.v1.yaml` (solo lectura) y `contracts/farm-operations.draft.yaml`. Los archivos generados se versionan. | Disponible |
| `npm run api:check` | Falla si los tipos generados no corresponden a los contratos e indica cómo regenerarlos. | Disponible |
| `npm run contract:check` | Valida el contrato borrador con Redocly, comprueba que cada operación declara 401, 403 y 404 y compara sus enums con las restricciones `CHECK` del DDL (`../../docs/db/sql`, solo lectura). | Disponible |

TypeScript está fijado en `~6.0` porque `typescript-eslint` todavía no admite TypeScript 7.

## Pruebas de extremo a extremo

`npm run e2e` ejecuta `e2e/` en los proyectos `movil` y `escritorio`:

- `arranque`: la aplicación pide iniciar sesión; barra inferior en móvil y barra superior en escritorio.
- `recorrido`: login → organización `admin` → inicio → cosecha con merma → inventario → venta → lista de ventas e inventario descontado.
- `miembros`: añadir `user-2`, cambiarle el rol y desactivarlo; en la organización `member`, sin "Miembros" y 403 por enlace directo.
- `estados`: 401 en el inicio de sesión, sin organizaciones, 404 de organización ajena, 412 en la venta, sin conexión con el formulario conservado y revisión con axe (WCAG 2.2 AA, sin infracciones serias ni de contraste) del inicio de sesión, el inicio y miembros.

Navegador: en Windows se usa Microsoft Edge instalado (`E2E_CANAL=msedge` por defecto; `E2E_CANAL=chrome` para Chrome). En otros sistemas, `npx playwright install chromium` una vez.

**Contra la API real** (tarea 7.5): arranca la API con el perfil `integration` (ver "Arrancar con la API real"), cierra cualquier `npm run dev` y, en `apps/web`, sin escribir la contraseña en el historial:

```powershell
$env:E2E_API = 'real'; $env:E2E_USUARIO = 'productor.demo'; $env:E2E_CLAVE = Read-Host -MaskInput 'Contraseña'
npm run e2e -- --grep "recorrido|miembros"
Remove-Item Env:E2E_API, Env:E2E_USUARIO, Env:E2E_CLAVE
```

En ese modo Playwright arranca `npm run dev` (HTTPS, puerto 5173): identidad, organizaciones y miembros van a la API y lo agrícola sigue simulado. `miembros` escribe en la API de integración (añade y desactiva `user-2`), así que solo se repite tras reiniciarla. Los casos de `estados` y la comprobación de estructura se omiten porque dependen de las cuentas y escenarios simulados.

## Modos de simulación (`VITE_API_MOCKS`)

El modo se fija por archivo de Vite (`.env.development`, `.env.mocks`, `.env.e2e`) y solo se lee en desarrollo y pruebas:

| Valor | Comando | Identidad, organizaciones y membresías | Operaciones agrícolas |
|---|---|---|---|
| `farm` | `npm run dev` | API real por el proxy | MSW |
| `all` | `npm run dev:mocks`, `npm run dev:e2e` | MSW (mismas cuentas e IDs que la API en memoria) | MSW |
| `off` | `npm run dev` con `VITE_API_MOCKS=off` en `.env.development.local` | API real | API real |

Las operaciones agrícolas se simulan a partir del contrato borrador [`contracts/farm-operations.draft.yaml`](contracts/), un insumo para la tarea 2.2 de `implement-functional-alpha`. No es el contrato publicado por Backend. Los handlers están en `src/mocks/` y usan los tipos generados del contrato.

El service worker de MSW (`dev-public/mockServiceWorker.js`) solo lo sirve el servidor de desarrollo: `npm run build` publica `public/`, que no lo contiene, y el código de `src/mocks` queda detrás de `import.meta.env.DEV`.

Reglas simuladas: la cosecha crea un movimiento `entrada_cosecha` con la parte comercializable; la venta crea un `despacho_venta`, responde 409 con `available` si no alcanza, 412 si el `If-Match` no coincide con el `ETag` del artículo y deduplica por `Idempotency-Key`; la labor crea un `consumo` por insumo; toda escritura sin `X-CSRF-Token` responde 400; un recurso de otra organización responde 404.

### Inicio de sesión simulado (modo `all`)

Mismas cuentas e IDs que la API en memoria (`productor.demo` = `user-1`, `sin-organizaciones.demo` = `user-2`, `administrador.demo` = `user-3`). No hay contraseñas reales en el repositorio:

- Cualquier contraseña no vacía entra, salvo `incorrecta`, que responde 401.
- Cinco 401 seguidos bloquean el inicio de sesión 30 segundos (429 con `Retry-After`).
- Con una sesión abierta, un nuevo inicio de sesión responde 409.
- La sesión vive en `sessionStorage` de la pestaña. Las membresías replican la API: 403 para `member`, 409 si la persona ya es miembro activo y 400 si el usuario no existe.

### Datos sembrados

- `org-1` (Finca Los Pinos): finca "Los Pinos" (Jarabacoa, 40 tareas), unidades `parcela_norte` (física, parcela) y `vivero` (lógica, vivero), cultivos plátano (`quintal_do`) y aguacate (`unidad`), ciclo `platano_2026` activo con una cosecha previa de 12 qq comercializables, fertilizante 15-15-15 (18 sacos) y dos compradores. Sin ventas: el panel muestra "Datos insuficientes" en ingresos y margen.
- `org-2` (Cooperativa del Valle): finca "El Valle" (Constanza), ciclo de papa `en_cosecha` sin cosechas, para comprobar el aislamiento entre organizaciones.

Los datos viven en memoria y vuelven al estado inicial al recargar la página.

### Escenarios forzados

Solo con simulación activa: añadir `?escenario=403|404|412|500|sin-conexion|vacio|lento` a la URL o guardar el valor en `localStorage["everfield.escenario"]`. El panel de desarrollo plegable (abajo a la izquierda) permite elegirlos durante la demostración.

Afectan a las rutas simuladas con ámbito de organización: las agrícolas siempre y las de membresías en el modo `all`. `412` solo afecta a las escrituras, `vacio` devuelve listas vacías y un panel sin ciclo, y `lento` retrasa 2 segundos cada respuesta.

## Pantallas y rutas

Todas las rutas con datos de una organización van bajo `/o/:organizationId`. Fuera de ella:
`/iniciar-sesion` (acepta `?volver=` solo hacia `/o/…` u `/organizaciones`) y `/organizaciones`
(selector; `?cambiar=1` lo muestra aunque haya una sola organización).

| Ruta bajo `/o/:organizationId` | Pantalla | Datos |
|---|---|---|
| (índice) | Inicio: ciclo activo y cifras del panel | simulación |
| `finca`, `fincas/:farmId`, `ciclos/:cycleId` | Finca y ciclos, detalle de finca, detalle del ciclo | simulación |
| `registrar/labor`, `registrar/cosecha` | Formularios de labor y cosecha | simulación |
| `inventario`, `inventario/:itemId` | Inventario y movimientos (`#mov-<id>`) | simulación |
| `ventas`, `ventas/nueva` | Ventas y nueva venta | simulación |
| `cuenta` | Cuenta y organización, cerrar sesión | API real |
| `miembros` | Miembros (solo `admin`) | API real |

Los formularios guardan un borrador en `sessionStorage` de la pestaña y lo descartan al confirmar,
al pulsar "Descartar" o al cerrar sesión.

## Probar en el navegador

**Contra la API local** (identidad, organizaciones y miembros reales; lo agrícola necesita `npm run dev:mocks`):

1. En una terminal, desde la raíz del repo, guarda la contraseña de integración sin escribirla en el historial y arranca la API:
   `$env:DevelopmentIntegration__Password = Read-Host -MaskInput "Contraseña"` y luego
   `dotnet run --project src/Everfield.Api --launch-profile integration`.
2. En otra terminal, en `apps/web`: `npm run dev` y abre `https://localhost:5173`.
3. Entra con `productor.demo` y la contraseña de integración: el selector muestra dos organizaciones.
   Prueba "Cuenta" → "Miembros" en la organización `admin` y el 403 en la `member`.

**Con simulación** (`npm run dev:mocks`, todo en el navegador):

1. En `apps/web`: `npm run dev:mocks` y abre `https://localhost:5173` en Chrome o Edge
   (el service worker de MSW necesita un certificado de confianza; ver "Primera vez").
2. Entra con `productor.demo` y cualquier contraseña distinta de `incorrecta`.
3. Recorrido: Finca Los Pinos → Registrar → Cosecha (por ejemplo 10 qq: 9 comercializables y 1 de merma con motivo)
   → "Ver la entrada por cosecha" → Registrar → Venta → Ventas. Recargar la página reinicia los datos.

## Problemas frecuentes

- **Aviso "No se encontró .cert/localhost.pem"**: falta el paso 2 de "Primera vez".
- **`502` o `ECONNREFUSED` en `/api/v1/...`**: la API no está arrancada en `https://localhost:7230`.
- **`Port 5173 is in use`**: el servidor usa un puerto fijo (`strictPort`). Cierra la otra instancia de Vite.
- **El inicio de sesión no conserva la sesión**: comprueba que abriste `https://localhost:5173` y no la versión por HTTP.

## Demostración

Resultados de la verificación contra la API real (tarea 7.5): pendiente de ejecutar por el equipo.

Prueba manual del inicio de sesión contra la API real (12 dic 2026, por el equipo): entra, muestra las dos organizaciones y Miembros funciona.

Para completar la tarea 7.5, anotar aquí con fecha:

1. Resultado de `E2E_API=real npm run e2e -- --grep "recorrido|miembros"` (ver "Pruebas de extremo a extremo").
2. Prueba manual en Chrome por `https://localhost:5173` con DevTools abiertas:
   - Application → Cookies: las cookies de sesión y antifalsificación llevan el prefijo `__Host-`, con `Secure` y `Path=/`.
   - Network: `POST /api/v1/identity/login`, `POST /api/v1/identity/logout` y las escrituras de `/memberships` envían `X-CSRF-Token`.
   - Network: `GET /api/v1/identity/session` responde con `Cache-Control: no-store`.

Guion de la demostración (tarea 7.6):

1. `npm run dev` con la API en el perfil `integration`: iniciar sesión, elegir organización, Cuenta → Miembros (añadir, cambiar rol).
2. Mismo servidor: Inicio → Registrar cosecha con merma → "Ver la entrada por cosecha" → Registrar venta → Ventas → Inventario.
3. Panel de simulación (abajo a la izquierda): mostrar `412` en una venta y `sin-conexion` con el formulario conservado.
4. Entregar `contracts/farm-operations.draft.yaml` y `../../openspec/changes/establish-frontend-foundation/backend-needs.md` al líder de backend y registrarlo en KAN-29.

Limitación conocida: con la API real sin simulación agrícola (`VITE_API_MOCKS=off`), las pantallas agrícolas muestran "No encontrado o sin acceso" porque esas rutas aún no existen en el backend (mejora pendiente en `design.md`, Risks).

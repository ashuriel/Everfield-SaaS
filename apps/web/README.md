# Everfield · Aplicación web

Frontend del Functional Alpha de Everfield (KAN-29). React + TypeScript + Vite, con React Router, TanStack Query, React Hook Form, MSW, Vitest y Playwright.

El plan, los requisitos y las decisiones están en [`openspec/changes/establish-frontend-foundation`](../../openspec/changes/establish-frontend-foundation/). Lo que la aplicación necesita de Backend está en [`backend-needs.md`](../../openspec/changes/establish-frontend-foundation/backend-needs.md).

## Cómo correrlo (paso a paso)

Para quien lo ejecuta por primera vez en Windows. Cada bloque se copia tal cual en PowerShell.

**1. Requisitos.** Node.js 22 o superior (`"engines": { "node": ">=22" }` en `package.json`; no hay `.nvmrc`; probado con Node 26), SDK de .NET 10 y Git. Si falta alguno:

```powershell
winget install OpenJS.NodeJS.LTS
```

```powershell
winget install Microsoft.DotNet.SDK.10
```

```powershell
winget install Git.Git
```

Comprueba con `node -v`, `dotnet --version` y `git --version` en una terminal nueva.

**2. Clonar y cambiar a la rama `test`.**

```powershell
git clone https://github.com/ashuriel/Everfield-SaaS.git
```

```powershell
cd Everfield-SaaS; git switch test
```

**3. Instalar dependencias.**

```powershell
cd apps/web; npm ci
```

**4. Certificado HTTPS local (solo la primera vez).** Detalle en [Primera vez](#primera-vez), paso 2. Desde `apps/web`:

```powershell
dotnet dev-certs https --trust
```

```powershell
dotnet dev-certs https --export-path .cert/localhost.pem --format Pem --no-password
```

**5. Terminal 1: la API.** Desde la raíz del repositorio (`Everfield-SaaS`). La contraseña es local, la eliges tú y debe tener **12 caracteres o más** (máximo 256). No se muestra al escribirla ni queda en el historial.

PowerShell 7 (`$PSVersionTable.PSVersion` empieza por 7):

```powershell
$env:PostgresIdentity__Enabled = 'false'
$env:DevelopmentIntegration__Password = Read-Host 'Contraseña local (12 a 256 caracteres)' -MaskInput
dotnet run --project src/Everfield.Api --launch-profile integration
```

Windows PowerShell 5.1 (no tiene `-MaskInput`):

```powershell
$env:PostgresIdentity__Enabled = 'false'
$clave = Read-Host 'Contraseña local (12 a 256 caracteres)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($clave)
$env:DevelopmentIntegration__Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); Remove-Variable clave, bstr
dotnet run --project src/Everfield.Api --launch-profile integration
```

Deja esa terminal abierta: la API escucha en `https://localhost:7230`. Al terminar, `Ctrl+C` y `Remove-Item Env:DevelopmentIntegration__Password`.

**6. Terminal 2: la web.** En `apps/web`:

```powershell
npm run dev
```

Abre `https://localhost:5173` (con `https`).

**7. Entrar y configurar.** Usuario `productor.demo` y la contraseña del paso 5. Elige **Finca Los Pinos**. La organización empieza vacía: en Inicio pulsa "Completar la configuración" y crea finca, unidad productiva, cultivo (con su unidad, por ejemplo quintales), ciclo activo y comprador. Otras cuentas en [Arrancar con la API real](#arrancar-con-la-api-real).

**8. Recorrido de prueba.** Registrar → Cosecha (por ejemplo 10 qq: 8.5 comercializables y 1.5 de merma) → Registrar → Venta con el producto y el comprador creados → Ventas → Inicio, que ya muestra producción, disponible e ingresos; lo que falte aparece como "Datos insuficientes" con su motivo. Más pasos en [Probar en el navegador](#probar-en-el-navegador).

**9. Sin backend (datos simulados).** Solo hace falta el paso 3:

```powershell
npm run dev:e2e
```

Abre `http://localhost:5180` y entra con `productor.demo` y cualquier contraseña (salvo `incorrecta`). Los datos ya vienen sembrados y vuelven al inicio al recargar. Ver [Inicio de sesión simulado](#inicio-de-sesión-simulado-modo-all) y [Datos sembrados](#datos-sembrados-solo-modo-all).

**10. Problemas comunes** (más en [Problemas frecuentes](#problemas-frecuentes)):

- **Puerto ocupado** (`Port 5173 is in use` o la API no arranca en 7230): ya hay otra instancia abierta; ciérrala con `Ctrl+C` en su terminal. Para ver qué proceso usa el puerto: `Get-NetTCPConnection -LocalPort 5173 | Select-Object OwningProcess`.
- **`The development password must contain 12 to 256 characters.`**: la contraseña del paso 5 es corta. Vuelve a ejecutar el bloque del paso 5 con una de 12 o más.
- **`ECONNREFUSED` o `502` en `/api/v1/...`**: la API no está corriendo. Revisa la terminal 1.
- **Todo vacío tras reiniciar la API**: el modo `integration` guarda todo en memoria. Repite la configuración del paso 7.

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

Toda la API es real: identidad, organizaciones, miembros y operaciones agrícolas (`docs/openapi/agriculture.v1.json`). La organización empieza vacía; la pantalla "Configuración inicial" crea lo mínimo para el recorrido (ver "Probar en el navegador").

Cuentas de prueba del modo en memoria (con la contraseña configurada en el paso 1):

| Usuario | Organizaciones |
|---|---|
| `productor.demo` | `org-1` (admin), `org-2` (member) |
| `administrador.demo` | `org-2` (admin) |
| `sin-organizaciones.demo` (`user-2`) | ninguna |

## Comandos

| Comando | Qué hace | Estado |
|---|---|---|
| `npm run dev` | Servidor de desarrollo en `https://localhost:5173` con proxy a la API real. MSW solo responde los escenarios forzados (modo `scenarios`). | Disponible |
| `npm run dev:e2e` | Servidor para Playwright en `http://localhost:5180` (HTTP, modo `all`). | Disponible |
| `npm run build` | Comprueba tipos y compila para producción en `dist/`. La compilación no incluye MSW ni datos simulados. | Disponible |
| `npm run preview` | Sirve `dist/` localmente. | Disponible |
| `npm run typecheck` | Solo comprobación de tipos. | Disponible |
| `npm run lint` | ESLint. | Disponible |
| `npm test` | Pruebas de Vitest una vez (`npm run test:watch` para modo vigilancia). | Disponible |
| `npm run e2e` | Pruebas de Playwright en móvil (390 × 844) y escritorio (1440 × 900). Arranca `dev:e2e` si no está en marcha. Ver "Pruebas de extremo a extremo". | Disponible |
| `npm run api:types` | Genera los tipos de `src/api/generated/` desde `../../docs/openapi/identity-organizations.v1.yaml` y `../../docs/openapi/agriculture.v1.json` (solo lectura). Los archivos generados se versionan. | Disponible |
| `npm run api:check` | Falla si los tipos generados no corresponden a los contratos e indica cómo regenerarlos. | Disponible |

TypeScript está fijado en `~6.0` porque `typescript-eslint` todavía no admite TypeScript 7.

## Pruebas de extremo a extremo

`npm run e2e` ejecuta `e2e/` en los proyectos `movil` y `escritorio`:

- `arranque`: la aplicación pide iniciar sesión; barra inferior en móvil y barra superior en escritorio.
- `recorrido`: login → organización `admin` → inicio → cosecha con merma → inventario → venta → lista de ventas e inventario descontado.
- `miembros`: añadir `user-2`, cambiarle el rol y desactivarlo; en la organización `member`, sin "Miembros" y 403 por enlace directo.
- `estados`: 401 en el inicio de sesión, sin organizaciones, 404 de organización ajena, 412 en la venta, sin conexión con el formulario conservado y revisión con axe (WCAG 2.2 AA, sin infracciones serias ni de contraste) del inicio de sesión, el inicio y miembros.

Navegador: en Windows se usa Microsoft Edge instalado (`E2E_CANAL=msedge` por defecto; `E2E_CANAL=chrome` para Chrome). En otros sistemas, `npx playwright install chromium` una vez.

**Contra la API real** (tarea 7.5): arranca la API con el perfil `integration` (ver "Probar en el navegador"), completa una vez la configuración inicial de `org-1` desde la aplicación, cierra cualquier `npm run dev` y, en `apps/web`, sin escribir la contraseña en el historial:

```powershell
$env:E2E_API = 'real'; $env:E2E_USUARIO = 'productor.demo'; $env:E2E_CLAVE = Read-Host -MaskInput 'Contraseña'
npm run e2e -- --grep "recorrido|miembros"
Remove-Item Env:E2E_API, Env:E2E_USUARIO, Env:E2E_CLAVE
```

En ese modo Playwright arranca `npm run dev` (HTTPS, puerto 5173) y toda la API es real. El recorrido registra una cosecha y una venta de verdad y solo comprueba las cifras que no dependen de los datos previos. `miembros` escribe en la API de integración (añade y desactiva `user-2`), así que solo se repite tras reiniciarla. Los casos de `estados` y la comprobación de estructura se omiten porque dependen de las cuentas y escenarios simulados.

## Modos de simulación (`VITE_API_MOCKS`)

MSW queda solo para pruebas y escenarios forzados. El modo se fija por archivo de Vite (`.env.development`, `.env.e2e`) y solo se lee en desarrollo y pruebas:

| Valor | Comando | Qué responde MSW |
|---|---|---|
| `scenarios` | `npm run dev` | Solo el escenario forzado activo (403, 412, sin conexión…); todo lo demás va a la API real |
| `all` | `npm run dev:e2e` (Playwright) y Vitest | Toda la API, con el contrato real y las mismas cuentas e IDs que la API en memoria |
| `off` | `npm run dev` con `VITE_API_MOCKS=off` en `.env.development.local` | Nada, ni el panel de desarrollo |

Los handlers de `src/mocks/` (`agriDb.ts`, `agriHandlers.ts`) usan los tipos generados de `agriculture.v1.json` y reproducen las reglas que usa la interfaz: recursos `{ id, version, data }`, unidades de medida por id, cosecha y venta en borrador + confirmación con `Idempotency-Key` e `If-Match` (428 sin él, 412 si cambió la versión), saldos por lote, 409 de existencias con `available` como `Quantity`, labores con insumos de `activity-inputs`, `GET setup` y 403 en las rutas agrícolas para `member`. Toda escritura sin `X-CSRF-Token` responde 400.

El service worker de MSW (`dev-public/mockServiceWorker.js`) solo lo sirve el servidor de desarrollo: `npm run build` publica `public/`, que no lo contiene, y el código de `src/mocks` queda detrás de `import.meta.env.DEV`.

### Inicio de sesión simulado (modo `all`)

Mismas cuentas e IDs que la API en memoria (`productor.demo` = `user-1`, `sin-organizaciones.demo` = `user-2`, `administrador.demo` = `user-3`). No hay contraseñas reales en el repositorio:

- Cualquier contraseña no vacía entra, salvo `incorrecta`, que responde 401.
- Cinco 401 seguidos bloquean el inicio de sesión 30 segundos (429 con `Retry-After`).
- Con una sesión abierta, un nuevo inicio de sesión responde 409.
- La sesión vive en `sessionStorage` de la pestaña. Las membresías replican la API: 403 para `member`, 409 si la persona ya es miembro activo y 400 si el usuario no existe.

### Datos sembrados (solo modo `all`)

- `org-1` (Finca Los Pinos, `productor.demo` admin): finca "Los Pinos" (Jarabacoa, 40 tareas), unidades `parcela_norte` (física, parcela) y `vivero` (lógica, vivero), cultivos plátano (`quintal_do`) y aguacate (`unidad`, sin producto de inventario), ciclo `platano_2026` activo con una cosecha confirmada (13 qq, 12 comercializables), fertilizante 15-15-15 (18 sacos), un costo de RD$ 3,700 y dos compradores. Sin ventas: el panel muestra "Datos insuficientes" en ingresos.
- `org-2` (Cooperativa del Valle, `administrador.demo` admin): ciclo de papa `en_cosecha` sin cosechas y un costo, para el costo por unidad sin cosecha. `productor.demo` es `member` y recibe 403 en lo agrícola.
- `localStorage["everfield.datos"] = "vacio"` crea las organizaciones vacías, como la API real, para probar la configuración inicial.

Los datos viven en memoria y vuelven al estado inicial al recargar la página.

### Escenarios forzados

Con `npm run dev` (modo `scenarios`) o en pruebas: añadir `?escenario=403|404|412|500|sin-conexion|vacio|lento` a la URL o guardar el valor en `localStorage["everfield.escenario"]`. El panel de desarrollo plegable (abajo a la izquierda) permite elegirlos durante la demostración.

Afectan a todas las rutas con ámbito de organización (agrícolas y membresías), también delante de la API real; sin escenario, la solicitud sigue a la API. `412` solo afecta a las escrituras, `vacio` devuelve listas vacías y un panel sin indicadores, y `lento` retrasa 2 segundos cada respuesta.

## Pantallas y rutas

Todas las rutas con datos de una organización van bajo `/o/:organizationId`. Fuera de ella:
`/iniciar-sesion` (acepta `?volver=` solo hacia `/o/…` u `/organizaciones`) y `/organizaciones`
(selector; `?cambiar=1` lo muestra aunque haya una sola organización).

| Ruta bajo `/o/:organizationId` | Pantalla | Datos |
|---|---|---|
| (índice) | Inicio: ciclo activo y cifras del panel | API real |
| `configurar` | Configuración inicial: qué falta (`GET setup`) y altas mínimas | API real |
| `finca`, `fincas/:farmId`, `ciclos/:cycleId` | Finca y ciclos, detalle de finca, detalle del ciclo | API real |
| `registrar/labor`, `registrar/cosecha` | Formularios de labor y cosecha | API real |
| `inventario`, `inventario/:itemId` | Inventario y movimientos (`#mov-<id>`; solo `admin`) | API real |
| `ventas`, `ventas/nueva` | Ventas y nueva venta (solo `admin`) | API real |
| `cuenta` | Cuenta y organización, cerrar sesión | API real |
| `miembros` | Miembros (solo `admin`) | API real |

Los formularios guardan un borrador en `sessionStorage` de la pestaña y lo descartan al confirmar,
al pulsar "Descartar" o al cerrar sesión.

## Probar en el navegador

**Contra la API real** (recorrido completo):

1. En una terminal, desde la raíz del repo, guarda la contraseña de integración sin escribirla en el historial y arranca la API:
   `$env:DevelopmentIntegration__Password = Read-Host -MaskInput "Contraseña"` y luego
   `dotnet run --project src/Everfield.Api --launch-profile integration`.
2. En otra terminal, en `apps/web`: `npm run dev` y abre `https://localhost:5173`.
3. Entra con `productor.demo` y elige "Finca Los Pinos" (`org-1`, Administrador).
4. Inicio muestra "Todavía no hay un ciclo en curso" → "Completar la configuración". Crea finca, unidad productiva,
   cultivo (con su unidad de producción, por ejemplo quintales; se crea también el producto), ciclo activo y comprador.
5. Registrar → Cosecha (por ejemplo 10 qq: 8.5 comercializables y 1.5 de merma con motivo y destino)
   → "Ver la entrada por cosecha" → Registrar → Venta → Ventas → Inventario. Registrar → Labor consume los insumos de prueba de la finca.
6. Cuenta → Miembros: añadir `user-2` como "Encargado de finca". En `org-2`, donde `productor.demo` es `member`, lo agrícola responde "Sin permiso".

La API guarda los datos en memoria: al reiniciarla, la organización vuelve a estar vacía.

**Escenarios forzados**: con el mismo `npm run dev`, el panel de desarrollo (abajo a la izquierda) fuerza `412` en una venta o `sin-conexion` con el formulario conservado.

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
2. Configuración inicial desde Inicio: finca, unidad productiva, cultivo, ciclo activo y comprador.
3. Registrar cosecha con merma → "Ver la entrada por cosecha" → Registrar venta → Ventas → Inventario → Inicio con las cifras.
4. Panel de desarrollo (abajo a la izquierda): mostrar `412` en una venta y `sin-conexion` con el formulario conservado.
5. Entregar `../../openspec/changes/establish-frontend-foundation/backend-needs.md` al líder de backend y registrarlo en KAN-29.

Limitaciones conocidas con la API real: el historial de movimientos y las ventas son solo de administración (`farm_manager` ve "Sin permiso" en el detalle de un artículo), el saldo de cada movimiento es el del lote y no el del artículo, y la referencia de venta se deriva del ID. Ver `backend-needs.md`.

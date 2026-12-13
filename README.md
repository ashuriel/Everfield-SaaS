# Everfield

## Ejecutar el backend

Desde la raíz del repositorio, con el SDK de .NET 10 instalado:

```powershell
dotnet restore Everfield.slnx
dotnet run --project src/Everfield.Api -- --urls http://localhost:5187
```

El perfil local inicia el backend en Development. El estado está disponible en
`http://localhost:5187/api/v1/status` y el contrato OpenAPI en
`http://localhost:5187/openapi/v1.json`. El documento generado se publica
solo en Development y refleja las rutas habilitadas al arrancar.

### Qué contrato usar

| Perfil | Operaciones disponibles | Contrato |
| --- | --- | --- |
| Sin identidad configurada | `GET /api/v1/status` | Documento del host |
| [Demo HTTPS en memoria](#integración-local-de-identidad-y-organizaciones) | Estado, sesión, organizaciones de prueba, membresías y agricultura | [Identidad y organizaciones](docs/openapi/identity-organizations.v1.yaml) y [agricultura](docs/openapi/agriculture.v1.json) |
| [PostgreSQL](#probar-identidad-persistente) | Estado, sesión, organizaciones, membresías, estructura agrícola, alcances, ciclos, labores, cosechas, inventario, costos, ventas, panel y exportaciones | [Identidad y organizaciones](docs/openapi/identity-organizations.v1.yaml) y las operaciones habilitadas del [contrato agrícola](docs/openapi/agriculture.v1.json) |

Al importar el YAML de identidad, usa como servidor la URL del host con
`/api/v1`. Para el JSON agrícola usa la raíz del host, pues las rutas ya
incluyen ese prefijo. En ambos casos conserva las cookies de la misma sesión.
El perfil PostgreSQL prevalece si se configuran ambos. Las pruebas de
identidad en Azure y Neon cubren la base inicial. La verificación de los
flujos agrícolas se detalla en [KAN-26, entrega 5.1](openspec/changes/implement-functional-alpha/tasks.md#evidencia-local-de-51).

## Ejecutar las pruebas

```powershell
dotnet test Everfield.slnx
```

Las pruebas de la infraestructura HTTP usan ASP.NET TestHost. El host y estas
pruebas pueden ejecutarse antes de que esté disponible PostgreSQL.

## Validar la migración inicial de PostgreSQL

Con Docker iniciado, ejecutar la suite contra un PostgreSQL 17 desechable:

```powershell
$env:EVERFIELD_TEST_POSTGRES = '1'
dotnet test Everfield.slnx
Remove-Item Env:EVERFIELD_TEST_POSTGRES
```

Las pruebas ejecutan `00_roles_neon.sql` y luego habilitan el inicio de sesión
de los roles de migración y aplicación con contraseñas temporales distintas
en el contenedor desechable. `FunctionalAlphaBaselineTests` verifica las
ocho tablas iniciales y carga dos veces los mismos datos QA. Alice es
administradora en A y miembro en B. Bob administra B y carece de membresía
en A. Los datos agrícolas de KAN-24 se incorporarán tras las migraciones
de las tablas que requieren.

El [script idempotente de revisión](docs/db/sql/EF_InitialIdentity_Idempotent.sql)
se genera desde la migración EF Core. Para regenerarlo, usar `dotnet-ef` 10.0.15
y una configuración local `ConnectionStrings:Everfield`:

```powershell
dotnet ef migrations script --idempotent --project src/Everfield.Api --output docs/db/sql/EF_InitialIdentity_Idempotent.sql -- --environment Development
```

Para el entorno compartido, DBA revisa el script contra KAN-23, comprueba que
los roles de Neon ya estén aprovisionados y aplica el SQL aprobado con
`migrador_bd` en el endpoint directo. La API usa `app_ejecucion` mediante
el endpoint pooled. El arranque de la API no aplica migraciones.

## Probar identidad persistente

En una base local de pruebas con la migración inicial aplicada, guardar la
conexión del rol de aplicación en `ConnectionStrings:Everfield` mediante
User Secrets. Desde la raíz del repositorio, aprovisionar una cuenta sintética
y arrancar la API por HTTPS:

```powershell
dotnet run --project src/Everfield.Api --no-launch-profile -- --create-test-user usuario.demo
$env:PostgresIdentity__Enabled = 'true'
dotnet run --project src/Everfield.Api --launch-profile integration
```

El primer comando solicita la contraseña en la terminal sin mostrarla. Usar
entre 12 y 256 caracteres, con mayúscula, minúscula, número y símbolo. La
cuenta se crea en `usuarios` con el hash de ASP.NET Core Identity y puede
iniciar sesión con el flujo CSRF documentado. No se crean membresías con este
comando. El modo persistente habilita las rutas de identidad y usa
`sesiones_usuario` para conservar sesiones revocables. Las cuentas con MFA
habilitado requieren un flujo de segundo factor y no pueden iniciar sesión
mediante este flujo de contraseña.

Para los flujos agrícolas persistentes se requiere la migración
`20261213090000_TransactionalHistory`. El host no la aplica al arrancar.
Generar el SQL para revisión desde la última migración de integración con
`dotnet ef migrations script 20261212180000_ProvisionFarmStockLocations 20261213090000_TransactionalHistory --idempotent --project src/Everfield.Api --output artifacts/EF_TransactionalHistory_Idempotent.sql`.
No aplicar en bases compartidas sin aprobación del DBA y autorización de despliegue.

El perfil PostgreSQL expone 62 de las 79 operaciones agrícolas. Quedan en la
demo las variedades, las incidencias y evidencias y los PUT de finca, unidad,
cultivo y ciclo. En PostgreSQL, incluye las asignaciones de cultivos en el
POST de ciclo. El alta de una organización crea sus medidas y cada finca
recibe una ubicación Principal. Ambos perfiles permiten asignar `farm_manager`.
Asigna las fincas en `memberships/{membershipId}/farm-scopes` para habilitar el acceso.
El encargado consulta los movimientos operativos de esas fincas. Las altas de
catálogo, los ajustes manuales, las ventas y los compradores requieren administración.

La [prueba de integración](tests/Everfield.Api.Tests/PostgresTradeTests.cs)
se ejecuta con la suite de Docker. Para repetir el recorrido manual, si tienes
`artifacts/Everfield-PostgreSQL.postman_collection.json`, importa la colección
en Postman y selecciona una API local en `https://localhost:7230` conectada a
una **base desechable** ya migrada. Comprueba el destino de la conexión antes
de ejecutar. Cada iteración crea una organización y datos de prueba. Usa
variables locales `efUsername` y `efPassword` de una cuenta sintética con
`canCreateOrganizations` y establece `efLocalPostgres=true` en ese entorno.
Ejecuta todas las carpetas en orden, una iteración y cookies activadas.
Los archivos de `artifacts/` están excluidos de Git.

Para volver al modo de demostración en memoria, quitar
`PostgresIdentity__Enabled` de la terminal. Para el despliegue de sesiones
persistentes, la API necesita conservar sus claves de Data Protection entre
reinicios y compartirlas entre las instancias del mismo entorno.

## Integración local de identidad y organizaciones

El [contrato OpenAPI](docs/openapi/identity-organizations.v1.yaml) incluye los DTO,
las cookies, el encabezado CSRF y los ejemplos de respuesta. Para probar las
rutas con datos en memoria, ejecutar desde la raíz en PowerShell 7:

```powershell
dotnet dev-certs https --trust
$env:PostgresIdentity__Enabled = 'false'
$env:DevelopmentIntegration__Password = Read-Host 'Contraseña local de prueba (12 a 256 caracteres)' -MaskInput
dotnet run --project src/Everfield.Api --launch-profile integration
```

La API escucha en `https://localhost:7230`. El frontend usa rutas relativas
`/api/v1/...` desde el mismo origen. Si el frontend corre en otro puerto,
configurar su proxy de desarrollo para dirigir esas rutas a la API, conservar
las cookies y servir el frontend por HTTPS. El documento generado por el host
está disponible en `https://localhost:7230/openapi/v1.json`.

- `productor.demo` tiene rol `admin` en `org-1` y `member` en `org-2`.
- `sin-organizaciones.demo` recibe un listado vacío. Consultar `org-1` con
  esta cuenta devuelve `404`.
- `administrador.demo` tiene rol `admin` en `org-2`.

Las tres cuentas usan la contraseña local configurada. El cliente consulta
`GET /api/v1/identity/csrf`, envía el token en `X-CSRF-Token` al hacer
`POST /api/v1/identity/login`, y después puede consultar la sesión,
`GET /api/v1/organizations` y `GET /api/v1/organizations/org-1`. El navegador
gestiona las cookies. Para cerrar sesión, obtener un nuevo token con la sesión
activa y enviarlo en `POST /api/v1/identity/logout`.

Para administrar membresías, usar `/api/v1/organizations/{organizationId}/memberships`
con una sesión de administrador de esa organización. Obtener el token CSRF con
la sesión activa antes de enviar una escritura. Para incorporar a
`sin-organizaciones.demo` en `org-1`, enviar `POST` con
`{"userId":"user-2","role":"member"}`. Las membresías y su auditoría se
almacenan en memoria y se reinician con el host.

La misma demostración permite importar en Postman el [contrato agrícola de
KAN-26](docs/openapi/agriculture.v1.json). Con la sesión de `productor.demo`,
consultar `GET /api/v1/organizations/org-1/setup`. Para crear la primera finca,
renovar el token CSRF tras el login y enviar `POST /api/v1/organizations/org-1/farms`
con `{"name":"Los Pinos","locality":"Jarabacoa","responsibleUserId":"user-1"}`.
Consultar de nuevo `setup` para ver los pasos pendientes. Los datos agrícolas
de la demo se pierden al detener el host. Para el recorrido persistente, consulta
[PostgreSQL local](#probar-identidad-persistente).

Se requiere Development y una contraseña local configurada para habilitar
las rutas. Las sesiones se pierden al reiniciar. Después de detener el host,
quitar la contraseña de la terminal con
`Remove-Item Env:DevelopmentIntegration__Password`.

### Probar la cadena de cosecha y venta de la tarea 3.3

1. Desde una sesión nueva de PowerShell 7, ejecuta los comandos de
   [integración local](#integración-local-de-identidad-y-organizaciones).
   Deja la terminal abierta.
2. Si tienes la colección local `artifacts/Everfield-3.3.postman_collection.json`,
   impórtala en Postman. Está excluida de Git. En el entorno **Everfield Local**,
   asigna a `efDemoPassword` el mismo valor local de prueba, sin compartirlo.
3. Abre **Run collection**, selecciona los siete grupos en orden y una iteración.
   Usa las cookies del Runner. La colección inicia sesión, renueva CSRF, crea los
   datos sintéticos y cierra la sesión. Reinicia la API antes de repetir la prueba.
4. Comprueba que se registran 85 kg comercializables de 100 kg, 850 DOP de
   costos y 10 DOP/kg. La venta de 5 kg deja 80 kg incluso al reintentar.
   Al cancelarla vuelven a quedar 85 kg. El último grupo añade otro lote
   y comprueba el consumo independiente de ambas existencias.

Los [tests HTTP de transacciones](tests/Everfield.Api.Tests/TransactionTests.cs)
reproducen el recorrido sin la colección. El [contrato agrícola](docs/openapi/agriculture.v1.json)
describe las rutas. Los POST de 3.3 requieren `Idempotency-Key`. Para editar,
confirmar, anular o revertir un recurso versionado, envía su `ETag` completo
en `If-Match`. Al reintentar, repite la clave, versión original y contenido.
La confirmación de labores de 2.3 conserva `version` e `idempotencyKey` en el
cuerpo. El identificador de cada opción de `activity-inputs` se envía como
`itemId` y corresponde al saldo elegido. En ventas se envía como `balanceId`.

### Probar el panel y las descargas de la sección 4

1. Reinicia la API en memoria como en el paso 1 de [la tarea 3.3](#probar-la-cadena-de-cosecha-y-venta-de-la-tarea-33).
   Usa la colección local `artifacts/Everfield-4.2.postman_collection.json` con
   **Everfield Local** y `efDemoPassword`. Está excluida de Git. Incluye la
   preparación de datos, así que empieza con la instancia vacía.
2. Ejecuta los ocho grupos en orden, una iteración y cookies activas. El grupo 7
   contrasta 100 kg producidos, 85 comercializables, 850 DOP de cargos,
   10 DOP/kg, 150 DOP de ingresos y 80 kg disponibles. El grupo 8 cancela
   la venta y comprueba el consumo de dos lotes antes de cerrar sesión.
3. Para abrir los archivos, ejecuta solo los primeros siete grupos después
   de reiniciar la API. Activa **Keep variable values** para conservar los
   identificadores creados. Con las cookies de esa sesión, abre cada descarga del
   grupo 7 y usa **Send and Download**. Compara con el reporte de producción
   del mismo grupo. Al terminar ejecuta el grupo 8. PDF usa Arial en Windows
   o macOS y DejaVu Sans o Liberation Sans en Linux.

El [contrato OpenAPI](docs/openapi/agriculture.v1.json) incluye tres GET de consulta y exportación bajo
`/api/v1/organizations/{organizationId}`. Usa `/dashboard` para el panel,
`/reports/{reportType}` para JSON y `/reports/{reportType}/export?format=csv`
para descargar. También se admiten `xlsx` y `pdf`. Los tipos son `cycles`,
`production`, `inputs`, `inventory`, `costs`, `sales` e `history`.

Usa `from` y `to` en formato `AAAA-MM-DD`, inclusivos en Santo Domingo.
Por defecto se consulta desde el inicio hasta hoy. Los movimientos cuentan
al registrarse y las anulaciones se compensan en su propio período. Filtra
por `farmId`, `unitId` (unidad productiva) o `cycleId`. El contrato indica
cuándo aplican `itemId`, `buyerId` y `currency`. Solo administración puede
consultar ventas. Un encargado puede exportar datos operativos de sus fincas.
Para conciliar un cierre usa `/reports/sales`. El listado `/sales` filtra por
la fecha original de la venta, que puede diferir de la fecha de confirmación.

Las [pruebas HTTP](tests/Everfield.Api.Tests/ReportingTests.cs) verifican los
cierres históricos, permisos y archivos sin depender de Postman.

## Diagnosticar errores HTTP

Las respuestas Problem Details incluyen `traceId`. Para un error 500, buscar
el mismo valor en el campo `TraceId` del registro JSON de la aplicación.

## Añadir un módulo con ámbito de organización

1. Registrar sus servicios en `ApiHost.CreateBuilder` y sus rutas en
   `ApiHost.Configure`. Agrupar rutas bajo
   `/api/v1/organizations/{organizationId}` y exigir autenticación con
   `RequireAuthorization()`.
2. Obtener el actor de la sesión mediante `PostgresOrganizationAccess.Actor`.
   Validar el identificador de la ruta y llamar a `ResolveAsync` para resolver
   la membresía vigente en una organización activa. Devolver `404` si el
   ámbito no está disponible y `403` si falta el permiso del catálogo.
3. Filtrar también el recurso por el identificador de la organización
   autorizada. Proteger escrituras con el token CSRF y guardar cambio y
   auditoría en la misma transacción. Mantener `Cache-Control: no-store`
   en las respuestas autenticadas.
4. Declarar respuestas Problem Details en la ruta y actualizar el contrato
   OpenAPI. El ejemplo completo está en
   [la gestión de membresías](src/Everfield.Api/Modules/Identity/PostgresOrganizations.cs).
   `GET /api/v1/organizations/{organizationId}/memberships/{membershipId}`
   verifica el ámbito y el permiso antes de buscar la membresía por ambos IDs.

## Demostración de entrega

Ejecutar las pruebas con PostgreSQL 17 según las instrucciones de arriba.
La prueba `PersistentIdentitySupportsLoginLockoutExpiryAndRevocation` arranca
la API y reproduce el flujo con un esquema vacío y cuentas sintéticas.
Para una demostración manual, seguir [identidad persistente](#probar-identidad-persistente),
abrir `/openapi/v1.json` en el perfil `integration` y usar dos cuentas de prueba.
El administrador de base de datos puede habilitar `puede_crear_organizaciones`
en esas cuentas.
Después de iniciar sesión, usar `GET /api/v1/organizations` para obtener
los IDs y consultar el detalle de cada organización. Probar el alta con
un nombre vacío (`400`), el acceso sin sesión (`401`), la gestión sin
permiso (`403`) y el acceso a un recurso ajeno (`404`).

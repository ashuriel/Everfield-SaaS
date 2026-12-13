# Spec Delta

## Purpose

Fijar cómo la aplicación web se comunica con la API de Everfield: mismo origen, protección CSRF, tipos generados del contrato, errores interpretables y sin dejar datos autenticados en caché persistente.

## ADDED Requirements

### Requirement: Solo rutas relativas del mismo origen

La aplicación SHALL llamar a la API únicamente con rutas relativas que empiezan por `/api/v1` y MUST NOT contener URLs absolutas de la API en el código que se entrega al navegador.

#### Scenario: Revisión del código
- **WHEN** se ejecuta la comprobación automática del código fuente de `apps/web/src`
- **THEN** no encuentra ninguna URL `http://` o `https://` dirigida a la API

#### Scenario: Desarrollo local
- **WHEN** la aplicación corre en el servidor de desarrollo y consulta `/api/v1/identity/session`
- **THEN** la solicitud sale al mismo origen de la página y el servidor de desarrollo la reenvía a `https://localhost:7230`

### Requirement: Cookies gestionadas por el navegador

La aplicación SHALL dejar las cookies de sesión y CSRF al navegador y MUST NOT leer, guardar ni enviar el valor de la sesión desde JavaScript.

#### Scenario: Sesión tras iniciar
- **WHEN** el inicio de sesión responde 204
- **THEN** las siguientes solicitudes envían la cookie de sesión sin que la aplicación la haya manipulado

### Requirement: Token CSRF en cada escritura

Antes de cada solicitud que modifica estado, la aplicación SHALL obtener un token con `GET /api/v1/identity/csrf` para el estado de sesión vigente y SHALL enviarlo en `X-CSRF-Token`.

#### Scenario: Cierre de sesión
- **WHEN** la persona cierra sesión
- **THEN** la aplicación pide un token con la sesión activa y lo envía en `X-CSRF-Token` con `POST /api/v1/identity/logout`

#### Scenario: Escritura agrícola
- **WHEN** se registra una cosecha
- **THEN** cada solicitud de escritura lleva `X-CSRF-Token`, y la simulación de pruebas la rechaza con 400 si falta

#### Scenario: Token renovado tras el login
- **WHEN** el inicio de sesión responde 204 (o 409 por sesión ya activa)
- **THEN** la aplicación pide un token nuevo con `GET /api/v1/identity/csrf` antes de cualquier otra escritura

### Requirement: Tipos generados desde OpenAPI

Los tipos de solicitudes y respuestas SHALL generarse desde `docs/openapi/identity-organizations.v1.yaml` y `docs/openapi/agriculture.v1.json` (ambos de solo lectura), y MUST NOT escribirse a mano.

#### Scenario: Contrato actualizado
- **WHEN** cambia un contrato y se ejecuta el comando de generación
- **THEN** los tipos se regeneran y la verificación de tipos falla en todo uso incompatible

#### Scenario: Tipos desactualizados
- **WHEN** los tipos generados no corresponden al contrato vigente
- **THEN** la comprobación de tipos generados falla e indica el comando para regenerarlos

### Requirement: Interpretación de Problem Details

La aplicación SHALL interpretar las respuestas `application/problem+json` conservando estado, `traceId` y errores por campo, y SHALL mostrar a la persona un mensaje en español según el estado HTTP, sin mostrar el `detail` técnico del servidor como texto principal.

#### Scenario: Error de servidor
- **WHEN** una consulta responde 500 con `traceId`
- **THEN** la interfaz muestra un título en español, una acción "Reintentar" y el `traceId` en el detalle plegado

#### Scenario: Errores por campo
- **WHEN** una escritura responde 400 con `errors` por campo
- **THEN** cada mensaje aparece junto al campo correspondiente y el foco va al primer campo con error

### Requirement: Clasificación de fallos de acceso y red

La aplicación SHALL distinguir sin sesión (401), sin permiso (403), no encontrado o sin acceso (404), conflicto de versión (412) y sin conexión (fallo de red), y SHALL tratar cada uno con el estado de página o aviso que le corresponde.

#### Scenario: Fallo de red
- **WHEN** una solicitud no llega al servidor
- **THEN** la interfaz muestra "Sin conexión" con "Reintentar" y conserva lo escrito en el formulario

#### Scenario: Sesión vencida
- **WHEN** cualquier consulta autenticada responde 401
- **THEN** la aplicación lleva a la persona a iniciar sesión y recuerda la ruta en la que estaba

### Requirement: Pantallas independientes del origen de los datos

Las pantallas SHALL recibir los datos de operaciones agrícolas en un modelo de vista propio de la aplicación, y un cambio en la forma de los DTO MUST NOT requerir cambios en pantallas ni componentes mientras el significado de los datos se mantenga.

#### Scenario: Paso a la API real
- **WHEN** los adaptadores pasan del contrato borrador a `agriculture.v1.json`
- **THEN** las pantallas de inicio, fincas, unidades productivas, cultivos, ciclos, inventario y ventas muestran los datos reales sin cambios en su código

#### Scenario: Cambio en un DTO
- **WHEN** el contrato renombra un campo de una respuesta
- **THEN** la compilación falla solo en el adaptador de ese dominio y no en las pantallas

### Requirement: Escrituras idempotentes

Cada escritura agrícola que el contrato declara idempotente SHALL enviar una clave `Idempotency-Key` generada una vez por intento de registro y reutilizada en sus reintentos; las confirmaciones SHALL enviar además `If-Match` con la versión del borrador. Una escritura sin clave en el contrato SHALL protegerse recordando el registro creado.

#### Scenario: Reintento tras fallo de red
- **WHEN** la persona reintenta confirmar una venta después de un fallo de red
- **THEN** las solicitudes repiten las mismas claves y se registra una sola venta

#### Scenario: Labor reintentada
- **WHEN** la labor se creó pero su confirmación falló por la red y la persona reintenta
- **THEN** la aplicación solo confirma la labor ya creada

### Requirement: Sin caché persistente de datos autenticados

La aplicación SHALL mantener los datos autenticados solo en memoria, MUST NOT guardarlos en almacenamiento persistente ni en service workers de caché y SHALL descartarlos al cerrar sesión o cambiar de organización.

#### Scenario: Cambio de organización
- **WHEN** la persona cambia de organización
- **THEN** ninguna consulta muestra datos de la organización anterior, ni siquiera brevemente

### Requirement: Simulación solo para pruebas y escenarios forzados

En desarrollo, la aplicación SHALL enviar todas las solicitudes a la API real y usar MSW solo para el escenario forzado que se active. En pruebas, SHALL poder simular toda la API (identidad, organizaciones, membresías y operaciones agrícolas) con el contrato real y datos tipados por los tipos generados.

#### Scenario: Desarrollo con API real
- **WHEN** la aplicación corre en desarrollo sin escenario forzado
- **THEN** el inicio de sesión, la lista de miembros y la lista de fincas llegan a la API real

#### Scenario: Escenario forzado delante de la API real
- **WHEN** en desarrollo se activa el escenario `sin-conexion`
- **THEN** las rutas de la organización fallan como sin conexión y al quitarlo vuelven a la API real

#### Scenario: Simulación completa en pruebas
- **WHEN** Vitest o Playwright activan la simulación completa
- **THEN** identidad, organizaciones, membresías y operaciones agrícolas se responden sin backend

#### Scenario: Compilación de producción
- **WHEN** se compila la aplicación para producción
- **THEN** el resultado no incluye MSW ni datos simulados

### Requirement: Compatibilidad con el contrato de integración
La API SHALL conservar los identificadores y admitir un único selector de usuario por ID o nombre al crear una membresía. La sesión indica nombre visible y permiso de creación de organizaciones.

#### Scenario: Compatibilidad del cliente
- **WHEN** administración consulta personas o el cliente recibe un error de existencias, versión o CSRF
- **THEN** obtiene nombres visibles dentro del ámbito o un tipo de error estable con traceId

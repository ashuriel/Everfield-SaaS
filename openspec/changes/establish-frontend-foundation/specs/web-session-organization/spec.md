# Spec Delta

## Purpose

Permitir que una persona entre a la aplicación web con la API real de identidad, elija la organización en la que trabaja, sepa siempre en cuál está y salga sin dejar datos accesibles.

## ADDED Requirements

### Requirement: Inicio de sesión con usuario y contraseña

La pantalla de inicio de sesión SHALL pedir "Usuario" y "Contraseña", validar que ambos tengan entre 1 y 256 caracteres y enviarlos a `POST /api/v1/identity/login` con el token CSRF obtenido justo antes.

#### Scenario: Credenciales válidas
- **WHEN** la persona envía credenciales correctas y la API responde 204
- **THEN** la aplicación consulta la sesión y las organizaciones y continúa al selector o al inicio

#### Scenario: Campos vacíos
- **WHEN** la persona envía el formulario con el usuario vacío
- **THEN** el mensaje aparece junto al campo y no se envía ninguna solicitud

### Requirement: Mensajes de rechazo del inicio de sesión

La pantalla SHALL mostrar un mensaje en español para cada respuesta documentada (400, 401, 409, 429) y para el fallo de red, conservando el usuario escrito.

#### Scenario: Credenciales incorrectas
- **WHEN** la API responde 401
- **THEN** la pantalla muestra "Usuario o contraseña incorrectos", que no revela si la cuenta existe, conserva el usuario y vacía la contraseña

#### Scenario: Demasiados intentos
- **WHEN** la API responde 429
- **THEN** la pantalla pide esperar, deshabilita "Entrar" durante el tiempo indicado por `Retry-After` o 30 segundos si no viene, y muestra el `traceId` solo en el detalle plegado

#### Scenario: Sesión ya activa
- **WHEN** la API responde 409
- **THEN** la aplicación consulta la sesión vigente y continúa como si el inicio hubiera tenido éxito

#### Scenario: Sin conexión
- **WHEN** el envío falla por falta de red
- **THEN** la pantalla muestra "Sin conexión" con "Reintentar" y conserva lo escrito

### Requirement: Rutas protegidas por la sesión

Toda ruta distinta del inicio de sesión SHALL verificar `GET /api/v1/identity/session` antes de mostrarse y SHALL llevar a iniciar sesión si responde 401.

#### Scenario: Enlace directo sin sesión
- **WHEN** una persona sin sesión abre el enlace del inicio de una organización
- **THEN** ve la pantalla de inicio de sesión y, tras entrar, vuelve a ese enlace

### Requirement: Selección de organización

Tras iniciar sesión, la aplicación SHALL listar con `GET /api/v1/organizations` las organizaciones con su nombre y rol en español ("Administrador", "Miembro", "Encargado de finca" para `farm_manager`) y SHALL exigir una organización activa antes de mostrar datos de negocio.

#### Scenario: Varias organizaciones
- **WHEN** la lista trae `org-1` y `org-2`
- **THEN** la aplicación muestra una tarjeta por organización con su rol y, al elegir una, abre su inicio

#### Scenario: Rol farm_manager
- **WHEN** la lista trae una organización con rol `farm_manager`
- **THEN** la tarjeta muestra "Encargado de finca" y la organización se abre como cualquier otra

#### Scenario: Una sola organización
- **WHEN** la lista trae una sola organización
- **THEN** la aplicación abre su inicio sin paso intermedio

#### Scenario: Sin organizaciones
- **WHEN** la lista llega vacía
- **THEN** la aplicación muestra el estado "Sin organizaciones", explica que se necesita una invitación y ofrece cerrar sesión, sin botón "Crear organización"

### Requirement: Organización activa en la ruta

La organización activa SHALL formar parte de la ruta de cada pantalla de negocio y la aplicación SHALL confirmarla con `GET /api/v1/organizations/{organizationId}` al entrar.

#### Scenario: Recargar la página
- **WHEN** la persona recarga el inicio de `org-1`
- **THEN** la aplicación vuelve al inicio de `org-1` sin pasar por el selector

#### Scenario: Organización ajena o inexistente
- **WHEN** la consulta de la organización responde 404
- **THEN** la aplicación muestra "No encontrado o sin acceso" con la acción "Cambiar de organización", sin revelar si existe

### Requirement: Cambio de organización

La barra superior SHALL mostrar el nombre de la organización activa y SHALL permitir cambiarla sin cerrar sesión, descartando antes los datos de la organización anterior.

#### Scenario: Cambiar a otra organización
- **WHEN** la persona elige `org-2` desde la barra superior estando en `org-1`
- **THEN** la aplicación descarta los datos de `org-1` y abre el inicio de `org-2`

### Requirement: Cierre de sesión

El menú de cuenta SHALL ofrecer "Cerrar sesión", que llama a `POST /api/v1/identity/logout`, descarta todos los datos en memoria y borradores y lleva a la pantalla de inicio de sesión.

#### Scenario: Cierre en un equipo compartido
- **WHEN** la persona cierra sesión y pulsa "Atrás" en el navegador
- **THEN** no ve datos de la organización y la aplicación le pide iniciar sesión

### Requirement: Expiración con borrador conservado

Cuando una escritura o consulta responda 401 mientras hay un formulario de registro a medias, la aplicación SHALL conservar el borrador de ese formulario solo durante la pestaña actual y SHALL restaurarlo al volver tras iniciar sesión con la misma cuenta y organización.

#### Scenario: Sesión vencida durante una cosecha
- **WHEN** la persona confirma una cosecha y la API responde 401
- **THEN** inicia sesión de nuevo, vuelve al formulario de cosecha y encuentra los valores que había escrito

#### Scenario: Otra cuenta
- **WHEN** después de la expiración entra una cuenta distinta
- **THEN** el borrador anterior se descarta y no se muestra

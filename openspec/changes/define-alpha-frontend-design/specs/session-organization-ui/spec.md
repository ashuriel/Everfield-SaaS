# Sesión y selección de organización

## Purpose

Permitir que una persona entre a Everfield, elija la organización en la que va a trabajar y entienda siempre en cuál está, sin mezclar datos ni permisos entre organizaciones (FR-001, FR-002, FR-004, SEC-002).

## ADDED Requirements

### Requirement: Inicio de sesión

La interfaz SHALL ofrecer una pantalla de inicio de sesión con correo y contraseña que obtenga el token CSRF antes de enviar el formulario y muestre un mensaje legible para cada error documentado del contrato (400, 401, 409, 429).

#### Scenario: Credenciales válidas
- **WHEN** la persona envía credenciales correctas
- **THEN** la interfaz abre la sesión y la lleva al selector de organización o, si solo tiene una, directamente al inicio de esa organización

#### Scenario: Token de escritura tras iniciar sesión
- **WHEN** el inicio de sesión se completa
- **THEN** la interfaz obtiene el token CSRF asociado a la sesión antes de cualquier escritura autenticada

#### Scenario: Credenciales incorrectas
- **WHEN** el servidor responde 401
- **THEN** la interfaz muestra un mensaje que no revela si el correo existe y conserva el correo escrito

#### Scenario: Demasiados intentos
- **WHEN** el servidor responde 429
- **THEN** la interfaz indica que debe esperar, deshabilita el envío y muestra el identificador de traza solo en el detalle técnico plegado

#### Scenario: Sin conexión
- **WHEN** el envío falla por falta de red
- **THEN** la interfaz muestra un estado de error con acción "Reintentar" y no pierde lo escrito

### Requirement: Selector de organización

La interfaz SHALL listar solo las organizaciones con membresía activa, mostrando nombre y rol, y SHALL exigir elegir una antes de mostrar datos de negocio.

#### Scenario: Varias organizaciones
- **WHEN** la persona tiene más de una membresía activa
- **THEN** la interfaz muestra una tarjeta por organización con su rol y, al elegir, abre el inicio de esa organización

#### Scenario: Una sola organización
- **WHEN** la persona tiene una única membresía activa
- **THEN** la interfaz la selecciona sin paso intermedio y permite volver al selector desde el menú de cuenta

#### Scenario: Sin organizaciones
- **WHEN** la lista llega vacía
- **THEN** la interfaz muestra un estado vacío; ofrece "Crear organización" solo si la cuenta está habilitada para ello y, si no, explica que se necesita una invitación

### Requirement: Contexto de organización siempre visible

La interfaz SHALL mostrar en todo momento el nombre de la organización activa y SHALL permitir cambiarla sin cerrar sesión, limpiando los datos en pantalla de la organización anterior.

#### Scenario: Cambio de organización
- **WHEN** la persona cambia de organización desde el encabezado
- **THEN** la interfaz descarta la caché de la organización anterior y carga el inicio de la nueva

#### Scenario: Recurso ajeno o inexistente
- **WHEN** el servidor responde 404 al abrir un enlace a un recurso de otra organización o inexistente
- **THEN** la interfaz muestra "No encontrado o sin acceso" con la opción de cambiar de organización, sin revelar si el recurso existe

#### Scenario: Permiso insuficiente
- **WHEN** el servidor responde 403 en una organización propia
- **THEN** la interfaz muestra "Sin permiso para esta acción" y no ofrece reintentar

### Requirement: Cierre y expiración de sesión

La interfaz SHALL cerrar la sesión de forma explícita y SHALL tratar la expiración como un estado recuperable que conserva el borrador del formulario en curso.

#### Scenario: Sesión expirada con formulario a medias
- **WHEN** el servidor responde 401 mientras la persona edita un formulario
- **THEN** la interfaz pide iniciar sesión de nuevo, conserva el borrador local y lo restaura al volver

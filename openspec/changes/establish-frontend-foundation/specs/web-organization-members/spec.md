# Spec Delta

## Purpose

Permitir que la persona administradora de una organización consulte y gestione sus membresías desde la aplicación web con la API real de membresías, y que las demás personas entiendan por qué no pueden hacerlo.

## ADDED Requirements

### Requirement: Acceso a Miembros según el rol

El menú de cuenta SHALL mostrar la entrada "Miembros" solo cuando el rol propio en la organización activa sea `admin`; si una persona con rol `member` abre la ruta de miembros por enlace directo, la aplicación SHALL mostrar el estado "Sin permiso para esta acción".

#### Scenario: Persona administradora
- **WHEN** `productor.demo` abre el menú de cuenta en `org-1`, donde es `admin`
- **THEN** ve la entrada "Miembros"

#### Scenario: Miembro por enlace directo
- **WHEN** `productor.demo` abre la ruta de miembros de `org-2`, donde es `member`, y la API responde 403
- **THEN** la aplicación no muestra la entrada en el menú, muestra "Sin permiso para esta acción" y no ofrece reintentar

### Requirement: Lista de membresías

La pantalla Miembros SHALL listar con `GET /api/v1/organizations/{organizationId}/memberships` cada membresía con su identificador de usuario, su rol en español y su estado ("Activa" o "Desactivada"), con las activas primero. Mostrar el identificador en lugar de un nombre es una limitación aceptada del Alpha.

#### Scenario: Membresías activas y desactivadas
- **WHEN** la organización tiene una membresía activa y una desactivada
- **THEN** ambas aparecen, la activa primero, y el estado se indica con texto e ícono

#### Scenario: Identidad sin nombre visible
- **WHEN** la API devuelve solo el identificador de usuario
- **THEN** la fila muestra ese identificador rotulado "Usuario" y no inventa un nombre

### Requirement: Añadir un miembro existente

La pantalla SHALL permitir añadir una membresía indicando el identificador de un usuario existente y su rol (`admin`, `member` o `farm_manager`), con `POST /api/v1/organizations/{organizationId}/memberships` y el token CSRF, y SHALL explicar que se añade por identificador y que no se envían invitaciones por correo (limitación aceptada del Alpha).

#### Scenario: Alta correcta
- **WHEN** la persona administradora añade `user-2` con rol `member` y la API responde 201
- **THEN** la membresía aparece en la lista como activa y se muestra una confirmación

#### Scenario: Alta como encargado de finca
- **WHEN** la persona administradora añade un usuario con el rol "Encargado de finca" y la API en memoria responde 201
- **THEN** la membresía aparece con ese rol; si la API responde 400 porque no admite el rol, el mensaje aparece junto al campo del rol

#### Scenario: Usuario ya miembro
- **WHEN** la API responde 409
- **THEN** el formulario explica que ese usuario ya tiene una membresía activa o que hubo un cambio simultáneo, y conserva lo escrito

#### Scenario: Usuario inexistente o dato inválido
- **WHEN** la API responde 400 o 404
- **THEN** el formulario muestra el mensaje junto al campo del usuario sin revelar si la cuenta existe en otra organización

### Requirement: Cambiar el rol

La pantalla SHALL permitir cambiar el rol de una membresía activa entre "Administrador" y "Miembro" con `PUT /api/v1/organizations/{organizationId}/memberships/{membershipId}/role`, previa confirmación.

#### Scenario: Ascender a administrador
- **WHEN** la persona administradora confirma el cambio de `member` a `admin` y la API responde 200
- **THEN** la fila muestra el rol "Administrador"

#### Scenario: Cambio simultáneo
- **WHEN** la API responde 409
- **THEN** la pantalla avisa del cambio concurrente, recarga la lista y no aplica el rol en silencio

### Requirement: Desactivar una membresía

La pantalla SHALL permitir desactivar una membresía activa con `DELETE /api/v1/organizations/{organizationId}/memberships/{membershipId}`, previa confirmación en un diálogo con botón de peligro que explique que el acceso se revoca de inmediato.

#### Scenario: Desactivación confirmada
- **WHEN** la persona administradora confirma la desactivación y la API responde 204
- **THEN** la fila pasa a "Desactivada" y deja de ofrecer cambiar el rol

#### Scenario: Desactivar la propia membresía
- **WHEN** la persona administradora intenta desactivar su propia membresía
- **THEN** el diálogo advierte que perderá el acceso a esta organización y, si confirma, la aplicación descarta los datos de la organización y la lleva al selector

### Requirement: Estados de la pantalla de miembros

La pantalla de miembros SHALL presentar los estados de carga, error con `traceId`, sin permiso, no encontrado o sin acceso y sin conexión del componente común.

#### Scenario: Organización ajena
- **WHEN** la lista responde 404
- **THEN** la pantalla muestra "No encontrado o sin acceso" con "Cambiar de organización"

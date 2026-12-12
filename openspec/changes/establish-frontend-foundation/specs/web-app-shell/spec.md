# Spec Delta

## Purpose

Dar a la aplicación web una estructura de navegación móvil-primero, con la organización activa siempre visible, y un tratamiento común de los estados de carga, vacío, error, acceso y conexión en todas las pantallas.

## ADDED Requirements

### Requirement: Navegación inferior en móvil

Por debajo de 1024 px de ancho, la aplicación SHALL mostrar una barra inferior con Inicio, Finca, Registrar (bloque central), Inventario y Ventas, marcando la sección activa con texto, ícono y marca superior.

#### Scenario: Pantalla de 390 px
- **WHEN** la persona abre el inicio a 390 px de ancho
- **THEN** ve la barra inferior con las cinco entradas y "Inicio" marcada como activa

### Requirement: Barra superior en escritorio

Desde 1024 px de ancho, la aplicación SHALL sustituir la barra inferior por una barra superior horizontal con la organización activa, las pestañas Inicio, Finca y ciclos, Inventario y Ventas, el botón "Registrar" y el menú de cuenta, con el contenido centrado a un máximo de 1200 px.

#### Scenario: Pantalla de 1440 px
- **WHEN** la persona abre el inicio a 1440 px de ancho
- **THEN** ve la barra superior con las pestañas y no ve la barra inferior

#### Scenario: Pestaña sin pantalla en este corte
- **WHEN** se muestra la barra superior
- **THEN** no aparece la pestaña Reportes, que queda fuera de este cambio

### Requirement: Acción Registrar

"Registrar" SHALL abrir las acciones rápidas "Labor", "Cosecha" y "Venta"; en móvil como hoja inferior y en escritorio como panel lateral sobre la pantalla actual.

#### Scenario: Registrar en móvil
- **WHEN** la persona toca "Registrar" a 390 px
- **THEN** se abre una hoja inferior con Labor, Cosecha y Venta

#### Scenario: Registrar en escritorio
- **WHEN** la persona pulsa "Registrar" a 1440 px
- **THEN** se abre un panel lateral con las mismas acciones y la pantalla de fondo sigue visible

### Requirement: Estados de página compartidos

Toda lista, detalle y formulario SHALL presentar los estados de carga (esqueleto), vacío (explicación y acción principal), error (título, "Reintentar" y `traceId` plegado), sin permiso, no encontrado o sin acceso y sin conexión con el mismo componente y los mismos textos.

#### Scenario: Lista vacía
- **WHEN** la lista de ventas llega vacía
- **THEN** la pantalla explica qué es la lista y ofrece "Registrar venta"

#### Scenario: Sin permiso
- **WHEN** una consulta responde 403
- **THEN** la pantalla muestra "Sin permiso para esta acción" y no ofrece reintentar

#### Scenario: Carga
- **WHEN** una consulta tarda en responder
- **THEN** la pantalla muestra un esqueleto con la forma del contenido y no muestra cifras en 0

### Requirement: Conflicto de versión

Cuando una escritura responda 412, la aplicación SHALL informar que el registro cambió, mostrar el valor actual que devuelve la API y permitir revisar y reenviar o descartar la edición, sin sobrescribir en silencio.

#### Scenario: Registro modificado por otra persona
- **WHEN** confirmar responde 412
- **THEN** el formulario conserva lo escrito, muestra el aviso de conflicto y las acciones "Revisar y reenviar" y "Descartar mis cambios"

### Requirement: Indicador sin conexión

La aplicación SHALL mostrar un aviso persistente cuando el navegador pierda la conexión y retirarlo al recuperarla, y MUST NOT perder lo escrito en un formulario abierto.

#### Scenario: Se corta la red
- **WHEN** el navegador pasa a sin conexión con un formulario a medias
- **THEN** aparece el aviso "Sin conexión" y los valores del formulario se conservan

### Requirement: Textos en español y vocabulario del campo

Todos los textos visibles, mensajes de error, fechas, cifras y monedas SHALL presentarse en español de República Dominicana, con la unidad junto a cada cantidad y montos en RD$.

#### Scenario: Monto y fecha
- **WHEN** se muestra una venta de 15200 pesos del 10 de diciembre de 2026
- **THEN** aparece como "RD$ 15,200.00" y "10 dic 2026"

### Requirement: Rutas desconocidas

Una ruta inexistente de la aplicación SHALL mostrar el estado "No encontrado" con un enlace al inicio de la organización activa o al selector de organización.

#### Scenario: Enlace roto
- **WHEN** la persona abre una ruta que no existe
- **THEN** ve "No encontrado" con la acción para volver al inicio

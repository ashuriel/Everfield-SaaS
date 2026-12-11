# Estructura de navegación y estados transversales

## Purpose

Definir el esqueleto de la aplicación, las reglas que todas las pantallas comparten y los criterios de legibilidad para uso al aire libre (FR-058, NFR-001, NFR-002).

## ADDED Requirements

### Requirement: Navegación móvil-primero

La interfaz SHALL usar en móvil una barra inferior con las secciones Inicio, Finca, Registrar, Inventario y Ventas, y en escritorio una barra lateral con las mismas secciones más Reportes, de modo que cada recorrido del Alpha se complete sin depender del escritorio.

#### Scenario: Acción rápida
- **WHEN** la persona toca "Registrar" en móvil
- **THEN** la interfaz ofrece como acciones rápidas anotar una labor, registrar una cosecha y registrar un costo

#### Scenario: Navegación según permisos
- **WHEN** el rol de la persona no permite una sección
- **THEN** la interfaz no muestra esa entrada de navegación y, si se abre por enlace directo, muestra el estado "Sin acceso"

### Requirement: Estados obligatorios en cada lista y formulario

Toda lista, detalle y formulario SHALL definir y diseñar sus estados de carga, vacío, error, éxito, sin permiso y, en operaciones de escritura, conflicto de versión.

#### Scenario: Lista vacía
- **WHEN** una lista no tiene registros
- **THEN** la interfaz explica qué es esa lista y ofrece la acción principal para crear el primer registro

#### Scenario: Error de servidor
- **WHEN** el servidor responde con un Problem Details
- **THEN** la interfaz muestra un título comprensible, una acción de reintento y el identificador de traza en un detalle plegado

#### Scenario: Conflicto de versión
- **WHEN** el servidor responde 412 por un registro modificado por otra persona
- **THEN** la interfaz informa del cambio, muestra el valor actual y permite reaplicar o descartar la edición sin sobrescribir en silencio

### Requirement: Valor desconocido nunca como cero

La interfaz SHALL mostrar "Datos insuficientes" con la razón y el dato que falta cuando un indicador no puede calcularse, y MUST NOT mostrar 0 para un valor desconocido.

#### Scenario: Costo por unidad sin cosecha
- **WHEN** un ciclo tiene costos pero ninguna cosecha confirmada
- **THEN** el costo por unidad se muestra como "Datos insuficientes" con el texto "Falta registrar una cosecha"

### Requirement: Legibilidad y accesibilidad en campo

La interfaz SHALL usar texto de cuerpo de al menos 16 px, zonas táctiles de al menos 48 px, contraste mínimo de 4.5:1 para texto normal y estados que no dependan solo del color.

#### Scenario: Estado de un ciclo
- **WHEN** se muestra el estado de un ciclo
- **THEN** se presenta con texto y un ícono además del color

#### Scenario: Formulario en luz alta
- **WHEN** se muestra un formulario sobre fondo claro
- **THEN** los bordes de los campos alcanzan al menos 3:1 de contraste con el fondo

### Requirement: Vocabulario del campo y unidades locales

La interfaz SHALL usar el vocabulario del productor dominicano (finca, tarea, quintal, libra, saco) y SHALL mostrar siempre la unidad junto a cada cantidad.

#### Scenario: Superficie de una finca
- **WHEN** la persona registra la superficie de una finca
- **THEN** puede elegir entre tarea, hectárea y metro cuadrado, y la interfaz muestra la unidad elegida en todas las pantallas donde aparece

### Requirement: Datos autenticados sin caché persistente

La aplicación SHALL evitar el almacenamiento en caché compartida o persistente de respuestas de sesión y de datos autenticados, y SHALL descartar la caché de datos al cambiar de organización o cerrar sesión.

#### Scenario: Cierre de sesión en un equipo compartido
- **WHEN** la persona cierra sesión
- **THEN** no quedan datos de la organización accesibles desde el historial ni desde la caché de la aplicación

### Requirement: Rutas relativas y tipos generados

La aplicación SHALL llamar a la API solo mediante rutas relativas `/api/v1` y SHALL usar tipos generados desde el contrato OpenAPI.

#### Scenario: Consumo de la API
- **WHEN** un componente consume un endpoint
- **THEN** usa el cliente generado del contrato y no una URL absoluta ni un tipo escrito a mano

# Alta guiada y estructura agrícola

## Purpose

Llevar a un productor nuevo desde cero hasta una operación lista para registrar trabajo: organización, finca, unidad productiva y cultivo (FR-007, FR-008, FR-009, FR-010, FR-012).

## ADDED Requirements

### Requirement: Alta guiada con borrador

La interfaz SHALL guiar el alta en pasos cortos (organización, finca, unidad productiva, primer cultivo), mostrar el avance y permitir guardar borrador y reanudar sin perder lo ya capturado.

#### Scenario: Setup mínimo incompleto
- **WHEN** la persona intenta registrar una labor sin haber completado el setup mínimo
- **THEN** la interfaz la lleva al paso pendiente y explica qué falta

#### Scenario: Reanudar
- **WHEN** la persona cierra la aplicación a mitad del alta y vuelve después
- **THEN** la interfaz retoma en el último paso con los datos guardados

### Requirement: Registro de finca

La interfaz SHALL permitir registrar nombre, responsable, localidad, superficie aproximada con su unidad y ubicación opcional con pin.

#### Scenario: Finca sin GPS
- **WHEN** la persona no comparte su ubicación
- **THEN** puede guardar la finca igualmente y la ubicación queda como "Sin ubicar"

#### Scenario: Validación legible
- **WHEN** falta un campo obligatorio o la superficie es inválida
- **THEN** el mensaje aparece junto al campo, en lenguaje llano, y el foco se mueve al primer error

### Requirement: Unidades productivas y policultivo

La interfaz SHALL permitir crear parcelas físicas y unidades lógicas (invernadero, vivero, centro de costos) dentro de una finca y mostrar cuántos ciclos activos tiene cada una.

#### Scenario: Dos cultivos en la misma parcela
- **WHEN** una parcela tiene dos ciclos activos
- **THEN** la lista de la parcela muestra ambos con su cultivo, sin presentarlos como un conflicto

### Requirement: Catálogo de cultivos

La interfaz SHALL ofrecer un catálogo de cultivos con búsqueda y permitir añadir un cultivo propio con su unidad habitual de venta.

#### Scenario: Cultivo no listado
- **WHEN** el cultivo buscado no existe
- **THEN** la interfaz ofrece crearlo en el momento con nombre y unidad de venta

### Requirement: Importación tabular inicial

La interfaz SHALL permitir importar CSV o XLSX con mapeo de columnas, previsualización y lista de filas rechazadas con su motivo, sin duplicar las filas válidas.

#### Scenario: Archivo parcialmente inválido
- **WHEN** el archivo tiene filas con errores
- **THEN** la previsualización marca cada fila rechazada con el motivo y permite confirmar solo las válidas

# Labores e incidencias

## Purpose

Que el productor o su encargado registre el trabajo diario desde el celular en pocos toques, con insumos, mano de obra y evidencias (FR-020, FR-021, FR-022, FR-034, NFR-001).

## ADDED Requirements

### Requirement: Registro rápido de labor

La interfaz SHALL permitir registrar una labor (siembra, riego, fertilización, protección del cultivo, inspección, mantenimiento, cosecha o general) eligiendo ciclo o unidad, tipo, fecha, responsable y estado en un formulario de una sola pantalla.

#### Scenario: Labor de hoy en tres pasos
- **WHEN** la persona abre "Registrar → Labor"
- **THEN** el ciclo activo más reciente y la fecha de hoy vienen preseleccionados y solo debe elegir el tipo y guardar

#### Scenario: Confirmación exitosa
- **WHEN** la labor se guarda
- **THEN** la interfaz muestra la confirmación con la acción "Registrar otra" y regresa a la lista sin perder el filtro

### Requirement: Insumos y mano de obra

La interfaz SHALL permitir añadir a una labor los insumos usados con cantidad y unidad, y los participantes con horas.

#### Scenario: Insumo sin existencias suficientes
- **WHEN** la cantidad del insumo supera las existencias disponibles
- **THEN** la interfaz muestra el disponible, explica que no se puede descontar más de lo existente y propone corregir la cantidad o registrar un ajuste autorizado

#### Scenario: Reintento al confirmar
- **WHEN** la persona confirma de nuevo una labor ya confirmada por un reintento
- **THEN** la interfaz muestra la labor confirmada una sola vez y el consumo no se duplica

### Requirement: Incidencias y evidencias

La interfaz SHALL permitir añadir notas, fotos y ubicación opcional a una labor o a un ciclo, conservando autor y fecha.

#### Scenario: Foto sin ubicación
- **WHEN** la persona adjunta una foto y no comparte ubicación
- **THEN** la incidencia se guarda sin ubicación y sin mostrar un error

### Requirement: Historial de labores

La interfaz SHALL listar las labores por ciclo y por fecha con filtros por tipo y estado, y distinguir las confirmadas de las pendientes.

#### Scenario: Registro confirmado
- **WHEN** una labor está confirmada
- **THEN** la interfaz no ofrece borrarla y presenta "Corregir" o "Anular" sujetas a permiso y motivo

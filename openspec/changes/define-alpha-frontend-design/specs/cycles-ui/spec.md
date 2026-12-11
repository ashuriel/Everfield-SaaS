# Ciclos productivos

## Purpose

Permitir crear y seguir ciclos de cultivo, incluso con varias parcelas o varios cultivos simultáneos, y mostrar su estado y avance con claridad (FR-014, FR-015, FR-016, FR-017).

## ADDED Requirements

### Requirement: Lista de ciclos

La interfaz SHALL listar los ciclos de la organización con cultivo, parcelas, estado, fecha y avance, filtrables por finca y por estado.

#### Scenario: Sin ciclos
- **WHEN** no existe ningún ciclo
- **THEN** la interfaz muestra el estado vacío con la acción "Crear primer ciclo"

### Requirement: Creación de ciclo flexible

La interfaz SHALL permitir crear un ciclo asociado a una o varias parcelas, o a una unidad lógica sin parcela exacta, y SHALL pedir solo los datos agronómicos aplicables al tipo de producción.

#### Scenario: Ciclo en hidroponía
- **WHEN** la unidad productiva es un invernadero o hidroponía
- **THEN** la interfaz no exige densidad por tarea ni otros campos incompatibles

#### Scenario: Ciclo en dos parcelas
- **WHEN** la persona elige dos parcelas
- **THEN** puede asignar la superficie de cada una y la interfaz muestra el total

### Requirement: Estados y transiciones del ciclo

La interfaz SHALL mostrar solo las transiciones permitidas desde el estado actual (borrador, planificado, programado, activo, en cosecha, cosechado, suspendido, cerrado, archivado, cancelado) y SHALL exigir un motivo para suspender o cancelar.

#### Scenario: Suspender un ciclo
- **WHEN** la persona elige suspender un ciclo activo
- **THEN** la interfaz solicita un motivo obligatorio antes de confirmar

#### Scenario: Reabrir un ciclo cerrado
- **WHEN** la persona reabre un ciclo cerrado
- **THEN** la interfaz verifica el permiso y avisa que la acción queda en la bitácora

#### Scenario: Transición no permitida
- **WHEN** el estado actual no admite una transición
- **THEN** la interfaz no la ofrece como opción

### Requirement: Detalle del ciclo

La interfaz SHALL mostrar en el detalle de un ciclo el resumen, las labores, las cosechas, los costos acumulados y los ingresos, con el origen de cada cifra.

#### Scenario: Cifra rastreable
- **WHEN** la persona toca una cifra del detalle
- **THEN** la interfaz muestra los registros que la componen

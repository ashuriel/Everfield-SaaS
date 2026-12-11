# Revisión de contrato del primer bloque de KAN-26

**Estado:** contraste técnico preparado para revisión del líder. La copia revisada de *AgriNexo — Product Requirements Document* es v1.0, del 16 de noviembre de 2026, marcada *Draft for Approval*. Confirmar que sigue siendo la referencia antes de cerrar 1.3. Referencias de implementación: [matriz KAN-23](../../../docs/db/KAN-23_ERD_y_Modelo_Datos.md) y [DDL del dominio 2](../../../docs/db/sql/02_dominio2_fincas_ciclos_operaciones.sql).

## Alcance y decisiones por confirmar

| PRD | Modelo observado | Diferencia o decisión de contrato |
| --- | --- | --- |
| FR-008, fincas | UUID estable, nombre, localidad, responsable, área con unidad y par GPS. El DDL exige nombre y localidad y admite responsable y área nulos. | Confirmar si responsable y área son obligatorios al crear. Si se envía GPS, exigir ambas coordenadas. Verificar que el responsable pertenezca a la organización y que la unidad sea de área. |
| FR-009, unidades productivas | Cada unidad pertenece a una finca. Clase `fisica` o `logica`, código único por finca y padre opcional. | Definir tipos públicos de Alpha y regla de jerarquía. La FK del padre valida organización y existencia, pero el DDL no comprueba que el padre sea de la misma finca ni detecta ciclos de varios niveles. |
| FR-010, cultivos | Catálogo por organización, código único y unidad de producción. Las variedades pertenecen a un cultivo. | Confirmar si el alta exige unidad de producción y qué campos canónicos expone. Validar que una variedad asignada pertenezca al cultivo elegido. Las FK de la asignación comprueban cultivo y variedad por separado dentro de la organización. |
| FR-014/015, ciclos y policultivo | `unidades_ciclo` relaciona ciclo y unidad. `cultivos_unidad_ciclo` agrega cultivo, variedad y superficie o fracción. El esquema admite múltiples unidades, cultivos y ciclos simultáneos. | Confirmar cómo representar el ciclo sin parcela física exacta. Se propone usar una unidad lógica conforme al PRD. Confirmar si área, fracción o ambas se admiten y cuándo se validan límites acumulados. |
| FR-016, datos agronómicos | Fecha de establecimiento, método, área, densidad y estimación de cosecha son columnas opcionales. El DDL valida pares de cantidad/unidad y el orden de fechas cuando se informan. | Fijar la matriz de campos aplicables y obligatorios por tipo y método. Verificar expresamente hidroponía y vivero. |
| FR-017, estados y reapertura | El trigger controla transiciones, registra actor y exige motivo en suspensión, cancelación y reapertura. El catálogo RBAC revisado aún no contiene un permiso agrícola de reapertura. | Confirmar la correspondencia de `cosecha` y `completado` del PRD con `en_cosecha`, `cosechado` y `cerrado` del DDL. Acordar el permiso de reapertura y cómo se publica el estado. |

## Estado de ciclo

El DDL permite altas manuales en `borrador` o `planificado` y usa `planificado` por defecto. Permite `cerrado → activo` con motivo y evento auditable. El contrato debe distinguir `cosechado` de `cerrado` si se conservan ambos estados públicos. El actor se aporta desde la sesión, mediante el contexto transaccional o la columna autorizada de actor del estado. El cliente no elige la identidad del actor.

## Contrato HTTP para revisar

- Usar el ámbito existente `/api/v1/organizations/{organizationId}/...` con identificadores opacos y comprobación de permisos en el servidor. Aplicar Problem Details, incluida la denegación de acceso a recursos ajenos.
- Acordar con el líder las rutas y DTO de fincas, unidades, cultivos y ciclos, el alta de asociaciones y el cambio de estado. Propuesta para transiciones: una operación explícita con estado destino y motivo cuando corresponda.
- Dejar fuera de este primer bloque los perímetros geoespaciales de FR-013, las plantillas de FR-011 y la clonación de FR-019, etiquetadas como fases posteriores en la copia revisada.

## Pruebas de aceptación para el primer bloque

1. Crear una finca con ubicación y UUID estable, con dos unidades activas diferenciadas. Probar pares incompletos de coordenadas y área/unidad.
2. Registrar dos cultivos con distintas unidades de producción. Rechazar una variedad de otro cultivo y referencias de otro tenant.
3. Crear un ciclo con dos parcelas y otro sobre unidad lógica. Registrar dos cultivos simultáneos en una unidad. Verificar campos aplicables a hidroponía o vivero.
4. Rechazar transiciones inválidas y reapertura sin permiso o sin motivo. Registrar el actor, el motivo y los estados al reabrir correctamente.

## Dependencias de la migración

`fincas`, `unidades_productivas`, `cultivos` y `ciclos_produccion` hacen referencia a `lotes_importacion`, que a su vez depende de `adjuntos`. Incorporar primero esas dependencias y los catálogos `estandares_medida` y `unidades_medida`. Aplicar después las entidades agrícolas, las tablas de asociación y los eventos de estado con sus triggers. Preparar semillas y permisos del bloque en la misma secuencia incremental de EF Core.

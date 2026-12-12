# Revisión de contrato del primer bloque de KAN-26

El PO confirmó las reglas de producto el 12 de diciembre de 2026 y el cierre
de la revisión técnica con Xintao en la [tarea 1.3](tasks.md). El equipo confirmó como referencia
de trabajo el PRD v1.0 del 16 de noviembre de 2026, cuya copia conserva la
etiqueta *Draft for Approval*. La revisión también usó el SAD v1.0 del
18 de noviembre de 2026. Véanse la
[matriz KAN-23](../../../docs/db/KAN-23_ERD_y_Modelo_Datos.md) y el
[DDL del dominio 2](../../../docs/db/sql/02_dominio2_fincas_ciclos_operaciones.sql).

## Reglas del primer bloque

| PRD | Modelo de referencia | Comportamiento del contrato |
| --- | --- | --- |
| FR-004, permisos | El backend resuelve organización y membresía activa. KAN-23 plantea un ámbito por finca. | El permiso se evalúa en el servidor para la acción y las fincas afectadas, a partir de las unidades vinculadas. Una membresía activa por sí sola no concede acceso a todas las fincas. |
| FR-007, configuración inicial | La organización tiene estado de configuración. | Permitir guardar y reanudar el borrador. Habilitar el registro de labores cuando exista una organización activa, una finca con al menos una unidad productiva activa y un cultivo registrado en su catálogo. |
| FR-008, fincas | El DDL exige nombre, localidad y responsable. Admite superficie y GPS nulos. | Exigir nombre, localidad y un responsable con membresía activa en la organización. La superficie y el GPS son opcionales. Si se informa superficie, exigir su unidad de área. Si se informa GPS, exigir las dos coordenadas. |
| FR-009, unidades productivas | Cada unidad pertenece a una finca. El DDL admite un padre opcional y valida que pertenezca a la misma organización. | Admitir unidades físicas y lógicas. Cuando se indique un padre, exigir que esté en la misma finca y rechazar ciclos en la jerarquía. |
| FR-010, cultivos | El catálogo tiene ámbito de organización y exige una unidad de producción. Las variedades pertenecen a un cultivo. | Registrar cultivos con su unidad de producción. Si se asigna una variedad, verificar que pertenezca al cultivo elegido. |
| FR-014/015, ciclos y policultivo | `unidades_ciclo` vincula ciclos con unidades. `cultivos_unidad_ciclo` vincula cultivos y variedades a esa relación. | Asociar cada ciclo o campaña con una o varias unidades productivas. Las fincas se obtienen a través de esas unidades. Admitir unidades lógicas para ciclos sin parcela física exacta y cultivos y ciclos simultáneos en la misma unidad. |
| FR-016, datos agronómicos | El DDL admite datos agronómicos incompletos y valida los pares cantidad/unidad y el orden de fechas cuando se informan. | Permitir guardar el ciclo con datos agronómicos pendientes en borrador. Al activarlo, validar los campos aplicables al tipo y método de producción. La activación de un ciclo de hidroponía o vivero no debe depender de una densidad por superficie de terreno que no le aplique. |
| FR-017, estados y reapertura | El trigger valida las transiciones, guarda el actor y exige motivo para suspender, cancelar y reabrir. | Usar `en_cosecha` para «Cosecha» y `cerrado` para «Completado». Conservar `cosechado` como estado previo al cierre. Permitir al Org Admin reabrir un ciclo completado y delegar esa acción a un Farm Manager con permiso explícito sobre las fincas afectadas. |

## Aplicación del contrato en las tareas 2.1 y 2.2

- El [contrato OpenAPI agrícola](../../../docs/openapi/agriculture.v1.json)
  define las rutas bajo `/api/v1/organizations/{organizationId}/...`, los DTO
  y las transiciones. Las altas devuelven un identificador estable. Para
  editar se envían los datos completos y la versión leída. Un conflicto de
  versión devuelve `409`. Los errores usan Problem Details.
- Reflejar en la migración y el servicio las restricciones de jerarquía y
  pertenencia, el alcance de finca a través de las unidades y la delegación del
  permiso de reapertura. Cubrir el caso de ciclos con unidades en fincas
  distintas al verificar los permisos.
- Mantener los perímetros geoespaciales (FR-013), las plantillas (FR-011) y
  la clonación (FR-019) en las etapas definidas por el PRD.

### Reglas de la demostración de 2.2 para integrar en 2.1

- El alta se reanuda por pasos guardados. `GET /setup` calcula los pasos
  pendientes para las fincas accesibles. El control al registrar labores
  corresponde a 2.3.
- El administrador gestiona fincas, catálogo y permisos. El Farm Manager
  gestiona unidades y ciclos de las fincas asignadas. Se requiere acceso a
  todas las fincas del ciclo, incluso al consultar la lista y el historial.
  La reapertura delegada exige `canReopen` en cada una. Cambiar el rol o
  desactivar la membresía invalida las asignaciones anteriores.
- Para toda unidad física o lógica y cualquier método, un borrador exige
  al menos una unidad y admite una lista de cultivos vacía. La activación
  exige un cultivo por unidad como mínimo, con fecha de establecimiento y
  método en cada asignación. La variedad, superficie, fracción y densidad
  son opcionales, también en hidroponía, vivero e invernadero. Si se informan
  área y fracción, validar su equivalencia cuando se conozca la superficie.
  Los cultivos superpuestos pueden sumar más del 100 %.
- `expectsHarvest` vale `true` por defecto. En ese caso se exige la fecha
  estimada de cosecha por asignación al activar y se pasa por `cosechado`
  antes de cerrar. Si vale `false`, se puede cerrar directamente desde
  `activo` y se excluyen los estados de cosecha.

## Pruebas de aceptación para el primer bloque

Los [escenarios de operaciones agrícolas](specs/agricultural-operations/spec.md)
definen la aceptación de 2.2. La [tarea 2.2](tasks.md) enlaza las pruebas
y distingue la evidencia de la demo de las verificaciones de persistencia
pendientes. En 2.3 se debe comprobar además que el servidor rechaza el
registro de labores mientras falte un componente de la configuración inicial
y lo permite al completarla si el actor tiene los permisos requeridos.

## Dependencias de la migración

La migración base `20261211200000_AgriculturalOperations` ya incluye
`adjuntos`, `lotes_importacion` y los catálogos de medidas antes de las tablas
agrícolas, sus asociaciones y los eventos de estado. Las entidades agrícolas
referencian los lotes de importación y estos referencian los adjuntos. Véase el
[contrato de base de datos](../../../docs/db/KAN-26_Contrato_BD_Operaciones_Alpha.md).

Las claves foráneas actuales comprueban la organización del padre y de las
referencias a cultivo y variedad. La integración debe comprobar además que el
padre esté en la misma finca, que la jerarquía no tenga ciclos y que la variedad
pertenezca al cultivo elegido. La [tarea 2.1](tasks.md#persistencia-y-operación)
distingue las revisiones de Xintao como DBA del mapeo e integración en Backend.
Para la sesión agrícola en PostgreSQL, comprobar los permisos vigentes y usar
el trigger como única fuente de eventos persistentes.

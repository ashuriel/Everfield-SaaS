# Revisión de contrato del primer bloque de KAN-26

El PO confirmó las reglas de producto el 12 de diciembre de 2026 y el cierre
de la revisión técnica con Xintao y el DBA en la [tarea 1.3](tasks.md).
La revisión usó el PRD v1.0 aprobado del 16 de noviembre de 2026 y el SAD v1.0
aprobado del 18 de noviembre de 2026. Véanse la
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

- Documentar rutas, DTO, tipos de unidad y nombres de estados en OpenAPI dentro
  de `/api/v1/organizations/{organizationId}/...`. Mantener identificadores
  opacos y respuestas Problem Details. Para cambiar estado, usar una operación
  explícita con estado destino y motivo cuando corresponda.
- Reflejar en la migración y el servicio las restricciones de jerarquía y
  pertenencia, el alcance de finca a través de las unidades y la delegación del
  permiso de reapertura. Cubrir el caso de ciclos con unidades en fincas
  distintas al verificar los permisos.
- Documentar por tipo y método los campos exigidos en la activación y cuándo
  registrar área o proporción de policultivo. Mantener los perímetros
  geoespaciales (FR-013), las plantillas (FR-011) y la clonación (FR-019) en las
  etapas definidas por el PRD.

## Pruebas de aceptación para el primer bloque

1. Guardar y reanudar un borrador de configuración. Rechazar el registro de
   labores mientras falte un componente de la configuración inicial. Permitirlo
   cuando esté completa y el actor tenga los permisos requeridos.
2. Crear una finca con UUID estable, sin superficie ni GPS, y dos unidades
   activas diferenciadas. Rechazar un responsable sin membresía activa, pares
   incompletos de coordenadas o área/unidad, un padre de otra finca y un ciclo
   en la jerarquía.
3. Registrar dos cultivos con distintas unidades de producción. Rechazar una
   variedad de otro cultivo y referencias de otro tenant.
4. Crear un ciclo con dos parcelas y otro sobre una unidad lógica. Registrar
   dos cultivos simultáneos en una unidad. Guardar un borrador incompleto,
   rechazar la activación si faltan datos aplicables y permitir activar
   hidroponía o vivero sin densidad por superficie de terreno.
5. Denegar la consulta o modificación de una finca ajena al ámbito del actor,
   aunque pertenezca al mismo tenant. Rechazar transiciones inválidas y
   reaperturas sin permiso o motivo. Permitir la reapertura a un Farm Manager
   con permiso delegado y ámbito suficiente. Guardar actor autenticado,
   motivo y estados anterior y nuevo.

## Dependencias de la migración

`fincas`, `unidades_productivas`, `cultivos` y `ciclos_produccion` hacen referencia a `lotes_importacion`, que a su vez depende de `adjuntos`. Incorporar primero esas dependencias y los catálogos `estandares_medida` y `unidades_medida`. Aplicar después las entidades agrícolas, las tablas de asociación y los eventos de estado con sus triggers. Preparar semillas y permisos del bloque en la misma secuencia incremental de EF Core.

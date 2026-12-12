# Design

## Context

El monolito ASP.NET Core ya integra identidad y organizaciones con EF Core y Neon. La migración aplicada contiene ocho tablas. KAN-23 y KAN-24 aportan el esquema agrícola de referencia, catálogos, vistas, datos QA y herramientas operativas. Las tareas 1.1 y 1.2 verificaron en Testcontainers los roles de prueba y los datos de dos organizaciones.

## Goals / Non-Goals

**Goals:** Entregar operaciones, transacciones y lectura agrícola verificables, con pruebas de aislamiento, consistencia, trazabilidad y reconciliación.

**Non-Goals:** Cambiar el proveedor de identidad, el alojamiento de la API o el alcance de la tarea 5.3 de la base backend.

## Decisions

1. Aplicar migraciones EF Core incrementales desde la línea base de ocho tablas. Mapear dependencias de soporte del dominio 1 antes del DDL agrícola que las referencia. Separar estructura agrícola, operaciones, transacciones y vistas según sus dependencias. Contrastar índices, permisos, triggers y datos semilla con KAN-23/KAN-24. Usar los scripts de inicialización completa para entornos desechables y verificar la ruta de actualización en una base que ya tenga la migración inicial.
2. Xintao prepara las migraciones y pruebas con el DBA. El líder implementa endpoints y servicios. Las dos líneas avanzan en paralelo con un acuerdo de claves, estados y contratos por bloque. El bootstrap de pruebas habilita LOGIN y asigna credenciales temporales al rol de migración y al de aplicación únicamente en el contenedor.
3. Reutilizar el contexto de organización y consultar permisos vigentes. Las claves, consultas, operaciones y exportaciones se acotan por organización. Usar Problem Details según las convenciones de la API existente.
4. Validar primero fincas, unidades, cultivos y ciclos. Actividades e insumos usan esos identificadores. Compradores se pueden desarrollar en paralelo. Antes de implementar confirmaciones de cosecha, inventario y ventas, acordar estados, unidad de medida, redondeo, transacción, idempotencia y correcciones conforme al PRD.
5. Evaluar las cuatro vistas de referencia como fuentes de lectura. Para cada indicador registrar fórmula, unidad, filtros y estados incluidos. Verificar consultas y exportaciones con conjuntos pequeños de resultados calculables a mano.
6. El frontend consume los contratos del líder. La validación de Azure y Neon puede avanzar antes de que Luis entregue la versión de Vercel Preview. La aceptación final requiere probar los procesos funcionales desde el frontend.

### Estructura agrícola de KAN-26 (tareas 2.1 y 2.2)

El [contrato del primer bloque](first-block-contract.md) recoge las decisiones de
producto y las dependencias de datos. Los [escenarios de operaciones agrícolas](specs/agricultural-operations/spec.md)
definen la aceptación. La [interfaz HTTP](../../../docs/openapi/agriculture.v1.json)
se verifica contra el documento generado por el host.

- **Demostración local.** En Development, la sesión agrícola en memoria comparte
  con identidad el bloqueo que protege la consulta de membresía y la operación.
  Los datos se separan por organización y se pierden al detener el proceso.
  El perfil PostgreSQL mantiene deshabilitadas las rutas agrícolas hasta
  integrar 2.1. Nunca debe recurrir al almacenamiento temporal de la demo.
- **Autorización.** Resolver el actor de la sesión y los permisos vigentes en
  el servidor. Obtener las fincas a través de las unidades del ciclo. Para
  editar asociaciones, comprobar tanto las actuales como las propuestas.
  Aplicar el alcance completo antes de filtrar resultados por finca y verificar
  la delegación de reapertura por separado. Validar CSRF en cada escritura.
- **Integración con PostgreSQL.** Usar los mapeos de 2.1 y el contexto de
  organización existente. Para cambiar un padre, bloquear la finca y recorrer
  los ancestros en la misma transacción. Para cambios de estado, comprobar
  `version_fila`, enviar el actor autenticado y el motivo al motor y dejar
  que el trigger registre el único evento persistente. Una versión obsoleta
  requiere volver a leer el recurso antes de reintentar.
- **Verificación.** Repetir los recorridos HTTP en PostgreSQL 17 desechable
  desde una base vacía y desde la migración inicial. Comprobar que los datos
  sobreviven al reinicio y que un fallo revierte el cambio y su evento juntos.

### Labores e insumos (tarea 2.3)

- Reutilizar la sesión agrícola, los permisos y la configuración mínima de 2.2.
  La unidad es obligatoria. Cuando se indique ciclo, resolver la pareja
  ciclo–unidad y comprobar el acceso a todas sus fincas. En PostgreSQL
  guardar exclusivamente esa asociación o la unidad independiente, según
  [KAN-23](../../../docs/db/KAN-23_ERD_y_Modelo_Datos.md).
- Conservar el responsable indicado y obtener de la sesión el autor de cada
  cambio. Admitir labores planificadas y ejecutadas, participantes con cuenta
  o cuadrillas por nombre, horas e importes con moneda, notas y GPS opcional.
  Los filtros por día usan la fecha real o, en su defecto, la planificada en
  la zona horaria de la organización.
- La confirmación usa la versión y una clave de idempotencia por organización.
  Validar todas las líneas y sumar las cantidades convertidas por artículo
  antes de aplicar consumos. En la demo se conserva la cantidad capturada y
  se redondea cada salida a cuatro decimales en la unidad del artículo.
  Revisar el redondeo con el DBA en 3.1. Conservar el identificador de cada línea y su
  salida. Comprobar el acceso vigente incluso al recuperar un resultado previo.
  El estado confirmado y el cancelado impiden ediciones directas.
- La demo utiliza insumos y saldos sintéticos por finca. La escritura real
  depende de las tablas de 2.1 y del catálogo y los movimientos de 3.2 y 3.3.
  En PostgreSQL, confirmar labor, clave, auditoría y movimientos en una
  transacción según KAN-23 §5.1. La labor de cosecha registra trabajo y la
  producción se contabiliza por separado en 3.3.
- Las incidencias comparten el alcance de unidad y ciclo de las labores.
  Las evidencias se reciben como imágenes JPEG o PNG de hasta 5 MiB en la
  demo, con comprobación de firma y tamaño y un máximo de 50 MiB por
  organización en memoria. Conservar metadatos y SHA-256
  separados del contenido privado. Resolver el registro propietario en cada
  descarga, sin URL pública. Para la integración usar los metadatos de
  `adjuntos` y `evidencias_operacion` de 2.1 y el almacenamiento privado del SAD.

### Revisión contractual de la tarea 3.1

KAN-26 · Borrador para revisión técnica. La revisión se basa en el PRD v1.0
aprobado el 16 de noviembre de 2026 (§§ 5.5–5.8) y el SAD v1.0 aprobado el
18 de noviembre de 2026 (§ 7).
Referencias de persistencia de [KAN-23, § 5.2](../../../docs/db/KAN-23_ERD_y_Modelo_Datos.md),
[dominio 3](../../../docs/db/sql/03_dominio3_cosecha_inventario_ventas.sql)
y [vistas](../../../docs/db/sql/04_vistas_y_privilegios.sql).

#### Decisiones del PO del 12 de diciembre de 2026

- **FR-026.** Cada cosecha requiere un ciclo y una unidad productiva vinculada
  a él. El servidor deduce la finca de la unidad. En policultivo se debe
  identificar el cultivo asignado a esa unidad en ese ciclo.
- **FR-026 y FR-017.** La cosecha final registra producción. El cambio del
  ciclo a «Cosechado» sigue siendo una acción explícita con los permisos y
  transiciones del [primer bloque](first-block-contract.md).
- **FR-041.** «Costo por unidad comercializable» divide el costo operativo
  neto del ciclo en cada moneda entre la cantidad comercializable de sus
  cosechas confirmadas. Se excluyen rechazos y mermas. La fórmula coincide
  con `v_resumen_economico_ciclo`.

#### Límites de transacción propuestos para revisión

| Operación | Efectos que se guardan juntos | Corrección |
| --- | --- | --- |
| Cosecha (FR-026–029) | Validar el total reportado contra los lotes y la clasificación de cada lote. Pasar de borrador o pendiente de aprobación a confirmado y registrar una entrada por lote con cantidad comercializable positiva. | Para anular, comprobar disponibilidad y revertir las entradas vinculadas. Si falta saldo, conservar la cosecha y todos sus movimientos. |
| Inventario y labor (FR-032–035) | Registrar movimiento y saldo anterior y posterior. Confirmar la labor junto con un consumo por línea de insumo. Una transferencia enlaza salida y entrada. | Conservar el movimiento original y vincular un ajuste autorizado o una reversión única con motivo. |
| Costos (FR-039–041) | Confirmar el cargo con su origen y moneda. Contabilizar una sola vez cada movimiento que origine un costo. | Conservar el cargo revertido y su contrapartida negativa para calcular el neto. |
| Venta simple (FR-044–046) | Pasar de borrador a confirmado con comprador, importes y una salida por detalle de inventario. El comprobante es interno y no fiscal. | Cancelar la venta y revertir sus salidas en la misma operación. |

En cada confirmación, validar permisos vigentes, bloquear el registro de origen
y los saldos en orden estable y verificar la disponibilidad antes de descontar.
Guardar estado, versión, movimientos, auditoría y resultado de idempotencia en
la misma transacción. Un fallo revierte el conjunto. La unicidad por origen
protege también frente a dos solicitudes con claves distintas.

#### Pendientes con Xintao y el DBA

- **Origen y clasificación.** El DDL permite omitir unidad, asignación de
  cultivo y disposición de merma. Acordar cómo reforzar las validaciones de
  FR-026 y FR-028 en el servicio y la migración. La vista de costos solo
  incluye filas con ciclo explícito. Acordar cómo conservarlo en los cargos
  derivados de labores sin atribuir a un ciclo arbitrario los costos de una unidad.
- **Precisión.** Comparar las conversiones de 2.3 con el factor de seis
  decimales del lote. KAN-23 propone redondear a cuatro decimales por lote
  tras convertir a la unidad de inventario. En ventas, redondear cantidad
  por precio a cuatro decimales antes del descuento de línea y aplicar el
  descuento general una vez sobre la suma. Validar casos límite y reversiones
  por el importe y la cantidad originales.
- **Contrato HTTP.** La [demo de 2.3](../../../docs/openapi/agriculture.v1.json)
  recibe `idempotencyKey` y `version` en el cuerpo. KAN-23 prevé
  `Idempotency-Key` por organización y operación con hash de solicitud, y
  `ETag`/`If-Match` sobre `version_fila`. Acordar la compatibilidad con la
  demo y el conflicto de versión con frontend y QA. KAN-23 documenta 409 y
  [KAN-28](../define-alpha-frontend-design/specs/app-shell-navigation/spec.md) espera 412.

## Risks / Trade-offs

- El DDL completo y la base ya migrada tienen distintos puntos de partida. Probar desde cero y desde la línea base antes de aplicar en Neon.
- La confirmación concurrente y los reintentos pueden duplicar movimientos o desajustar saldos. Probar concurrencia, rollback e idempotencia contra PostgreSQL.
- El repositorio revisado no contiene el PRD completo. Las fórmulas, transiciones y formatos aún por confirmar se resuelven con el PRD vigente antes de implementar o aceptar cada flujo afectado.
- La entrega final depende de la disponibilidad del frontend. Mantener evidencia de API y base de datos mientras se prepara la validación integrada.

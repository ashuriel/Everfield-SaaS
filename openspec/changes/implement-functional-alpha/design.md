# Design

## Context

El monolito ASP.NET Core ya integra identidad y organizaciones con EF Core y Neon. La migración aplicada contiene ocho tablas. KAN-23 y KAN-24 aportan el esquema agrícola de referencia, catálogos, vistas, datos QA y herramientas operativas. Las tareas 1.1 y 1.2 verificaron en Testcontainers los roles de prueba y los datos de dos organizaciones.

## Goals / Non-Goals

**Goals:** Entregar operaciones, transacciones y lectura agrícola verificables, con pruebas de aislamiento, consistencia, trazabilidad y reconciliación.

**Non-Goals:** Cambiar el proveedor de identidad, el alojamiento de la API o el alcance de la tarea 5.3 de la base backend.

## Decisions

1. Aplicar migraciones EF Core incrementales desde la línea base de ocho tablas. Mapear dependencias de soporte del dominio 1 antes del DDL agrícola que las referencia. Separar estructura agrícola, operaciones, transacciones y vistas según sus dependencias. Contrastar índices, permisos, triggers y datos semilla con KAN-23/KAN-24. Usar los scripts de inicialización completa para entornos desechables y verificar la ruta de actualización en una base que ya tenga la migración inicial.
2. Xintao asume el liderazgo técnico, Backend y DBA para completar KAN-26 tras la entrega de las APIs de demostración de Aníbal. Administra los datos QA, la secuencia de migraciones y la integración de los servicios persistentes. Valida cada migración en PostgreSQL antes de aplicarla al entorno de integración con el rol de migración y confirma el resultado con el rol de aplicación. El bootstrap habilita LOGIN y asigna credenciales temporales al rol de migración y al de aplicación únicamente en el contenedor.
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
  El perfil PostgreSQL expone las consultas de fincas y la gestión de sus
  alcances. Las restantes rutas se habilitan a medida que se integra su
  persistencia. El perfil usa sus propios servicios para las rutas habilitadas.
- **Autorización.** Resolver el actor de la sesión y los permisos vigentes en
  el servidor. Obtener las fincas a través de las unidades del ciclo. Para
  editar asociaciones, comprobar tanto las actuales como las propuestas.
  Aplicar el alcance completo antes de filtrar resultados por finca y verificar
  la delegación de reapertura por separado. Validar CSRF en cada escritura.
  En PostgreSQL, `alcances_finca_membresia` conserva la versión del conjunto
  y `permisos_finca_membresia` registra cada finca y `puede_reabrir`. Una
  sustitución debe bloquear primero la membresía, validar después la versión
  del conjunto y guardar permisos, versión y auditoría en la misma transacción.
  El cambio de rol o la desactivación elimina los permisos e invalida la
  versión anterior. Reactivar una membresía requiere una nueva asignación.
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

Las [intervenciones de 2.1–2.4](tasks.md#persistencia-y-operación) separan el
trabajo de esquema, mapeo y verificación de estas reglas.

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

KAN-26 · Revisión técnica. La referencia de trabajo es el PRD v1.0 del
16 de noviembre de 2026 (§§ 5.5–5.8), cuya copia conserva la etiqueta
*Draft for Approval*, y el SAD v1.0 del 18 de noviembre de 2026 (§ 7).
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
- **FR-021, FR-034 y FR-039.** Al confirmar la labor en 3.3, crear un cargo
  por línea de mano de obra con importe total positivo en su moneda. El total
  declarado ya incluye a la cuadrilla. Las horas y el jornal por sí solos
  quedan como referencia. Un insumo sin precio solo descuenta existencias.
- **FR-039–041.** Heredar el ciclo de la labor cuando exista. Si la labor
  carece de ciclo o el costo solo está vinculado a la unidad, conservar el
  cargo en la unidad y excluirlo del indicador hasta que se le asigne un
  ciclo explícitamente. La vista `v_resumen_economico_ciclo` solo agrega
  costos con ciclo informado.

#### Alcance HTTP confirmado por el Systems Architect el 12 de diciembre de 2026

En las rutas nuevas de 3.3, usar `Idempotency-Key` para comandos de efecto
único y `ETag`/`If-Match` para el control de versión de recursos existentes.
Conservar el [contrato de 2.2 y 2.3](../../../docs/openapi/agriculture.v1.json)
con `version` en el cuerpo, 409 por versión obsoleta e `idempotencyKey` en la
confirmación de labores. El registro de decisiones de 3.1 documenta el cierre de la revisión técnica.

#### Límites de transacción propuestos para revisión

| Operación | Efectos que se guardan juntos | Corrección |
| --- | --- | --- |
| Cosecha (FR-026–029) | Validar el total reportado contra los lotes y la clasificación de cada lote. Pasar de borrador o pendiente de aprobación a confirmado y registrar una entrada por lote con cantidad comercializable positiva. | Para anular, comprobar disponibilidad y revertir las entradas vinculadas. Si falta saldo, conservar la cosecha y todos sus movimientos. |
| Inventario y labor (FR-021, FR-032–035, FR-039) | Confirmar la labor, los consumos por línea con saldo anterior y posterior y los cargos de mano de obra en una sola transacción. Una transferencia enlaza salida y entrada. | Conservar el movimiento original y vincular un ajuste autorizado o una reversión única con motivo. |
| Costos (FR-039–041) | Confirmar el cargo con su origen y moneda. Contabilizar una sola vez cada movimiento que origine un costo. | Conservar el cargo revertido y su contrapartida negativa para calcular el neto. |
| Venta simple (FR-044–046) | Pasar de borrador a confirmado con comprador, importes y una salida por detalle de inventario. El comprobante es interno y no fiscal. | Cancelar la venta y revertir sus salidas en la misma operación. |

En cada confirmación, validar permisos vigentes, bloquear el registro de origen
y los saldos en orden estable y verificar la disponibilidad antes de descontar.
Guardar estado, versión, movimientos, auditoría y resultado de idempotencia en
la misma transacción. Un fallo revierte el conjunto. La unicidad por origen
protege también frente a dos solicitudes con claves distintas.

#### Revisión de persistencia y acuerdos técnicos pendientes

Registrar cada resolución en [transacciones y costos](tasks.md#transacciones-y-costos).
Las decisiones del PO y del Systems Architect anteriores se mantienen vigentes.

El 12 de diciembre de 2026 se completó el contraste de esquema para cuatro
decisiones de DBA de 3.1. La migración y su validación corresponden a 3.2.

| Área | Decisión de persistencia |
| --- | --- |
| Origen de cosecha | Resolver la asignación de cultivo de la unidad del ciclo y derivar la finca de la unidad productiva. En confirmación, exigir coherencia entre estas referencias y exigir causa y disposición para las cantidades rechazadas o de merma. El DDL de referencia valida referencias individuales, por lo que 3.2 debe cerrar esas brechas. |
| Conversión | Guardar el numerador y denominador usados como parte del lote convertido, con ambos valores positivos. El factor de seis decimales del DDL puede conservarse como valor derivado informativo. Usar la cantidad final registrada para revertir. Para 1 000 lb, `45359237 / 100000000` produce 453,5924 kg a cuatro decimales, frente a 453,5920 kg con el factor truncado a seis posiciones. |
| Cargos por labor | Vincular el cargo a la línea de `mano_obra_labor` con FK por organización y exigir un cargo por línea con índice único parcial. Conservar el índice de reversión única del cargo original. El importe por sí solo no identifica una línea. |
| Compradores | Preservar el código único por organización, la identificación opcional en par completo y la FK de ventas. Desactivar conserva las referencias históricas. Validar al seleccionar un comprador para una venta nueva que siga activo. |

Para movimientos, conservar los índices parciales de entrada por lote de
cosecha, salida por detalle de venta y reversión única. El consumo por línea
de labor requiere identificar su línea de origen y el saldo seleccionado.
La actualización de saldos y el enlace de las dos contrapartidas de una
transferencia se verifican con el acuerdo transaccional. Las referencias
`ON DELETE RESTRICT` impiden purgar indiscriminadamente las claves de
idempotencia. Mantener como propuesta la expiración de siete días del DDL
hasta confirmar el contrato de respuesta después de expirar y la retención
del cuerpo.

**Origen de cosecha.** Las claves foráneas actuales comprueban cada referencia
por separado y admiten unidad y asignación nulas. Proponemos que el servicio
resuelva la asignación única o valide la elegida en policultivo y derive de
ella unidad, ciclo y finca. Revisar en 3.2 cómo impedir combinaciones
incoherentes en PostgreSQL. Exigir causa y disposición ante rechazo o merma
tanto en el servicio como en la base. Hoy el DDL solo exige la causa.

**Precisión y reversión.** Usar las razones del [catálogo](../../../docs/db/sql/05_catalogos_semilla.sql)
para convertir unidades compatibles. Redondear una vez por línea o lote a cuatro
decimales, con empates alejados de cero, y sumar después. Con 1 000 lb la
razón exacta da 453,5924 kg. El factor del lote a seis decimales da 453,5920 kg.
Proponemos conservar la razón utilizada para que el cálculo sea reproducible.
Rechazar una conversión positiva que quede en cero y un saco sin equivalencia
definida si se pretende convertirlo a masa.

En ventas, calcular `redondear(cantidad × precio, 4) − descuento de línea`
y aplicar el descuento general una vez a la suma. Para 1,2345 × 5,5 el importe
previo a descuentos es 6,7898. Revertir la cantidad o el importe registrado
con signo opuesto, sin recalcular con precios o factores posteriores. Validar
saldo y unicidad de la reversión para todas las líneas antes de aplicarla.

**Costos de labores.** El DDL vincula el cargo a la labor y carece de una
referencia a la línea de mano de obra. Validar para 3.2 una clave foránea a
`mano_obra_labor` por organización e identificador de línea y un índice único
para los cargos derivados de esa línea. Las reversiones deben poder vincularse
al cargo original. Dos cuadrillas con igual nombre e importe siguen siendo
dos líneas distintas.

**Compradores (FR-044).** Para 3.2 proponemos alta, consulta, edición y
desactivación por organización. Código único en la organización y nombre
visible obligatorios. Si se informa identificación operativa, exigir tipo y
número juntos. Admitir contacto y condiciones comerciales. La desactivación
conserva las ventas históricas e impide seleccionar al comprador en ventas nuevas.

**Conflictos HTTP.** El [modelo de datos de KAN-23](../../../docs/db/KAN-23_ERD_y_Modelo_Datos.md)
propone 409 para ediciones concurrentes. El [contrato de persistencia](../../../docs/db/KAN-23_Contrato_Persistencia_Backend.md)
y [KAN-28](../define-alpha-frontend-design/specs/app-shell-navigation/spec.md)
coinciden en 412 cuando falla `If-Match`. Ambos documentos de KAN-23 son v1.0
del 4 de diciembre de 2026 y están pendientes de acuerdo. Validar con Xintao,
frontend y QA la propuesta de devolver 412 cuando falle `If-Match` y 409
para inventario insuficiente, estado incompatible o clave reutilizada con
otro contenido. Explicar cada causa con Problem Details.

**Reintentos.** Revisar permisos antes de devolver un resultado guardado.
Reservar la clave por organización y operación, con una huella SHA-256 del
recurso, la versión solicitada y el contenido normalizado. En un reintento
idéntico, recuperar el resultado antes de comparar la versión actual. Una
confirmación exitosa ya habrá cambiado esa versión. Otra solicitud con la misma
clave y distinto contenido produce 409. Con otra clave, la unicidad por origen
debe seguir impidiendo una segunda entrada, salida, reversión o cargo.

El [DDL de identidad](../../../docs/db/sql/01_dominio1_identidad_multitenant.sql)
propone siete días para la expiración y el SAD deja el plazo abierto. Separar
la vigencia de la respuesta del historial de la operación. Las referencias
`ON DELETE RESTRICT` del dominio 3 impiden borrar claves vinculadas. Acordar
con el DBA la conservación de la referencia y la depuración del cuerpo de respuesta.

#### Registro de decisiones de 3.1 · 12 de diciembre de 2026

Xintao asume la responsabilidad técnica y de persistencia tras la entrega de
Aníbal. La delegación fue comunicada por Xintao con el mensaje de aprobación
de Aníbal adjunto a la conversación de KAN-26. Se mantiene el alcance de
producto acordado con el PO. Este registro fija el diseño para 3.2–3.4.

| Tema | Decisión |
| --- | --- |
| Cosecha y labor | Confirmar en una transacción el estado, la versión, el resultado idempotente, la auditoría y todos los efectos. Una cosecha genera una entrada por lote comercializable positivo. Una labor vincula cada consumo al saldo y línea elegidos, y cada cargo al origen correspondiente. Los cargos sin ciclo quedan en la unidad. La transición del ciclo a «Cosechado» sigue explícita. |
| Saldos y reversiones | Bloquear el origen y adquirir los bloqueos de saldo por identificador en orden ascendente. Consolidar por saldo las cantidades a descontar y condicionar cada actualización a disponibilidad suficiente. Registrar las dos contrapartidas de una transferencia en la misma transacción. Conservar los índices únicos de origen y reversión, extiéndase la unicidad a cada línea de consumo. Ante un fallo, revertir todos los cambios y el recibo. |
| Precisión | Conservar la razón exacta de conversión y redondear una vez por línea o lote a cuatro decimales, con empates alejándose de cero. Aplicar el descuento de línea al producto redondeado y el descuento general una vez. Revertir los valores registrados. |
| Contrato HTTP | Mantener `version` y HTTP 409 en 2.2–2.3, y `idempotencyKey` en el cuerpo de confirmación de labor. En 3.3, mantener `If-Match` con HTTP 412 para versión obsoleta, HTTP 409 para conflictos de negocio y el encabezado `Idempotency-Key` de 8–255 caracteres ASCII visibles, sin coma. Ampliar las columnas de 128 caracteres que almacenen la clave externa en 3.2. |
| Reintento | Resolver el acceso vigente antes de consultar el recibo. Reservar la clave por organización y operación, con huella SHA-256 de actor, recurso, versión original y contenido normalizado. Recuperar un recibo idéntico antes de comparar la versión actual. Una huella distinta con la misma clave devuelve 409. Los efectos únicos se protegen también por origen. |
| Retención | Mantener la respuesta durante siete días, como prevé KAN-23. Después, depurar el cuerpo y conservar la clave, huella y referencias. Un reintento con clave vencida devuelve 409 con Problem Details y no repite la operación. |
| Compradores | Aplicar el OpenAPI publicado para alta, consulta, edición y desactivación. Conservar los vínculos históricos y exigir un comprador activo al seleccionarlo para una venta nueva. |

El [contrato agrícola](../../../docs/openapi/agriculture.v1.json) y las
[pruebas de transacciones](../../../tests/Everfield.Api.Tests/TransactionTests.cs)
respaldan la interfaz existente y el comportamiento en memoria. Los bloqueos,
la retención y la migración se verifican en PostgreSQL en 3.2–3.4.

### API local de transacciones (3.3)

El PO autorizó usar la revisión preliminar de 3.1 en Development.
PostgreSQL sigue pendiente de 3.2. Los [acuerdos técnicos](#registro-de-decisiones-de-31--12-de-diciembre-de-2026)
quedan registrados arriba. El catálogo es organizacional. Cada finca tiene su
ubicación inicial y saldos separados por artículo, ubicación y lote. La demo
registra las cantidades iniciales de 2.3 como entradas. En `activity-inputs`
el identificador selecciona un saldo concreto. Una línea equivale a un lote
y un movimiento. La venta también exige saldo y obtiene el ciclo desde el lote.

Las operaciones usan la sesión y el bloqueo de membresía existentes. Preparar
los movimientos y cargos antes de publicar los cambios. Los registros y
respuestas de reintento solo duran hasta reiniciar el proceso. Cada escritura
comprueba permisos incluso al recuperar una respuesta. Los comandos POST
nuevos usan `Idempotency-Key` y las modificaciones de recursos existentes
requieren el `ETag` leído en `If-Match`. Se usa 412 si la versión cambió y
409 para conflictos de negocio. Mantener los contratos de 2.2 y 2.3.

### Consultas de la sección 4

KAN-26 usa una proyección de lectura por solicitud y organización. El panel y los siete reportes comparten cálculos. La descarga recibe una copia ya autorizada y la serializa fuera del bloqueo de la organización. No se almacenan archivos. Los permisos se evalúan al consultar, incluso en cortes anteriores. Solo administración accede al área comercial.

Las fechas son inclusivas en America/Santo_Domingo, desde el inicio hasta hoy por defecto. Ciclos y labores pendientes usan el último estado al cierre. Confirmaciones y compensaciones impactan en su fecha de registro, conservando fecha de negocio y referencias. El saldo inicial acumula los movimientos anteriores y el final suma entradas y resta salidas. La finca del inventario es la ubicación física. La unidad productiva procede del lote trazable. Los cargos sin ciclo quedan fuera de FR-041 y una asignación posterior solo aplica desde su registro. Un costo de ciclo sin unidad se atribuye a finca solo si es única.

Separar moneda y medida. Calcular sobre decimales y redondear a cuatro posiciones alejándose de cero en empates. Distribuir el descuento de cabecera en proporción al subtotal de línea después del descuento propio antes de filtrar, conservando el residuo. FR-041 usa cargos netos del ciclo entre cantidad comercializable, con causa cuando falta base comparable. Costos e ingresos se presentan separados. FR-043 queda para Beta.

Las [vistas actuales](../../../docs/db/sql/04_vistas_y_privilegios.sql) sirven de contraste al día. La reconstrucción temporal y conciliación persistente quedan asignadas en [4.1–4.3](tasks.md#4-indicadores-reportes-y-exportaciones). La demo usa eventos en memoria. PostgreSQL reconstruye los cortes con los eventos y movimientos de la organización en una transacción de lectura repetible. La validación DBA de las vistas sigue abierta.

### Acuerdos de API del 13 de diciembre

Aníbal confirmó el alcance delegado de KAN-26 y KAN-29. Mantener los contratos existentes y agregar GET /api/v1/organizations/{organizationId}/production-units con farmId y active opcionales. Las respuestas incluyen finca, versión e identificador. Sesión devuelve nombre visible y permiso de crear organizaciones. Administración puede añadir un miembro con userId o username. Los nombres de responsables y actores se resuelven en su organización.

El encargado consulta movimientos operativos de sus fincas. Se excluyen ventas, contrapartidas comerciales y referencias fuera del alcance. Administración conserva las altas de catálogo, compradores y operaciones comerciales. Cada movimiento distingue saldo de lote y total del artículo en el ámbito visible. Generar códigos de lote omitidos y una referencia de venta interna V- seguida de ocho caracteres únicos por organización. Guardar el resultado de cada reintento junto a los cambios. El POST de labor acepta Idempotency-Key opcional y conserva la clave de confirmación en el cuerpo. Identificar faltantes, versión obsoleta y CSRF mediante type en Problem Details.

Aplicar migraciones adicionales solo en pruebas aisladas. Usar lecturas consistentes por organización, eventos para cortes históricos y transacciones con bloqueos de origen y saldos ordenados. Ante cualquier error revertir también el recibo. Xintao revisa el SQL antes de la integración compartida.

La migración [TransactionalHistory](../../../src/Everfield.Api/Infrastructure/Persistence/Migrations/20261213090000_TransactionalHistory.cs) agrega el orden de movimientos y líneas, la identificación del consumo, la categoría de lote y eventos de cosecha, venta y costo. Solo permite reemplazar lotes de borradores sin movimiento. Para documentos anteriores recupera las fechas registradas de confirmación y compensación. No reconstruye ediciones ni asignaciones previas sin marca temporal. La versión local proyecta datos autorizados por solicitud y serializa escrituras de la organización. Medir el costo de estas lecturas con volúmenes de integración en 3.4 y 4.3.

En KAN-29, `CycleResponse.unitNames` contiene finca, unidad y cultivos. Saldos y movimientos incluyen nombres de artículo, ubicación, finca y medida. `after` corresponde al saldo de origen y `itemBalanceAfter` al artículo dentro del alcance vigente. `responsibleName` y `actorName` son campos de respuesta. La sesión entrega `displayName` y `canCreateOrganizations`. Para una membresía, enviar solo uno de `userId` o `username`. El cuerpo de los recibos caducados se depura en lotes de hasta 50 en escrituras agrícolas posteriores de la organización. Una clave caducada sigue reservada.

## Risks / Trade-offs

- El DDL completo y la base ya migrada tienen distintos puntos de partida. Probar desde cero y desde la línea base antes de aplicar en Neon.
- La confirmación concurrente y los reintentos pueden duplicar movimientos o desajustar saldos. Probar concurrencia, rollback e idempotencia contra PostgreSQL.
- El repositorio revisado no contiene el PRD completo. Las fórmulas, transiciones y formatos aún por confirmar se resuelven con el PRD vigente antes de implementar o aceptar cada flujo afectado.
- La entrega final depende de la disponibilidad del frontend. Mantener evidencia de API y base de datos mientras se prepara la validación integrada.

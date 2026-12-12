# Design

## Context

El Functional Alpha demuestra que un productor puede crear su operación, registrar trabajo y cosecha, reflejarlos en inventario, registrar costos y una venta simple, y consultar resultados fiables (Roadmap §4.1). Los recorridos objetivo son UJ-01, UJ-03 y la venta simple de UJ-02. La entrega demostrable es el 14 de diciembre de 2026.

Cliente inicial según el PRD: productor individual de operación pequeña que produce y vende. Quién usa la aplicación a diario (dueño en el celular frente a un encargado de finca) no está definido en los documentos; el PRD modela los roles Owner, Farm Manager y Field Operator. El diseño asume el dueño como persona principal y prevé que un encargado registre labores y cosechas con permisos limitados.

La [API de identidad y organizaciones](../../../docs/openapi/identity-organizations.v1.yaml) admite PostgreSQL. La [API agrícola de 2.2 y 2.3](../../../docs/openapi/agriculture.v1.json) permite probar estructura, ciclos y labores en memoria en Development. Consultar las [dependencias de persistencia](../implement-functional-alpha/tasks.md#persistencia-y-operación) antes de integrar estas rutas con datos persistentes.

## Goals / Non-Goals

- Dejar un Design System, un mapa de pantallas, flujos, wireframes y un prototipo navegable del recorrido principal, aprobados por el Product Owner.
- Que cada pantalla tenga sus estados de carga, vacío, error, éxito y sin permiso diseñados.
- Entregar al backend una lista concreta de lo que la interfaz necesita.
- No incluir: código, offline/sincronización, pedidos y despacho, asociaciones, consentimientos, modo oscuro, logotipo definitivo.

## Decisions

### Identidad visual provisional

El nombre y la simbología no están decididos. La interfaz usa "Everfield" como texto de marcador y un espacio reservado para el logotipo. Los tokens están en variables de Figma (primitivos y semánticos), de modo que un cambio de paleta se hace en un solo lugar. Dirección vigente: fondo blanco/crema, verde como color de acción, rojo flamboyán como acento y un marrón tierra como apoyo. Las presentaciones de referencia del equipo (verde azulado profundo, verde hoja y menta) se tratan como alternativas intercambiables, no como decisión.

### Tipografía

Montserrat (sustituto libre de Gotham, presente en la guía del equipo) para títulos e Inter para interfaz, datos y formularios. Sin cursivas. Tamaños pensados para productores mayores de 40 años: cuerpo 17 px, texto secundario 15 px, mínimo 14 px, cifras 30 px con números tabulares. Botones y campos de 56 px de alto.

### Dirección visual

Paleta “follaje + flamboyán”, tomada del árbol que será el símbolo (cuatro pétalos rojos, un pétalo estandarte amarillo y blanco, follaje verde, vainas castañas) y del primer tablero de marca del equipo. Regla 60-30-10: 60 % blanco con paneles crema (#F7F4EE); 30 % verde follaje (#1F4A33) en barra superior móvil, bandas de resumen y navegación activa; 10 % flamboyán (#C9361E) para la acción principal y el botón Registrar, más amarillo estandarte (#F2C14E) solo en cifras destacadas sobre verde. Contrastes: blanco sobre flamboyán 5.2:1, amarillo sobre verde 6.0:1, texto secundario 8:1. Los errores usan otro rojo (#A61B1B) siempre con ícono y texto, y el botón de peligro es de contorno, para no confundirse con la acción principal. Logo provisional: flor de flamboyán + “Everfield” en Montserrat Bold. El modo oscuro queda fuera del Alpha.

### Fuente de diseño

Archivo de Figma "Everfield · Diseño MVP (Functional Alpha)": https://www.figma.com/design/jCmHY5sdyuOpdYUwGbAsHl. Páginas: Sistema de diseño, Flujos, Prototipo · Móvil (33 pantallas, flujo "Everfield · Móvil") y Prototipo · Escritorio (22 pantallas, flujo "Everfield · Escritorio"). Todas las pantallas son alcanzables desde el punto de inicio.

### Navegación

Móvil: barra inferior con Inicio, Finca, Registrar (bloque central), Inventario y Ventas. Escritorio: barra superior horizontal con la organización como ruta y pestañas (Inicio, Finca y ciclos, Inventario, Ventas, Reportes); sin barra lateral, contenido centrado a 1200 px. Registrar en escritorio abre un panel lateral sobre la pantalla actual.

### Mapa de pantallas del Alpha

1. Acceso: Iniciar sesión · Selector de organización · Sin organizaciones.
2. Alta guiada: Organización · Finca · Unidad productiva · Primer cultivo · Importar archivo.
3. Inicio: Panel de estado.
4. Finca: Lista de fincas · Detalle de finca · Unidades · Ciclos · Detalle de ciclo · Crear ciclo · Cambiar estado.
5. Registrar: Nueva labor · Nueva cosecha · Nuevo costo · Incidencia con foto.
6. Inventario: Existencias · Detalle de ítem · Movimientos.
7. Ventas: Lista de ventas · Nueva venta · Compradores.
8. Reportes: Generar y exportar.

### Recorrido de demostración (corte propuesto para el 14 de diciembre)

Iniciar sesión → elegir organización → Inicio → crear finca y ciclo → registrar labor con insumo → registrar cosecha con merma (entra a inventario) → registrar venta → ver el panel con costo por unidad comercializable y ventas por separado según permisos. Requiere aprobación del Product Owner.

### Patrones de formulario

Una pantalla por tarea, valores por defecto inteligentes (ciclo activo más reciente, fecha de hoy), validación junto al campo, botón principal fijo en la parte inferior en móvil, confirmación con acción "Registrar otra".

### Cuentas y alta de organización

Según el diseño del backend, en el Alpha las cuentas de prueba se aprovisionan por un mecanismo de desarrollo y no hay registro abierto. Crear una organización exige que la cuenta tenga habilitado `puede_crear_organizaciones`. La interfaz no incluye pantalla de registro; la pantalla "Sin organizaciones" ofrece "Crear organización" solo si la cuenta puede hacerlo y, si no, explica que se necesita una invitación.

### Errores de acceso

El backend responde 401 sin sesión, 403 sin permiso dentro de una organización propia y 404 para una organización o recurso ajeno o inexistente. La interfaz muestra "Sin permiso" para el 403 y un único mensaje "No encontrado o sin acceso" para el 404, de modo que no se revele si un recurso ajeno existe.

### Datos autenticados y caché

Las respuestas de sesión y de datos autenticados no se almacenan en caché compartida ni de navegador. Aplica también a un futuro service worker. Al cambiar de organización o cerrar sesión se descarta la caché de la aplicación.

### Datos desconocidos

"Datos insuficientes" con la causa. Un faltante nunca se muestra como 0.

### Contrato primero

El frontend genera los tipos desde OpenAPI. Para las operaciones aún no disponibles, usa respuestas simuladas tipadas según el contrato acordado con Backend.

## Necesidades del frontend hacia el backend

| # | Necesidad | Motivo |
|---|-----------|--------|
| 1 | Nombre visible de la persona en la sesión | Encabezado y menú de cuenta; hoy la sesión solo devuelve `userId` |
| 2 | Lista de permisos efectivos en cada organización | Mostrar acciones según el alcance autorizado. El rol `farm_manager` y sus asignaciones por finca están disponibles en la demo local. |
| 3 | Indicar en la sesión si la cuenta puede crear organizaciones | Mostrar u ocultar "Crear organización"; el alta ya existe en el contrato del backend, pero la sesión no expone esta capacidad |
| 4 | Endpoints de fincas, unidades, cultivos y ciclos | Estructura agrícola y ciclos |
| 5 | Endpoints de labores, insumos, costos e incidencias con adjuntos | Registro de campo |
| 6 | Endpoints de cosecha, inventario y movimientos | Cosecha → stock |
| 7 | Endpoints de compradores y ventas | Venta simple |
| 8 | Indicadores calculados con fórmula, período y completitud | Panel explicable |
| 9 | Control de versiones y reintentos según [KAN-26](../implement-functional-alpha/design.md#revisión-contractual-de-la-tarea-31) | Las rutas nuevas de 3.3 usan `Idempotency-Key` en operaciones de efecto único y `ETag`/`If-Match` para versiones. En 2.2 y 2.3 se mantienen los campos del cuerpo según OpenAPI. |
| 10 | Importación tabular con previsualización | Alta |
| 11 | Reescritura de Vercel en Preview (tarea 5.3 pendiente) | Mismo origen y cookies |

## Risks / Trade-offs

- **Tiempo:** una semana para diseñar y construir. Mitigación: corte de demostración y diseño de las pantallas del recorrido principal con todos sus estados antes que el resto.
- **Integración agrícola pendiente.** Distinguir los recorridos simulados, los verificados contra la demo en memoria y los validados con persistencia.
- **Identidad visual abierta:** riesgo de retrabajo. Mitigación: tokens en variables.
- **Alcance del PRD frente a la semana disponible:** el PRD marca 34 requisitos para el Alpha. Se diseña el recorrido principal completo y las demás pantallas a nivel de wireframe.

## Open Questions

- ¿Quién usa la aplicación a diario: dueño, encargado o ambos?
- ¿Qué unidades y vocabulario usan los productores de la prueba? Hay tarea, hectárea, libra y quintal sembrados en la base de datos, pero no se ha validado con productores.
- ¿Qué cultivos usará la demostración?
- Nombre final, logotipo y valor exacto del marrón.

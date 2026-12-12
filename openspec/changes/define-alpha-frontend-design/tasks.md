# Tasks

## 1. Fundamentos de diseño

- [x] 1.1 Crear el archivo de Figma "Everfield · Diseño MVP (Functional Alpha)" con las páginas Portada, Fundamentos, Componentes, Flujos, Pantallas · Móvil y Pantallas · Escritorio.
- [x] 1.2 Definir variables (primitivos, color semántico, espaciado, radio y tamaños) y estilos de texto. Verificar que los componentes usen solo variables.
- [x] 1.3 Decidir paleta y tipografía con el equipo (ver Open Questions) y actualizar la colección de primitivos.

## 2. Biblioteca de componentes

- [x] 2.1 Botones (primario, secundario, peligro, texto) con estados normal, presionado, deshabilitado y cargando.
- [x] 2.2 Campos de formulario (texto, número con unidad, selector, fecha, área de texto) con estados normal, foco, error y deshabilitado.
- [x] 2.3 Navegación: barra inferior, barra lateral, encabezado con organización activa, acción central "Registrar".
- [x] 2.4 Tarjeta, fila de lista, chip de estado con texto e ícono, indicador de cifra con "Datos insuficientes".
- [x] 2.5 Estados de página: carga (esqueleto), vacío, error con traza plegada, sin permiso, conflicto de versión, éxito.
- [x] 2.6 Hoja inferior y diálogo de confirmación con motivo obligatorio.
- [x] 2.7 Verificar contraste, tamaño táctil y que los estados no dependan solo del color.

## 3. Flujos y mapa de pantallas

- [x] 3.1 Dibujar el mapa de pantallas (Decisions → Mapa de pantallas del Alpha) en la página Flujos.
- [x] 3.2 Dibujar los flujos UJ-01, UJ-02 (hasta venta simple) y UJ-03 con ramas de error.
- [x] 3.3 Dibujar el flujo del alta guiada y el de cambio de estado del ciclo.

## 4. Wireframes y pantallas

- [x] 4.1 Acceso: iniciar sesión, selector de organización y sin organizaciones (móvil y escritorio).
- [x] 4.2 Inicio y panel de estado con y sin datos.
- [x] 4.3 Finca y ciclos: lista, detalle, crear ciclo, cambiar estado.
- [x] 4.4 Registrar: labor con insumo (incluye foto o nota de incidencia), cosecha con clasificación y merma, costo.
- [x] 4.5 Inventario: existencias, detalle y movimientos.
- [x] 4.6 Ventas: lista, nueva venta, venta registrada (compradores como pestaña).
- [x] 4.7 Alta guiada e importación de archivo.
- [x] 4.8 Reportes.
- [x] 4.9 Para cada pantalla, diseñar los estados de la spec app-shell-navigation.

## 4b. Pantallas añadidas

- [x] 4.10 Cuenta y organización, miembros e invitación (FR-003/004), unidades productivas (FR-009), compradores (FR-044).
- [x] 4.11 Estados del sistema en el prototipo: sin permiso (403), conflicto de edición (412), sin conexión y cargando.

## 5. Prototipo y revisión

- [x] 5.1 Conectar el recorrido de demostración como prototipo navegable.
- [ ] 5.2 Revisión con el Product Owner (Luis Sánchez) y ajuste de alcance del corte del 14 de diciembre.
  - Contrastar las pantallas de cosecha y costos con las [decisiones de producto de KAN-26](../implement-functional-alpha/design.md#revisión-contractual-de-la-tarea-31) para FR-026, FR-028, FR-029 y FR-041. Verificar el policultivo, la cosecha final, el caso sin entrada de inventario y el indicador por unidad comercializable.
- [ ] 5.3 Documentar componentes y tokens en Figma y marcar las pantallas "Listo para desarrollo".

## 6. Acuerdos con el backend

- [ ] 6.1 Enviar a Xintao la tabla de Necesidades del frontend hacia el backend y acordar el contrato de los dominios 2 y 3.
  - Contrastar también [panel y reportes](specs/dashboard-reports-import-ui/spec.md) con los [filtros y permisos de KAN-26](../implement-functional-alpha/specs/agricultural-reporting/spec.md). Luis y QA verifican las descargas y la ausencia de datos comerciales para Farm Manager.
  - Verificar los cargos automáticos por labor y los costos sin ciclo en el detalle de unidad (FR-021, FR-039–041). Distinguir los encabezados de las rutas nuevas de los campos de las rutas de 2.2 y 2.3 según [KAN-26](../implement-functional-alpha/design.md#revisión-contractual-de-la-tarea-31).
- [ ] 6.2 Acordar dónde vive el frontend en el repositorio (carpeta, nombre) y configurar en desarrollo un proxy que lleve `/api/v1` a `https://localhost:7230`, para mantener el mismo origen.
- [ ] 6.3 Con Backend, completar la [tarea 5.3 de la base backend](../establish-backend-foundation/tasks.md#5-integración-y-entrega) y verificar cookies, encabezado CSRF y ausencia de caché.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Pendiente | Xintao · Tech Lead | 6.1 · KAN-28 | Revisar con Luis las [necesidades de sesión y permisos](design.md#necesidades-del-frontend-hacia-el-backend) frente al [OpenAPI vigente](../../../docs/openapi/identity-organizations.v1.yaml). | Registrar qué campos para nombre visible, permisos efectivos y creación de organizaciones cubre el contrato y cuáles requieren acuerdo. |
| Pendiente | Luis · Frontend | 6.1 · KAN-26 | Contrastar las pantallas con los acuerdos de [operación](../implement-functional-alpha/tasks.md#persistencia-y-operación), [transacciones](../implement-functional-alpha/tasks.md#transacciones-y-costos) y [reportes](../implement-functional-alpha/specs/agricultural-reporting/spec.md). | Verificar con QA permisos, ciclo y unidad, selección manual de lote, venta con saldo obligatorio, cargos sin ciclo, indicadores, conflictos, tres descargas y ausencia de información comercial para Farm Manager. |

## 7. Cierre

- [ ] 7.1 Revisar que cada requisito de las specs tenga al menos una pantalla y sus estados.
- [ ] 7.2 Abrir el cambio `establish-frontend-foundation` para implementar la aplicación.

# Spec Delta

## Purpose

Dar a la aplicación web un lenguaje visual único, tomado de las variables del modo "Vaina (B)" del Figma del Alpha, y un juego de componentes base legibles al aire libre y accesibles para productores mayores de 40 años.

## ADDED Requirements

### Requirement: Tokens visuales como variables CSS

La aplicación SHALL definir color, tipografía, espaciado, radio y tamaños de control como CSS custom properties con los nombres de las variables del Figma y los valores de su modo "Vaina (B)", y los componentes MUST usar solo esas variables para color y tipografía.

#### Scenario: Cambio de paleta en un solo lugar
- **WHEN** se cambia el valor de `--color-action-primary` en el archivo de tokens
- **THEN** todos los botones primarios y el botón "Registrar" muestran el nuevo color sin editar ningún componente

#### Scenario: Paleta vaina y flamboyán
- **WHEN** se muestra un botón primario sobre el fondo de la aplicación y la barra superior móvil
- **THEN** el fondo es papel `#FFFDF9`, el botón usa flamboyán `#C9361E` con texto blanco y la barra usa vaina `#3A2417`

#### Scenario: Botón primario al pasar el puntero
- **WHEN** el puntero pasa sobre un botón primario o la persona lo presiona
- **THEN** el fondo cambia a `#A92D18`

### Requirement: Colores de acento sin función de texto

La aplicación SHALL usar estandarte `#F2C14E` solo para cifras destacadas sobre vaina y hoja `#7A9E4F` solo en gráficos e indicadores no textuales, y MUST NOT usar ninguno de los dos como color de texto sobre papel o crema.

#### Scenario: Cifra destacada en la banda de resumen
- **WHEN** el inicio muestra la producción del ciclo en la banda vaina
- **THEN** la cifra aparece en estandarte `#F2C14E` y su etiqueta en vaina clara `#EBD9C7`

### Requirement: Tipografía legible

La aplicación SHALL usar Montserrat para títulos e Inter para interfaz, datos y formularios, servidas desde la propia aplicación, con cuerpo de 17 px, texto secundario de 15 px, mínimo de 14 px y cifras con números tabulares.

#### Scenario: Texto de cuerpo
- **WHEN** se muestra un párrafo o el valor de un campo
- **THEN** se presenta en Inter de 17 px

#### Scenario: Sin dependencia de terceros
- **WHEN** la aplicación carga sus fuentes
- **THEN** no hace solicitudes a dominios de terceros

### Requirement: Controles táctiles de 56 px

Botones, campos y selectores SHALL tener 56 px de alto y toda zona táctil MUST medir al menos 48 × 48 px.

#### Scenario: Botón en móvil
- **WHEN** se muestra un botón primario a 390 px de ancho
- **THEN** mide 56 px de alto

### Requirement: Botón con estados y bloqueo de doble envío

Button SHALL ofrecer las variantes primario, secundario, peligro (de contorno) y texto, con estados normal, foco, deshabilitado y cargando; en estado cargando MUST ignorar nuevas pulsaciones.

#### Scenario: Doble toque mientras guarda
- **WHEN** la persona pulsa dos veces un botón que está en estado cargando
- **THEN** la acción se ejecuta una sola vez

### Requirement: Campo con etiqueta, unidad y error junto al campo

Field SHALL mostrar siempre la etiqueta encima, admitir los tipos texto, contraseña, selector, fecha y cantidad con unidad, y presentar el error debajo del campo con ícono y texto, asociado al control para lectores de pantalla.

#### Scenario: Cantidad con unidad
- **WHEN** se muestra un campo de cantidad en quintales
- **THEN** la unidad "qq" aparece junto al valor

#### Scenario: Error de validación
- **WHEN** un campo obligatorio queda vacío al enviar
- **THEN** el campo muestra el mensaje con ícono, su borde cambia al color de error y el lector de pantalla anuncia el mensaje

### Requirement: Estado que no depende solo del color

StatusTag SHALL presentar cada estado con texto y un ícono además del color, en los tonos éxito, advertencia, error, neutro, tierra y marca.

#### Scenario: Ciclo activo
- **WHEN** se muestra el estado "Activo" de un ciclo
- **THEN** la etiqueta incluye el texto "Activo" y un ícono

### Requirement: Cifra con valor desconocido

Figure SHALL mostrar una cifra con su etiqueta, unidad y, si existe, su fórmula; cuando el valor sea desconocido MUST mostrar "Datos insuficientes" con la razón y MUST NOT mostrar 0.

#### Scenario: Valor desconocido
- **WHEN** Figure recibe un valor nulo con la razón "Falta registrar una cosecha"
- **THEN** muestra "Datos insuficientes" y "Falta registrar una cosecha", sin ningún 0

#### Scenario: Valor cero real
- **WHEN** Figure recibe el valor 0 conocido
- **THEN** muestra 0 con su unidad

### Requirement: Avisos y estados de página

Notice SHALL mostrar mensajes en línea con tono información, éxito, advertencia o error; PageState SHALL ofrecer los estados carga, vacío, error, sin permiso, no encontrado, conflicto y sin conexión con título, explicación y acción.

#### Scenario: Error con identificador de traza
- **WHEN** Notice o PageState muestran un error con `traceId`
- **THEN** el identificador aparece dentro de un detalle plegado, cerrado por defecto

### Requirement: Hoja y diálogo accesibles

Sheet y Dialog SHALL atrapar el foco mientras están abiertos, cerrarse con Escape y devolver el foco al control que los abrió; Dialog SHALL admitir un motivo obligatorio antes de confirmar.

#### Scenario: Diálogo con motivo
- **WHEN** un diálogo exige motivo y el campo está vacío
- **THEN** el botón de confirmar no ejecuta la acción y el campo muestra el error

#### Scenario: Cierre con teclado
- **WHEN** la persona pulsa Escape con la hoja abierta
- **THEN** la hoja se cierra y el foco vuelve al botón que la abrió

### Requirement: Contraste mínimo

Los pares de color de texto y fondo usados por los componentes SHALL alcanzar 4.5:1 para texto normal y 3:1 para bordes de campos y texto grande.

#### Scenario: Revisión automática
- **WHEN** se ejecuta la revisión de accesibilidad sobre las pantallas de inicio de sesión e inicio
- **THEN** no hay infracciones de contraste

# Tasks

## 1. Acuerdos de integración

- [x] 1.1 Backend y DBA alinean el alcance inicial de ocho tablas con KAN-23. Backend genera la migración; DBA revisa el SQL y aplica la migración en Neon de integración.
- [x] 1.2 Backend confirma la opción A de KAN-23 para identidad y sesión y registra la protección CSRF para el acceso desde el mismo origen de Vercel. Véase [Identidad y sesión](design.md#identidad-y-sesión).
- [x] 1.3 DBA prepara Neon de integración y facilita, por el canal de secretos acordado, la configuración pooled para la aplicación y la directa para migraciones, con roles separados. Verificar la conectividad TLS con ambos roles. El trabajo local puede avanzar en paralelo. Verificado en Neon integration (PostgreSQL 18): migrador_bd directo y app_ejecucion pooled conectan a neondb con TLS y validación de certificado y host.
- [x] 1.4 Backend acuerda con el equipo el alojamiento de ASP.NET Core y registra el destino HTTPS de integración para la reescritura de Vercel. Confirmar que el alojamiento admite .NET 10. Azure App Service (Windows, Free F1); HTTPS verificado con HTTP 200 en `GET /api/v1/status`. Véase [Despliegue del MVP](design.md#despliegue-del-mvp).

## 2. Estructura y convenciones de API

- [x] 2.1 Backend crea la solución .NET 10, el host ASP.NET Core, el módulo inicial y el proyecto de pruebas xUnit con ASP.NET TestHost. Verificar que `dotnet build` pasa y que el host arranca con configuración local.
- [x] 2.2 Backend configura validación, Problem Details, manejo de excepciones, correlación y logging estructurado. Verificar HTTP 400 y 500 con pruebas del host y confirmar que el 500 devuelve un detalle genérico y se puede localizar en el log.
- [x] 2.3 Backend configura OpenAPI bajo las convenciones de la API v1 y documenta cómo ejecutar el host y consultar el contrato. Verificar que el documento se obtiene en desarrollo.
- [x] 2.4 Backend publica un contrato OpenAPI de sesión y consultas de organización, con ejemplos de éxito y error. Validar el documento y contrastar el contrato de identidad con el código y las pruebas de TestHost.
- [x] 2.5 Backend habilita el primer flujo de identidad y consulta de organizaciones en Development con datos en memoria y documenta el arranque para frontend. Verificar por HTTPS el inicio, la sesión, el listado, el detalle, el cierre y las respuestas 401 y 404. Verificar que las rutas quedan deshabilitadas sin configuración y en Production.

## 3. Persistencia e identidad

- [x] 3.1 Backend implementa los mapeos EF Core con Npgsql y atiende la revisión de DBA. El [script idempotente](../../../docs/db/sql/EF_InitialIdentity_Idempotent.sql) se valida sobre PostgreSQL 17 vacío con Testcontainers, incluyendo el aprovisionamiento de roles, la unicidad, las referencias de organización y los privilegios de auditoría. Aplicar en Neon en 5.1.
- [x] 3.2 Backend implementa autenticación y sesiones y documenta cómo aprovisionar cuentas de prueba. Verificar por API el inicio válido, el rechazo genérico, la expiración, el cierre de sesión y el rechazo posterior con HTTP 401.
- [x] 3.3 Backend documenta en OpenAPI las operaciones HTTP de identidad, sus requisitos de autenticación y sus errores. Verificar el contrato generado contra las respuestas de las pruebas.

## 4. Organizaciones, membresías y aislamiento

- [x] 4.1 Backend implementa alta de organización con administrador inicial y listado de organizaciones del usuario. Verificar que el alta guarda ambos registros de forma atómica y el listado incluye únicamente organizaciones con membresía activa.
- [x] 4.2 Backend implementa resolución del ámbito organizacional, roles y gestión de membresías con auditoría. Verificar que un administrador en A y miembro en B puede administrar en A, recibe 403 en B y pierde acceso al desactivarse su membresía aun con sesión vigente.
- [x] 4.3 Backend comprueba el ámbito en las lecturas y escrituras y documenta las operaciones de organización en OpenAPI. Verificar con dos organizaciones que el acceso a una ajena y el acceso a un recurso ajeno desde un ámbito autorizado devuelven 404, sin datos ni cambios ajenos.
- [x] 4.4 Backend documenta cómo incorporar un módulo al host y reutilizar la autorización, el ámbito de organización y los errores comunes. Verificar que las instrucciones corresponden a un endpoint de organización existente.

## 5. Integración y entrega

- [x] 5.1 DBA y Backend aplican a Neon de integración la migración mediante la conexión directa según el reparto acordado. Desplegar el backend con la conexión pooled y confirmar que responde por HTTPS con los datos de prueba esperados. Migración 20261205214256_InitialIdentity aplicada en Neon integration. Azure usa app_ejecucion vía pooled con VerifyFull. Verificados estado 200, inicio 204, sesión 200 persistida, cierre 204 y reutilización 401 con revocación registrada.
- [x] 5.2 Backend ejecuta `dotnet test` y realiza la demostración de inicio de sesión, cambio de organización, denegaciones de acceso y validación. Verificar que otra persona puede reproducir el arranque y consultar el contrato OpenAPI siguiendo la documentación.
- [ ] 5.3 Backend y Frontend configuran la reescritura de `/api/v1/*` en Vercel Preview hacia la API de integración. Verificar desde el navegador la emisión y el envío de cookies, el encabezado CSRF, el flujo de sesión y organizaciones y la ausencia de caché para datos autenticados.

| Estado | Responsable | Tarea y referencia | Acción | Verificación |
| --- | --- | --- | --- | --- |
| Pendiente | Luis · Frontend | 5.3 · [Despliegue del MVP](design.md#despliegue-del-mvp) | Preparar la reescritura hacia la API de integración y coordinar Preview con Backend. Los cambios cloud y el despliegue requieren autorización explícita. | Compartir la URL de Preview y comprobar que las solicitudes del navegador conservan el mismo origen. |
| Pendiente | Xintao · Backend | 5.3 · [Identidad y sesión](design.md#identidad-y-sesión) | Al disponer de Preview, validar con Luis la sesión y la selección de organización desde el navegador. | Registrar resultados de cookies, CSRF, caché y cierre de sesión sin exponer tokens. La prueba directa contra Azure cubre solo 5.1. |

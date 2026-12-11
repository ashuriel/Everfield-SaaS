# Everfield

Everfield es un SaaS para la gestión agrícola en República Dominicana. Trabaja
según la [Constitución del proyecto](docs/constitution.md) y el cambio OpenSpec
que corresponda al alcance autorizado.

## Antes de trabajar

- Revisa las instrucciones aplicables a los archivos que vas a tocar, la rama
  activa, el historial relevante y `git status --short --branch`. Preserva el
  trabajo de otros desarrolladores.
- Identifica el ticket Jira y el cambio en [openspec/changes/](openspec/changes/)
  o la capacidad consolidada en [openspec/specs/](openspec/specs/). Lee
  `proposal.md`, las specs afectadas, `design.md` y `tasks.md`. Identifica el
  requisito, el alcance, las dependencias y cómo verificar el resultado.
- Consulta las fuentes vigentes según la Constitución. Si queda una decisión
  material sin resolver, consulta al PO por comportamiento y alcance, al Systems
  Architect y Tech Lead por arquitectura, y al DBA por persistencia.

## Implementación y entorno

- La API ASP.NET Core está en [src/Everfield.Api/](src/Everfield.Api/) y la
  suite xUnit en [tests/Everfield.Api.Tests/](tests/Everfield.Api.Tests/).
  Usa los perfiles, comandos y diagnóstico de conexión del [README](README.md).
- Para un cambio observable, vincula la spec, la tarea y la prueba aplicable.
  Si cambia una interfaz, revisa el [contrato OpenAPI](docs/openapi/) y el
  documento generado por el host. Coordina los cambios con frontend y QA.
- Para datos organizacionales, reutiliza la resolución de organización y
  permisos. Verifica los casos de acceso autorizado, ajeno y revocado según
  el cambio.
- Para cambios de datos, consulta [KAN-23](docs/db/KAN-23_Contrato_Persistencia_Backend.md)
  y coordina las migraciones con el DBA. Usa datos sintéticos y entornos
  aislados para pruebas de escritura. Ejecuta operaciones de escritura o
  migraciones en bases compartidas, cambios cloud y despliegues solo con
  autorización explícita. Mantén los secretos fuera de Git y de los logs.

## Verificación y continuidad

- Ejecuta la compilación y las pruebas aplicables del README. Las pruebas con
  PostgreSQL requieren Docker y `EVERFIELD_TEST_POSTGRES=1`. Reporta resultados
  y omisiones. Usa Postman u otro cliente HTTP para los recorridos que requieran
  verificación manual.
- En la tarea OpenSpec, Jira o el PR, deja el requisito atendido, la evidencia
  de aceptación, las limitaciones y el siguiente paso autorizado. Sigue el
  flujo acordado de ramas y revisión. Los commits y pushes requieren la
  autorización correspondiente.

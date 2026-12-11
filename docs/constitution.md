# Constitución del proyecto Everfield

## Producto y autoridad documental

- El PRD define el comportamiento y el Roadmap determina en qué etapa se entrega.
  El Product Owner resuelve las decisiones materiales de alcance y producto.
- El SAD establece las restricciones arquitectónicas. El Systems Architect y el
  Tech Lead acuerdan las decisiones materiales y las registran en el Decision Log.
- OpenSpec concreta el comportamiento y su aceptación con requisitos, diseño y
  tareas. OpenAPI formaliza la interfaz HTTP. Los acuerdos de persistencia viven
  en [la documentación del DBA](db/). Jira gobierna la ejecución del trabajo.
- Si dos fuentes discrepan, identifica el requisito afectado, la versión y
  aprobación de cada fuente, y la decisión que corresponde a su responsable.
  El código y las pruebas aportan evidencia del comportamiento actual.

## Arquitectura y calidad

- Everfield evoluciona como monolito modular con DDD pragmático. Cada módulo
  mantiene límites de dominio claros y evita dependencias circulares. Las
  abstracciones deben responder a necesidades verificables del producto.
- Los cambios materiales se vinculan con el requisito, la tarea, el contrato
  afectado y los criterios de aceptación. Si el cambio altera el comportamiento
  aprobado, acuerda y actualiza los artefactos antes de implementar. Para una
  corrección, usa como referencia el comportamiento aprobado.

## Seguridad, privacidad e integridad

- El servidor autoriza por actor, organización y recurso con mínimo privilegio
  y denegación por defecto. Los cambios que afecten datos de una organización
  requieren verificación de aislamiento. El acceso de terceros respeta el
  consentimiento, la finalidad, el alcance y la revocación definidos para
  la etapa correspondiente.
- Preserva la integridad referencial, la atomicidad y la trazabilidad de los
  registros críticos. Especifica reintentos, concurrencia e idempotencia
  cuando puedan afectar esos resultados. Backend y DBA revisan el esquema y
  mantienen una secuencia versionada de migraciones EF Core.

## Experiencia de uso y operación

- Prioriza recorridos móviles accesibles, vocabulario agrícola dominicano y
  buen funcionamiento con conectividad irregular. Incorpora sincronización
  conforme al Roadmap.
- Separa entornos, credenciales y permisos. La entrega debe ser identificable,
  observable y recuperable con un procedimiento proporcional al riesgo y al
  costo. Las credenciales se gestionan fuera de los artefactos versionados.

## Criterios de inicio y cierre

- **Lista para comenzar.** La tarea tiene alcance autorizado, un requisito o
  referencia técnica suficiente, dependencias identificadas y criterios que
  pueden verificarse. Las decisiones materiales que la afectan están resueltas.
- **Técnicamente terminada.** La entrega cumple los criterios, supera las pruebas
  aplicables, documenta el impacto sobre contratos, datos y seguridad, y deja
  evidencia para revisión. Registra por separado la aprobación y el despliegue.

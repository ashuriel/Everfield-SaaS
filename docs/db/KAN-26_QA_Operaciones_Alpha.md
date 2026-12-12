# KAN-26 — Validación de operaciones agrícolas

## Fixture reproducible en PostgreSQL

Con Docker iniciado, ejecutar desde la raíz:

```powershell
$env:EVERFIELD_TEST_POSTGRES = '1'
dotnet test Everfield.slnx --filter FullyQualifiedName~AgriculturalOperationsMigrationTests
```

Testcontainers crea una base `everfield_qa` desechable. Se aplican las
migraciones con `migrador_bd` y se carga dos veces la
[fixture SQL](../../tests/Everfield.Api.Tests/Fixtures/FunctionalAlphaOperations.sql)
con `app_ejecucion`. Los datos son sintéticos. Los dos usuarios se utilizan
para probar la pertenencia en BD y se les aprovisionará una contraseña
temporal en el host de pruebas HTTP cuando existan las APIs.

| Organización | Membresía | Cadena esperada |
| --- | --- | --- |
| QA Agrícola 100 | `qa.agro.100` admin | Finca, parcela, ciclo activo, tomate y variedad, labor de fertilización e insumo de 12,5 kg. |
| QA Agrícola 200 | `qa.agro.200` admin y `qa.agro.100` miembro | La misma cadena con identificadores propios y los mismos códigos de negocio. |

Cada organización tiene nueve unidades estándar. El artículo de la fixture
es un identificador sintético sin fila de catálogo mientras el esquema se
mantiene en 2.1. Cuando se valide la ruta completa con 3.2, usar un artículo
real de la organización y verificar su FK. El test actual fija la migración
de 2.1 para conservar un escenario reproducible.

## Casos HTTP al disponer de 2.2 y 2.3

| Caso | Evidencia para cerrar 2.4 |
| --- | --- |
| Alta y trazabilidad | Crear finca, unidad, cultivo, variedad, ciclo, labor e insumo. Volver a consultarlos y verificar relaciones, organización, cantidades y unidades. |
| Alta de organización | Una organización nueva puede obtener su catálogo estándar antes de registrar áreas, producción o insumos. |
| Acceso sin permiso | Consultas o escrituras sin sesión válida devuelven 401 cuando sean protegidas. Una escritura autenticada sin permiso en la organización devuelve 403. |
| Recurso ajeno | Solicitar desde A un recurso de B y enviar referencias de B en una escritura de A. Verificar el error de ámbito del contrato y que los datos originales permanezcan intactos. |
| Validación de asociaciones | Rechazar un insumo con cantidad cero, una unidad de dimensión incorrecta, y una variedad que no pertenezca al cultivo seleccionado. |
| Historial de ciclo | Un cambio permitido deja actor, estados y motivo cuando aplique. Un cambio inválido conserva estado e historial. |

El test de PostgreSQL comprueba la traza completa, la configuración de
unidades, el rechazo de referencias ajenas y la bitácora del trigger.
La ejecución HTTP y las comprobaciones de permisos del usuario se completan
contra los contratos del líder. Repetir una prueba de humo en Azure con
Neon `integration` cuando se desplieguen esas APIs.

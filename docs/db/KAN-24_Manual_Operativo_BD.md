# Manual Operativo de Implementación y Administración de Base de Datos (KAN-24)

**Proyecto:** AgriNexo / Everfield-SaaS  
**Tarea Jira:** KAN-24 (Database Implementation & Administration)  
**Dependencia base:** KAN-23 (Database Modeling & Data Dictionary)  
**Autor y responsable:** Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)  
**Destinatarios de revisión:** Xintao Feng (Tech Lead / Backend) y Luis Aníbal Sánchez Liranzo (Systems Architect / PM)  
**Versión:** v1.1  
**Fecha:** 7 de diciembre de 2026  
**Motor objetivo:** PostgreSQL 17 (Neon y Azure Database for PostgreSQL Flexible Server)  
**Capa de acceso:** .NET 10, EF Core 10 y Npgsql 10  

---

## 1. Propósito, Alcance y Trazabilidad KAN-24

Este manual establece los procedimientos operativos, estándares de seguridad, topología de despliegue, estrategia de respaldos y controles de rendimiento para implementar y administrar la base de datos PostgreSQL 17 de **AgriNexo / Everfield-SaaS** durante Functional Alpha y su transición a etapas posteriores.

El diseño lógico y físico definido en KAN-23 comprende exactamente **39 tablas de dominio** (13 en Dominio 1, 15 en Dominio 2 y 11 en Dominio 3), **173 claves foráneas validadas** (con claves compuestas `(organizacion_id, <referencia_id>)` en todas las relaciones intra-tenant) y **4 vistas analíticas** con `security_invoker = true`. KAN-24 operacionaliza ese diseño mediante scripts reproducibles, controles de acceso por mínimo privilegio, verificación de respaldo y restauración, y diagnóstico de consultas críticas.

### 1.1 Inventario consolidado de artefactos (KAN-23 + KAN-24)

| Artefacto en `docs/db/` | Origen | Propósito técnico | Entornos permitidos | Rol ejecutor |
| :--- | :---: | :--- | :--- | :--- |
| [KAN-23_ERD_y_Modelo_Datos.md](KAN-23_ERD_y_Modelo_Datos.md) | KAN-23 | Modelo relacional, diagramas ER y trazabilidad PRD/SAD/OpenSpec. | Todos (documentación) | N/A |
| [KAN-23_Diccionario_de_Datos.md](KAN-23_Diccionario_de_Datos.md) | KAN-23 | Diccionario de las 39 tablas, restricciones y 4 vistas analíticas. | Todos (documentación) | N/A |
| [KAN-23_Contrato_Persistencia_Backend.md](KAN-23_Contrato_Persistencia_Backend.md) | KAN-23 | Contrato EF Core 10 / Npgsql 10, mapeo de identidad y evolución RLS. | Todos (documentación) | N/A |
| [KAN-24_Manual_Operativo_BD.md](KAN-24_Manual_Operativo_BD.md) | KAN-24 | Manual operativo de implementación, administración, respaldo y monitoreo. | Todos (documentación) | N/A |
| [sql/00_roles_neon.sql](sql/00_roles_neon.sql) | KAN-23 / KAN-24 | Script idempotente para Neon: crea `migrador_bd`, `app_ejecucion` y `solo_lectura_soporte` como `NOLOGIN` sin contraseñas, valida deriva de atributos elevados y aplica privilegios/límites sobre `current_database()`. | Neon (QA, Staging, Prod) | `neondb_owner` |
| [sql/00_roles_azure_pg.sql](sql/00_roles_azure_pg.sql) | KAN-24 | Script idempotente independiente del proveedor (Azure PG / Local / usado uniformemente por `init_db_local.*` en `local`, `neon` y `azure`): mismos 3 roles `NOLOGIN`, verificación de deriva y configuración sobre `current_database()`. | Local, Neon, Azure PG | Admin (`postgres` / `neondb_owner` / `pgadmin`) |
| [sql/01_dominio1_identidad_multitenant.sql](sql/01_dominio1_identidad_multitenant.sql) | KAN-23 | DDL de 13 tablas del Dominio 1 y funciones base (`actualizar_fila`, `actualizar_fecha_modificacion`, `impedir_mutacion`). | Referencia DDL / Local / CI | `migrador_bd` |
| [sql/02_dominio2_fincas_ciclos_operaciones.sql](sql/02_dominio2_fincas_ciclos_operaciones.sql) | KAN-23 | DDL de 15 tablas del Dominio 2 y funciones `aprovisionar_unidades_estandar` y ciclo de vida. | Referencia DDL / Local / CI | `migrador_bd` |
| [sql/03_dominio3_cosecha_inventario_ventas.sql](sql/03_dominio3_cosecha_inventario_ventas.sql) | KAN-23 | DDL de 11 tablas del Dominio 3, ledger inmutable e índice funcional de ubicaciones. | Referencia DDL / Local / CI | `migrador_bd` |
| [sql/04_vistas_y_privilegios.sql](sql/04_vistas_y_privilegios.sql) | KAN-23 | 4 vistas `security_invoker`, privilegios por columna para `app_ejecucion` y `REVOKE EXECUTE` a `PUBLIC`. | Referencia DDL / Local / CI | `migrador_bd` |
| [sql/05_catalogos_semilla.sql](sql/05_catalogos_semilla.sql) | KAN-23 | Catálogos semilla globales idempotentes (2 roles, 8 permisos base y 9 estándares de medida). | Todos (incluido Prod) | `migrador_bd` |
| [sql/06_datos_prueba_qa.sql](sql/06_datos_prueba_qa.sql) | KAN-24 | Datos de prueba agrícolas dominicanos idempotentes en las 39 tablas (308 filas), con guarda positiva de sesión y 10 aserciones transaccionales. | Solo Dev y QA (prohibido en Prod) | `migrador_bd` |
| [sql/07_consultas_criticas_benchmark.sql](sql/07_consultas_criticas_benchmark.sql) | KAN-24 | Suite `EXPLAIN (ANALYZE, BUFFERS)` de 12 consultas críticas (Sección A) y diagnósticos `pg_stat_*` / bloqueos (Sección B). | Dev, QA o copia aislada | `migrador_bd` (Sección A + B); `solo_lectura_soporte` solo diagnósticos Sección B |
| [sql/08_indices_optimizacion_kan24.sql](sql/08_indices_optimizacion_kan24.sql) | KAN-24 | 2 índices complementarios idempotentes (`ix_unidades_productivas__finca_activas_nombre` e `ix_labores_campo__unidad_ciclo_fecha_real`). | Todos (vía migración `CONCURRENTLY` en Staging/Alpha/Prod) | `migrador_bd` |
| [scripts/init_db_local.ps1](scripts/init_db_local.ps1) / [scripts/init_db_local.sh](scripts/init_db_local.sh) | KAN-24 | Inicialización reproducible en perfiles `local`, `neon` y `azure` con inyección de credenciales por stdin y verificación integral de seguridad. | Local, CI, Neon y Azure | Automatizado (admin + `migrador_bd` + sondas) |
| [scripts/backup_y_restore.ps1](scripts/backup_y_restore.ps1) / [scripts/backup_y_restore.sh](scripts/backup_y_restore.sh) | KAN-24 | Respaldo lógico `pg_dump -Fc --compress=9 --snapshot` con SHA-256, manifiesto JSON y simulacro portable de restauración verificada. | QA, Staging y Prod | `backup`: `migrador_bd` o admin; `restore-drill`/`full-drill`: rol con `CREATEDB` (`neondb_owner` / `pgadmin` / `postgres`) |

### 1.2 Trazabilidad de los 7 ítems de alcance KAN-24

| # | Ítem de alcance KAN-24 | Artefactos que lo materializan | Sección del manual |
| :---: | :--- | :--- | :---: |
| 1 | Aprovisionamiento de ambientes PostgreSQL 17 y conectividad híbrida segura (Azure + Neon / Azure PG). | `sql/00_roles_neon.sql`, `sql/00_roles_azure_pg.sql` | §2 |
| 2 | Despliegue reproducible del esquema físico (39 tablas, 4 vistas) y gobierno de migraciones EF Core 10. | `sql/01..04`, `scripts/init_db_local.ps1`, `scripts/init_db_local.sh` | §3 |
| 3 | Administración de roles, mínimo privilegio, lista explícita de soporte, protección de columnas sensibles y gestión de credenciales. | `sql/00_roles_neon.sql`, `sql/00_roles_azure_pg.sql`, `sql/04_vistas_y_privilegios.sql`, `scripts/init_db_local.*` | §4 |
| 4 | Carga idempotente de catálogos globales y provisión aislada de datos de prueba agrícolas para Dev/QA con guarda positiva. | `sql/05_catalogos_semilla.sql`, `sql/06_datos_prueba_qa.sql` | §5 |
| 5 | Política de respaldos (PITR + dump portable con SHA-256 y manifiesto) y protocolo de restauración verificada. | `scripts/backup_y_restore.ps1`, `scripts/backup_y_restore.sh` | §6 |
| 6 | Benchmarking de 12 consultas críticas (`EXPLAIN (ANALYZE, BUFFERS)`) e indexación complementaria segura. | `sql/07_consultas_criticas_benchmark.sql`, `sql/08_indices_optimizacion_kan24.sql` | §7 |
| 7 | Monitoreo operativo, alertas de capacidad/costo, mantenimiento y criterios de aceptación para cierre. | `sql/07_consultas_criticas_benchmark.sql`, `KAN-24_Manual_Operativo_BD.md` | §7 y §8 |

### 1.3 Trazabilidad de Criterios de Aceptación (AC) y Definition of Done (DoD)

| ID | Criterio de Aceptación / DoD KAN-24 | Evidencia verificable |
| :---: | :--- | :--- |
| **AC-1** | Esquema completo (39 tablas, 173 FK validadas, 4 vistas `security_invoker`, 8 triggers de inmutabilidad habilitados y 2 índices de `08`) inicializable de forma reproducible desde cero. | Ejecución exitosa de `scripts/init_db_local.ps1` o `scripts/init_db_local.sh` sobre PostgreSQL 17 limpio con verificación de conteos, idempotencia y rechazo de FK cruzada (`23503`). |
| **AC-2** | Separación estricta de roles (`migrador_bd`, `app_ejecucion`, `solo_lectura_soporte`) creados `NOLOGIN`, verificación de deriva, lista explícita de soporte, timeouts activos (`15s`/`5s`/`30s`) y cero credenciales en el repositorio. | `sql/00_roles_neon.sql`, `sql/00_roles_azure_pg.sql`, `sql/04_vistas_y_privilegios.sql` y sondas negativas automatizadas como `app_ejecucion` y `solo_lectura_soporte`. |
| **AC-3** | Separación verificada entre catálogos semilla obligatorios (`05`) y datos de prueba agrícolas dominicanos (`06`, 39 tablas / 308 filas / 10 aserciones) protegidos por guarda positiva de sesión. | Re-ejecución idempotente de `05_catalogos_semilla.sql`, aborto automático de `06_datos_prueba_qa.sql` en bases no marcadas y ejecución completa en QA. |
| **AC-4** | Respaldo lógico portable (`pg_dump -Fc --compress=9 --snapshot`) con SHA-256 + manifiesto JSON y simulacro de restauración con paridad de 39 tablas, 4 vistas, 39 triggers y filas por tabla. | Ejecución documentada de `scripts/backup_y_restore.ps1` o `scripts/backup_y_restore.sh` y simulacro opcional de privilegios completos en instancia/branch aislado. |
| **AC-5** | 12 consultas críticas medidas antes y después con `EXPLAIN (ANALYZE, BUFFERS)`, 2 índices complementarios documentados con entrega `CONCURRENTLY` y métricas/alertas definidas. | Salida antes/después de `sql/07_consultas_criticas_benchmark.sql` junto con `sql/08_indices_optimizacion_kan24.sql` y tabla de umbrales en §7. |
| **DoD** | Manual operativo revisado, trazable con KAN-23 y listo para aprobación del Tech Lead y Systems Architect / PM. | Checklist completo de §8 firmado por DBA, Tech Lead y Systems Architect / PM. |

---

## 2. Topología de Ambientes y Despliegue Híbrido (APIs en Azure + PostgreSQL 17)

El sistema adopta una arquitectura **Pool-first Hybrid Tenancy** sobre PostgreSQL 17 con APIs .NET 10 desplegadas en **Microsoft Azure**. El diseño admite operar el motor PostgreSQL 17 tanto en **Neon** (opción base de arranque ágil para Alpha y branching en CI) como en **Azure Database for PostgreSQL Flexible Server** (opción nativa dentro de la misma VNet de Azure), manteniendo idénticos el esquema físico, las migraciones EF Core 10 y el contrato de roles.

### 2.1 Matriz de ambientes

| Dimensión | Local / Testcontainers | Integración / QA | Alpha / Staging |
| :--- | :--- | :--- | :--- |
| **Motor** | PostgreSQL 17 (`postgres:17` en `127.0.0.1:5432`) | PostgreSQL 17 (Neon branch `qa` o Azure PG Burstable) | PostgreSQL 17 (Neon `staging/alpha` o Azure PG General Purpose) |
| **Hospedaje API .NET 10** | Estación local / runner CI | Azure App Service / Container Apps (`eastus`) | Azure App Service / Container Apps (`eastus`) |
| **Región objetivo** | Localhost | East US (`eastus` / `aws-us-east-1`) | East US (`eastus` / `aws-us-east-1`) |
| **Pooler de conexiones** | Npgsql pooling directo | PgBouncer en modo transacción (`app_ejecucion`) | PgBouncer en modo transacción (`app_ejecucion`) |
| **Cifrado TLS** | `prefer` en contenedor local | Obligatorio (`SSL Mode=Require` o `VerifyFull`) | Obligatorio (`SSL Mode=VerifyFull` en Neon; `Require`/`VerifyFull` en Azure) |
| **Scripts de roles** | `00_roles_azure_pg.sql` (vía `init_db_local.*`) | `00_roles_neon.sql` o `00_roles_azure_pg.sql` (uniforme en `init_db_local.*`) | `00_roles_neon.sql` o `00_roles_azure_pg.sql` (uniforme en `init_db_local.*`) |
| **Datos cargados** | `05_catalogos_semilla.sql` + `06_datos_prueba_qa.sql` | `05_catalogos_semilla.sql` + `06_datos_prueba_qa.sql` | Solo `05_catalogos_semilla.sql` (prohibido `06`) |
| **Respaldos** | Efímero (reconstruible por script) | PITR proveedor + dump semanal | PITR continuo + dump diario `pg_dump -Fc` con SHA-256 |

### 2.2 Comparativa operativa: APIs en Azure + Neon vs. APIs en Azure + Azure PostgreSQL Flexible Server

| Factor operativo | Opción A: APIs en Azure + PostgreSQL 17 en Neon | Opción B: APIs en Azure + Azure Database for PostgreSQL Flexible Server |
| :--- | :--- | :--- |
| **Colocación regional** | API en Azure **East US** (`eastus`) y proyecto Neon en **US East** (`aws-us-east-1`) para mantener RTT bajo (< 10 ms). | API y servidor PostgreSQL ambos en **Azure East US** (`eastus`), idealmente en la misma suscripción y región. |
| **TLS y verificación** | `SSL Mode=VerifyFull` obligatorio en Npgsql (verifica certificado CA y nombre de host del endpoint Neon). | `SSL Mode=Require` como mínimo obligatorio; `SSL Mode=VerifyFull` con certificado raíz DigiCert/Microsoft recomendado en Staging y Producción. |
| **Endpoint de runtime (`app_ejecucion`)** | Endpoint **pooled** (`<ep>-pooler.<region>.aws.neon.tech:5432`) respaldado por PgBouncer en modo transacción; fijar `Max Auto Prepare=0`. | PgBouncer integrado de Azure Flexible Server en puerto **6432** (modo transacción) con `Max Auto Prepare=0`. |
| **Endpoint de migración y respaldo (`migrador_bd`)** | Endpoint **directo** sin sufijo `-pooler` (`<ep>.<region>.aws.neon.tech:5432`) para DDL, EF Core y `pg_dump`. | Endpoint **directo** en puerto **5432** para `migrador_bd`, EF Core y `pg_dump`. |
| **Aislamiento de red / Firewall** | IP Allowlist restringida a IPs salientes de Azure y runners CI, o AWS PrivateLink en planes superiores. | VNet Integration + Private Endpoint (sin exposición pública) en Staging/Producción; reglas de firewall estrictas en QA. |
| **Rol administrador inicial** | `neondb_owner` (ejecuta `00_roles_neon.sql`, o `00_roles_azure_pg.sql` mediante `init_db_local.*`; además requerido para `restore-drill`/`full-drill`). | `pgadmin` o rol miembro de `azure_pg_admin` (ejecuta `00_roles_azure_pg.sql`; además requerido para `restore-drill`/`full-drill`). |
| **Respaldo previo a migración** | Creación instantánea de branch Neon (*copy-on-write*) en segundos. | Snapshot/respaldo bajo demanda o `pg_dump -Fc` ejecutado por pipeline antes de migrar. |

### 2.3 Cadenas de conexión de referencia (Npgsql 10)

Las cadenas de conexión nunca contienen contraseñas en texto plano en el repositorio; los valores entre `<...>` se inyectan desde Azure Key Vault o GitHub Actions Secrets.

```text
# Neon - Runtime de la API (endpoint pooled, PgBouncer en modo transacción)
Host=<ep>-pooler.us-east-1.aws.neon.tech;Port=5432;Database=neondb;Username=app_ejecucion;Password=<desde-key-vault>;SSL Mode=VerifyFull;Max Auto Prepare=0;Maximum Pool Size=40;Timeout=15;Command Timeout=15

# Neon - Migraciones EF Core y respaldos (endpoint directo)
Host=<ep>.us-east-1.aws.neon.tech;Port=5432;Database=neondb;Username=migrador_bd;Password=<desde-key-vault>;SSL Mode=VerifyFull;Timeout=30;Command Timeout=120

# Azure PostgreSQL Flexible Server - Runtime de la API (PgBouncer integrado puerto 6432)
Host=<servidor>.postgres.database.azure.com;Port=6432;Database=agrinexo;Username=app_ejecucion;Password=<desde-key-vault>;SSL Mode=Require;Max Auto Prepare=0;Maximum Pool Size=40;Timeout=15;Command Timeout=15

# Azure PostgreSQL Flexible Server - Migraciones EF Core y respaldos (puerto directo 5432)
Host=<servidor>.postgres.database.azure.com;Port=5432;Database=agrinexo;Username=migrador_bd;Password=<desde-key-vault>;SSL Mode=Require;Timeout=30;Command Timeout=120
```

En cualquier configuración con PgBouncer en modo transacción (`-pooler` o puerto `6432`), el contexto de sesión por transacción (por ejemplo `app.usuario_id` o el futuro `app.organizacion_id` de RLS) debe establecerse exclusivamente con `SET LOCAL` o `SELECT set_config(..., true)`, nunca con `SET` a nivel de sesión.

---

## 3. Secuencia de Inicialización Reproducible y Gobierno de Migraciones

### 3.1 Orden estricto de ejecución SQL (entornos desde cero)

Toda inicialización desde una base de datos vacía sigue esta secuencia determinista sin omitir ni invertir pasos:

| Paso | Script / Acción | Rol ejecutor | Endpoint | Alcance de ambiente | Objetos / efecto |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `sql/00_roles_neon.sql` o `sql/00_roles_azure_pg.sql` + habilitación `LOGIN` por stdin / `\password` | `neondb_owner` / `pgadmin` / `postgres` | Directo | Todos | Crea de forma idempotente `migrador_bd`, `app_ejecucion` y `solo_lectura_soporte` como `NOLOGIN` sin contraseñas, verifica ausencia de deriva de atributos elevados, revoca `PUBLIC`, otorga privilegios de BD/esquema y fija límites sobre `current_database()`. Luego el administrador habilita `LOGIN` y fija contraseñas por stdin o `\password`. |
| 2 | `sql/01_dominio1_identidad_multitenant.sql` | `migrador_bd` | Directo | Local / CI / Referencia | Crea 13 tablas del Dominio 1 y funciones `actualizar_fila()`, `actualizar_fecha_modificacion()`, `impedir_mutacion()`. |
| 3 | `sql/02_dominio2_fincas_ciclos_operaciones.sql` | `migrador_bd` | Directo | Local / CI / Referencia | Crea 15 tablas del Dominio 2, `aprovisionar_unidades_estandar(uuid)` y triggers `SECURITY DEFINER` de ciclo. |
| 4 | `sql/03_dominio3_cosecha_inventario_ventas.sql` | `migrador_bd` | Directo | Local / CI / Referencia | Crea 11 tablas del Dominio 3, ledger inmutable e índice funcional `uq_ubicaciones_inventario_predet_alcance`. |
| 5 | `sql/04_vistas_y_privilegios.sql` + lista explícita de soporte | `migrador_bd` | Directo | Local / CI / Referencia | Crea las 4 vistas `security_invoker`, otorga privilegios mínimos por columna a `app_ejecucion`, revoca `EXECUTE` a `PUBLIC` y concede la lista explícita `SELECT` a `solo_lectura_soporte` (36 tablas, columnas no sensibles de `usuarios` y 4 vistas). |
| 6 | `sql/05_catalogos_semilla.sql` | `migrador_bd` | Directo | Todos | Inserta de forma idempotente 2 roles (`admin`, `miembro`), 8 permisos base, mapeo `permisos_rol` (todos los permisos presentes en `public.permisos` para `admin`, es decir 8 en semilla limpia, y 4 explícitos para `miembro`) y 9 estándares de medida. |
| 7 | `sql/08_indices_optimizacion_kan24.sql` | `migrador_bd` | Directo | Todos | Crea de forma idempotente los 2 índices complementarios (`ix_unidades_productivas__finca_activas_nombre` e `ix_labores_campo__unidad_ciclo_fecha_real`). En Staging, Alpha y Producción se entregan mediante migración con `CREATE INDEX CONCURRENTLY IF NOT EXISTS` fuera de transacción. |
| 8 | `sql/06_datos_prueba_qa.sql` | `migrador_bd` | Directo | **Solo Dev y QA** | Carga de forma idempotente 2 organizaciones agrícolas dominicanas cubriendo las 39 tablas (308 filas) bajo guarda positiva de sesión y valida 10 aserciones transaccionales. |

En ambientes compartidos (Integración, Staging, Alpha y Producción), los pasos 2 al 7 se entregan consolidados dentro de la secuencia oficial de migraciones EF Core 10, manteniendo los scripts `01..05` y `08` como línea base oficial de verificación y construcción local. Cuando un índice nuevo se añade sobre tablas con tráfico en entornos compartidos, la migración debe ejecutar `CREATE INDEX CONCURRENTLY IF NOT EXISTS` con `suppressTransaction: true` para no bloquear escrituras.

### 3.2 Inicialización automatizada (`init_db_local.ps1` / `init_db_local.sh`)

Los scripts [scripts/init_db_local.ps1](scripts/init_db_local.ps1) (Windows / PowerShell) y [scripts/init_db_local.sh](scripts/init_db_local.sh) (Linux / macOS / CI) automatizan el aprovisionamiento reproducible en los tres perfiles (`local`, `neon`, `azure`):

- **Aprovisionamiento uniforme de roles y credenciales seguras:** ambos scripts ejecutan `sql/00_roles_azure_pg.sql` de forma uniforme en todos los perfiles (`local`, `neon`, `azure`), habilitan `LOGIN` y establecen las contraseñas de `migrador_bd`, `app_ejecucion` y `solo_lectura_soporte` **exclusivamente por stdin** (nunca mediante argumentos de línea de comandos ni variables `-v` de `psql`; en modo contenedor contra servidor remoto escriben un archivo `pgpass` con permisos `0600` por stdin dentro de un directorio temporal aislado que se elimina al concluir).
- **Variables de entorno de credenciales:** leen `AGRINEXO_ADMIN_PASSWORD` (o `PGPASSWORD`), `AGRINEXO_MIGRADOR_PASSWORD`, `AGRINEXO_APP_PASSWORD` y `AGRINEXO_SOPORTE_PASSWORD`. En los perfiles `neon` y `azure` las **cuatro variables son obligatorias desde el inicio** y se validan antes de escribir nada en la base. En el perfil `local`, solo si el destino es el socket del contenedor o un servidor de loopback (`localhost`, `127.0.0.1`, `::1` o directorio de socket Unix), se permiten valores por defecto de desarrollo cuando alguna variable se omite.
- **Protección de `-Recrear` / `--recrear`:** la opción de eliminar y recrear la base se acepta **estrictamente** en el perfil `local` y únicamente contra el socket local del contenedor Docker o una dirección de loopback (`localhost`, `127.0.0.1`, `::1`, `[::1]` o socket Unix `/*`). Cualquier intento en `neon`, `azure` o contra un host remoto aborta antes de conectarse.

#### Referencia exacta de parámetros CLI

| PowerShell (`init_db_local.ps1`) | Bash (`init_db_local.sh`) | Valores / Comportamiento |
| :--- | :--- | :--- |
| `-Perfil` | `--perfil` (alias `--profile`) | `local` \| `neon` \| `azure` (por defecto: `local`). |
| `-Contenedor` | `--contenedor` (alias `--container`) | Nombre del contenedor Docker donde corre `psql`. Sin servidor usa el socket local del contenedor; con servidor conecta a ese destino. |
| `-Servidor` | `--host` | Servidor PostgreSQL (en modo `psql` nativo: `localhost` por defecto). |
| `-Puerto` | `--puerto` (alias `--port`) | Puerto TCP (por defecto: `5432`). |
| `-Base` | `--base` (alias `--database`) | Nombre de la base (por defecto: `agrinexo`; solo `[A-Za-z0-9_-]{1,63}`). |
| `-UsuarioAdmin` | `--admin-usuario` (alias `--admin-user`) | Rol administrador (`local`: `postgres`, `neon`: `neondb_owner`, `azure`: obligatorio). |
| `-SslMode` | `--sslmode` | `disable` \| `allow` \| `prefer` \| `require` \| `verify-ca` \| `verify-full` (`local`: `prefer`, nube: `require`). |
| `-IncludeQaSeed` | `--include-qa-seed` | Carga `06_datos_prueba_qa.sql` enviando `agrinexo.permitir_datos_qa=si` y `agrinexo.entorno` (solo Dev/QA/Test). |
| `-Recrear` | `--recrear` (alias `--recreate`) | Restringido estrictamente a perfil `local` + loopback o socket de contenedor. |

#### Ejemplos de ejecución local segura (enlace exclusivo a loopback `127.0.0.1`)

Los contenedores locales de PostgreSQL deben publicar el puerto **exclusivamente en `127.0.0.1:5432:5432`** y nunca en todas las interfaces de red (`0.0.0.0`).

```powershell
# PowerShell (Windows) - Local con Docker enlazado solo a loopback
docker run -d --name agrinexo-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5432:5432 postgres:17
.\docs\db\scripts\init_db_local.ps1 -Contenedor agrinexo-pg -IncludeQaSeed -Recrear

# PowerShell - Perfil Azure (secretos inyectados desde gestor de secretos)
$env:AGRINEXO_ADMIN_PASSWORD    = "<secreto-admin>"
$env:AGRINEXO_MIGRADOR_PASSWORD = "<secreto-migrador>"
$env:AGRINEXO_APP_PASSWORD      = "<secreto-app>"
$env:AGRINEXO_SOPORTE_PASSWORD  = "<secreto-soporte>"
.\docs\db\scripts\init_db_local.ps1 -Perfil azure -Servidor srv.postgres.database.azure.com -UsuarioAdmin agrinexo_admin -Base agrinexo
```

```bash
# Bash (Linux / macOS / CI) - Local con Docker enlazado solo a loopback
docker run -d --name agrinexo-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5432:5432 postgres:17
./docs/db/scripts/init_db_local.sh --contenedor agrinexo-pg --include-qa-seed --recrear

# Bash - Perfil Neon (endpoint directo, las 4 variables obligatorias en entorno)
./docs/db/scripts/init_db_local.sh --perfil neon --host <ep>.us-east-1.aws.neon.tech --base neondb
```

#### Aserciones automatizadas que exige `init_db_local.*` al finalizar

1. **Esquema e integridad estructural:** exactamente **39 tablas base** en `public` (excluyendo `__EFMigrationsHistory`) y exactamente **173 claves foráneas validadas** (`convalidated = true`, 0 sin validar). Si la base tiene un despliegue parcial (< 39 tablas), el script aborta en lugar de continuar.
2. **Vistas analíticas:** exactamente **4 vistas** (`v_resumen_economico_ciclo`, `v_posicion_inventario`, `v_huella_productiva_trazable`, `v_rendimiento_superficie_ciclo`), todas con `security_invoker = true`.
3. **8 triggers de inmutabilidad nombrados y habilitados (`tgenabled = 'O'`):**
   - `trg_auditoria_membresias__inmutable`, `trg_auditoria_membresias__sin_truncar`
   - `trg_registros_auditoria__inmutable`, `trg_registros_auditoria__sin_truncar`
   - `trg_eventos_estado_ciclo__inmutable`, `trg_eventos_estado_ciclo__sin_truncar`
   - `trg_movimientos_inventario__inmutable`, `trg_movimientos_inventario__sin_truncar`
4. **Índices de `08` e idempotencia:** re-ejecución de `08_indices_optimizacion_kan24.sql` verificando por nombre y definición exacta ambos índices (`ix_unidades_productivas__finca_activas_nombre` e `ix_labores_campo__unidad_ciclo_fecha_real`), más re-ejecución de `05_catalogos_semilla.sql` (y `06_datos_prueba_qa.sql` si se incluyó QA) exigiendo conteos de filas idénticos en las 39 tablas.
5. **Integridad multi-tenant con `ROLLBACK`:** sonda transaccional que inserta una venta de la organización B apuntando a un comprador de la organización A y exige rechazo con `SQLSTATE 23503` sobre `fk_ventas_comprador`, seguida de `ROLLBACK`. Con QA activo verifica además que las 39 tablas contengan filas, que una transición inválida de ciclo (`activo -> archivado`) falle y que `UPDATE`/`TRUNCATE` sobre tablas append-only sean rechazados.
6. **Sondas negativas como `app_ejecucion`:** exige `insufficient_privilege` en 12 intentos bloqueados (`UPDATE`/`DELETE` en `movimientos_inventario`, `DELETE` en `registros_auditoria`, `UPDATE` en `auditoria_membresias`, `INSERT` directo en `eventos_estado_ciclo`, `TRUNCATE` y `DELETE` en `ventas`, `UPDATE` de `usuarios.es_personal_plataforma` y `organizaciones.ubicacion_datos`, `CREATE TABLE`, `DROP VIEW` y `ALTER TABLE ... DISABLE TRIGGER ALL`), y valida lectura sobre las 4 vistas.
7. **Sondas negativas y auditoría de catálogo como `solo_lectura_soporte`:** comprueba que ningún objeto fuera de la lista explícita tenga privilegios y exige denegación en `SELECT` sobre `sesiones_usuario`, `claves_idempotencia`, `"__EFMigrationsHistory"` (si existe), `usuarios.hash_contrasena`, `usuarios.sello_seguridad`, `SELECT * FROM usuarios` y `UPDATE public.fincas`, verificando a la vez lectura permitida de tablas operativas, columnas no sensibles de `usuarios` y las 4 vistas.

### 3.3 Integración y gobierno de migraciones con EF Core 10

Para evitar divergencias entre el código C# y PostgreSQL, todo cambio de esquema en ambientes compartidos se gobierna bajo las siguientes reglas:

1. **Secuencia única de migraciones (`__EFMigrationsHistory`):** ningún integrante ejecuta DDL manual (`CREATE`, `ALTER`, `DROP`) en Integración, Staging o Producción fuera de una migración versionada en Git. La tabla `__EFMigrationsHistory` pertenece a `migrador_bd` y no tiene permisos para `app_ejecucion` ni `solo_lectura_soporte`.
2. **Prohibición de `Database.Migrate()` en arranque:** la API nunca ejecuta migraciones al iniciar. Las migraciones corren como paso dedicado de despliegue usando la credencial `migrador_bd` por el endpoint directo.
3. **Generación de script idempotente revisable:** antes de abrir un Pull Request con cambios de persistencia, Backend genera y adjunta el SQL idempotente para revisión DBA:
   ```powershell
   dotnet ef migrations script --idempotent --output artifacts/migration_review.sql
   ```
4. **Sincronización de `ModelSnapshot` con SQL personalizado:** los objetos que EF Core no expresa nativamente (triggers `actualizar_fila`, `impedir_mutacion`, `registrar_estado_ciclo`, vistas `security_invoker`, grants por columna, lista explícita de soporte, `REVOKE EXECUTE`, índice funcional `uq_ubicaciones_inventario_predet_alcance`, semilla `05` e índices de `08_indices_optimizacion_kan24.sql`) se incorporan mediante `migrationBuilder.Sql(...)` dentro de la migración EF Core correspondiente. Después de cada ajuste de modelo, se verifica ausencia de deriva ejecutando `dotnet ef migrations has-pending-model-changes` en CI.
5. **Checklist obligatorio de revisión DBA pre-merge:**
   - Equivalencia estructural con `KAN-23_Diccionario_de_Datos.md` y convenciones de prefijo (`ck_`, `fk_`, `uq_`, `ix_`).
   - Presencia de `organizacion_id` y FK compuesta `(organizacion_id, <ref_id>)` en toda nueva tabla o relación multi-tenant.
   - Presencia de `version_fila` y trigger `actualizar_fila()` en tablas mutables; `numeric(18,4)` para cantidades/importes y `timestamptz` para fechas.
   - Otorgamiento explícito de privilegios mínimos a `app_ejecucion` (y actualización de la lista explícita de `solo_lectura_soporte` si corresponde) sin exponer columnas sensibles ni abrir `DELETE`/`UPDATE` sobre tablas append-only.
   - Índices en entornos compartidos o en servicio (Staging, Alpha, Producción) definidos con `CREATE INDEX CONCURRENTLY IF NOT EXISTS` fuera de transacción (`suppressTransaction: true` en EF Core).
   - Validación automática en Testcontainers `postgres:17` desde base vacía.
6. **Política de rollback seguro (forward-fix + respaldo previo):**
   - Antes de aplicar cualquier migración en Integración, Staging o Producción se toma un respaldo obligatorio (branch Neon o `pg_dump -Fc` en Azure Flexible Server).
   - No se ejecutan métodos `Down()` destructivos (`DROP TABLE`, `DROP COLUMN`) en ambientes con datos reales para evitar pérdida irreversible de registros.
   - Ante un defecto detectado tras migrar, se aplica un **forward-fix** (nueva migración correctiva revisada y desplegada en secuencia). Si el incidente compromete integridad de datos, se ejecuta recuperación mediante PITR o restauración del snapshot previo al despliegue.

---

## 4. Administración de Usuarios, Privilegios y Gestión de Credenciales

### 4.1 Matriz de roles y mínimo privilegio

| Rol | Atributos de seguridad | Endpoint | Esquema y DDL | Privilegios de datos | Límites de sesión (sobre `current_database()`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `neondb_owner` / `pgadmin` / `postgres` | Administrador gestionado del proveedor (con `CREATEDB`) | Directo | Aprovisionamiento inicial de roles (`00_roles_*.sql`) y simulacros de restauración (`restore-drill`/`full-drill`) | No usado por aplicaciones ni pipelines cotidianos | Por defecto del proveedor |
| `migrador_bd` | Creado `NOLOGIN` (luego `LOGIN`); `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT` | Directo | `CONNECT, TEMPORARY` en BD; `USAGE, CREATE` en `public`; dueño de tablas, vistas, funciones y `__EFMigrationsHistory` | DDL, migraciones, semilla `05`, benchmark `07`, mantenimiento controlado y respaldos `backup` (`pg_dump`) | `search_path = public` (`Command Timeout=120` en cliente) |
| `app_ejecucion` | Creado `NOLOGIN` (luego `LOGIN`); `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT` | Pooled (PgBouncer) | `CONNECT` en BD; `USAGE` en `public`; **sin DDL**; sin acceso a `__EFMigrationsHistory` | DML estricto según tabla y columna (`04_vistas_y_privilegios.sql`); solo `SELECT` en las 4 vistas | `statement_timeout = '15s'`, `lock_timeout = '5s'`, `idle_in_transaction_session_timeout = '30s'`, `search_path = public` |
| `solo_lectura_soporte` | Creado `NOLOGIN` (luego `LOGIN`); `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT CONNECTION LIMIT 3` | Directo o pooled de soporte | `CONNECT` en BD; `USAGE` en `public`; **sin DDL** | **Lista explícita:** `SELECT` únicamente en 36 tablas nombradas, columnas no sensibles de `usuarios` y las 4 vistas analíticas; sin escritura | `default_transaction_read_only = on`, `statement_timeout = '15s'`, `lock_timeout = '5s'`, `idle_in_transaction_session_timeout = '30s'`, `search_path = public` |

Propiedades comunes de `sql/00_roles_neon.sql` y `sql/00_roles_azure_pg.sql`:

- **Idempotencia y cero contraseñas en código:** ambos scripts crean `migrador_bd`, `app_ejecucion` y `solo_lectura_soporte` solo si no existen, como **`NOLOGIN`** y con **cero contraseñas de ejemplo o marcador**. No modifican `LOGIN` ni contraseñas de roles ya existentes.
- **Control de deriva de atributos elevados:** en cada ejecución verifican `pg_roles` y abortan con `insufficient_privilege` si alguno de los tres roles adquirió `SUPERUSER`, `CREATEDB`, `CREATEROLE` o `REPLICATION`, o si `app_ejecucion` / `solo_lectura_soporte` adquirieron `BYPASSRLS`.
- **Alcance dinámico a `current_database()`:** los `REVOKE`/`GRANT` de base de datos y los `ALTER ROLE ... IN DATABASE ... SET` se aplican siempre sobre `current_database()`, sin nombres de base escritos en duro ni fuga de parámetros a otras bases del mismo servidor.
- **Ejecución uniforme en `init_db_local.*`:** los scripts de arranque ejecutan `00_roles_azure_pg.sql` de manera uniforme en `local`, `neon` y `azure`, y a continuación habilitan `LOGIN` y fijan contraseñas por stdin.

### 4.2 Controles de seguridad en el motor

1. **Protección por columna en `usuarios` y `organizaciones` (`app_ejecucion`):**
   - En `public.usuarios`, `app_ejecucion` posee `INSERT` y `UPDATE` únicamente sobre las columnas operativas de identidad. Quedan excluidas `es_personal_plataforma` y `puede_crear_organizaciones`, impidiendo escalación de privilegios desde la aplicación.
   - En `public.organizaciones`, `app_ejecucion` posee `INSERT` y `UPDATE` sobre los datos funcionales del tenant, pero quedan excluidas `modo_tenancy`, `ubicacion_datos`, `version_esquema` y `codigo_plan` (toman sus valores `DEFAULT` seguros en `INSERT` y solo pueden ser cambiadas por `migrador_bd` durante migraciones de silo o procesos administrativos). En `UPDATE` también queda excluida `creado_por_usuario_id`.
2. **Lista explícita de solo lectura para `solo_lectura_soporte`:**
   - Tras aplicar `01..04`, `migrador_bd` revoca todo acceso previo en `public` y concede `SELECT` **únicamente** sobre una lista explícita de:
     - **36 tablas nombradas** de dominio, catálogo y auditoría (`organizaciones`, `roles`, `permisos`, `permisos_rol`, `membresias_organizacion`, `auditoria_membresias`, `adjuntos`, `lotes_importacion`, `errores_importacion`, `registros_auditoria`, `estandares_medida`, `unidades_medida`, `fincas`, `unidades_productivas`, `cultivos`, `variedades_cultivo`, `ciclos_produccion`, `unidades_ciclo`, `eventos_estado_ciclo`, `cultivos_unidad_ciclo`, `labores_campo`, `insumos_labor`, `mano_obra_labor`, `incidencias_operativas`, `evidencias_operacion`, `ubicaciones_inventario`, `articulos_catalogo`, `cosechas`, `lotes_cosecha`, `saldos_inventario`, `movimientos_inventario`, `categorias_costo`, `costos_operativos`, `compradores`, `ventas`, `detalles_venta`);
     - **columnas no sensibles de `public.usuarios`** (excluyendo explícitamente `hash_contrasena` y `sello_seguridad`);
     - **las 4 vistas analíticas** (`v_resumen_economico_ciclo`, `v_posicion_inventario`, `v_huella_productiva_trazable`, `v_rendimiento_superficie_ciclo`).
   - Quedan **explícitamente excluidas** las tablas `sesiones_usuario`, `claves_idempotencia` y `"__EFMigrationsHistory"`, además de las columnas `usuarios.hash_contrasena` y `usuarios.sello_seguridad`. No se concede `GRANT SELECT ON ALL TABLES` para evitar exposición accidental de nuevas tablas.
3. **Inmutabilidad por trigger en las 4 tablas append-only:**
   - `public.auditoria_membresias`, `public.registros_auditoria`, `public.eventos_estado_ciclo` y `public.movimientos_inventario` tienen activos los **8 triggers** `BEFORE UPDATE OR DELETE` (`trg_*__inmutable`) y `BEFORE TRUNCATE` (`trg_*__sin_truncar`) respaldados por `public.impedir_mutacion()`.
   - Mientras los triggers permanezcan habilitados, impiden mutaciones DML ordinarias (`UPDATE`, `DELETE`, `TRUNCATE`) incluso si se intentan desde `migrador_bd`. Sin embargo, un dueño de tabla (`migrador_bd`) conserva la capacidad DDL de deshabilitar triggers (`ALTER TABLE ... DISABLE TRIGGER`); por esa razón, **la API nunca utiliza `migrador_bd` en tiempo de ejecución**. `app_ejecucion` no es dueño de ninguna tabla, no puede ejecutar DDL y carece de permisos `UPDATE`, `DELETE` y `TRUNCATE` sobre las cuatro tablas (y sobre `eventos_estado_ciclo` solo posee `SELECT`, pues la inserción ocurre únicamente mediante el trigger `SECURITY DEFINER` `public.registrar_estado_ciclo()`).
4. **Revocación de ejecución de funciones (`REVOKE EXECUTE`):**
   - `sql/04_vistas_y_privilegios.sql` ejecuta `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC` y concede únicamente `GRANT EXECUTE ON FUNCTION public.aprovisionar_unidades_estandar(uuid) TO app_ejecucion`.
5. **Aislamiento multi-tenant y preparación para RLS:**
   - En Alpha, el aislamiento de lectura y escritura se garantiza mediante filtros obligatorios de servidor por `organizacion_id` y FK compuestas `(organizacion_id, <referencia_id>)`.
   - `app_ejecucion` y `solo_lectura_soporte` no son dueños de las tablas y tienen `NOBYPASSRLS`, por lo que activar Row-Level Security en etapas posteriores solo requiere habilitar políticas `USING` / `WITH CHECK` basadas en `NULLIF(current_setting('app.organizacion_id', true), '')::uuid` fijado por transacción.

### 4.3 Gestión de credenciales, rotación y regla Testcontainers

- **Almacenamiento de secretos:**
  - Las credenciales de runtime (`app_ejecucion`) residen exclusivamente en **Azure Key Vault** y se consumen mediante Managed Identity desde los servicios .NET 10 en Azure.
  - Las credenciales de despliegue (`migrador_bd`) y respaldo residen en **GitHub Actions Secrets** protegidos por **GitHub Environments** con aprobadores obligatorios para Staging y Producción.
  - Está prohibido confirmar contraseñas, tokens o cadenas de conexión reales en Git (`.env`, `appsettings.*.json`, archivos `.sql` o logs de CI).
- **Procedimiento de activación inicial y rotación cada 90 días (o inmediata ante sospecha de exposición):**
  1. Generar una contraseña aleatoria de al menos 32 caracteres alfanuméricos y símbolos seguros (evitando caracteres que requieran escape ambiguo en URIs si no se codifican).
  2. Coordinar ventana breve o rotación escalonada y actualizar la contraseña en PostgreSQL **sin pasar contraseñas en texto plano como argumentos CLI ni escribir sentencias `ALTER ROLE ... PASSWORD` en sesiones interactivas con historial**:
     - En operación interactiva con `psql`: ejecutar `\password <rol>` (solicita y cifra la clave sin eco ni registro en `~/.psql_history`) y, si es la activación inicial de un rol `NOLOGIN`, ejecutar `ALTER ROLE <rol> LOGIN;`.
     - En automatización desde gestor de secretos (Azure Key Vault / GitHub Secrets): inyectar el cambio de clave exclusivamente por **stdin** (como implementan `init_db_local.ps1` / `init_db_local.sh`), nunca en argumentos de proceso ni mediante `PGPASSWORD` en líneas de comando que queden en el historial del shell.
  3. Crear la nueva versión del secreto en Azure Key Vault (o actualizar el secreto en GitHub Actions Environment).
  4. Recargar configuración / reiniciar instancias de la API de forma escalonada y verificar salud (`/health`) y ausencia de errores `28P01` (fallo de autenticación).
  5. Registrar fecha, rol rotado y responsable en la bitácora operativa de DBA; programar el recordatorio de la siguiente rotación a 90 días.
- **Regla de bootstrap en Testcontainers (`postgres:17`):**
  - Las pruebas de integración ejecutan el aprovisionamiento de roles y permisos al arrancar el contenedor efímero con contraseñas generadas solo en memoria durante la prueba.
  - Todas las pruebas funcionales y de seguridad de la API deben conectarse con `app_ejecucion`, nunca con el superusuario `postgres`, asegurando que cualquier consulta o mutación que viole privilegios por columna, inmutabilidad o `REVOKE EXECUTE` falle inmediatamente en CI.

---

## 5. Gestión de Catálogos Semilla (`05`) y Datos de Prueba Agrícolas (`06`)

La separación estricta entre catálogos estructurales globales y datos de prueba evita contaminar ambientes productivos con registros ficticios y permite repetir pruebas de calidad en QA de forma determinista.

| Aspecto | `sql/05_catalogos_semilla.sql` (Semilla global obligatoria) | `sql/06_datos_prueba_qa.sql` (Dataset agrícola QA) |
| :--- | :--- | :--- |
| **Propósito** | Poblar catálogos base sin los cuales la aplicación no puede operar. | Proveer escenarios agrícolas dominicanos completos para pruebas funcionales, integración y benchmark. |
| **Contenido** | 2 roles (`admin`, `miembro`), 8 permisos RBAC Alpha, matriz `permisos_rol` (todos los permisos presentes en `public.permisos` para `admin`, es decir **8 en semilla limpia**, y **4 explícitos** para `miembro`) y 9 estándares en `estandares_medida` (`m2`, `ha`, `tarea_do`, `kg`, `lb`, `quintal_do`, `l`, `unidad`, `saco`). Invoca `aprovisionar_unidades_estandar(id)`. | **39 tablas pobladas (308 filas)** en 2 organizaciones independientes de República Dominicana (Finca Valle del Cibao SRL y Agropecuaria Azua Sur SRL): usuarios, sesiones, membresías, fincas en tareas dominicanas y hectáreas, unidades productivas jerárquicas, cultivos y variedades en policultivo, ciclos con transiciones auditadas, labores con insumos y mano de obra, cosechas con clasificación y merma, inventario sin saldo negativo, costos operativos, compradores y ventas confirmadas. |
| **Idempotencia y verificaciones** | 100 % idempotente (`ON CONFLICT DO NOTHING`); seguro re-ejecutar en cualquier momento. | Idempotente (`ON CONFLICT DO NOTHING`, UUIDv7 deterministas con prefijo `0194b000`, renovación de expiración a `now() + 30 días` solo en las sesiones QA activas) e incluye **10 aserciones transaccionales internas (`4.1` a `4.10`)** que verifican coherencia de inventario, cosechas, ventas, máquina de estados, cobertura de las 39 tablas y aislamiento de los 2 tenants antes del `COMMIT`. |
| **Entornos permitidos** | Local, Testcontainers, Integración/QA, Staging/Alpha y Producción. | **Exclusivamente Local, Testcontainers y Dev/QA.** |
| **Uso en Producción** | Obligatorio (integrado en migración inicial EF Core). | **Estrictamente prohibido.** |

### 5.1 Precisiones del catálogo de medidas dominicanas (`05`)

Los factores racionales cargados en `estandares_medida` conservan exactitud numérica en `numeric(18,4)`:

- `tarea_do` (Tarea dominicana): `62886 / 100` = **628.86 m2**.
- `ha` (Hectárea): `10000 / 1` = **10,000 m2**.
- `lb` (Libra): `45359237 / 100000000` = **0.45359237 kg**.
- `quintal_do` (Quintal dominicano): `45359237 / 1000000` = **45.359237 kg** (100 libras).
- `saco`: factor `NULL / NULL` (empaque de conteo cuyo peso depende del artículo).

### 5.2 Salvaguarda de lista positiva en `06_datos_prueba_qa.sql`

1. Ninguna migración EF Core ni pipeline de Staging/Alpha/Producción referencia `sql/06_datos_prueba_qa.sql`.
2. El bloque inicial de `06_datos_prueba_qa.sql` aplica una **guarda de lista positiva** y aborta la transacción sin escribir nada salvo que se cumplan **simultáneamente** todas estas condiciones:
   - **Autorización explícita de sesión:** `SET agrinexo.permitir_datos_qa = 'si'` (o vía `PGOPTIONS`).
   - **Exclusión por nombre de base:** `current_database()` NO contiene ninguno de los patrones `prod|produccion|staging|stage|alpha|beta|live` (sin distinguir mayúsculas).
   - **Marca positiva de entorno Dev/QA:** o bien `current_database()` coincide con `(dev|qa|local|test|prueba)`, o bien la sesión declara `agrinexo.entorno` dentro de `('local', 'dev', 'qa')`. Si `agrinexo.entorno` está definido con cualquier otro valor (por ejemplo `'produccion'`), el script aborta de inmediato.
   - Consecuencia práctica: bases sin marca de desarrollo/QA o marcadas como entorno compartido (por ejemplo `agrinexo_staging` o una base `agrinexo` sin `agrinexo.entorno`) **abortan automáticamente**.
3. Como refuerzo adicional en Producción y Staging, el DBA puede fijar a nivel de base de datos:
   ```sql
   ALTER DATABASE <base_productiva> SET agrinexo.entorno = 'produccion';
   ```
4. Ejemplo de invocación manual controlada en Dev/QA (en local lo gestiona `init_db_local.* -IncludeQaSeed` / `--include-qa-seed`):
   ```bash
   PGOPTIONS='-c agrinexo.permitir_datos_qa=si -c agrinexo.entorno=qa' \
     psql -v ON_ERROR_STOP=1 -U migrador_bd -d agrinexo_qa -f docs/db/sql/06_datos_prueba_qa.sql
   ```
5. En QA compartido, antes de recargar `06_datos_prueba_qa.sql` sobre datos modificados manualmente, se recomienda recrear el branch Neon `qa` o la base QA desde cero para evitar estados híbridos.

---

## 6. Política de Respaldos, PITR y Restauración Verificada

### 6.1 Objetivos de recuperación (RPO y RTO)

| Etapa del producto | RPO objetivo (pérdida máxima de datos) | RTO objetivo (tiempo máximo de recuperación) | Retención de respaldos |
| :--- | :--- | :--- | :--- |
| **Functional Alpha (QA / Staging / Piloto)** | <= 15 minutos (PITR continuo) / <= 24 horas (respaldo lógico diario) | <= 2 horas | 7 días PITR + 14 días respaldos lógicos `-Fc` |
| **Closed Beta / GA (Producción)** | <= 5 minutos (PITR continuo del proveedor) | <= 30 minutos (recuperación por branch/PITR en East US) | 35 días PITR + 30 días diarios y 12 meses mensuales cifrados |

### 6.2 Estrategia de respaldo en dos capas y CLI de `backup_y_restore.*`

1. **Capa 1: PITR y respaldo gestionado por el proveedor (recuperación rápida):**
   - **Neon:** historial continuo de WAL con Point-in-Time Recovery (PITR) y *branching* instantáneo para recuperar estados previos exactos al segundo o crear un branch de respaldo antes de cada migración.
   - **Azure Database for PostgreSQL Flexible Server:** respaldos automáticos gestionados con archivado continuo de WAL para PITR (7 a 35 días según entorno) y respaldo geo-redundante habilitable al pasar a Beta/GA.
2. **Capa 2: Respaldos lógicos portables e independientes del proveedor (continuidad multi-nube):**
   - Ejecutados mediante [scripts/backup_y_restore.ps1](scripts/backup_y_restore.ps1) y [scripts/backup_y_restore.sh](scripts/backup_y_restore.sh) contra el **endpoint directo** usando `pg_dump -w --format=custom --compress=9 --verbose --snapshot=<snapshot>` bajo una sesión `REPEATABLE READ READ ONLY` con `SET LOCAL row_security = off` para garantizar consistencia exacta entre el volcado binario y el manifiesto.
   - **Roles ejecutores por modo:**
     - `backup`: puede ejecutarse con **`migrador_bd`** o con un rol administrador.
     - `restore-drill` y `full-drill`: requieren un rol con atributo **`CREATEDB`** y acceso a la base de mantenimiento indicada en `PGMAINTDB` (`postgres` por defecto), es decir **`neondb_owner`**, **`pgadmin`** o **`postgres`** (**NO `migrador_bd`**, ya que posee `NOCREATEDB`).
   - **Estructura exacta de artefactos de salida:** cada respaldo crea el directorio `agrinexo_<yyyyMMddTHHmmssZ>_<sufijo>/` (dentro de `~/.agrinexo/respaldos` por defecto) conteniendo tres archivos emparejados:
     - `respaldo.dump`: archivo binario en formato personalizado (`pg_dump -Fc --compress=9 --snapshot`).
     - `respaldo.dump.sha256`: archivo auxiliar con el hash SHA-256 (64 caracteres hexadecimales en minúsculas).
     - `respaldo.dump.manifiesto.json`: manifiesto JSON con `fecha_utc`, `version_postgresql` e `inventario` (`tablas`, `vistas`, `triggers` no internos y `filas_por_tabla` para todas las tablas en `public`, incluyendo `__EFMigrationsHistory` si existe para comparar sus filas, pero excluyendo `__EFMigrationsHistory` del conteo de las 39 tablas de dominio).
   - **Regla de TLS y variables de entorno:** los scripts leen `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` y `PGMAINTDB` (por defecto `postgres`), y autentican mediante `PGPASSFILE` / `.pgpass` / `pgpass.conf` sin pedir contraseñas por consola (`-w`). Cuando `PGHOST` apunta a un host remoto y `PGSSLMODE` no está definido, fijan automáticamente **`PGSSLMODE=require`** (en `localhost`, `127.0.0.1`, `::1` y sockets Unix `/*` no se fuerza).
   - Los directorios de respaldo se transfieren y almacenan cifrados en **Azure Blob Storage** (contenedor privado con política de retención e inmutabilidad en Producción), nunca en el repositorio Git ni en discos locales sin cifrado.

#### Uso exacto de CLI (`backup_y_restore.ps1` y `backup_y_restore.sh`)

```powershell
# PowerShell: parámetros -Modo <backup|restore-drill|full-drill>
#   [-DirectorioSalida <ruta>] (por defecto: ~/.agrinexo/respaldos)
#   [-Archivo <ruta/respaldo.dump>] (solo con restore-drill)
#   [-DockerContainer <nombre>]
$env:PGHOST     = "<servidor-directo>"
$env:PGPORT     = "5432"
$env:PGDATABASE = "agrinexo"
$env:PGMAINTDB  = "postgres"
$env:PGPASSFILE = "C:\ruta\segura\pgpass.conf"

# 1) Solo respaldo (como migrador_bd o admin)
$env:PGUSER = "migrador_bd"
.\docs\db\scripts\backup_y_restore.ps1 -Modo backup -DirectorioSalida .\respaldos

# 2) Simulacro completo de respaldo + restauración (requiere CREATEDB: neondb_owner / pgadmin / postgres)
$env:PGUSER = "pgadmin"
.\docs\db\scripts\backup_y_restore.ps1 -Modo full-drill -DirectorioSalida .\respaldos

# 3) Simulacro de restauración sobre un dump existente (o usando clientes dentro de Docker)
.\docs\db\scripts\backup_y_restore.ps1 -Modo restore-drill -Archivo .\respaldos\agrinexo_20261207T180000Z_0123456789abcdef\respaldo.dump -DockerContainer agrinexo-pg
```

```bash
# Bash: --mode <backup|restore-drill|full-drill>
#   [--output-dir <ruta>] (por defecto: ~/.agrinexo/respaldos)
#   [--dump <ruta/respaldo.dump>] (solo con restore-drill)
#   [--docker-container <nombre>]
export PGHOST="<servidor-directo>"
export PGPORT="5432"
export PGDATABASE="agrinexo"
export PGMAINTDB="postgres"
export PGPASSFILE="$HOME/.pgpass"

# 1) Solo respaldo (como migrador_bd o admin)
PGUSER=migrador_bd bash docs/db/scripts/backup_y_restore.sh --mode backup --output-dir ./respaldos

# 2) Simulacro completo de respaldo + restauración (requiere CREATEDB: neondb_owner / pgadmin / postgres)
PGUSER=neondb_owner bash docs/db/scripts/backup_y_restore.sh --mode full-drill --output-dir ./respaldos

# 3) Simulacro de restauración sobre un dump existente (o vía contenedor Docker)
PGUSER=postgres bash docs/db/scripts/backup_y_restore.sh --mode restore-drill \
  --dump ./respaldos/agrinexo_20261207T180000Z_0123456789abcdef/respaldo.dump \
  --docker-container agrinexo-pg
```

### 6.3 Procedimiento de Restore Drill (dos simulacros diferenciados)

El DBA ejecuta un simulacro de restauración (*restore drill*) **al menos una vez al mes durante Alpha** y de manera obligatoria antes de cada hito de entrega (fin de Alpha, apertura de Beta y GA). Existen dos niveles complementarios de verificación:

#### (a) Simulacro lógico portable (automatizado por `backup_y_restore.ps1` / `.sh`)

Valida de extremo a extremo la integridad del respaldo, la reconstrucción del esquema, la paridad exacta de filas y la lectura de vistas sin requerir recrear roles globales del clúster:

1. **Verificación previa de integridad:** comprueba la existencia de `respaldo.dump`, `respaldo.dump.sha256` y `respaldo.dump.manifiesto.json`, y valida que el hash SHA-256 calculado del `.dump` coincida exactamente con el archivo `.sha256`.
2. **Base temporal aislada:** conectado a `PGMAINTDB` con un rol que tenga `CREATEDB`, crea la base `agrinexo_restore_drill_<marca>_<sufijo>` mediante `CREATE DATABASE ... WITH TEMPLATE template0` y ejecuta `REVOKE CONNECT ON DATABASE ... FROM PUBLIC`. Nunca sobrescribe un entorno activo.
3. **Restauración transaccional portable:** ejecuta `pg_restore -w --dbname=<scratch> --exit-on-error --no-owner --no-privileges --single-transaction`.
4. **Verificación automática de paridad:** compara el inventario real de la base restaurada contra el `manifiesto.json` del snapshot original, exigiendo coincidencia exacta de:
   - **39 tablas de dominio** (excluyendo `__EFMigrationsHistory` del conteo de dominio, pero comparando también sus filas si existe),
   - **4 vistas analíticas**,
   - **39 triggers** no internos,
   - **conteo exacto de filas por tabla** en todas las tablas del esquema `public`.
5. **Consultas de humo en las 4 vistas analíticas:** ejecuta `SELECT * FROM ... LIMIT 1` sobre `v_resumen_economico_ciclo`, `v_posicion_inventario`, `v_huella_productiva_trazable` y `v_rendimiento_superficie_ciclo`.
6. **Limpieza garantizada:** elimina automáticamente la base temporal mediante `DROP DATABASE <scratch> WITH (FORCE)` (tanto en éxito como ante cualquier error) y registra el RTO real en la bitácora del DBA.

#### (b) Simulacro completo con privilegios y seguridad (opcional en instancia o branch aislado)

Como el simulacro portable restaura con `--no-owner --no-privileges`, antes de hitos mayores (cierre de Alpha, apertura de Beta y GA) se recomienda complementar con un simulacro de seguridad sobre una **instancia PostgreSQL 17 dedicada o un branch Neon aislado**:

1. Aprovisionar los roles en la instancia/branch destino con `00_roles_neon.sql` o `00_roles_azure_pg.sql` y habilitar `LOGIN` por stdin o `\password`.
2. Restaurar el respaldo en una base limpia, transferir la propiedad de objetos a `migrador_bd` y reaplicar `04_vistas_y_privilegios.sql` junto con la lista explícita de `solo_lectura_soporte`.
3. Ejecutar las sondas de seguridad de `init_db_local.*` como `app_ejecucion` y `solo_lectura_soporte` para confirmar en el entorno recuperado la inmutabilidad de tablas append-only, las restricciones por columna en `usuarios` y `organizaciones`, el bloqueo de tablas sensibles para soporte y la lectura de las 4 vistas analíticas.

---

## 7. Monitoreo, Mantenimiento y Optimización de Consultas Críticas

### 7.1 Ejecución e interpretación del benchmark (`07`) e índices (`08`)

La suite [sql/07_consultas_criticas_benchmark.sql](sql/07_consultas_criticas_benchmark.sql) mide planes reales con `EXPLAIN (ANALYZE, BUFFERS)` sobre las **12 consultas críticas** del MVP (Sección A) y recopila métricas operativas del motor (Sección B).

- **Rol ejecutor obligatorio para `07`:** debe ejecutarse como **`migrador_bd`** sobre una base de **QA o una copia aislada** (**NO como `solo_lectura_soporte`**), porque la Sección A lee `sesiones_usuario`, consulta `usuarios.hash_contrasena` y ejecuta un `SELECT ... FOR UPDATE` sobre `saldos_inventario` dentro de una transacción `BEGIN READ WRITE` revertida con `ROLLBACK`. El rol `solo_lectura_soporte` solo está autorizado para ejecutar consultas diagnósticas de solo lectura equivalentes a la Sección B.

#### Inventario exacto de las 12 consultas de `07_consultas_criticas_benchmark.sql` (Sección A) y diagnósticos (Sección B)

| # | Ruta / Diagnóstico en `07_consultas_criticas_benchmark.sql` | Tablas / Vistas cubiertas |
| :---: | :--- | :--- |
| **01** | Inicio de sesión por identidad normalizada (`force_generic_plan` para no exponer parámetros) | `usuarios` (`nombre_usuario_normalizado`, `correo_normalizado`) |
| **02** | Búsqueda de sesión activa por hash y vigencia (`force_generic_plan`) | `sesiones_usuario` + `usuarios` (`hash_token`, `fecha_revocacion`, `fecha_expiracion`) |
| **03** | Resolución RBAC por usuario y organización | `membresias_organizacion`, `organizaciones`, `roles`, `permisos_rol`, `permisos` |
| **04** | Fincas activas con sus unidades productivas activas | `fincas` + `LATERAL` sobre `unidades_productivas` |
| **05** | Ciclos activos, cultivo principal y superficie asignada | `ciclos_produccion`, `unidades_ciclo`, `cultivos_unidad_ciclo`, `cultivos`, `unidades_medida` |
| **06** | Historial ejecutado de labores de campo con insumos y mano de obra de un ciclo | `unidades_ciclo`, `labores_campo` + `LATERAL` sobre `insumos_labor` y `mano_obra_labor` |
| **07** | Cosechas confirmadas y lotes clasificados de un ciclo | `cosechas` + `lotes_cosecha` |
| **08** | Bloqueo de un saldo para despacho (`SELECT ... FOR UPDATE`, `lock_timeout = '1s'`, revertido con `ROLLBACK`) | `saldos_inventario` |
| **09** | Resumen económico por organización | `v_resumen_economico_ciclo` |
| **10** | Posición de inventario por organización | `v_posicion_inventario` |
| **11** | Huella productiva trazable por organización y lote | `v_huella_productiva_trazable` |
| **12** | Rendimiento por superficie de una organización | `v_rendimiento_superficie_ciclo` |
| **B** | Monitoreo de la base de datos (solo lectura) | `pg_stat_statements` (Top 10 por `total_exec_time` y `mean_exec_time` si la extensión está instalada y precargada), `pg_stat_user_tables`, `pg_stat_user_indexes` (<= 5 escaneos), espacio de tablas e índices, `pg_stat_activity` y `pg_locks` (`pg_blocking_pids`). |

#### Orden exacto de comparación línea base vs. después de `08`

Para medir el efecto real de los índices sobre el mismo conjunto de datos aislado y estadísticas frescas, ejecutar exactamente en este orden (repitiendo cada corrida de `07` con caché caliente):

```bash
# 1) Línea base (antes de aplicar 08) sobre QA o copia aislada como migrador_bd
psql -X -U migrador_bd -d agrinexo_qa -f docs/db/sql/07_consultas_criticas_benchmark.sql > benchmark_antes.txt

# 2) Aplicar los 2 índices complementarios de 08 (en entorno aislado/QA)
psql -X -v ON_ERROR_STOP=1 -U migrador_bd -d agrinexo_qa -f docs/db/sql/08_indices_optimizacion_kan24.sql

# 3) Actualizar estadísticas del esquema public
vacuumdb --analyze-only --schema=public -U migrador_bd -d agrinexo_qa

# 4) Re-ejecutar 07 sobre el mismo conjunto de datos aislado y comparar planes/buffers
psql -X -U migrador_bd -d agrinexo_qa -f docs/db/sql/07_consultas_criticas_benchmark.sql > benchmark_despues.txt
```

#### Índices exactos en `08_indices_optimizacion_kan24.sql` y regla de despliegue sin bloqueos

Tras auditar las 39 tablas y las 4 vistas, `08_indices_optimizacion_kan24.sql` crea exactamente **2 índices parciales complementarios**:

1. **`ix_unidades_productivas__finca_activas_nombre`** sobre `public.unidades_productivas (organizacion_id, finca_id, nombre, id) WHERE esta_activo`: cubre la consulta `04` (unidades activas por finca ordenadas por nombre e ID).
2. **`ix_labores_campo__unidad_ciclo_fecha_real`** sobre `public.labores_campo (organizacion_id, unidad_ciclo_id, fecha_inicio_real DESC) WHERE fecha_inicio_real IS NOT NULL AND unidad_ciclo_id IS NOT NULL`: cubre la consulta `06` (rangos del historial ejecutado por unidad de ciclo), coexistiendo con el índice existente sobre `fecha_inicio_planificada`.

**Regla obligatoria para entornos compartidos (Staging, Alpha y Producción):** `08_indices_optimizacion_kan24.sql` ejecuta `CREATE INDEX IF NOT EXISTS` dentro de una transacción para bootstrap local/QA, lo cual adquiere bloqueo de escritura. En entornos compartidos o en servicio (**Staging, Alpha y Producción**), estos índices deben entregarse exclusivamente mediante una migración revisada con **`CREATE INDEX CONCURRENTLY IF NOT EXISTS`** ejecutada **fuera de un bloque de transacción** (`suppressTransaction: true` en `migrationBuilder.Sql(...)` de EF Core) para que las escrituras de la API nunca se bloqueen.

#### Criterios de lectura obligatorios al analizar `EXPLAIN (ANALYZE, BUFFERS)`

1. **Eliminación de escaneos secuenciales costosos:** en tablas multi-tenant con volumen creciente (> 10,000 filas), toda consulta filtrada por `organizacion_id` debe resolver mediante `Index Scan`, `Index Only Scan` o `Bitmap Index Scan`, nunca `Seq Scan` sobre toda la tabla.
2. **Eficiencia de caché (`Buffers`):** verificar proporción alta de `shared hit` frente a `shared read` en ejecuciones en caliente; un exceso de `shared read` o `temp read/written` indica falta de índice selectivo o `work_mem` insuficiente para ordenamientos.
3. **Precisión del estimador:** comparar `rows` estimadas frente a `actual rows`. Desviaciones mayores a 10x señalan estadísticas desactualizadas (`vacuumdb --analyze-only --schema=public`) o necesidad de estadísticas extendidas.
4. **Cero *fan-out* en vistas analíticas:** verificar que las agregaciones de `v_resumen_economico_ciclo`, `v_huella_productiva_trazable` y `v_rendimiento_superficie_ciclo` permanezcan confinadas en CTEs independientes antes del `JOIN`.

### 7.2 KPIs operativos y umbrales de alerta

| KPI / Indicador | Fuente de medición | Umbral de advertencia | Umbral crítico | Acción operativa inmediata |
| :--- | :--- | :--- | :--- | :--- |
| **Latencia p95 OLTP** (autorización, cosecha, venta, stock) | Histogramas de Application Insights / OpenTelemetry (triaje agregado en `pg_stat_statements`) | > 50 ms | > 150 ms | Ejecutar `EXPLAIN (ANALYZE, BUFFERS)`, verificar índices de `08` y estadísticas (`vacuumdb --analyze-only --schema=public`). |
| **Latencia p95 vistas analíticas** (4 vistas) | Histogramas de Application Insights / OpenTelemetry (triaje agregado en `pg_stat_statements`) | > 250 ms | > 800 ms | Revisar filtros por `organizacion_id` y rango de fechas; evaluar índices de cobertura. |
| **Uso del pool de conexiones** (PgBouncer / `max_connections`) | Métricas Neon / Azure + `pg_stat_activity` | > 70 % sostenido (5 min) | > 85 % o conexiones rechazadas | Revisar fugas de conexiones en API, ajustar `Maximum Pool Size` y revisar transacciones lentas. |
| **Crecimiento de `Seq Scan`** en tablas multi-tenant (> 10k filas) | `pg_stat_user_tables` | Ratio `seq_scan > 10 %` | Ratio `seq_scan > 25 %` | Auditar consultas nuevas en `pg_stat_statements` y crear índice liderado por `organizacion_id` con `CONCURRENTLY`. |
| **Tuplas muertas y salud de `autovacuum`** | `pg_stat_user_tables` (`n_dead_tup`, `last_autovacuum`) | > 15 % dead tuples o > 24 h sin vacuum en tablas activas | > 25 % dead tuples o bloqueos de wraparound | Ejecutar `VACUUM (ANALYZE)` controlado y ajustar `autovacuum_vacuum_scale_factor` por tabla caliente. |
| **Contención de bloqueos en `saldos_inventario`** | `pg_locks`, `pg_stat_activity`, logs PostgreSQL | > 3 sesiones esperando lock > 1 s | >= 1 error `55P03` (`lock_timeout = 5s`) o `40P01` (deadlock) por hora | Verificar orden determinista de bloqueo `(articulo_catalogo_id, ubicacion_id, lote_cosecha_id)` y acortar transacciones. |
| **Cancelaciones por timeout de rol** (`15s` / `30s`) | Logs PostgreSQL (`57014`, `25P03`) | >= 1 evento/día | >= 5 eventos/hora | Identificar consulta lenta o transacción abierta sin `COMMIT` (ej. llamada HTTP externa dentro de transacción BD). |
| **Presupuesto de cómputo y almacenamiento** | Neon Billing Alerts / Azure Cost Management | 70 % del presupuesto mensual o almacenamiento | 90 % del presupuesto o crecimiento anómalo | Auditar retención de branches Neon, tamaño de `sesiones_usuario`/`claves_idempotencia` y escalar tier si corresponde. |

**Nota sobre medición de percentiles p95/p99:** `pg_stat_statements` expone estadísticas agregadas por consulta (`mean_exec_time`, `total_exec_time`, `max_exec_time`, `stddev_exec_time`, `calls` y `rows`) para identificar cuellos de botella y regresiones en el motor, pero no calcula percentiles exactos. Los percentiles reales **p95 y p99** de latencia de base de datos y endpoints se miden siempre desde los histogramas de **Application Insights / OpenTelemetry** instrumentados en la API .NET 10.

### 7.3 Rutinas de mantenimiento periódico

- **Diario (automatizado):** verificación de respaldo lógico Layer 2 (`backup_y_restore.*`) y alerta de estado de `pg_stat_activity` / timeouts.
- **Semanal (DBA):** revisión del Top 10 de consultas por tiempo total y tiempo medio en `pg_stat_statements`, verificación de tuplas muertas en `saldos_inventario`, `sesiones_usuario` y `claves_idempotencia`.
- **Depuración controlada de tablas transitorias:**
  - `claves_idempotencia`: depurar filas con `fecha_expiracion < now() - interval '7 days'` en lotes pequeños para evitar bloqueos prolongados.
  - `sesiones_usuario`: depurar sesiones expiradas o revocadas con antigüedad superior a 30 días.
  - Las 4 tablas append-only (`auditoria_membresias`, `registros_auditoria`, `eventos_estado_ciclo`, `movimientos_inventario`) nunca se depuran ni truncan en línea; su archivado histórico de largo plazo se planifica para etapas posteriores mediante particionamiento o exportación fría certificada.
- **Mensual (DBA):** ejecución de *restore drill* portable (§6.3a), revisión de índices con uso mínimo (`idx_scan <= 5` en `pg_stat_user_indexes`) y auditoría de privilegios/deriva de roles.
- **Trimestral (cada 90 días):** rotación obligatoria de contraseñas de `migrador_bd`, `app_ejecucion` y `solo_lectura_soporte` mediante `\password` o inyección por stdin desde el gestor de secretos (§4.3).

---

## 8. Checklist de Entrega y Criterios de Aceptación (KAN-24)

| # | Verificación de entrega KAN-24 | Artefacto / Evidencia | Estado |
| :---: | :--- | :--- | :---: |
| 1 | Scripts idempotentes de roles para Neon y Azure Flexible Server (`migrador_bd`, `app_ejecucion`, `solo_lectura_soporte`) creados `NOLOGIN` sin contraseñas, con control de deriva de atributos elevados, límites sobre `current_database()` y lista explícita de 36 tablas + columnas no sensibles de `usuarios` + 4 vistas para soporte. | `sql/00_roles_neon.sql`, `sql/00_roles_azure_pg.sql`, `scripts/init_db_local.*` | Verificado |
| 2 | Inicialización reproducible con aserciones automatizadas de 39 tablas, 173 FK validadas, 4 vistas `security_invoker`, 8 triggers de inmutabilidad habilitados, 2 índices de `08`, rechazo de FK cruzada (`23503`) y sondas negativas de `app_ejecucion` y `solo_lectura_soporte`. | `sql/01..05`, `sql/08`, `scripts/init_db_local.ps1`, `scripts/init_db_local.sh` | Verificado |
| 3 | Separación garantizada entre catálogos semilla globales (`05`: 8 permisos en semilla limpia para `admin` y 4 para `miembro`) y datos QA (`06`: 39 tablas, 308 filas, 10 aserciones y guarda positiva de sesión que aborta bases sin marca como `agrinexo_staging`). | `sql/05_catalogos_semilla.sql`, `sql/06_datos_prueba_qa.sql` | Verificado |
| 4 | Gobierno EF Core 10 documentado (`__EFMigrationsHistory`, `--idempotent`, sincronización de `ModelSnapshot`, revisión DBA pre-merge, `CREATE INDEX CONCURRENTLY IF NOT EXISTS` con `suppressTransaction: true` y política forward-fix + respaldo previo). | §3.3 y §7.1 de este manual y `KAN-23_Contrato_Persistencia_Backend.md` | Verificado |
| 5 | Topología híbrida APIs .NET 10 en Azure + PostgreSQL 17 (Neon y Azure Flexible Server) documentada con colocación East US, TLS, PgBouncer, Docker local en `127.0.0.1:5432:5432` y gestión de secretos sin contraseñas en CLI. | §2, §3.2 y §4.3 de este manual | Verificado |
| 6 | Respaldo portable `pg_dump -Fc --compress=9 --snapshot` con SHA-256 + manifiesto JSON, separación de ejecutores (`backup` vs. `CREATEDB` para drills) y simulacros de restauración portable y de privilegios completos. | `scripts/backup_y_restore.ps1`, `scripts/backup_y_restore.sh`, §6 | Verificado |
| 7 | Suite `EXPLAIN (ANALYZE, BUFFERS)` de 12 consultas críticas + Sección B (`07`), secuencia antes/después con `vacuumdb --analyze-only --schema=public`, 2 índices complementarios (`08`) y distinción clara entre agregados `pg_stat_statements` e histogramas p95/p99 de Application Insights / OpenTelemetry. | `sql/07_consultas_criticas_benchmark.sql`, `sql/08_indices_optimizacion_kan24.sql`, §7 | Verificado |

### Cuadro de aprobación (Sign-off KAN-24)

| Rol | Nombre | Alcance de aprobación | Fecha | Firma / Estado |
| :--- | :--- | :--- | :--- | :--- |
| **Database Administrator / Business Analyst** | Eduardo Antonio Alba Natera | Autoría, validación técnica en PostgreSQL 17 y entrega de artefactos KAN-24. | 2026-12-07 | Entregado |
| **Tech Lead / Backend** | Xintao Feng | Alineación con EF Core 10, Npgsql 10, cadenas de conexión y pruebas Testcontainers. | Pendiente | En revisión |
| **Systems Architect / PM** | Luis Aníbal Sánchez Liranzo | Aprobación arquitectónica, seguridad, política RPO/RTO y cierre de criterios KAN-24. | Pendiente | En revisión |

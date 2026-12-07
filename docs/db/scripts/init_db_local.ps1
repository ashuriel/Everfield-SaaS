<#
=============================================================================
AgriNexo / Everfield-SaaS — KAN-24
init_db_local.ps1: arranque reproducible de la base de datos PostgreSQL 17
Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
=============================================================================

.SYNOPSIS
    Crea y verifica la base de datos de AgriNexo en local (Docker o psql nativo),
    Neon o Azure Database for PostgreSQL - Servidor flexible.

.DESCRIPTION
    Secuencia:
      1. (solo perfil local) crea la base si no existe; -Recrear la elimina antes.
      2. Roles como administrador con 00_roles_azure_pg.sql en todos los perfiles
         (idempotente: crea los roles NOLOGIN, detecta atributos elevados y aplica
         los privilegios sobre current_database()). Después habilita LOGIN y fija
         la contraseña de cada rol por stdin y valida que los tres roles existan.
      3. DDL como migrador_bd: 01..04 sobre una base vacía. Si el esquema ya está
         completo (39 tablas) se omite; si está a medias, el script se detiene.
         En bases KAN-23 renombra auditoria_membresias.estado_previo_var a
         estado_previo.
      4. SELECT explícito para solo_lectura_soporte (36 tablas, columnas no
         sensibles de usuarios y las 4 vistas; nunca sesiones_usuario,
         claves_idempotencia, "__EFMigrationsHistory" ni credenciales).
      5. 05_catalogos_semilla.sql y 08_indices_optimizacion_kan24.sql (dos veces).
      6. Con -IncludeQaSeed: 06_datos_prueba_qa.sql con
         agrinexo.permitir_datos_qa = 'si' en la sesión.
      7. Re-ejecuta 05 (y 06) y compara el conteo de filas de las 39 tablas.
      8. Verificaciones: 39 tablas, 173 FK validadas, 4 vistas security_invoker,
         8 triggers de inmutabilidad habilitados, 2 índices de 08, FK entre
         organizaciones rechazada (23503) y sondas negativas como app_ejecucion
         y solo_lectura_soporte.

    Seguridad:
      * -Recrear solo se acepta en el perfil local y contra el socket del
        contenedor o un servidor de loopback (localhost, 127.0.0.1, ::1 o un
        directorio de socket Unix).
      * -Base solo admite [A-Za-z0-9_-], de 1 a 63 caracteres.
      * Las contraseñas nunca viajan como argumentos de psql ni de docker: el
        ALTER ROLE va por stdin y, en modo contenedor con -Servidor, psql lee un
        archivo pgpass 0600 escrito por stdin en /tmp/agrinexo_init_<guid>, el
        directorio propio de la ejecución, que se elimina al terminar.

    Contraseñas (nunca en el repositorio; se leen del entorno):
      AGRINEXO_ADMIN_PASSWORD (o PGPASSWORD), AGRINEXO_MIGRADOR_PASSWORD,
      AGRINEXO_APP_PASSWORD, AGRINEXO_SOPORTE_PASSWORD.
    Perfiles neon y azure: las cuatro son obligatorias y se validan antes de
    escribir nada. Perfil local: si faltan, se usan valores de desarrollo solo
    cuando el destino es el socket del contenedor o un servidor de loopback.

.PARAMETER Perfil
    local | neon | azure (por defecto: local).
.PARAMETER Contenedor
    Nombre del contenedor Docker donde se ejecuta psql. Sin -Servidor usa el
    socket local del contenedor (se ignoran PGHOST, PGHOSTADDR, PGSERVICE y
    PGCONN); con -Servidor conecta a ese servidor.
.PARAMETER Servidor
    Servidor PostgreSQL (psql nativo: localhost por defecto).
.PARAMETER Puerto
    Puerto (por defecto: 5432).
.PARAMETER Base
    Base de datos (por defecto: agrinexo).
.PARAMETER UsuarioAdmin
    Administrador (local: postgres, neon: neondb_owner, azure: obligatorio).
.PARAMETER SslMode
    disable | allow | prefer | require | verify-ca | verify-full
    (local: prefer, nube: require).
.PARAMETER IncludeQaSeed
    Carga 06_datos_prueba_qa.sql (perfil local o base Dev/QA explícita).
.PARAMETER Recrear
    Solo perfil local y loopback: elimina y recrea la base.

.EXAMPLE
    docker run -d --name agrinexo-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5432:5432 postgres:17
    .\init_db_local.ps1 -Contenedor agrinexo-pg -IncludeQaSeed -Recrear

.EXAMPLE
    # Valores obtenidos del gestor de secretos, nunca escritos en el repositorio.
    $env:AGRINEXO_ADMIN_PASSWORD    = (Get-Secreto 'pg-admin')
    $env:AGRINEXO_MIGRADOR_PASSWORD = (Get-Secreto 'pg-migrador')
    $env:AGRINEXO_APP_PASSWORD      = (Get-Secreto 'pg-app')
    $env:AGRINEXO_SOPORTE_PASSWORD  = (Get-Secreto 'pg-soporte')
    .\init_db_local.ps1 -Perfil azure -Servidor srv.postgres.database.azure.com -UsuarioAdmin agrinexo_admin
#>
[CmdletBinding()]
param(
    [ValidateSet('local', 'neon', 'azure')]
    [string]$Perfil = 'local',
    [string]$Contenedor = '',
    [string]$Servidor = '',
    [ValidateRange(1, 65535)]
    [int]$Puerto = 5432,
    [string]$Base = 'agrinexo',
    [string]$UsuarioAdmin = '',
    [ValidateSet('', 'disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full')]
    [string]$SslMode = '',
    [switch]$IncludeQaSeed,
    [switch]$Recrear
)

Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

# -----------------------------------------------------------------------------
# Validación de parámetros (antes de cualquier conexión)
# -----------------------------------------------------------------------------
if ($Base -cnotmatch '\A[A-Za-z0-9_-]{1,63}\z') {
    throw "ERROR: -Base inválida: '$Base' (solo letras, dígitos, _ y -, de 1 a 63 caracteres)."
}
if ($Contenedor -and $Contenedor -cnotmatch '\A[A-Za-z0-9][A-Za-z0-9_.-]*\z') {
    throw "ERROR: -Contenedor inválido: '$Contenedor'."
}

$ServidorIndicado = $Servidor
if (-not $Contenedor -and -not $Servidor) { $Servidor = 'localhost' }
$SocketContenedor = [bool]($Contenedor -and -not $Servidor)

function Test-Loopback([string]$Nombre) {
    return (@('localhost', '127.0.0.1', '::1', '[::1]') -contains $Nombre) -or $Nombre.StartsWith('/')
}
$DestinoLocal = $SocketContenedor -or (Test-Loopback $Servidor)

switch ($Perfil) {
    'local' {
        if (-not $UsuarioAdmin) { $UsuarioAdmin = 'postgres' }
        if (-not $SslMode) { $SslMode = 'prefer' }
    }
    default {
        if ($Perfil -eq 'neon' -and -not $UsuarioAdmin) { $UsuarioAdmin = 'neondb_owner' }
        if (-not $SslMode) { $SslMode = 'require' }
        if (-not $UsuarioAdmin) { throw "ERROR: el perfil $Perfil requiere -UsuarioAdmin." }
        if (-not $ServidorIndicado) { throw "ERROR: el perfil $Perfil requiere -Servidor." }
    }
}

if ($Recrear) {
    if ($Perfil -ne 'local') { throw 'ERROR: -Recrear solo está permitido en el perfil local.' }
    if (-not $DestinoLocal) {
        throw "ERROR: -Recrear solo está permitido contra el socket del contenedor o un servidor de loopback (servidor: $Servidor)."
    }
}

$EntornoQa = ''
if ($IncludeQaSeed) {
    $baseMinus = $Base.ToLowerInvariant()
    if ($baseMinus -match '(prod|produccion|staging|stage|alpha|beta|live)') {
        throw "ERROR: -IncludeQaSeed rechazado: la base '$Base' parece productiva o de staging."
    }
    if ($Perfil -eq 'local') {
        $EntornoQa = 'local'
    } elseif ($baseMinus -match '(dev|qa|local|test|prueba)') {
        $EntornoQa = 'qa'
    } else {
        throw 'ERROR: -IncludeQaSeed requiere el perfil local o una base Dev/QA explícita (nombre con dev, qa, local, test o prueba).'
    }
}

# Contraseñas: se validan antes de escribir nada.
function Get-Entorno([string]$Nombre, [string]$PorDefecto = '') {
    $valor = [Environment]::GetEnvironmentVariable($Nombre)
    if ([string]::IsNullOrEmpty($valor)) { return $PorDefecto }
    return $valor
}
$ClaveAdmin = Get-Entorno 'AGRINEXO_ADMIN_PASSWORD' (Get-Entorno 'PGPASSWORD')
$ClaveMigrador = Get-Entorno 'AGRINEXO_MIGRADOR_PASSWORD'
$ClaveApp = Get-Entorno 'AGRINEXO_APP_PASSWORD'
$ClaveSoporte = Get-Entorno 'AGRINEXO_SOPORTE_PASSWORD'
if ($Perfil -eq 'local' -and $DestinoLocal) {
    if (-not $ClaveAdmin) { $ClaveAdmin = 'postgres' }
    if (-not $ClaveMigrador) { $ClaveMigrador = 'migrador_local_dev' }
    if (-not $ClaveApp) { $ClaveApp = 'app_local_dev' }
    if (-not $ClaveSoporte) { $ClaveSoporte = 'soporte_local_dev' }
}
$faltantes = @()
if (-not $ClaveAdmin -and -not $SocketContenedor) { $faltantes += 'AGRINEXO_ADMIN_PASSWORD' }
if (-not $ClaveMigrador) { $faltantes += 'AGRINEXO_MIGRADOR_PASSWORD' }
if (-not $ClaveApp) { $faltantes += 'AGRINEXO_APP_PASSWORD' }
if (-not $ClaveSoporte) { $faltantes += 'AGRINEXO_SOPORTE_PASSWORD' }
if ($faltantes.Count -gt 0) {
    throw ('ERROR: faltan contraseñas en el entorno: {0} (perfil {1}, servidor {2}).' -f ($faltantes -join ', '), $Perfil, $(if ($Servidor) { $Servidor } else { 'socket' }))
}
foreach ($clave in @($ClaveAdmin, $ClaveMigrador, $ClaveApp, $ClaveSoporte)) {
    if ($clave -match "[`r`n]") { throw 'ERROR: las contraseñas no pueden contener saltos de línea.' }
}

function Get-Clave([string]$Usuario) {
    switch ($Usuario) {
        'migrador_bd' { return $ClaveMigrador }
        'app_ejecucion' { return $ClaveApp }
        'solo_lectura_soporte' { return $ClaveSoporte }
        default { return $ClaveAdmin }
    }
}

# psql y docker intercambian texto en UTF-8 (nombres con tildes y eñes).
# Windows PowerShell 5.1 escribe el stdin de los procesos nativos con
# [Console]::InputEncoding; con la página 65001 antepone un BOM que rompería el
# SQL y el pgpass enviados por stdin. Ambas codificaciones se restauran al final.
$utf8SinBom = New-Object System.Text.UTF8Encoding($false)
$CodificacionEntradaOriginal = [Console]::InputEncoding
$CodificacionSalidaOriginal = [Console]::OutputEncoding
[Console]::InputEncoding = $utf8SinBom
[Console]::OutputEncoding = $utf8SinBom
$OutputEncoding = $utf8SinBom

$DirScript = Split-Path -Parent $MyInvocation.MyCommand.Path
$DirSql = (Resolve-Path (Join-Path $DirScript '..\sql')).Path
$IdEjecucion = [Guid]::NewGuid().ToString('N')
$DirTemporal = Join-Path ([IO.Path]::GetTempPath()) ('agrinexo_init_' + $IdEjecucion)
$DirRemoto = '/tmp/agrinexo_init_' + $IdEjecucion
$DirRemotoCreado = $false

# Variables de libpq que se restauran al terminar. Las que podrían desviar la
# conexión hacia otro servidor o servicio se retiran durante la ejecución.
$VariablesPg = @('PGPASSWORD', 'PGSSLMODE', 'PGCLIENTENCODING', 'PGOPTIONS',
    'PGHOST', 'PGHOSTADDR', 'PGSERVICE', 'PGSERVICEFILE', 'PGCONN')
$EntornoOriginal = @{}
foreach ($nombre in $VariablesPg) {
    $EntornoOriginal[$nombre] = [Environment]::GetEnvironmentVariable($nombre, 'Process')
}
$SinEntornoPg = @('env', '-u', 'PGHOST', '-u', 'PGHOSTADDR', '-u', 'PGSERVICE', '-u', 'PGSERVICEFILE',
    '-u', 'PGCONN', '-u', 'PGPASSWORD')

function Write-Paso([string]$Texto) { Write-Host ''; Write-Host "==> $Texto" -ForegroundColor Cyan }
function Write-Info([string]$Texto) { Write-Host "    $Texto" }

# -----------------------------------------------------------------------------
# Ejecución de psql (nativo o dentro del contenedor)
#   -Archivo / -Sql : SQL sin secretos; en Docker se copia al directorio propio
#                     de la ejecución.
#   -Entrada        : SQL enviado por stdin (se usa para las contraseñas).
#   -Opciones       : PGOPTIONS de la sesión (solo para datos QA).
# -----------------------------------------------------------------------------
$script:ContadorSql = 0

# Los avisos de psql llegan por stderr. Se muestran como texto y el resultado se
# decide solo por $LASTEXITCODE; así una salida redirigida (*> archivo) no
# convierte cada NOTICE en un error terminante de Windows PowerShell 5.1.
filter Write-SalidaNativa {
    if ($_ -is [System.Management.Automation.ErrorRecord]) { Write-Host $_.ToString() } else { $_ }
}

function Invoke-Psql {
    param(
        [Parameter(Mandatory = $true)][string]$Usuario,
        [Parameter(Mandatory = $true)][string]$BaseDatos,
        [string]$Archivo = '',
        [string]$Sql = '',
        [string]$Entrada = '',
        [hashtable]$Variables = @{},
        [string]$Opciones = '',
        [switch]$Capturar,
        [switch]$Silencioso
    )
    $ErrorActionPreference = 'Continue'

    if ($Sql) {
        $script:ContadorSql++
        $Archivo = Join-Path $DirTemporal ('consulta_{0:D3}.sql' -f $script:ContadorSql)
        [IO.File]::WriteAllText($Archivo, $Sql, $utf8SinBom)
    }
    $etiqueta = if ($Entrada) { 'stdin' } else { [IO.Path]::GetFileName($Archivo) }

    $argumentos = @('-X', '-q', '-v', 'ON_ERROR_STOP=1')
    foreach ($nombre in $Variables.Keys) {
        $argumentos += @('-v', ('{0}={1}' -f $nombre, $Variables[$nombre]))
    }
    if ($Capturar) { $argumentos += @('-t', '-A') }

    if ($Contenedor) {
        if ($Entrada) {
            $argumentos += @('-f', '-')
        } else {
            $remoto = $DirRemoto + '/' + [IO.Path]::GetFileName($Archivo)
            & docker cp $Archivo ('{0}:{1}' -f $Contenedor, $remoto) | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "No se pudo copiar $Archivo al contenedor $Contenedor" }
            $argumentos += @('-f', $remoto)
        }
        $entorno = @('-e', "PGSSLMODE=$SslMode", '-e', 'PGCLIENTENCODING=UTF8', '-e', "PGOPTIONS=$Opciones")
        $conexion = @('-U', $Usuario, '-d', $BaseDatos)
        if ($Servidor) {
            $entorno += @('-e', "PGPASSFILE=$DirRemoto/pgpass")
            $conexion += @('-h', $Servidor, '-p', "$Puerto")
        }
        if ($Entrada) {
            $comando = @('exec', '-i') + $entorno + @($Contenedor) + $SinEntornoPg + @('psql') + $argumentos + $conexion
            $salida = $Entrada | & docker @comando 2>&1 | Write-SalidaNativa
        } else {
            $comando = @('exec') + $entorno + @($Contenedor) + $SinEntornoPg + @('psql') + $argumentos + $conexion
            $salida = & docker @comando 2>&1 | Write-SalidaNativa
        }
    } else {
        # La contraseña viaja en el entorno del proceso hijo, nunca en argumentos.
        $env:PGPASSWORD = Get-Clave $Usuario
        $env:PGSSLMODE = $SslMode
        $env:PGCLIENTENCODING = 'UTF8'
        $env:PGOPTIONS = $Opciones
        try {
            if ($Entrada) {
                $salida = $Entrada | & psql @argumentos -h $Servidor -p "$Puerto" -U $Usuario -d $BaseDatos -f - 2>&1 |
                    Write-SalidaNativa
            } else {
                $salida = & psql @argumentos -h $Servidor -p "$Puerto" -U $Usuario -d $BaseDatos -f $Archivo 2>&1 |
                    Write-SalidaNativa
            }
        } finally {
            Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
            Remove-Item Env:\PGOPTIONS -ErrorAction SilentlyContinue
        }
    }
    $codigo = $LASTEXITCODE
    if ($codigo -ne 0) {
        if ($salida) { $salida | ForEach-Object { Write-Host $_ } }
        throw ('psql terminó con código {0} ({1} como {2})' -f $codigo, $etiqueta, $Usuario)
    }
    if ($Capturar) {
        return ((@($salida) -join "`n").Trim())
    }
    if (-not $Silencioso -and $salida) { $salida | ForEach-Object { Write-Host $_ } }
}

function Invoke-ArchivoSql {
    param([string]$Usuario, [string]$Nombre, [string]$Opciones = '', [switch]$Silencioso)
    Write-Info "$Nombre como $Usuario"
    Invoke-Psql -Usuario $Usuario -BaseDatos $Base -Archivo (Join-Path $DirSql $Nombre) `
        -Opciones $Opciones -Silencioso:$Silencioso
}

# -----------------------------------------------------------------------------
# SQL embebido (idéntico al de init_db_local.sh)
# -----------------------------------------------------------------------------
$SqlConteos = @'
SELECT c.relname || '|' ||
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname),
                           false, true, '')))[1]::text
FROM pg_class c
JOIN pg_namespace ns ON ns.oid = c.relnamespace
WHERE ns.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname <> '__EFMigrationsHistory'
ORDER BY c.relname;
'@

$SqlRolesValidos = @'
SELECT string_agg(rolname, ',' ORDER BY rolname)
FROM pg_roles
WHERE rolname IN ('migrador_bd', 'app_ejecucion', 'solo_lectura_soporte')
  AND rolcanlogin;
'@

$SqlEstadoEsquema = @'
SELECT (to_regclass('public.usuarios') IS NOT NULL)::int || '|' || count(*)
FROM pg_class c
JOIN pg_namespace ns ON ns.oid = c.relnamespace
WHERE ns.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname <> '__EFMigrationsHistory';
'@

# Bases creadas con KAN-23 que conservan el nombre anterior de la columna.
$SqlRenombreEstadoPrevio = @'
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_attribute
               WHERE attrelid = 'public.auditoria_membresias'::regclass
                 AND attname = 'estado_previo_var' AND NOT attisdropped)
       AND NOT EXISTS (SELECT 1 FROM pg_attribute
                       WHERE attrelid = 'public.auditoria_membresias'::regclass
                         AND attname = 'estado_previo' AND NOT attisdropped) THEN
        ALTER TABLE public.auditoria_membresias RENAME COLUMN estado_previo_var TO estado_previo;
        RAISE NOTICE 'auditoria_membresias.estado_previo_var renombrada a estado_previo.';
    END IF;
END
$$;
'@

# Lista explícita: 36 tablas, columnas no sensibles de usuarios y las 4 vistas.
# Fuera de la lista: sesiones_usuario, claves_idempotencia,
# "__EFMigrationsHistory", usuarios.hash_contrasena y usuarios.sello_seguridad.
$SqlPrivilegiosSoporte = @'
BEGIN;
SET LOCAL search_path = public;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM solo_lectura_soporte;
GRANT SELECT ON
    public.organizaciones, public.roles, public.permisos, public.permisos_rol,
    public.membresias_organizacion, public.auditoria_membresias, public.adjuntos,
    public.lotes_importacion, public.errores_importacion, public.registros_auditoria,
    public.estandares_medida, public.unidades_medida, public.fincas,
    public.unidades_productivas, public.cultivos, public.variedades_cultivo,
    public.ciclos_produccion, public.unidades_ciclo, public.eventos_estado_ciclo,
    public.cultivos_unidad_ciclo, public.labores_campo, public.insumos_labor,
    public.mano_obra_labor, public.incidencias_operativas, public.evidencias_operacion,
    public.ubicaciones_inventario, public.articulos_catalogo, public.cosechas,
    public.lotes_cosecha, public.saldos_inventario, public.movimientos_inventario,
    public.categorias_costo, public.costos_operativos, public.compradores,
    public.ventas, public.detalles_venta,
    public.v_resumen_economico_ciclo, public.v_posicion_inventario,
    public.v_huella_productiva_trazable, public.v_rendimiento_superficie_ciclo
TO solo_lectura_soporte;
GRANT SELECT (id, nombre_usuario, nombre_usuario_normalizado, correo,
              correo_normalizado, correo_confirmado, numero_telefono, telefono_confirmado,
              nombre_visible, mfa_habilitado, bloqueo_habilitado, fin_bloqueo,
              conteo_intentos_fallidos, estado, fecha_deshabilitacion, es_personal_plataforma,
              puede_crear_organizaciones, fecha_ultimo_acceso, version_fila, fecha_creacion,
              fecha_modificacion)
    ON public.usuarios TO solo_lectura_soporte;
COMMIT;
'@

$SqlVerificacion = @'
DO $$
DECLARE
    n integer;
    faltan text[];
    triggers_inmutables constant text[] := ARRAY[
        'trg_auditoria_membresias__inmutable', 'trg_auditoria_membresias__sin_truncar',
        'trg_registros_auditoria__inmutable', 'trg_registros_auditoria__sin_truncar',
        'trg_eventos_estado_ciclo__inmutable', 'trg_eventos_estado_ciclo__sin_truncar',
        'trg_movimientos_inventario__inmutable', 'trg_movimientos_inventario__sin_truncar'];
BEGIN
    SELECT count(*) INTO n
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p')
      AND c.relname <> '__EFMigrationsHistory';
    IF n <> 39 THEN
        RAISE EXCEPTION 'Se esperaban 39 tablas en public y hay %', n;
    END IF;

    SELECT count(*) INTO n
    FROM pg_constraint
    WHERE contype = 'f' AND convalidated AND connamespace = 'public'::regnamespace;
    IF n <> 173 THEN
        RAISE EXCEPTION 'Se esperaban 173 FK validadas en public y hay %', n;
    END IF;
    SELECT count(*) INTO n
    FROM pg_constraint
    WHERE contype = 'f' AND NOT convalidated AND connamespace = 'public'::regnamespace;
    IF n <> 0 THEN
        RAISE EXCEPTION 'Hay % FK sin validar en public', n;
    END IF;

    SELECT count(*) INTO n
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public' AND c.relkind = 'v'
      AND c.relname IN ('v_resumen_economico_ciclo', 'v_posicion_inventario',
                        'v_huella_productiva_trazable', 'v_rendimiento_superficie_ciclo')
      AND coalesce(c.reloptions, '{}') @> ARRAY['security_invoker=true'];
    IF n <> 4 THEN
        RAISE EXCEPTION 'Se esperaban 4 vistas con security_invoker = true y hay %', n;
    END IF;

    SELECT array_agg(nombre ORDER BY nombre) INTO faltan
    FROM unnest(triggers_inmutables) AS nombre
    WHERE NOT EXISTS (
        SELECT 1
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public' AND NOT t.tgisinternal
          AND t.tgname = nombre AND t.tgenabled = 'O');
    IF faltan IS NOT NULL THEN
        RAISE EXCEPTION 'Triggers de inmutabilidad ausentes o deshabilitados: %', faltan;
    END IF;

    SELECT count(*) INTO n
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND (indexname, indexdef) IN (
        ('ix_unidades_productivas__finca_activas_nombre',
         'CREATE INDEX ix_unidades_productivas__finca_activas_nombre ON public.unidades_productivas USING btree (organizacion_id, finca_id, nombre, id) WHERE esta_activo'),
        ('ix_labores_campo__unidad_ciclo_fecha_real',
         'CREATE INDEX ix_labores_campo__unidad_ciclo_fecha_real ON public.labores_campo USING btree (organizacion_id, unidad_ciclo_id, fecha_inicio_real DESC) WHERE ((fecha_inicio_real IS NOT NULL) AND (unidad_ciclo_id IS NOT NULL))'));
    IF n <> 2 THEN
        RAISE EXCEPTION 'Se esperaban los 2 índices de 08 con su definición y hay %', n;
    END IF;

    RAISE NOTICE 'OK: 39 tablas, 173 FK validadas, 4 vistas security_invoker, 8 triggers de inmutabilidad y 2 índices de 08.';
END
$$;

-- Privilegios de solo_lectura_soporte: nada fuera de la lista explícita.
DO $$
DECLARE
    permitidas constant text[] := ARRAY[
        'organizaciones', 'roles', 'permisos', 'permisos_rol', 'membresias_organizacion',
        'auditoria_membresias', 'adjuntos', 'lotes_importacion', 'errores_importacion',
        'registros_auditoria', 'estandares_medida', 'unidades_medida', 'fincas',
        'unidades_productivas', 'cultivos', 'variedades_cultivo', 'ciclos_produccion',
        'unidades_ciclo', 'eventos_estado_ciclo', 'cultivos_unidad_ciclo', 'labores_campo',
        'insumos_labor', 'mano_obra_labor', 'incidencias_operativas', 'evidencias_operacion',
        'ubicaciones_inventario', 'articulos_catalogo', 'cosechas', 'lotes_cosecha',
        'saldos_inventario', 'movimientos_inventario', 'categorias_costo', 'costos_operativos',
        'compradores', 'ventas', 'detalles_venta',
        'v_resumen_economico_ciclo', 'v_posicion_inventario',
        'v_huella_productiva_trazable', 'v_rendimiento_superficie_ciclo'];
    extra text[];
BEGIN
    SELECT array_agg(c.relname::text ORDER BY c.relname) INTO extra
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND (has_table_privilege('solo_lectura_soporte', c.oid, 'SELECT')
           AND c.relname <> ALL (permitidas)
        OR has_table_privilege('solo_lectura_soporte', c.oid,
                               'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'));
    IF extra IS NOT NULL THEN
        RAISE EXCEPTION 'solo_lectura_soporte tiene privilegios fuera de la lista explícita: %', extra;
    END IF;
    IF has_column_privilege('solo_lectura_soporte', 'public.usuarios', 'hash_contrasena', 'SELECT')
       OR has_column_privilege('solo_lectura_soporte', 'public.usuarios', 'sello_seguridad', 'SELECT') THEN
        RAISE EXCEPTION 'solo_lectura_soporte puede leer credenciales de usuarios';
    END IF;
    IF to_regclass('public."__EFMigrationsHistory"') IS NULL THEN
        RAISE NOTICE 'OK: "__EFMigrationsHistory" no existe; la lista explícita no la incluye.';
    END IF;
    RAISE NOTICE 'OK: solo_lectura_soporte limitado a 36 tablas, columnas no sensibles de usuarios y 4 vistas.';
END
$$;

-- FK compuesta entre organizaciones: una venta de B con comprador de A.
BEGIN;
DO $$
DECLARE
    u uuid := gen_random_uuid();
    org_a uuid := gen_random_uuid();
    org_b uuid := gen_random_uuid();
    comprador_a uuid := gen_random_uuid();
    sufijo text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    estado text;
    restriccion text;
BEGIN
    INSERT INTO public.usuarios (id, nombre_usuario, nombre_usuario_normalizado, nombre_visible)
    VALUES (u, 'sonda.fk.' || sufijo, upper('sonda.fk.' || sufijo), 'Sonda FK');
    INSERT INTO public.organizaciones (id, nombre, creado_por_usuario_id)
    VALUES (org_a, 'Sonda A ' || sufijo, u), (org_b, 'Sonda B ' || sufijo, u);
    INSERT INTO public.compradores (id, organizacion_id, codigo_comprador, nombre_visible,
                                    creado_por_usuario_id)
    VALUES (comprador_a, org_a, 'SONDA-' || sufijo, 'Comprador sonda', u);
    BEGIN
        INSERT INTO public.ventas (organizacion_id, comprador_id, codigo_referencia_interna,
                                   fecha_venta, usuario_responsable_id, creado_por_usuario_id)
        VALUES (org_b, comprador_a, 'SONDA-' || sufijo, now(), u, u);
        RAISE EXCEPTION 'FALLA: se aceptó una venta de la organización B con comprador de la organización A';
    EXCEPTION WHEN foreign_key_violation THEN
        GET STACKED DIAGNOSTICS estado = RETURNED_SQLSTATE, restriccion = CONSTRAINT_NAME;
        IF estado <> '23503' OR restriccion <> 'fk_ventas_comprador' THEN
            RAISE EXCEPTION 'FALLA: se esperaba 23503 en fk_ventas_comprador y llegó % en %',
                estado, restriccion;
        END IF;
        RAISE NOTICE 'OK: FK entre organizaciones rechazada con SQLSTATE % (%).', estado, restriccion;
    END;
END
$$;
ROLLBACK;

\if :qa
DO $$
DECLARE
    r record;
    n bigint;
    vacias text[] := '{}';
BEGIN
    FOR r IN
        SELECT c.relname
        FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p')
          AND c.relname <> '__EFMigrationsHistory'
    LOOP
        EXECUTE format('SELECT count(*) FROM public.%I', r.relname) INTO n;
        IF n = 0 THEN
            vacias := vacias || r.relname::text;
        END IF;
    END LOOP;
    IF cardinality(vacias) > 0 THEN
        RAISE EXCEPTION 'Tablas sin datos QA: %', vacias;
    END IF;
    RAISE NOTICE 'OK: las 39 tablas contienen datos QA.';
END
$$;

BEGIN;
DO $$
BEGIN
    BEGIN
        UPDATE public.ciclos_produccion
        SET estado = 'archivado', usuario_estado_id = usuario_estado_id
        WHERE id = '0194b000-0015-7000-8000-000000000004';
        RAISE EXCEPTION 'FALLA: la máquina de estados aceptó activo -> archivado';
    EXCEPTION WHEN check_violation THEN
        RAISE NOTICE 'OK: transición de ciclo inválida rechazada (activo -> archivado).';
    END;
    BEGIN
        UPDATE public.movimientos_inventario SET motivo = motivo
        WHERE id = '0194b000-0025-7000-8000-000000000001';
        RAISE EXCEPTION 'FALLA: el libro mayor de inventario aceptó un UPDATE';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'OK: movimientos_inventario es inmutable incluso para su dueño.';
    END;
END
$$;
ROLLBACK;
\endif

BEGIN;
DO $$
BEGIN
    BEGIN
        TRUNCATE public.registros_auditoria;
        RAISE EXCEPTION 'FALLA: TRUNCATE permitido sobre registros_auditoria';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'OK: registros_auditoria rechaza TRUNCATE (trigger de inmutabilidad).';
    END;
    BEGIN
        TRUNCATE public.eventos_estado_ciclo;
        RAISE EXCEPTION 'FALLA: TRUNCATE permitido sobre eventos_estado_ciclo';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'OK: eventos_estado_ciclo rechaza TRUNCATE (trigger de inmutabilidad).';
    END;
END
$$;
ROLLBACK;
'@

$SqlSondasApp = @'
BEGIN;
DO $$
DECLARE
    sondas text[] := ARRAY[
        'UPDATE public.movimientos_inventario SET motivo = motivo',
        'DELETE FROM public.movimientos_inventario',
        'DELETE FROM public.registros_auditoria',
        'UPDATE public.auditoria_membresias SET motivo = motivo',
        'INSERT INTO public.eventos_estado_ciclo (organizacion_id, ciclo_produccion_id, estado_destino, usuario_actor_id, version_fila_ciclo) VALUES (gen_random_uuid(), gen_random_uuid(), ''activo'', gen_random_uuid(), 99)',
        'TRUNCATE public.ventas',
        'UPDATE public.usuarios SET es_personal_plataforma = true',
        'UPDATE public.organizaciones SET ubicacion_datos = ''silo-intruso''',
        'DELETE FROM public.ventas',
        'CREATE TABLE public.sonda_intrusa (id integer)',
        'DROP VIEW public.v_posicion_inventario',
        'ALTER TABLE public.cosechas DISABLE TRIGGER ALL'
    ];
    sonda text;
BEGIN
    FOREACH sonda IN ARRAY sondas LOOP
        BEGIN
            EXECUTE sonda;
            RAISE EXCEPTION 'FALLA de seguridad: app_ejecucion pudo ejecutar: %', sonda
                USING ERRCODE = 'P0001';
        EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'OK (denegado): %', left(sonda, 70);
        END;
    END LOOP;
END
$$;
SELECT 'v_resumen_economico_ciclo' AS vista, count(*) AS filas FROM public.v_resumen_economico_ciclo
UNION ALL SELECT 'v_posicion_inventario', count(*) FROM public.v_posicion_inventario
UNION ALL SELECT 'v_huella_productiva_trazable', count(*) FROM public.v_huella_productiva_trazable
UNION ALL SELECT 'v_rendimiento_superficie_ciclo', count(*) FROM public.v_rendimiento_superficie_ciclo;
ROLLBACK;
'@

$SqlSondasSoporte = @'
BEGIN;
DO $$
DECLARE
    denegadas text[] := ARRAY[
        'SELECT 1 FROM public.sesiones_usuario LIMIT 1',
        'SELECT 1 FROM public.claves_idempotencia LIMIT 1',
        'SELECT hash_contrasena FROM public.usuarios LIMIT 1',
        'SELECT sello_seguridad FROM public.usuarios LIMIT 1',
        'SELECT * FROM public.usuarios LIMIT 1'];
    sonda text;
    n bigint;
BEGIN
    IF to_regclass('public."__EFMigrationsHistory"') IS NOT NULL THEN
        denegadas := denegadas || 'SELECT 1 FROM public."__EFMigrationsHistory" LIMIT 1'::text;
    END IF;
    FOREACH sonda IN ARRAY denegadas LOOP
        BEGIN
            EXECUTE sonda;
            RAISE EXCEPTION 'FALLA de seguridad: solo_lectura_soporte pudo ejecutar: %', sonda
                USING ERRCODE = 'P0001';
        EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'OK (denegado): %', sonda;
        END;
    END LOOP;

    BEGIN
        UPDATE public.fincas SET nombre = nombre;
        RAISE EXCEPTION 'FALLA de seguridad: solo_lectura_soporte pudo modificar fincas'
            USING ERRCODE = 'P0001';
    EXCEPTION WHEN insufficient_privilege OR read_only_sql_transaction THEN
        RAISE NOTICE 'OK (denegado): UPDATE public.fincas';
    END;

    SELECT count(*) INTO n FROM public.fincas;
    SELECT count(*) INTO n FROM (SELECT id, correo, estado FROM public.usuarios) u;
    SELECT count(*) INTO n FROM public.v_resumen_economico_ciclo;
    SELECT count(*) INTO n FROM public.v_posicion_inventario;
    SELECT count(*) INTO n FROM public.v_huella_productiva_trazable;
    SELECT count(*) INTO n FROM public.v_rendimiento_superficie_ciclo;
    RAISE NOTICE 'OK: lectura permitida de tablas operativas, columnas no sensibles de usuarios y 4 vistas.';
END
$$;
ROLLBACK;
'@

try {
    # -------------------------------------------------------------------------
    # 0. Prerrequisitos
    # -------------------------------------------------------------------------
    foreach ($nombre in @('PGHOST', 'PGHOSTADDR', 'PGSERVICE', 'PGSERVICEFILE', 'PGCONN')) {
        Remove-Item "Env:\$nombre" -ErrorAction SilentlyContinue
    }
    New-Item -ItemType Directory -Path $DirTemporal | Out-Null

    $modo = if ($Contenedor) {
        if ($Servidor) { "docker ($Contenedor -> $Servidor)" } else { "docker ($Contenedor)" }
    } else { "psql nativo ($Servidor)" }
    Write-Paso "Perfil: $Perfil | base: $Base | modo: $modo | QA: $([int][bool]$IncludeQaSeed)"

    if ($Contenedor) {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'docker no está disponible en PATH.' }
        $preferencia = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $estado = & docker inspect -f '{{.State.Running}}' $Contenedor 2>$null
        $codigoInspeccion = $LASTEXITCODE
        $ErrorActionPreference = $preferencia
        if ($codigoInspeccion -ne 0 -or $estado -ne 'true') {
            throw "El contenedor '$Contenedor' no existe o no está en ejecución."
        }
    } elseif (-not (Get-Command psql -ErrorAction SilentlyContinue)) {
        throw 'psql no está disponible en PATH (use -Contenedor).'
    }

    $requeridos = @('00_roles_azure_pg.sql', '01_dominio1_identidad_multitenant.sql',
        '02_dominio2_fincas_ciclos_operaciones.sql', '03_dominio3_cosecha_inventario_ventas.sql',
        '04_vistas_y_privilegios.sql', '05_catalogos_semilla.sql', '08_indices_optimizacion_kan24.sql')
    if ($IncludeQaSeed) { $requeridos += '06_datos_prueba_qa.sql' }
    foreach ($f in $requeridos) {
        if (-not (Test-Path (Join-Path $DirSql $f))) { throw "Falta $(Join-Path $DirSql $f)" }
    }

    # Directorio propio de la ejecución dentro del contenedor y, con -Servidor,
    # pgpass 0600 escrito por stdin (ninguna contraseña en argumentos).
    if ($Contenedor) {
        & docker exec $Contenedor sh -c 'umask 077 && mkdir $1' sh $DirRemoto | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "No se pudo crear $DirRemoto en el contenedor $Contenedor" }
        $DirRemotoCreado = $true
        if ($Servidor) {
            $lineas = foreach ($u in @($UsuarioAdmin, 'migrador_bd', 'app_ejecucion', 'solo_lectura_soporte')) {
                $usuarioEsc = $u.Replace('\', '\\').Replace(':', '\:')
                $claveEsc = (Get-Clave $u).Replace('\', '\\').Replace(':', '\:')
                '*:*:*:' + $usuarioEsc + ':' + $claveEsc
            }
            ($lineas -join "`n") | & docker exec -i $Contenedor sh -c 'umask 077 && tr -d ''\r'' > $1/pgpass' sh $DirRemoto
            if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el archivo pgpass en $DirRemoto" }
        }
    }

    # -------------------------------------------------------------------------
    # 1. Base de datos (solo perfil local)
    # -------------------------------------------------------------------------
    if ($Perfil -eq 'local') {
        Write-Paso 'Base de datos local'
        if ($Recrear) {
            Write-Info "Eliminando la base $Base (-Recrear)"
            Invoke-Psql -Usuario $UsuarioAdmin -BaseDatos 'postgres' `
                -Sql 'DROP DATABASE IF EXISTS :"base" WITH (FORCE);' -Variables @{ base = $Base }
        }
        $existe = Invoke-Psql -Usuario $UsuarioAdmin -BaseDatos 'postgres' -Capturar `
            -Sql "SELECT 1 FROM pg_database WHERE datname = :'base';" -Variables @{ base = $Base }
        if ($existe -ne '1') {
            Write-Info "Creando la base $Base"
            Invoke-Psql -Usuario $UsuarioAdmin -BaseDatos 'postgres' `
                -Sql "CREATE DATABASE :`"base`" ENCODING 'UTF8' TEMPLATE template0;" -Variables @{ base = $Base }
        } else {
            Write-Info "La base $Base ya existe"
        }
    }

    # -------------------------------------------------------------------------
    # 2. Roles (administrador)
    # -------------------------------------------------------------------------
    Write-Paso 'Roles de base de datos'
    Invoke-ArchivoSql -Usuario $UsuarioAdmin -Nombre '00_roles_azure_pg.sql' -Silencioso

    # LOGIN + contraseña por stdin: el valor no aparece en argumentos ni en -v.
    $sqlClaves = @('SET standard_conforming_strings = on;')
    foreach ($rol in @('migrador_bd', 'app_ejecucion', 'solo_lectura_soporte')) {
        $sqlClaves += "ALTER ROLE $rol LOGIN PASSWORD '" + (Get-Clave $rol).Replace("'", "''") + "';"
    }
    Invoke-Psql -Usuario $UsuarioAdmin -BaseDatos $Base -Entrada ($sqlClaves -join "`n")
    $sqlClaves = $null
    Write-Info 'LOGIN y contraseña fijados para migrador_bd, app_ejecucion y solo_lectura_soporte'

    $roles = Invoke-Psql -Usuario $UsuarioAdmin -BaseDatos $Base -Capturar -Sql $SqlRolesValidos
    if ($roles -ne 'app_ejecucion,migrador_bd,solo_lectura_soporte') {
        throw "FALLA: roles con LOGIN esperados: app_ejecucion,migrador_bd,solo_lectura_soporte; encontrados: $roles"
    }
    Write-Info 'OK: migrador_bd, app_ejecucion y solo_lectura_soporte existen con LOGIN'

    # -------------------------------------------------------------------------
    # 3. DDL (migrador_bd)
    # -------------------------------------------------------------------------
    Write-Paso 'Esquema (01..04)'
    $estadoEsquema = (Invoke-Psql -Usuario 'migrador_bd' -BaseDatos $Base -Capturar -Sql $SqlEstadoEsquema).Split('|')
    $tieneUsuarios = $estadoEsquema[0]
    $tablas = [int]$estadoEsquema[1]
    if ($tieneUsuarios -eq '0' -and $tablas -eq 0) {
        foreach ($f in @('01_dominio1_identidad_multitenant.sql', '02_dominio2_fincas_ciclos_operaciones.sql',
                         '03_dominio3_cosecha_inventario_ventas.sql', '04_vistas_y_privilegios.sql')) {
            Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre $f
        }
    } elseif ($tieneUsuarios -eq '1' -and $tablas -ge 39) {
        Write-Info "El esquema ya existe ($tablas tablas); se omite 01..04"
        Invoke-Psql -Usuario 'migrador_bd' -BaseDatos $Base -Sql $SqlRenombreEstadoPrevio
    } else {
        throw ("FALLA: esquema parcial en $Base ($tablas de 39 tablas; usuarios=$tieneUsuarios). " +
            'No se reanuda 01..04 sobre un despliegue incompleto. Restaure la base o use -Recrear en local.')
    }

    Write-Paso 'Privilegios de soporte (lista explícita)'
    Invoke-Psql -Usuario 'migrador_bd' -BaseDatos $Base -Sql $SqlPrivilegiosSoporte

    # -------------------------------------------------------------------------
    # 4. Catálogos semilla, índices de 08 y datos QA
    # -------------------------------------------------------------------------
    Write-Paso 'Catálogos semilla e índices de optimización'
    Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre '05_catalogos_semilla.sql' -Silencioso
    Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre '08_indices_optimizacion_kan24.sql'
    Write-Info 'Re-ejecución de 08 (idempotencia)'
    Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre '08_indices_optimizacion_kan24.sql'

    $OpcionesQa = "-c agrinexo.permitir_datos_qa=si -c agrinexo.entorno=$EntornoQa"
    if ($IncludeQaSeed) {
        Write-Paso "Datos QA (agrinexo.entorno=$EntornoQa)"
        Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre '06_datos_prueba_qa.sql' -Opciones $OpcionesQa -Silencioso
    }

    # -------------------------------------------------------------------------
    # 5. Prueba de idempotencia: segunda ejecución sin cambios en los conteos
    # -------------------------------------------------------------------------
    Write-Paso 'Prueba de idempotencia (segunda ejecución)'
    $antes = Invoke-Psql -Usuario 'migrador_bd' -BaseDatos $Base -Capturar -Sql $SqlConteos
    Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre '05_catalogos_semilla.sql' -Silencioso
    if ($IncludeQaSeed) {
        Invoke-ArchivoSql -Usuario 'migrador_bd' -Nombre '06_datos_prueba_qa.sql' -Opciones $OpcionesQa -Silencioso
    }
    $despues = Invoke-Psql -Usuario 'migrador_bd' -BaseDatos $Base -Capturar -Sql $SqlConteos
    if ($antes -ne $despues) {
        Compare-Object ($antes -split "`n") ($despues -split "`n") | Format-Table -AutoSize | Out-Host
        throw 'FALLA: los conteos cambiaron tras la segunda ejecución'
    }
    $sufijo = if ($IncludeQaSeed) { ' y 06' } else { '' }
    Write-Info "OK: conteos idénticos tras re-ejecutar 05$sufijo"

    # -------------------------------------------------------------------------
    # 6. Verificaciones de integridad y seguridad
    # -------------------------------------------------------------------------
    Write-Paso 'Verificaciones de integridad'
    Invoke-Psql -Usuario 'migrador_bd' -BaseDatos $Base -Sql $SqlVerificacion `
        -Variables @{ qa = [int][bool]$IncludeQaSeed }

    Write-Paso 'Filas por tabla'
    $total = 0
    foreach ($linea in ($despues -split "`n")) {
        if (-not $linea.Trim()) { continue }
        $partes = $linea.Trim().Split('|')
        Write-Host ('    {0,-28} {1,10}' -f $partes[0], $partes[1])
        $total += [long]$partes[1]
    }
    Write-Host ('    {0,-28} {1,10}' -f 'TOTAL', $total)

    Write-Paso 'Sondas negativas de seguridad como app_ejecucion'
    Invoke-Psql -Usuario 'app_ejecucion' -BaseDatos $Base -Sql $SqlSondasApp

    Write-Paso 'Sondas de seguridad como solo_lectura_soporte'
    Invoke-Psql -Usuario 'solo_lectura_soporte' -BaseDatos $Base -Sql $SqlSondasSoporte

    Write-Paso "Base de datos lista ($Perfil)"
}
finally {
    Remove-Item -Recurse -Force $DirTemporal -ErrorAction SilentlyContinue
    if ($Contenedor -and $DirRemotoCreado) {
        $ErrorActionPreference = 'Continue'
        & docker exec $Contenedor rm -rf $DirRemoto 2>$null | Out-Null
    }
    foreach ($nombre in $VariablesPg) {
        [Environment]::SetEnvironmentVariable($nombre, $EntornoOriginal[$nombre], 'Process')
    }
    [Console]::InputEncoding = $CodificacionEntradaOriginal
    [Console]::OutputEncoding = $CodificacionSalidaOriginal
}

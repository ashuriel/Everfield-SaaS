# AgriNexo / Everfield-SaaS · KAN-24 · Respaldo y simulacro de restauración
# Autor: Eduardo Antonio Alba Natera (Database Administrator / Business Analyst)
# Clientes PostgreSQL 17 locales o dentro de -DockerContainer.
# Configure PGHOST, PGPORT, PGUSER y PGDATABASE. Use PGPASSFILE o pgpass.conf.
# Para Neon use el endpoint directo. Para Azure Flexible Server use TLS
# (PGSSLMODE=require o verify-full). El simulacro requiere CREATEDB y acceso a
# la base de mantenimiento indicada en PGMAINTDB (postgres por defecto).
# Puede ejecutar el simulacro por separado en otro servidor.
# En Docker, configure los archivos de credenciales y TLS dentro del contenedor.
# Ejemplos:
#   .\backup_y_restore.ps1 full-drill -DirectorioSalida .\respaldos
#   .\backup_y_restore.ps1 restore-drill -Archivo .\ruta\respaldo.dump

[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('backup', 'restore-drill', 'full-drill')]
    [string]$Modo,
    [string]$DirectorioSalida = (Join-Path $HOME '.agrinexo/respaldos'),
    [string]$Archivo,
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')]
    [string]$DockerContainer
)

$ErrorActionPreference = 'Stop'
$utf8 = [System.Text.UTF8Encoding]::new($false)
$marca = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$sufijo = [Guid]::NewGuid().ToString('N').Substring(0, 16)
$entorno = @{ PGCLIENTENCODING = 'UTF8'; PGCONNECT_TIMEOUT = '10' }
if ($env:PGCONNECT_TIMEOUT) { $entorno.PGCONNECT_TIMEOUT = $env:PGCONNECT_TIMEOUT }
if ($env:PGHOST -and $env:PGHOST -notin @('localhost', '127.0.0.1', '::1') -and
        $env:PGHOST -notlike '/*' -and -not $env:PGSSLMODE) {
    $entorno.PGSSLMODE = 'require'
}

$baseMantenimiento = 'postgres'
if ($env:PGMAINTDB) { $baseMantenimiento = $env:PGMAINTDB }

$clientes = @{}
$opcionesDocker = @()
if ($DockerContainer) {
    $programas = @('docker')
    $variables = @('PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD',
        'PGSSLMODE', 'PGCONNECT_TIMEOUT', 'PGCLIENTENCODING')
    foreach ($variable in $variables) {
        if ($entorno.ContainsKey($variable) -or [Environment]::GetEnvironmentVariable($variable)) {
            $opcionesDocker += @('--env', $variable)
        }
    }
} else {
    $programas = @('psql', 'pg_dump', 'pg_restore')
}
foreach ($nombre in $programas) {
    $comando = Get-Command "$nombre.exe" -CommandType Application -TotalCount 1 -ErrorAction SilentlyContinue
    if (-not $comando) {
        $comando = Get-Command $nombre -CommandType Application -TotalCount 1
    }
    $clientes[$nombre] = $comando.Source
}

# Se compara el historial de EF si existe, aparte de las 39 tablas de dominio.
# El inventario de public excluye los objetos de extensiones y los triggers internos.
$inventarioSql = @'
WITH tablas AS MATERIALIZED (
    SELECT c.oid, c.relname, n.nspname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d
                      WHERE d.classid = 'pg_catalog.pg_class'::regclass
                        AND d.objid = c.oid AND d.deptype = 'e')
), vistas AS (
    SELECT count(*) AS cantidad
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'v'
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d
                      WHERE d.classid = 'pg_catalog.pg_class'::regclass
                        AND d.objid = c.oid AND d.deptype = 'e')
)
SELECT jsonb_build_object(
    'tablas', (SELECT count(*) FROM tablas WHERE relname <> '__EFMigrationsHistory'),
    'vistas', (SELECT cantidad FROM vistas),
    'triggers', (SELECT count(*) FROM pg_catalog.pg_trigger t
                 JOIN tablas b ON b.oid = t.tgrelid WHERE NOT t.tgisinternal),
    'filas_por_tabla', COALESCE((
        SELECT jsonb_object_agg(relname, (xpath('/table/row/filas/text()',
            query_to_xml(format('SELECT count(*) AS filas FROM %I.%I', nspname, relname),
                         false, false, '')))[1]::text::bigint)
        FROM tablas
    ), '{}'::jsonb)
) AS inventario
'@
$manifiestoSql = @"
SELECT jsonb_build_object(
    'fecha_utc', to_char(transaction_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'version_postgresql', current_setting('server_version'),
    'inventario', i.inventario
)
FROM ($inventarioSql) i;
"@
$paridadSql = @"
WITH manifiesto AS (
    SELECT convert_from(decode(:'manifiesto_hex', 'hex'), 'UTF8')::jsonb -> 'inventario' AS esperado
), comparacion AS (
    SELECT m.esperado, i.inventario AS obtenido
    FROM ($inventarioSql) i CROSS JOIN manifiesto m
)
SELECT CASE
    WHEN esperado -> 'tablas' IS DISTINCT FROM '39'::jsonb
      OR esperado -> 'vistas' IS DISTINCT FROM '4'::jsonb
        THEN 'El manifiesto debe registrar 39 tablas de dominio y 4 vistas.'
    WHEN esperado IS DISTINCT FROM obtenido
        THEN format(
            'Paridad fallida. Tablas %s/%s, vistas %s/%s, triggers %s/%s (obtenido/esperado). Tablas con diferencia de filas: %s.',
            obtenido ->> 'tablas', esperado ->> 'tablas',
            obtenido ->> 'vistas', esperado ->> 'vistas',
            obtenido ->> 'triggers', esperado ->> 'triggers',
            COALESCE((
                SELECT string_agg(COALESCE(e.key, o.key), ', ' ORDER BY COALESCE(e.key, o.key))
                FROM jsonb_each(esperado -> 'filas_por_tabla') e
                FULL JOIN jsonb_each(obtenido -> 'filas_por_tabla') o USING (key)
                WHERE e.value IS DISTINCT FROM o.value
            ), 'ninguna')
        )
    ELSE 'OK'
END
FROM comparacion;
"@
$vistasSql = @'
SELECT * FROM public.v_resumen_economico_ciclo LIMIT 1;
SELECT * FROM public.v_posicion_inventario LIMIT 1;
SELECT * FROM public.v_huella_productiva_trazable LIMIT 1;
SELECT * FROM public.v_rendimiento_superficie_ciclo LIMIT 1;
'@

function Iniciar-Cliente {
    param([string]$Programa, [string[]]$Argumentos)

    if ($DockerContainer) {
        $Argumentos = @('exec', '-i') + $opcionesDocker + @($DockerContainer, $Programa) + $Argumentos
        $Programa = 'docker'
    }
    $config = [System.Diagnostics.ProcessStartInfo]::new($clientes[$Programa])
    $config.UseShellExecute = $false
    $config.RedirectStandardInput = $true
    $config.RedirectStandardOutput = $true
    $config.StandardOutputEncoding = $utf8
    foreach ($variable in $entorno.Keys) {
        $config.EnvironmentVariables[$variable] = $entorno[$variable]
    }
    if ($config.PSObject.Properties['ArgumentList']) {
        foreach ($argumento in $Argumentos) { $config.ArgumentList.Add($argumento) }
    } else {
        # Windows PowerShell usa una línea de argumentos en lugar de ArgumentList.
        $config.Arguments = ($Argumentos | ForEach-Object {
            $reemplazado = [regex]::Replace($_, '(\\*)"', {
                param($coincidencia)
                $barras = $coincidencia.Groups[1].Value
                $barras + $barras + '\"'
            })
            '"' + ([regex]::Replace($reemplazado, '(\\+)$', '$1$1')) + '"'
        }) -join ' '
    }
    [System.Diagnostics.Process]::Start($config)
}

function Invocar-Cliente {
    param(
        [string]$Programa,
        [string[]]$Argumentos,
        [string]$SqlEntrada,
        [string]$ArchivoEntrada,
        [string]$ArchivoSalida
    )

    $proceso = Iniciar-Cliente $Programa $Argumentos
    $flujo = $null
    try {
        if ($ArchivoEntrada) {
            $flujo = [IO.File]::OpenRead($ArchivoEntrada)
            $flujo.CopyTo($proceso.StandardInput.BaseStream)
        } elseif ($SqlEntrada) {
            $proceso.StandardInput.WriteLine($SqlEntrada)
        }
        $proceso.StandardInput.Close()

        $salida = $null
        if ($ArchivoSalida) {
            # BaseStream conserva el dump binario en Windows PowerShell y Docker.
            $flujo = [IO.File]::Open($ArchivoSalida, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
            $proceso.StandardOutput.BaseStream.CopyTo($flujo)
        } else {
            $salida = $proceso.StandardOutput.ReadToEnd().Trim()
        }
        $proceso.WaitForExit()
        if ($proceso.ExitCode -ne 0) {
            throw "$Programa devolvió el código $($proceso.ExitCode)."
        }
        return $salida
    } finally {
        if ($flujo) { $flujo.Dispose() }
        if (-not $proceso.HasExited) { $proceso.Kill() }
        $proceso.Dispose()
    }
}

$opcionesSql = @('-X', '-qAt', '-w', '-v', 'ON_ERROR_STOP=1')

function Nuevo-Respaldo {
    [void][IO.Directory]::CreateDirectory($DirectorioSalida)
    $destino = Join-Path $DirectorioSalida "agrinexo_$($marca)_$sufijo"
    $temporal = Join-Path $DirectorioSalida ".kan24_$sufijo"
    $copia = Join-Path $temporal 'respaldo.dump'
    $sesion = $null
    [void][IO.Directory]::CreateDirectory($temporal)
    try {
        # La sesión exporta un snapshot y sigue abierta hasta que termina pg_dump.
        $sesion = Iniciar-Cliente 'psql' $opcionesSql
        $sesion.StandardInput.WriteLine('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;')
        $sesion.StandardInput.WriteLine('SET LOCAL row_security = off;')
        $sesion.StandardInput.WriteLine('SELECT pg_export_snapshot();')
        $sesion.StandardInput.WriteLine($manifiestoSql)
        $sesion.StandardInput.Flush()
        $snapshot = $sesion.StandardOutput.ReadLine()
        $manifiesto = $sesion.StandardOutput.ReadLine()
        if ($snapshot -notmatch '^[0-9A-Fa-f-]+$' -or $manifiesto -notmatch '^\{.+\}$') {
            throw 'Snapshot o manifiesto inválido.'
        }

        [void](Invocar-Cliente 'pg_dump' @('-w', '--format=custom', '--compress=9', '--verbose',
            "--snapshot=$snapshot") -ArchivoSalida $copia)
        $sesion.StandardInput.WriteLine('ROLLBACK;')
        $sesion.StandardInput.Close()
        $sesion.WaitForExit()
        if ($sesion.ExitCode -ne 0) { throw 'Falló el cierre de la sesión del snapshot.' }

        $hash = (Get-FileHash -LiteralPath $copia -Algorithm SHA256).Hash.ToLowerInvariant()
        [IO.File]::WriteAllText("$copia.sha256", "$hash`n", $utf8)
        [IO.File]::WriteAllText("$copia.manifiesto.json", "$manifiesto`n", $utf8)
        [IO.Directory]::Move($temporal, $destino)
        return (Join-Path $destino 'respaldo.dump')
    } finally {
        if ($sesion) {
            try {
                if (-not $sesion.HasExited) {
                    $sesion.StandardInput.Close()
                    $sesion.WaitForExit()
                }
            } finally {
                $sesion.Dispose()
            }
        }
        if ([IO.Directory]::Exists($temporal)) {
            foreach ($ruta in $copia, "$copia.sha256", "$copia.manifiesto.json") {
                [IO.File]::Delete($ruta)
            }
            [IO.Directory]::Delete($temporal)
        }
    }
}

function Probar-Restauracion {
    param([string]$Copia)

    if (-not ([IO.File]::Exists($Copia) -and [IO.File]::Exists("$Copia.sha256") -and
            [IO.File]::Exists("$Copia.manifiesto.json"))) {
        throw 'Se requieren el dump, su SHA-256 y su manifiesto.'
    }
    $esperado = [IO.File]::ReadAllText("$Copia.sha256").Trim()
    $obtenido = (Get-FileHash -LiteralPath $Copia -Algorithm SHA256).Hash
    if ($esperado -notmatch '^[a-fA-F0-9]{64}$' -or $esperado -ne $obtenido) {
        throw 'El SHA-256 del dump no coincide.'
    }
    $manifiestoHex = [BitConverter]::ToString([IO.File]::ReadAllBytes("$Copia.manifiesto.json")).Replace('-', '')

    $scratch = "agrinexo_restore_drill_$($marca.ToLowerInvariant())_$sufijo"
    $mantenimiento = $opcionesSql + @("--dbname=$baseMantenimiento")
    $verificacion = $opcionesSql + @("--dbname=$scratch")
    $creada = $false
    try {
        [void](Invocar-Cliente 'psql' ($mantenimiento + @('-c', "CREATE DATABASE $scratch WITH TEMPLATE template0")))
        $creada = $true
        [void](Invocar-Cliente 'psql' ($mantenimiento + @('-c', "REVOKE CONNECT ON DATABASE $scratch FROM PUBLIC")))
        [void](Invocar-Cliente 'pg_restore' @('-w', "--dbname=$scratch", '--exit-on-error',
            '--no-owner', '--no-privileges', '--single-transaction') -ArchivoEntrada $Copia)

        $resultado = Invocar-Cliente 'psql' ($verificacion + @('-v', "manifiesto_hex=$manifiestoHex")) -SqlEntrada $paridadSql
        if ($resultado -ne 'OK') { throw $resultado }
        [void](Invocar-Cliente 'psql' ($verificacion + @('-c', $vistasSql)))
    } finally {
        if ($creada) {
            try {
                [void](Invocar-Cliente 'psql' ($mantenimiento + @('-c', "DROP DATABASE $scratch WITH (FORCE)")))
            } catch {
                throw "No se pudo eliminar la base temporal $scratch. $_"
            }
        }
    }
    Write-Host 'PASS · SHA-256, 39 tablas, 4 vistas, triggers, filas por tabla y lectura de vistas.'
}

$codificacionEntradaAnterior = [Console]::InputEncoding
try {
    # Windows PowerShell usa esta codificación para la entrada redirigida de los procesos.
    [Console]::InputEncoding = $utf8
    if ($Modo -eq 'restore-drill') {
        if (-not $Archivo) { throw 'Indique -Archivo para el simulacro.' }
    } else {
        if ($Archivo) { throw 'Use -Archivo únicamente con restore-drill.' }
        if (-not $env:PGDATABASE) { throw 'Configure PGDATABASE con la base de origen.' }
        $DirectorioSalida = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($DirectorioSalida)
        $Archivo = Nuevo-Respaldo
        Write-Host "PASS · Respaldo $Archivo"
    }
    if ($Modo -ne 'backup') {
        $Archivo = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Archivo)
        Probar-Restauracion $Archivo
    }
} catch {
    [Console]::Error.WriteLine("FAIL · $_")
    exit 1
} finally {
    [Console]::InputEncoding = $codificacionEntradaAnterior
}

<#
.SYNOPSIS
Reúne del servidor anterior lo que hace falta para levantar DataMET+ y ServiceMET en otro
equipo: los .env, el certificado HTTPS, el código en uso y un informe de todo lo demás que
corre ahí. Solo lee: no detiene, cambia ni borra nada del servidor.

.PARAMETER RutaDataMET
Carpeta backend de DataMET+. Solo si no la encuentra sola.

.PARAMETER RutaServiceMET
Carpeta backend de ServiceMET. Solo si no la encuentra sola.

.PARAMETER Salida
Carpeta que se crea con todo. Por omisión, respaldo-servidor, junto a este script.
#>
[CmdletBinding()]
param(
    [string]$RutaDataMET,
    [string]$RutaServiceMET,
    [string]$Salida = (Join-Path $PSScriptRoot 'respaldo-servidor')
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { Write-Verbose 'Sin consola.' }

$informe = New-Object System.Collections.Generic.List[string]
$faltantes = New-Object System.Collections.Generic.List[string]

function Write-Paso([string]$Texto) { Write-Host "`n== $Texto" -ForegroundColor Cyan }
function Add-Seccion([string]$Titulo, [scriptblock]$Contenido) {
    $informe.Add("`r`n### $Titulo")
    try {
        $texto = (& $Contenido | Out-String -Width 220).Trim()
        $informe.Add($(if ($texto) { $texto } else { '(nada)' }))
    } catch { $informe.Add("No se pudo consultar: $($_.Exception.Message)") }
}

function Get-ValorEnv([string]$Archivo, [string]$Nombre) {
    $linea = Get-Content -LiteralPath $Archivo -Encoding UTF8 | Where-Object { $_ -match "^\s*$Nombre\s*=" } | Select-Object -Last 1
    if (-not $linea) { return '' }
    ($linea -replace "^\s*$Nombre\s*=", '').Trim().Trim('"', "'")
}

# Sube desde una carpeta hasta la que tiene el package.json de un backend.
function Find-Backend([string]$Desde) {
    $carpeta = $Desde
    while ($carpeta) {
        $archivo = Join-Path $carpeta 'package.json'
        if (Test-Path -LiteralPath $archivo) {
            $nombre = (Get-Content -Raw -LiteralPath $archivo -Encoding UTF8 | ConvertFrom-Json).name
            return [pscustomobject]@{ Carpeta = $carpeta; Paquete = "$nombre" }
        }
        $carpeta = Split-Path $carpeta
    }
}

Write-Paso 'Buscando las aplicaciones'
$procesos = @()
if ((Get-Command node -ErrorAction SilentlyContinue) -and (Get-Command pm2 -ErrorAction SilentlyContinue)) {
    $ErrorActionPreference = 'Continue'
    $lineas = & node "$PSScriptRoot\leer-pm2.cjs" 2>$null
    $ErrorActionPreference = 'Stop'
    $procesos = @($lineas | Where-Object { $_ } | ForEach-Object {
        $campos = $_ -split "`t"
        [pscustomobject]@{ Nombre = $campos[0]; Carpeta = $campos[1]; Script = $campos[2]; Estado = $campos[3] }
    })
}
if ($procesos.Count -gt 0) { $procesos | ForEach-Object { Write-Host "   PM2: $($_.Nombre) ($($_.Estado)) en $($_.Carpeta)" } }
else { Write-Warning 'PM2 no mostró procesos con esta cuenta. Si corre con otro usuario, ejecute RECOLECTAR.cmd con ese usuario.' }

$candidatos = @($procesos | ForEach-Object { Find-Backend (Split-Path $_.Script) })
if (Test-Path 'C:\Proyectos') {
    $candidatos += @(Get-ChildItem 'C:\Proyectos' -Recurse -Depth 4 -Filter package.json -File -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '\\node_modules\\' } | ForEach-Object { Find-Backend $_.DirectoryName })
}
$candidatos = @($candidatos | Where-Object { $_ -and (Test-Path -LiteralPath "$($_.Carpeta)\.env") })
if (-not $RutaServiceMET) { $RutaServiceMET = ($candidatos | Where-Object { $_.Paquete -eq 'servicemet-backend' } | Select-Object -First 1).Carpeta }
if (-not $RutaDataMET) { $RutaDataMET = ($candidatos | Where-Object { $_.Paquete -match 'datamet|cronomet' } | Select-Object -First 1).Carpeta }

if (Test-Path -LiteralPath $Salida) { throw "$Salida ya existe. Muévala o bórrela antes de volver a recolectar." }
New-Item -ItemType Directory -Force "$Salida\configuracion\tls", "$Salida\codigo" | Out-Null
# Contiene contraseñas y la clave del certificado.
& icacls.exe $Salida /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' "$([Security.Principal.WindowsIdentity]::GetCurrent().Name):(OI)(CI)F" /Q | Out-Null

$carpetasDocumentos = @()
foreach ($app in @(
    [pscustomobject]@{ Nombre = 'DataMET+'; Ruta = $RutaDataMET; Env = 'datamet.env'; Codigo = 'DataMET_plus'; Parametro = '-RutaDataMET' }
    [pscustomobject]@{ Nombre = 'ServiceMET'; Ruta = $RutaServiceMET; Env = 'servicemet.env'; Codigo = 'ServiceMET'; Parametro = '-RutaServiceMET' }
)) {
    if (-not $app.Ruta) { $faltantes.Add("No se encontró $($app.Nombre): ejecute Recolectar-Servidor.ps1 con $($app.Parametro) <carpeta backend>"); continue }
    Write-Host "   $($app.Nombre): $($app.Ruta)"
    $archivoEnv = Join-Path $app.Ruta '.env'
    if (Test-Path -LiteralPath $archivoEnv) { Copy-Item -LiteralPath $archivoEnv -Destination "$Salida\configuracion\$($app.Env)" }
    else { $faltantes.Add("$($app.Nombre) no tiene .env en $($app.Ruta): su configuración puede estar en las variables de PM2 o de Windows") }
    # Código en producción, sin dependencias: se reinstalan al armar el paquete.
    & robocopy.exe $app.Ruta "$Salida\codigo\$($app.Codigo)" /E /XD node_modules .git logs /XF .env* *.log /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
    if ($LASTEXITCODE -ge 8) { $faltantes.Add("No se pudo copiar todo el código de $($app.Nombre)") }
}

$envServicemet = "$Salida\configuracion\servicemet.env"
if (Test-Path -LiteralPath $envServicemet) {
    $pfx = Get-ValorEnv $envServicemet 'TLS_PFX_PATH'
    if ($pfx -and (Test-Path -LiteralPath $pfx)) { Copy-Item -LiteralPath $pfx -Destination "$Salida\configuracion\tls\servicemet-api.pfx"; Write-Host "   Certificado: $pfx" }
    else { $faltantes.Add("No se encontró el certificado HTTPS de ServiceMET (TLS_PFX_PATH=$pfx)") }
}
$envDatamet = "$Salida\configuracion\datamet.env"
if (Test-Path -LiteralPath $envDatamet) {
    $carpetasDocumentos = @('ST_DOCUMENTOS_DIR', 'CAL_DOCUMENTOS_DIR' | ForEach-Object {
        $ruta = Get-ValorEnv $envDatamet $_
        if ($ruta) { [pscustomobject]@{ Variable = $_; Ruta = $ruta; Existe = Test-Path -LiteralPath $ruta } }
    })
}
foreach ($caddy in 'C:\ProgramData\DataMET-Caddy', 'C:\Program Files\DataMET-Caddy') {
    if (Test-Path -LiteralPath $caddy) {
        $destino = "$Salida\caddy\$(Split-Path (Split-Path $caddy) -Leaf)"
        & robocopy.exe $caddy $destino /E /XD logs /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
        Write-Host "   Caddy: $caddy"
    }
}

Write-Paso 'Anotando qué más corre en el servidor'
$informe.Add("Informe del servidor $env:COMPUTERNAME, $(Get-Date -Format 'yyyy-MM-dd HH:mm')")
$informe.Add('Uso interno. Al instalar Windows de nuevo se pierde todo lo que figura aquí: revise cada punto.')
Add-Seccion 'Windows' { Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, OSArchitecture | Format-List }
Add-Seccion 'Node.js' { if (Get-Command node -ErrorAction SilentlyContinue) { & node -v } }
Add-Seccion 'Procesos de PM2 (cuenta actual)' { $procesos | Format-Table -AutoSize }
Add-Seccion 'Carpetas de documentos de DataMET+ (deben tener la misma ruta en el equipo nuevo)' { $carpetasDocumentos | Format-Table -AutoSize }
Add-Seccion 'Puertos TCP abiertos' {
    $servicios = Get-CimInstance Win32_Service | Where-Object ProcessId -gt 0 | Group-Object ProcessId -AsHashTable -AsString
    Get-NetTCPConnection -State Listen | Where-Object { $_.LocalAddress -notin '127.0.0.1', '::1' -and $_.LocalPort -lt 49152 } |
        Sort-Object LocalPort -Unique | ForEach-Object {
            $proceso = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
            $propios = if ($servicios) { $servicios["$($_.OwningProcess)"] }
            [pscustomobject]@{ Puerto = $_.LocalPort; Proceso = $proceso.ProcessName; Servicio = ($propios.DisplayName -join ', ') }
        } | Format-Table -AutoSize
}
Add-Seccion 'Servicios que no vienen con Windows' {
    Get-CimInstance Win32_Service | Where-Object { $_.PathName -and $_.PathName -notmatch '(?i)\\windows\\|\\Windows Defender|\\Microsoft\\Edge' } |
        Select-Object Name, DisplayName, State, StartMode, StartName, PathName | Format-List
}
Add-Seccion 'Tareas programadas propias' {
    Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } |
        Select-Object TaskName, State, @{ n = 'Ejecuta'; e = { ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join '; ' } } | Format-List
}
Add-Seccion 'Carpetas compartidas' { Get-SmbShare | Where-Object { -not $_.Special } | Select-Object Name, Path, Description | Format-Table -AutoSize }
Add-Seccion 'Sitios de IIS' {
    if (Test-Path "$env:windir\System32\inetsrv\appcmd.exe") { & "$env:windir\System32\inetsrv\appcmd.exe" list site; & "$env:windir\System32\inetsrv\appcmd.exe" list vdir }
}
Add-Seccion 'Red' { Get-NetIPConfiguration | Select-Object InterfaceAlias, @{ n = 'IP'; e = { $_.IPv4Address.IPAddress -join ', ' } }, @{ n = 'Puerta'; e = { $_.IPv4DefaultGateway.NextHop } }, @{ n = 'DNS'; e = { $_.DNSServer.ServerAddresses -join ', ' } } | Format-Table -AutoSize }
Add-Seccion 'Reglas de firewall de entrada propias' {
    Get-NetFirewallRule -Direction Inbound -Enabled True -Action Allow | Where-Object { -not $_.Group } |
        Select-Object DisplayName, @{ n = 'Puerto'; e = { ($_ | Get-NetFirewallPortFilter).LocalPort -join ',' } } | Sort-Object DisplayName -Unique | Format-Table -AutoSize
}
$informe | Set-Content -LiteralPath "$Salida\informe.txt" -Encoding UTF8

Write-Host "`nListo: $Salida" -ForegroundColor Green
Write-Host 'Contiene contraseñas y el certificado: cópiela por USB o por la red interna, nunca por correo.'
if ($faltantes.Count -gt 0) { Write-Host "`nFalta resolver:" -ForegroundColor Yellow; $faltantes | ForEach-Object { Write-Host "   - $_" -ForegroundColor Yellow } }
Write-Host 'Las bases de datos no se copian aquí: respáldelas desde SQL Server.'

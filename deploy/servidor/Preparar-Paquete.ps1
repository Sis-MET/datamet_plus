<#
.SYNOPSIS
Arma en esta PC la carpeta que se copia al servidor: Node.js, DataMET+, ServiceMET y PM2,
con las dependencias ya instaladas. El servidor no necesita Internet, Git, pnpm ni npm.

.PARAMETER Recolectado
Carpeta que dejó RECOLECTAR.cmd en el servidor anterior. Con ella se empaqueta el código que
corre hoy en producción, con su configuración y su certificado. Sin ella se empaqueta el
código de esta PC tal como está, incluidos los cambios sin confirmar en Git.

.PARAMETER ServidorSql
Con -Recolectado, dirección que reemplaza a «localhost» en los .env, si SQL Server ya no
estará en el mismo equipo que las aplicaciones.

.EXAMPLE
.\Preparar-Paquete.ps1 -Recolectado D:\respaldo-servidor

.EXAMPLE
.\Preparar-Paquete.ps1
#>
[CmdletBinding()]
param(
    [string]$Recolectado,
    [string]$ServiceMET,
    [string]$Salida,
    [string]$ServidorSql,
    [int]$NodeMayor = 26,
    [switch]$SinPruebas
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { Write-Verbose 'Sin consola.' }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $ServiceMET) { $ServiceMET = Join-Path (Split-Path $repo) 'ServiceMET' }
if (-not $Salida) { $Salida = Join-Path $repo 'paquete-servidor.local' }
$Salida = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Salida)

function Write-Paso([string]$Texto) { Write-Host "`n== $Texto" -ForegroundColor Cyan }

# Los programas externos avisan por su código de salida, no con excepciones.
function Invoke-Programa([string]$Descripcion, [scriptblock]$Orden) {
    $anterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $Orden 2>&1 | ForEach-Object { "$_" } | Where-Object { $_.Trim() -and $_ -notmatch 'Progress:|^\s*\++$|RemoteException' } | ForEach-Object { Write-Host "   $_" } } finally { $ErrorActionPreference = $anterior }
    if ($LASTEXITCODE -ne 0) { throw "$Descripcion terminó con error ($LASTEXITCODE)." }
}

function Copy-Carpeta([string]$Origen, [string]$Destino, [string[]]$Excluir = @()) {
    $argumentos = @($Origen, $Destino, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:2')
    if ($Excluir.Count -gt 0) { $argumentos += '/XD'; $argumentos += $Excluir }
    & robocopy.exe @argumentos | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "No se pudo copiar $Origen (robocopy $LASTEXITCODE)." }
    $global:LASTEXITCODE = 0
}

# Copia un backend sin dependencias, pruebas ni secretos.
function Copy-Backend([string]$Origen, [string]$Destino, [string[]]$Elementos, [string]$Local) {
    New-Item -ItemType Directory -Force $Destino | Out-Null
    foreach ($elemento in $Elementos) {
        $ruta = Join-Path $Origen $elemento
        if (-not (Test-Path -LiteralPath $ruta)) { continue }
        if (Test-Path -LiteralPath $ruta -PathType Container) { Copy-Carpeta $ruta (Join-Path $Destino $elemento) }
        else { Copy-Item -LiteralPath $ruta -Destination $Destino }
    }
    # Al servidor pudieron no copiarse los archivos de pnpm. Los de esta PC sirven: si no
    # corresponden al package.json, la instalación con --frozen-lockfile se detiene.
    foreach ($archivo in 'pnpm-lock.yaml', 'pnpm-workspace.yaml') {
        if (-not (Test-Path -LiteralPath (Join-Path $Destino $archivo)) -and (Test-Path -LiteralPath (Join-Path $Local $archivo))) {
            Copy-Item -LiteralPath (Join-Path $Local $archivo) -Destination $Destino
            Write-Warning "$Origen no tiene ${archivo}: se usa el de esta PC."
        }
    }
    foreach ($necesario in 'package.json', 'pnpm-lock.yaml', 'src\server.js') {
        if (-not (Test-Path -LiteralPath (Join-Path $Destino $necesario))) { throw "Falta $necesario en $Origen." }
    }
}

# pnpm enlaza node_modules con accesos directos a rutas de esta PC: copiados a otra
# dejan de funcionar. Con «hoisted» quedan archivos reales, que sí se pueden copiar.
function Install-Dependencias([string]$Carpeta) {
    $ajustes = Join-Path $Carpeta 'pnpm-workspace.yaml'
    $texto = if (Test-Path -LiteralPath $ajustes) { [IO.File]::ReadAllText($ajustes).TrimEnd() + "`n" } else { '' }
    if ($texto -notmatch '(?m)^nodeLinker:') { [IO.File]::WriteAllText($ajustes, "${texto}nodeLinker: hoisted`n") }
    Push-Location $Carpeta
    try {
        Invoke-Programa "La instalación de dependencias de $Carpeta" {
            & corepack pnpm install --prod --frozen-lockfile
        }
    } finally { Pop-Location }
}

function Set-ServidorSql([string]$Archivo, [string]$Variable) {
    if (-not $ServidorSql -or -not (Test-Path -LiteralPath $Archivo)) { return }
    $patron = "(?im)^([ \t]*$Variable[ \t]*=[ \t]*)[`"']?(?:localhost|127\.0\.0\.1|::1|\.|\(local\))(?:\\\w+)?[`"']?[ \t]*(?=\r?$)"
    $texto = [IO.File]::ReadAllText($Archivo)
    $nuevo = [regex]::Replace($texto, $patron, { param($m) $m.Groups[1].Value + $ServidorSql })
    if ($nuevo -eq $texto) { return }
    [IO.File]::WriteAllText($Archivo, $nuevo)
    Write-Host "   $(Split-Path $Archivo -Leaf): $Variable apuntaba a su propio equipo; ahora es $ServidorSql."
}

# ServiceMET contaba hasta los ingresos correctos por IP: ocho técnicos conectados por la
# misma red bloqueaban al resto. Si lo recolectado trae una versión anterior conocida de ese
# archivo, va la corregida.
function Update-FrenoIngresos([string]$Backend) {
    $relativo = 'backend/src/security.js'
    $actual = Join-Path $ServiceMET $relativo
    $empaquetado = Join-Path $Backend 'src\security.js'
    $version = & git -C $ServiceMET hash-object "--path=$relativo" $empaquetado
    if ($version -eq (& git -C $ServiceMET hash-object "--path=$relativo" $actual)) { return }
    $conocidas = @(& git -C $ServiceMET log --all --format=%H -- $relativo | ForEach-Object { & git -C $ServiceMET rev-parse "${_}:$relativo" })
    if ($conocidas -notcontains $version) { throw "src\security.js de ServiceMET en el servidor no coincide con ninguna versión de Git. Revíselo antes de empaquetar." }
    Copy-Item -LiteralPath $actual -Destination $empaquetado
    Write-Host '   Se incluye la corrección del límite de inicios de sesión (src\security.js).'
}

function Get-EstadoGit([string]$Carpeta) {
    $commit = (& git -C $Carpeta rev-parse --short HEAD)
    $cambios = @(& git -C $Carpeta status --porcelain).Count
    [ordered]@{ commit = "$commit"; archivosSinConfirmar = $cambios }
}

$temporal = Join-Path $env:TEMP ("paquete-servidor-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$paquete = Join-Path $temporal 'paquete'
$rutaAnterior = $env:Path

try {
    Write-Paso 'Revisando las carpetas'
    foreach ($carpeta in "$repo\backend\src", "$ServiceMET\backend\src") {
        if (-not (Test-Path -LiteralPath $carpeta)) { throw "No existe $carpeta." }
    }
    $origenDatamet = "$repo\backend"
    $origenServicemet = "$ServiceMET\backend"
    if ($Recolectado) {
        $Recolectado = (Resolve-Path -LiteralPath $Recolectado).Path
        $origenDatamet = Join-Path $Recolectado 'codigo\DataMET_plus'
        $origenServicemet = Join-Path $Recolectado 'codigo\ServiceMET'
        foreach ($carpeta in $origenDatamet, $origenServicemet) {
            if (-not (Test-Path -LiteralPath $carpeta)) { throw "No existe $carpeta. Ejecute antes RECOLECTAR.cmd en el servidor anterior." }
        }
        Write-Host '   Se empaqueta el código recolectado del servidor anterior.'
    } else {
        Write-Host '   Se empaqueta el código de esta PC.'
        foreach ($proyecto in $repo, $ServiceMET) {
            $estado = Get-EstadoGit $proyecto
            if ($estado.archivosSinConfirmar -gt 0) {
                Write-Warning "$(Split-Path $proyecto -Leaf): $($estado.archivosSinConfirmar) archivos sin confirmar en Git también van en el paquete."
            }
        }
    }
    New-Item -ItemType Directory -Force $paquete, "$paquete\instaladores", "$paquete\apps", "$paquete\herramientas" | Out-Null

    Write-Paso "Node.js $NodeMayor (versión LTS más reciente)"
    $versiones = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
    $version = ($versiones | Where-Object { $_.version -like "v$NodeMayor.*" -and $_.lts } | Select-Object -First 1).version
    if (-not $version) { throw "Node.js $NodeMayor no tiene una versión LTS publicada." }
    $archivoNode = "node-$version-x64.msi"
    $rutaMsi = "$paquete\instaladores\$archivoNode"
    $sumas = (Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/SHASUMS256.txt").Content
    $linea = ($sumas -split "`n" | Where-Object { $_ -match "\s$([regex]::Escape($archivoNode))\s*$" })
    if (-not $linea) { throw "No se encontró la suma SHA-256 de $archivoNode." }
    $sumaEsperada = ($linea.Trim() -split '\s+')[0]
    $msiPrevio = "$Salida\instaladores\$archivoNode"
    if ((Test-Path -LiteralPath $msiPrevio) -and (Get-FileHash -LiteralPath $msiPrevio -Algorithm SHA256).Hash -eq $sumaEsperada) {
        Copy-Item -LiteralPath $msiPrevio -Destination $rutaMsi
        Write-Host "   $archivoNode ya estaba descargado."
    } else {
        Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/$archivoNode" -OutFile $rutaMsi
        Write-Host "   Descargado $archivoNode desde nodejs.org."
    }
    if ((Get-FileHash -LiteralPath $rutaMsi -Algorithm SHA256).Hash -ne $sumaEsperada) { throw "$archivoNode no coincide con la suma publicada." }
    $firma = Get-AuthenticodeSignature -LiteralPath $rutaMsi
    if ($firma.Status -ne 'Valid' -or $firma.SignerCertificate.Subject -notmatch 'OpenJS Foundation') { throw "$archivoNode no tiene una firma válida de OpenJS Foundation." }
    Write-Host '   Suma SHA-256 y firma digital correctas.'

    # Se extrae (sin instalar) para preparar y probar con la misma versión que tendrá el servidor.
    $extraido = "$temporal\node"
    $msi = Start-Process msiexec.exe -ArgumentList "/a `"$rutaMsi`" /qn TARGETDIR=`"$extraido`"" -Wait -PassThru
    if ($msi.ExitCode -ne 0) { throw "No se pudo extraer $archivoNode ($($msi.ExitCode))." }
    $node = (Get-ChildItem $extraido -Recurse -Filter node.exe | Select-Object -First 1).FullName
    if (-not $node) { throw 'No se encontró node.exe dentro del instalador.' }
    $env:Path = "$(Split-Path $node);$env:Path"
    Write-Host "   Se usará $(& $node -v) para preparar y probar el paquete."

    Write-Paso 'DataMET+: servidor'
    $destinoDatamet = "$paquete\apps\DataMET_plus\backend"
    Copy-Backend $origenDatamet $destinoDatamet @('src', 'scripts', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.env.example') "$repo\backend"
    Install-Dependencias $destinoDatamet

    Write-Paso 'DataMET+: aplicación web'
    if ($Recolectado) {
        Copy-Carpeta (Join-Path $origenDatamet 'dist') "$destinoDatamet\dist"
        Write-Host '   Se usa la web que sirve hoy el servidor.'
    } else {
        # Una dirección fija en la compilación haría que el navegador llame a otro equipo.
        foreach ($archivo in '.env', '.env.local', '.env.production', '.env.production.local') {
            $ruta = Join-Path $repo $archivo
            if ((Test-Path -LiteralPath $ruta) -and (Select-String -LiteralPath $ruta -Pattern '^\s*VITE_API_(URL|PORT)\s*=\s*\S' -Quiet)) {
                throw "$archivo fija VITE_API_URL o VITE_API_PORT. Deje ambas vacías antes de empaquetar."
            }
        }
        $env:VITE_API_URL = $null
        $env:VITE_API_PORT = $null
        Push-Location $repo
        try { Invoke-Programa 'La compilación de la web' { & corepack pnpm exec vite build --outDir "$destinoDatamet\dist" --emptyOutDir --logLevel warn } }
        finally { Pop-Location }
    }
    if (-not (Test-Path -LiteralPath "$destinoDatamet\dist\index.html")) { throw 'La aplicación web no quedó compilada.' }

    Write-Paso 'ServiceMET: servidor'
    $destinoServicemet = "$paquete\apps\ServiceMET\backend"
    # El esquema en Markdown no es documentación: la API lo lee al arrancar.
    Copy-Backend $origenServicemet $destinoServicemet @('src', 'scripts', 'sql', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.env.example', 'DataMET_prueba_esquema.md') "$ServiceMET\backend"
    if (-not (Test-Path -LiteralPath "$destinoServicemet\DataMET_prueba_esquema.md")) { throw 'Falta DataMET_prueba_esquema.md: ServiceMET no arranca sin él.' }
    if ($Recolectado) { Update-FrenoIngresos $destinoServicemet }
    Install-Dependencias $destinoServicemet

    Write-Paso 'PM2'
    Copy-Item "$PSScriptRoot\pm2" "$paquete\herramientas\pm2" -Recurse
    Push-Location "$paquete\herramientas\pm2"
    try { Invoke-Programa 'La instalación de PM2' { & npm.cmd ci --omit=dev --no-audit --no-fund } }
    finally { Pop-Location }

    Write-Paso 'Instalador y configuración'
    Copy-Carpeta "$PSScriptRoot\paquete" $paquete
    Copy-Item "$PSScriptRoot\README.md" "$paquete\LEEME.md"
    if ($Recolectado) {
        Copy-Carpeta (Join-Path $Recolectado 'configuracion') "$paquete\configuracion"
        Set-ServidorSql "$paquete\configuracion\datamet.env" 'DB_SERVER'
        Set-ServidorSql "$paquete\configuracion\servicemet.env" 'DB_HOST'
    }

    # Huella del certificado que la app de los teléfonos trae fija en su código.
    $cliente = Get-Content -Raw -Encoding UTF8 "$ServiceMET\lib\core\network\service_met_http_client.dart"
    if ($cliente -notmatch "certificateSha256\s*=\s*'([0-9A-Fa-f]{64})'") { throw 'No se encontró la huella del certificado en la app ServiceMET.' }
    $huella = $Matches[1]

    $informacion = [ordered]@{
        paquete = (Get-Date -Format 'yyyyMMdd-HHmmss')
        node = $version
        nodeMsi = $archivoNode
        nodeSha256 = $sumaEsperada
        huellaCertificado = $huella
        origen = $(if ($Recolectado) { 'servidor anterior' } else { 'esta PC' })
    }
    if (-not $Recolectado) {
        $informacion.datamet = Get-EstadoGit $repo
        $informacion.servicemet = Get-EstadoGit $ServiceMET
    }
    $informacion | ConvertTo-Json | Set-Content -Encoding UTF8 "$paquete\version.json"

    Write-Paso 'Comprobando el paquete'
    $enlaces = @(Get-ChildItem $paquete -Recurse -Force -Attributes ReparsePoint)
    if ($enlaces.Count -gt 0) { throw "El paquete tiene enlaces que no se pueden copiar a otro equipo: $($enlaces[0].FullName)" }
    $secretos = @(Get-ChildItem "$paquete\apps" -Recurse -Force -File -Filter '.env*' | Where-Object { $_.Name -ne '.env.example' -and $_.FullName -notmatch '\\node_modules\\' })
    if ($secretos.Count -gt 0) { throw "Hay un archivo .env dentro de apps: $($secretos[0].FullName)" }
    if (-not $SinPruebas) {
        if (-not $Recolectado) {
            foreach ($backend in $origenDatamet, $origenServicemet) {
                Push-Location $backend
                try {
                    $resultado = if ($backend -eq $origenDatamet) { & $node --test 'tests/**/*.test.js' } else { & $node --test }
                    if ($LASTEXITCODE -ne 0) { $resultado | Select-Object -Last 60 | Out-Host; throw "Fallaron las pruebas de $backend con Node.js $version." }
                    Write-Host "   $(Split-Path (Split-Path $backend) -Leaf): $(($resultado | Select-String '^. pass \d+').Line -replace '\D') pruebas correctas con Node.js $version."
                } finally { Pop-Location }
            }
        }
        Invoke-Programa 'La prueba de arranque del paquete' { & $node "$PSScriptRoot\probar-paquete.cjs" $paquete }
    }

    Write-Paso 'Guardando el paquete'
    if (Test-Path -LiteralPath $Salida) {
        # Solo se reemplaza una carpeta que haya hecho este mismo script.
        if (-not (Test-Path -LiteralPath "$Salida\version.json")) { throw "$Salida ya existe y no es un paquete: elija otra carpeta con -Salida." }
        if (-not $Recolectado) {
            foreach ($propio in Get-ChildItem "$Salida\configuracion" -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'LEEME.txt' }) {
                $relativo = $propio.FullName.Substring("$Salida\configuracion\".Length)
                $destino = Join-Path "$paquete\configuracion" $relativo
                New-Item -ItemType Directory -Force (Split-Path $destino) | Out-Null
                Copy-Item -LiteralPath $propio.FullName -Destination $destino
            }
        }
        Remove-Item -LiteralPath $Salida -Recurse -Force -Confirm:$false
    }
    Copy-Carpeta $paquete $Salida

    $archivos = Get-ChildItem $Salida -Recurse -File -Force | Measure-Object Length -Sum
    Write-Host ("`nPaquete listo: {0}" -f $Salida) -ForegroundColor Green
    Write-Host ("{0:N0} MB, {1:N0} archivos, Node.js {2}." -f ($archivos.Sum / 1MB), $archivos.Count, $version)
    $faltan = @('datamet.env', 'servicemet.env', 'tls\servicemet-api.pfx') | Where-Object { -not (Test-Path -LiteralPath "$Salida\configuracion\$_") }
    if ($faltan) { Write-Warning "Antes de instalar, copie del servidor anterior a «configuracion»: $($faltan -join ', ')" }
} catch {
    Write-Host "`nNo se armó el paquete: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    $env:Path = $rutaAnterior
    if (Test-Path -LiteralPath $temporal) { Remove-Item -LiteralPath $temporal -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
}

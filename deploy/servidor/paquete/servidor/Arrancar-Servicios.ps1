# Lo ejecuta la tarea programada al encender Windows (y el instalador, para probarla).
# Recupera los procesos guardados con «pm2 save» y se asegura de que estén los dos propios.

$ErrorActionPreference = 'Continue'
$pm2 = Join-Path $PSScriptRoot 'pm2.cmd'
$logs = Join-Path $PSScriptRoot 'logs'
$registro = Join-Path $logs 'arranque.log'
New-Item -ItemType Directory -Force $logs | Out-Null

# PM2 no limita el tamaño de los registros: al arrancar se guarda uno anterior de cada uno.
Get-ChildItem $logs -Filter '*.log' -File | Where-Object { $_.Length -gt 20MB } | ForEach-Object {
    Move-Item -LiteralPath $_.FullName -Destination "$($_.FullName).anterior" -Force
}

function Write-Registro([string]$Texto) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Texto" | Out-File $registro -Append -Encoding UTF8 }

Write-Registro 'Iniciando los servicios'
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'pm2-home\dump.pm2')) { & $pm2 resurrect *> $null }
$carpetas = @{ 'cronomet-api' = 'DataMET_plus'; 'servicemet-api' = 'ServiceMET' }
foreach ($proceso in 'cronomet-api', 'servicemet-api') {
    if (-not (Test-Path -LiteralPath (Join-Path (Split-Path $PSScriptRoot) "$($carpetas[$proceso])\backend\src\server.js"))) { Write-Registro "${proceso}: no instalado"; continue }
    & $pm2 describe $proceso *> $null
    if ($LASTEXITCODE -eq 0) { Write-Registro "${proceso}: recuperado"; continue }
    & $pm2 start (Join-Path $PSScriptRoot 'ecosystem.config.cjs') --only $proceso *> $null
    if ($LASTEXITCODE -eq 0) { Write-Registro "${proceso}: iniciado" } else { Write-Registro "${proceso}: no se pudo iniciar ($LASTEXITCODE)" }
}
& $pm2 save *> $null
Write-Registro 'Terminado'

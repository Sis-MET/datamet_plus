<#
.SYNOPSIS
Crea desde cero los .env de producción dentro del paquete, cuando no hay copia de los del
servidor. Toma de esta PC las claves de los servicios externos y genera claves nuevas para
las sesiones. Lo que no se conoce aquí queda como PENDIENTE: el instalador no acepta un
archivo con valores pendientes.

Nunca muestra las claves ni reemplaza un archivo que ya exista.

.PARAMETER ServidorSql
Equipo donde está SQL Server.
#>
[CmdletBinding()]
param(
    [string]$Paquete,
    [string]$ServiceMET,
    [string]$ServidorSql = '192.168.1.5'
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $Paquete) { $Paquete = Join-Path $repo 'paquete-servidor.local' }
if (-not $ServiceMET) { $ServiceMET = Join-Path (Split-Path $repo) 'ServiceMET' }
if (-not (Test-Path -LiteralPath "$Paquete\version.json")) { throw "No hay un paquete en $Paquete. Ejecute antes Preparar-Paquete.ps1." }

function Read-Env([string]$Archivo) {
    $valores = @{}
    if (Test-Path -LiteralPath $Archivo) {
        foreach ($linea in [IO.File]::ReadAllLines($Archivo)) {
            if ($linea -match '^\s*([A-Za-z_]+)\s*=\s*(.*?)\s*$') { $valores[$Matches[1]] = $Matches[2] }
        }
    }
    $valores
}

function New-Clave {
    $bytes = New-Object byte[] 48
    $azar = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $azar.GetBytes($bytes) } finally { $azar.Dispose() }
    [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

# Lo que falte en esta PC se deja pendiente si es obligatorio, o vacío si no lo es.
function Get-Valor($Origen, [string]$Nombre, [string]$SiFalta = '') { if ($Origen[$Nombre]) { $Origen[$Nombre] } else { $SiFalta } }

function Save-Env([string]$Nombre, [string[]]$Lineas) {
    $archivo = "$Paquete\configuracion\$Nombre"
    if (Test-Path -LiteralPath $archivo) { Write-Warning "$Nombre ya existe: no se toca."; return }
    [IO.File]::WriteAllText($archivo, (($Lineas -join "`r`n") + "`r`n"), (New-Object Text.UTF8Encoding $false))
    $pendientes = @($Lineas | Where-Object { $_ -match '^\w+=PENDIENTE' } | ForEach-Object { ($_ -split '=')[0] })
    Write-Host "Creado $archivo" -ForegroundColor Green
    if ($pendientes) { Write-Host "   Falta completar: $($pendientes -join ', ')" -ForegroundColor Yellow }
}

$local = Read-Env "$repo\backend\.env"
$localServicemet = Read-Env "$ServiceMET\backend\.env"

# No se copian BITRIX_EQUIPOS_*: en esta PC apuntan a la cuenta de prueba de Bitrix24.
Save-Env 'datamet.env' @(
    '# DataMET+ en producción'
    'PORT=3000'
    'NODE_ENV=production'
    ''
    '# SQL Server'
    "DB_SERVER=$ServidorSql"
    "DB_USER=$(Get-Valor $local 'DB_USER' 'PENDIENTE')"
    "DB_PASSWORD=$(Get-Valor $local 'DB_PASSWORD' 'PENDIENTE')"
    'DB_DATABASE=DataMET'
    ''
    '# Sesiones (clave nueva: todos vuelven a iniciar sesión)'
    "JWT_SECRET=$(New-Clave)"
    'JWT_EXPIRES_IN=8h'
    ''
    '# Carpetas de documentos: la misma ruta que tenía el servidor'
    'ST_DOCUMENTOS_DIR=D:\OneDrive\SOPORTE TECNICO'
    'CAL_DOCUMENTOS_DIR=D:\OneDrive\1. Documentos Sistema de gestión\Registros\PC-EMIN'
    ''
    '# Correo de las alertas. Sin SMTP_HOST no se envían correos'
    'SMTP_HOST='
    'SMTP_PORT=587'
    'SMTP_SECURE=false'
    'SMTP_USER='
    'SMTP_PASSWORD='
    'SMTP_FROM='
    'APP_URL=http://192.168.1.5:3000'
    ''
    '# Gestión VeriMET'
    "IVMET_ENABLED=$(Get-Valor $local 'IVMET_ENABLED' 'false')"
    'IVMET_DATAMET_DATABASE=DataMET'
    "IVMET_ACCESS_CODE_HASH=$(Get-Valor $local 'IVMET_ACCESS_CODE_HASH')"
    "SUPABASE_URL=$(Get-Valor $local 'SUPABASE_URL')"
    "SUPABASE_SERVICE_ROLE_KEY=$(Get-Valor $local 'SUPABASE_SERVICE_ROLE_KEY')"
    ''
    '# Mejora de redacción de Soporte técnico'
    "GEMINI_API_KEY=$(Get-Valor $local 'GEMINI_API_KEY')"
    "GEMINI_MODEL=$(Get-Valor $local 'GEMINI_MODEL' 'gemini-3.5-flash-lite')"
    "GEMINI_MODEL_RESPALDO=$(Get-Valor $local 'GEMINI_MODEL_RESPALDO' 'gemini-3.5-flash')"
    ''
    '# Bitrix24 (Comercial). BITRIX_ESCRITURA vacío: solo lee; real: escribe'
    "BITRIX_WEBHOOK_URL=$(Get-Valor $local 'BITRIX_WEBHOOK_URL')"
    'BITRIX_ESCRITURA='
)

Save-Env 'servicemet.env' (@(
    '# ServiceMET en producción'
    'PORT=3100'
    'NODE_ENV=production'
    ''
    '# SQL Server'
    "DB_HOST=$ServidorSql"
    'DB_PORT=1433'
    'DB_NAME=DataMET'
    'DB_USER=ServiceMET'
    'DB_PASSWORD=PENDIENTE'
    'DB_ENCRYPT=false'
    'DB_TRUST_SERVER_CERTIFICATE=true'
    ''
    '# Sesiones (clave nueva)'
    "JWT_SECRET=$(New-Clave)"
    'JWT_TTL_SECONDS=28800'
    ''
    '# Certificado HTTPS que espera la app de los teléfonos'
    'TLS_ENABLED=true'
    'TLS_PFX_PATH=C:\ProgramData\ServiceMET\tls\servicemet-api.pfx'
    'TLS_PFX_PASSWORD=PENDIENTE'
    ''
    '# Bitrix24 (prospectos)'
) + @($localServicemet.Keys | Where-Object { $_ -like 'BITRIX_*' } | Sort-Object | ForEach-Object { "$_=$($localServicemet[$_])" }))

if (-not (Test-Path -LiteralPath "$Paquete\configuracion\tls\servicemet-api.pfx")) { Write-Warning 'Falta el certificado: copie servicemet-api.pfx a configuracion\tls.' }

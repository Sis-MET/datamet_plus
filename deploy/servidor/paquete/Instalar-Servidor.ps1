<#
.SYNOPSIS
Instala o actualiza DataMET+ y ServiceMET en el servidor Windows 11 desde esta carpeta.
Se puede ejecutar las veces que haga falta: conserva los .env y solo cambia lo necesario.

.PARAMETER Raiz
Carpeta donde quedan las aplicaciones.

.PARAMETER SoloRevisar
Revisa el equipo y el paquete sin instalar ni cambiar nada.
#>
[CmdletBinding()]
param(
    [string]$Raiz = 'C:\Proyectos',
    [switch]$SoloRevisar
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { Write-Verbose 'Sin consola.' }

$paquete = $PSScriptRoot
$servidor = Join-Path $Raiz 'servidor'
$nodeExe = Join-Path $env:ProgramFiles 'nodejs\node.exe'
$ipServidor = '192.168.1.5'
$nombreTarea = 'Metrica - Iniciar DataMET+ y ServiceMET'
$usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name

$apps = @(
    [pscustomobject]@{ Nombre = 'DataMET+'; Proceso = 'cronomet-api'; Modo = 'datamet'; Carpeta = 'DataMET_plus'; Env = 'datamet.env'; Puerto = 3000; Salud = '/api/health'; Https = $false; Omitida = '' }
    [pscustomobject]@{ Nombre = 'ServiceMET'; Proceso = 'servicemet-api'; Modo = 'servicemet'; Carpeta = 'ServiceMET'; Env = 'servicemet.env'; Puerto = 3100; Salud = '/health'; Https = $true; Omitida = '' }
)

function Write-Paso([string]$Texto) { Write-Host "`n== $Texto" -ForegroundColor Cyan }
function Write-Bien([string]$Texto) { Write-Host "  OK     $Texto" }
function Write-Aviso([string]$Texto) { Write-Host "  AVISO  $Texto" -ForegroundColor Yellow }

# En PowerShell 5.1, lo que un programa escribe como error detiene el script aunque
# haya terminado bien: se mira solo su código de salida.
function Invoke-Programa([scriptblock]$Orden) {
    $anterior = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $Orden 2>&1 | ForEach-Object { "$_" } } finally { $ErrorActionPreference = $anterior }
}

function Copy-Carpeta([string]$Origen, [string]$Destino) {
    & robocopy.exe $Origen $Destino /E /NFL /NDL /NJH /NJS /NP /R:2 /W:2 | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "No se pudo copiar $Origen a $Destino (robocopy $LASTEXITCODE)." }
    $global:LASTEXITCODE = 0
}

# Deja la carpeta solo para SYSTEM, los administradores y la cuenta que ejecuta los
# servicios: contiene contraseñas y código que se ejecuta al arrancar Windows.
function Protect-Carpeta([string]$Carpeta) {
    Invoke-Programa { & icacls.exe $Carpeta /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "${usuario}:(OI)(CI)M" /Q } | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "No se pudieron ajustar los permisos de $Carpeta." }
}

function Get-ValorEnv([string]$Archivo, [string]$Nombre) {
    $linea = Get-Content -LiteralPath $Archivo -Encoding UTF8 | Where-Object { $_ -match "^\s*$Nombre\s*=" } | Select-Object -Last 1
    if (-not $linea) { return '' }
    ($linea -replace "^\s*$Nombre\s*=", '').Trim().Trim('"', "'")
}

function Get-DuenoPuerto([int]$Puerto) {
    $conexion = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conexion) { Get-CimInstance Win32_Process -Filter "ProcessId=$($conexion.OwningProcess)" }
}

function Test-Instalado { (Test-Path -LiteralPath "$servidor\pm2.cmd") -and (Test-Path -LiteralPath $nodeExe) }

function Stop-Servicios {
    if (-not (Test-Instalado)) { return }
    # Se quitan de lo guardado para que vuelvan a crearse con la configuración del paquete;
    # cualquier otro proceso agregado con «pm2 save» se conserva.
    foreach ($app in $apps) { Invoke-Programa { & "$servidor\pm2.cmd" delete $app.Proceso } | Out-Null }
    Invoke-Programa { & "$servidor\pm2.cmd" save --force } | Out-Null
    Invoke-Programa { & "$servidor\pm2.cmd" kill } | Out-Null
    # La tarea y PM2 tardan un momento en soltar los archivos.
    foreach ($intento in 1..20) {
        if (-not ($apps | Where-Object { Get-DuenoPuerto $_.Puerto })) { return }
        Start-Sleep -Milliseconds 500
    }
}

function Test-Salud($App, [int]$Segundos) {
    $esquema = if ($App.Https) { 'https' } else { 'http' }
    $limite = (Get-Date).AddSeconds($Segundos)
    do {
        # -k: el certificado es interno. Su huella se comprueba aparte.
        $codigo = Invoke-Programa { & curl.exe -s -k -m 10 -o NUL -w '%{http_code}' "${esquema}://127.0.0.1:$($App.Puerto)$($App.Salud)" }
        if ("$codigo" -eq '200') { return $true }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $limite)
    return $false
}

# ---------------------------------------------------------------------------
$esAdministrador = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$registroActivo = $false
$detenido = $false

try {
    Write-Paso '1. Revisando el paquete y el equipo'
    if (-not (Test-Path -LiteralPath "$paquete\version.json")) { throw 'Falta version.json: ejecute el instalador desde la carpeta completa del paquete.' }
    $version = Get-Content -Raw -Encoding UTF8 "$paquete\version.json" | ConvertFrom-Json
    $msi = Join-Path "$paquete\instaladores" $version.nodeMsi
    $necesarios = @($msi, "$paquete\herramientas\pm2\node_modules\pm2\bin\pm2") + ($apps | ForEach-Object { "$paquete\apps\$($_.Carpeta)\backend\src\server.js"; "$paquete\apps\$($_.Carpeta)\backend\node_modules\express\package.json" })
    foreach ($archivo in $necesarios) { if (-not (Test-Path -LiteralPath $archivo)) { throw "El paquete está incompleto: falta $archivo. Vuelva a copiarlo." } }
    if ((Get-FileHash -LiteralPath $msi -Algorithm SHA256).Hash -ne $version.nodeSha256) { throw "$($version.nodeMsi) está dañado. Vuelva a copiar el paquete." }
    Write-Bien "Paquete $($version.paquete), Node.js $($version.node), código de $($version.origen)"

    if (-not $esAdministrador) {
        if (-not $SoloRevisar) { throw 'Hace falta ejecutarlo como administrador: use INSTALAR.cmd.' }
        Write-Aviso 'Sin permisos de administrador: solo se puede revisar'
    }
    if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw "Este paquete es para Windows de 64 bits (x64); este equipo es $env:PROCESSOR_ARCHITECTURE." }
    $windows = Get-CimInstance Win32_OperatingSystem
    if ([int]$windows.BuildNumber -ge 22000) { Write-Bien $windows.Caption } else { Write-Aviso "$($windows.Caption): el paquete se preparó para Windows 11" }
    $zona = (Get-TimeZone).Id
    if ($zona -eq 'SA Western Standard Time') { Write-Bien 'Zona horaria de La Paz' } else { Write-Aviso "La zona horaria es «$zona»: debe ser la de La Paz (UTC-04:00)" }
    $direccion = Get-NetIPAddress -IPAddress $ipServidor -ErrorAction SilentlyContinue
    if (-not $direccion) { Write-Aviso "El equipo no tiene la IP ${ipServidor}: la app de los teléfonos y el certificado solo funcionan con ella" }
    elseif ($direccion.PrefixOrigin -eq 'Dhcp') { Write-Aviso "La IP $ipServidor la asigna el router y puede cambiar: configúrela como fija" }
    else { Write-Bien "IP fija $ipServidor" }
    $unidad = Get-PSDrive -Name $Raiz.Substring(0, 1)
    if ($unidad.Free -lt 3GB) { throw "Hacen falta 3 GB libres en $($unidad.Name):." }

    # Otro programa en los puertos (p. ej. el PM2 de una instalación anterior).
    foreach ($app in $apps) {
        $dueno = Get-DuenoPuerto $app.Puerto
        if ($dueno -and -not (Test-Instalado)) {
            $mensaje = "El puerto $($app.Puerto) de $($app.Nombre) ya lo usa $($dueno.Name) (proceso $($dueno.ProcessId)). Detenga la instalación anterior («pm2 kill» y «pm2-startup uninstall») y vuelva a ejecutar."
            if ($SoloRevisar) { Write-Aviso $mensaje } else { throw $mensaje }
        }
    }

    Write-Paso '2. Revisando la configuración'
    foreach ($app in $apps) {
        $app | Add-Member Destino (Join-Path $Raiz "$($app.Carpeta)\backend")
        $instalado = Join-Path $app.Destino '.env'
        $traido = "$paquete\configuracion\$($app.Env)"
        if (Test-Path -LiteralPath $instalado) {
            $app | Add-Member OrigenEnv $instalado
            Write-Bien "$($app.Nombre): se conserva $instalado"
        } elseif (Test-Path -LiteralPath $traido) {
            $app | Add-Member OrigenEnv $traido
            Write-Bien "$($app.Nombre): se usará configuracion\$($app.Env)"
        } else {
            $app.Omitida = "falta configuracion\$($app.Env)"
            Write-Aviso "$($app.Nombre): $($app.Omitida)"
            continue
        }
        $pendientes = @(Select-String -LiteralPath $app.OrigenEnv -Pattern '^\s*(\w+)\s*=\s*PENDIENTE' | ForEach-Object { $_.Matches[0].Groups[1].Value })
        if ($pendientes.Count -gt 0) {
            $app.Omitida = "falta completar $($pendientes -join ', ') en $($app.OrigenEnv)"
            Write-Aviso "$($app.Nombre): $($app.Omitida)"
            continue
        }
        $puertoEnv = Get-ValorEnv $app.OrigenEnv 'PORT'
        if ($puertoEnv) { $app.Puerto = [int]$puertoEnv }
    }
    $todas = $apps
    # Una aplicación sin configurar no impide instalar la otra.
    $apps = @($todas | Where-Object { -not $_.Omitida })
    if ($apps.Count -eq 0) {
        $mensaje = 'Ninguna aplicación tiene su configuración completa. No se cambió nada.'
        if ($SoloRevisar) { Write-Aviso $mensaje } else { throw $mensaje }
    }
    if ($SoloRevisar) { Write-Host "`nRevisión terminada. No se cambió nada." -ForegroundColor Green; return }

    New-Item -ItemType Directory -Force "$servidor\logs" | Out-Null
    Protect-Carpeta $servidor
    Start-Transcript -Path ("$servidor\logs\instalacion-{0:yyyyMMdd-HHmmss}.log" -f (Get-Date)) | Out-Null
    $registroActivo = $true

    Write-Paso "3. Node.js $($version.node)"
    $actual = if (Test-Path -LiteralPath $nodeExe) { (& $nodeExe -v).TrimStart('v') } else { $null }
    if ($actual -and [version]$actual -ge [version]$version.node.TrimStart('v')) {
        Write-Bien "Node.js $actual ya está instalado"
    } else {
        # Windows no puede reemplazar node.exe mientras esté en uso.
        Stop-Servicios
        $detenido = $true
        $otros = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $nodeExe })
        if ($otros.Count -gt 0) { throw "Hay otros programas usando Node.js (procesos $(($otros.ProcessId) -join ', ')). Ciérrelos y vuelva a ejecutar." }
        $instalacion = Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn /norestart /l*v `"$servidor\logs\node-instalacion.log`"" -Wait -PassThru
        if ($instalacion.ExitCode -notin 0, 3010) { throw "La instalación de Node.js falló ($($instalacion.ExitCode)). Detalle: $servidor\logs\node-instalacion.log" }
        if ((& $nodeExe -v) -ne $version.node) { throw "Node.js quedó en $(& $nodeExe -v) en lugar de $($version.node). Reinicie Windows y vuelva a ejecutar." }
        Write-Bien "Node.js $($version.node) instalado"
        if ($instalacion.ExitCode -eq 3010) { Write-Aviso 'Windows pide un reinicio para terminar de instalar Node.js' }
    }

    Write-Paso '4. Copiando las aplicaciones'
    # Todo se prepara y se revisa al lado de lo instalado, que sigue funcionando.
    $pfxTraido = "$paquete\configuracion\tls\servicemet-api.pfx"
    $servicemet = $apps | Where-Object Modo -eq 'servicemet'
    $pfxDestino = if ($servicemet) { Get-ValorEnv $servicemet.OrigenEnv 'TLS_PFX_PATH' }
    # Antes de la primera instalación manda el del paquete, por si se corrigió; después, el instalado.
    $primeraVez = $servicemet -and -not (Test-Path -LiteralPath "$($servicemet.Destino)\.env")
    if ($pfxDestino -and (Test-Path -LiteralPath $pfxTraido) -and ($primeraVez -or -not (Test-Path -LiteralPath $pfxDestino))) {
        $carpetaPfx = Split-Path $pfxDestino
        $nueva = -not (Test-Path -LiteralPath $carpetaPfx)
        New-Item -ItemType Directory -Force $carpetaPfx | Out-Null
        if ($nueva) { Protect-Carpeta $carpetaPfx }
        Copy-Item -LiteralPath $pfxTraido -Destination $pfxDestino -Force
        Write-Bien "Certificado HTTPS copiado a $pfxDestino"
    }
    foreach ($app in $apps) {
        $marca = Join-Path $app.Destino 'paquete.txt'
        $app | Add-Member Cambia (-not ((Test-Path -LiteralPath $marca) -and (Get-Content -LiteralPath $marca -TotalCount 1) -eq $version.paquete))
        if (-not $app.Cambia) { $app | Add-Member Revisar $app.Destino; Write-Bien "$($app.Nombre) ya tiene este paquete"; continue }
        $nuevo = "$($app.Destino).nuevo"
        if (Test-Path -LiteralPath $nuevo) { Remove-Item -LiteralPath $nuevo -Recurse -Force -Confirm:$false }
        New-Item -ItemType Directory -Force $nuevo | Out-Null
        Protect-Carpeta (Split-Path $app.Destino)
        Copy-Carpeta "$paquete\apps\$($app.Carpeta)\backend" $nuevo
        Copy-Item -LiteralPath $app.OrigenEnv -Destination "$nuevo\.env"
        Set-Content -LiteralPath "$nuevo\paquete.txt" -Value $version.paquete, "Node.js $($version.node)", "Instalado $(Get-Date -Format 'yyyy-MM-dd HH:mm')" -Encoding UTF8
        $app | Add-Member Revisar $nuevo
        Write-Bien "$($app.Nombre) copiado"
    }

    Write-Paso '5. Comprobando configuración, certificado y SQL Server'
    foreach ($app in $apps) {
        Write-Host "  $($app.Nombre)"
        Invoke-Programa { & $nodeExe "$paquete\servidor\comprobar-app.cjs" $app.Modo $app.Revisar } | Out-Host
        if ($LASTEXITCODE -ne 0) {
            $app.Omitida = 'tiene los errores indicados en el paso 5'
            # Lo copiado se descarta para que, corregida la configuración, se vuelva a tomar.
            if ($app.Cambia) { Remove-Item -LiteralPath $app.Revisar -Recurse -Force -Confirm:$false }
        }
    }
    $apps = @($apps | Where-Object { -not $_.Omitida })
    if ($apps.Count -eq 0) { throw 'Corrija los errores indicados arriba y vuelva a ejecutar INSTALAR.cmd; lo que ya funcionaba no se cambió.' }

    Write-Paso '6. Poniendo en marcha los servicios'
    Stop-Servicios
    $detenido = $true
    foreach ($app in $apps | Where-Object Cambia) {
        $anterior = "$($app.Destino).anterior"
        if (Test-Path -LiteralPath $app.Destino) {
            if (Test-Path -LiteralPath $anterior) { Remove-Item -LiteralPath $anterior -Recurse -Force -Confirm:$false }
            try { Rename-Item -LiteralPath $app.Destino -NewName (Split-Path $anterior -Leaf) }
            catch { throw "Otro programa está usando $($app.Destino) (una ventana del Explorador o una terminal abierta ahí). Ciérrela y vuelva a ejecutar." }
        }
        try { Rename-Item -LiteralPath "$($app.Destino).nuevo" -NewName (Split-Path $app.Destino -Leaf) }
        catch {
            if (Test-Path -LiteralPath $anterior) { Rename-Item -LiteralPath $anterior -NewName (Split-Path $app.Destino -Leaf) }
            throw
        }
    }
    Copy-Carpeta "$paquete\servidor" $servidor
    Copy-Carpeta "$paquete\herramientas\pm2" "$servidor\pm2"
    # PM2_HOME fijo: la tarea de arranque y la terminal ven los mismos procesos.
    @('@echo off', 'set "PM2_HOME=%~dp0pm2-home"', "`"$nodeExe`" `"%~dp0pm2\node_modules\pm2\bin\pm2`" %*") |
        Set-Content -LiteralPath "$servidor\pm2.cmd" -Encoding ASCII
    $pathEquipo = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    if (($pathEquipo -split ';') -notcontains $servidor) { [Environment]::SetEnvironmentVariable('Path', "$($pathEquipo.TrimEnd(';'));$servidor", 'Machine') }

    # La tarea arranca con Windows aunque nadie inicie sesión. S4U no guarda la contraseña.
    $tarea = @{
        TaskName = $nombreTarea
        Description = 'Inicia DataMET+ y ServiceMET con PM2 al encender el servidor.'
        Action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$servidor\Arrancar-Servicios.ps1`"" -WorkingDirectory $servidor
        Trigger = New-ScheduledTaskTrigger -AtStartup
        Principal = New-ScheduledTaskPrincipal -UserId $usuario -LogonType S4U -RunLevel Limited
        Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    }
    try { Register-ScheduledTask @tarea -Force | Out-Null }
    catch { throw "No se pudo crear la tarea de arranque para la cuenta ${usuario}: $($_.Exception.Message)" }
    Write-Bien "Arranque automático con la cuenta $usuario"

    # Solo las redes privadas (oficina y VPN), sea cual sea el perfil que Windows le dé a la red.
    foreach ($app in $apps) {
        $regla = "$($app.Nombre) (TCP $($app.Puerto))"
        # Remove-NetFirewallRule sin nombre borra todas las reglas del equipo: nunca por tubería.
        $existentes = @(Get-NetFirewallRule -DisplayName $regla -ErrorAction SilentlyContinue)
        if ($existentes.Count -gt 0) { Remove-NetFirewallRule -DisplayName $regla }
        New-NetFirewallRule -DisplayName $regla -Direction Inbound -Protocol TCP -LocalPort $app.Puerto -Action Allow -Profile Any -RemoteAddress '192.168.0.0/16', '10.0.0.0/8', '172.16.0.0/12' | Out-Null
    }
    Write-Bien 'Firewall abierto para la oficina y la VPN'

    # Windows 11 se suspende solo. Sin hibernación tampoco hay «inicio rápido», con el que
    # un apagado y encendido normal no ejecuta las tareas de arranque.
    foreach ($ajuste in @('/change', 'standby-timeout-ac', '0'), @('/change', 'hibernate-timeout-ac', '0'), @('/hibernate', 'off')) { Invoke-Programa { & powercfg.exe @ajuste } | Out-Null }
    Write-Bien 'El equipo ya no se suspende ni hiberna'

    # Se inicia con la misma tarea del arranque: si funciona ahora, funcionará al reiniciar.
    Start-ScheduledTask -TaskName $nombreTarea
    $detenido = $false

    Write-Paso '7. Verificando'
    $caidos = @()
    foreach ($app in $apps) {
        if (Test-Salud $app 90) { Write-Bien "$($app.Nombre) responde en el puerto $($app.Puerto)" }
        else { $caidos += $app; Write-Host "  ERROR  $($app.Nombre) no responde. Revise: pm2 logs $($app.Proceso)" -ForegroundColor Red }
    }
    $servicemet = $apps | Where-Object Modo -eq 'servicemet'
    $certificadoBien = $true
    if ($servicemet -and $caidos -notcontains $servicemet) {
        Invoke-Programa { & $nodeExe "$servidor\comprobar-app.cjs" certificado $servicemet.Puerto $version.huellaCertificado } | Out-Host
        $certificadoBien = $LASTEXITCODE -eq 0
    }
    if ($caidos.Count -gt 0 -or -not $certificadoBien) { throw 'La instalación terminó, pero lo marcado con ERROR necesita atención.' }

    Write-Host ''
    foreach ($app in $apps) { Write-Host "Listo: $($app.Nombre) en $(if ($app.Https) { 'https' } else { 'http' })://${ipServidor}:$($app.Puerto)" -ForegroundColor Green }
    foreach ($app in $todas | Where-Object Omitida) { Write-Host "Sin instalar ni actualizar: $($app.Nombre), $($app.Omitida)." -ForegroundColor Yellow }
    Write-Host 'Reinicie Windows una vez y compruebe que todo vuelve solo. Para usar «pm2 list», abra una terminal nueva.'
} catch {
    Write-Host "`nNo se completó: $($_.Exception.Message)" -ForegroundColor Red
    if ($detenido -and (Get-ScheduledTask -TaskName $nombreTarea -ErrorAction SilentlyContinue)) {
        Start-ScheduledTask -TaskName $nombreTarea
        Write-Host 'Se volvieron a iniciar los servicios que estaban instalados.' -ForegroundColor Yellow
    }
    if ($registroActivo) { Stop-Transcript | Out-Null; $registroActivo = $false }
    exit 1
} finally {
    if ($registroActivo) { Stop-Transcript | Out-Null }
}

@echo off
rem Pide permisos de administrador y reune lo que hay que llevar al servidor nuevo.
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Recolectar-Servidor.ps1" %*
echo.
pause

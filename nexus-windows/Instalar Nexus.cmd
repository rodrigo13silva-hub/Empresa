@echo off
rem Une las partes del paquete, revisa que lleguen sanas y deja Nexus andando. Todo queda en esta misma carpeta.
setlocal
set "PSModulePath="
chcp 65001 >nul
title Instalar Nexus
cd /d "%~dp0"
echo Instalando Nexus. No cierres esta ventana.
if not exist "instalador\huella.txt" goto falta
copy /b /y "instalador\nexus.zip.0*" "instalador\nexus.zip" >nul || goto falta
set "H="
for /f %%h in (instalador\huella.txt) do set "H=%%h"
"%SystemRoot%\System32\certutil.exe" -hashfile "instalador\nexus.zip" SHA256 | "%SystemRoot%\System32\findstr.exe" /i /c:"%H%" >nul || goto dano
if exist programa.nuevo rmdir /s /q programa.nuevo
mkdir programa.nuevo
"%SystemRoot%\System32\tar.exe" -xf "instalador\nexus.zip" -C programa.nuevo || goto dano
if not exist "programa.nuevo\Nexus.exe" goto dano
del "instalador\nexus.zip"
rem Si Nexus esta abierto, se cierra solo el de esta carpeta.
powershell -NoProfile -Command "Get-Process Nexus -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq (Join-Path (Get-Location) 'programa\Nexus.exe') } | Stop-Process -Force; Start-Sleep 2"
if exist programa.anterior rmdir /s /q programa.anterior
if exist programa ren programa programa.anterior || goto ocupado
ren programa.nuevo programa || goto ocupado
start "" "programa\Nexus.exe"
echo.
echo Listo. Nexus quedo instalado y ya esta partiendo.
echo La primera vez baja su oido y su voz: son unos 600 MB, y avisa cuando termina.
if not "%1"=="solo" timeout /t 12 >nul
exit /b 0
:falta
echo Faltan archivos en la carpeta "instalador". Pideselos de nuevo a Claude.
goto fin
:dano
echo El paquete llego danado. Pideselo de nuevo a Claude.
goto fin
:ocupado
echo No pude reemplazar la version anterior. Cierra Nexus y vuelve a abrir este archivo.
:fin
pause
exit /b 1

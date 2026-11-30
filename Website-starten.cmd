@echo off
rem Startet die Website des ToDo-Planers auf http://localhost:4280 (docs/OPERATIONS.md, Abschnitt Start).
rem Zum Doppelklicken. Dieses Fenster schliessen beendet den Server.
setlocal
chcp 65001 >nul
title ToDo-Planer - http://localhost:4280

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js fehlt. Bitte Node.js installieren: https://nodejs.org
  goto :fail
)

cd /d "%~dp0web"
if errorlevel 1 goto :fail

rem Läuft der eigene Server schon, nur den Browser öffnen.
node scripts\serve.mjs --probe
if not errorlevel 1 (
  echo Der ToDo-Planer läuft schon. Öffne nur den Browser.
  node scripts\serve.mjs --open-only
  timeout /t 3 >nul
  exit /b 0
)

if not exist "node_modules\" (
  echo Installiere die Abhängigkeiten, nur beim ersten Start ...
  call npm ci
  if errorlevel 1 goto :fail
)

echo Baue die Website ...
call npm run build
if errorlevel 1 goto :fail

node scripts\serve.mjs --open
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
echo Der ToDo-Planer konnte nicht starten. Die Meldung steht oben.
pause
exit /b 1

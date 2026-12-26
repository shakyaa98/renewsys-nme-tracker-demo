@echo off
rem Starts the NME Tracker on Windows: double-click this file. Close the window (or press Ctrl+C) to stop it.
setlocal
cd /d "%~dp0"
title NME Tracker - http://localhost:8000
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed, or this window cannot find it.
  echo Install the LTS version from https://nodejs.org , then double-click this file again.
  pause
  exit /b 1
)
for /f "tokens=1 delims=v." %%a in ('node -v') do set NODEMAJOR=%%a
if %NODEMAJOR% LSS 20 (
  echo This computer has Node.js %NODEMAJOR%. The tracker needs version 20 or newer: install the LTS version from https://nodejs.org
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Made .env from .env.example. Edit it with: notepad .env
)
rem open the browser two seconds after the server starts
start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:8000"
node server\server.mjs
echo.
echo The tracker has stopped.
pause

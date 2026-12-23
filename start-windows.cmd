@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Install Node.js: https://nodejs.org/en/download
  pause
  exit /b 1
)
if not exist node_modules (
  call npm.cmd ci
  if errorlevel 1 goto fail
)
call npm.cmd run build
if errorlevel 1 goto fail
call npm.cmd start -- --open
exit /b %errorlevel%
:fail
pause
exit /b 1

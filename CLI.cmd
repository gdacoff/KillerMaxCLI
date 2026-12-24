@echo off
setlocal
if not exist "%~dp0node_modules" (
  echo Run Setup.cmd inside the KillerMaxCLI folder first.
  pause
  exit /b 1
)
if "%~1"=="" (
  cd /d "%~dp0" || exit /b 1
) else (
  cd /d "%~f1" || exit /b 1
)
if not defined KILLERMAX_COLOR set "KILLERMAX_COLOR=1"
node "%~dp0src\cli\index.js" -c
set "KM_EXIT=%ERRORLEVEL%"
if not "%KM_EXIT%"=="0" pause
exit /b %KM_EXIT%

@echo off
setlocal
if not exist "%~dp0node_modules" (
  echo Run Setup.cmd inside the KillerMaxCLI folder first.
  pause
  exit /b 1
)
if not exist "%~dp0desktop\dist\index.html" (
  echo Desktop build is missing. Run Setup.cmd or npm run build.
  pause
  exit /b 1
)
if "%~1"=="" (
  cd /d "%~dp0" || exit /b 1
) else (
  cd /d "%~f1" || exit /b 1
)
node "%~dp0scripts\desktop-launcher.js" "."
set "KM_EXIT=%ERRORLEVEL%"
if not "%KM_EXIT%"=="0" pause
exit /b %KM_EXIT%

@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "if (+process.versions.node.split('.')[0] < 24) process.exit(1)"
if errorlevel 1 (
  echo Install Node.js 24 or newer and try again.
  pause
  exit /b 1
)
if not exist "node_modules" (
  call npm ci --no-fund --no-audit --ignore-scripts
  if errorlevel 1 goto failed
)
if not exist "desktop\dist\index.html" (
  call npm --prefix desktop ci --no-fund --no-audit --ignore-scripts
  if errorlevel 1 goto failed
  call npm run build
  if errorlevel 1 goto failed
)
node src\cli\index.js --version
if errorlevel 1 goto failed
echo Ready. Open Desktop.cmd or CLI.cmd.
exit /b 0
:failed
echo Setup failed. See the npm or Node.js error above.
pause
exit /b 1

@echo off
setlocal
cd /d "%~dp0"
echo KHP PORTAL - local sample
echo When ready, open the printed address in your browser. Press Ctrl+C to stop.
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 and reopen this window.
  pause
  exit /b 1
)
node portal/preview.mjs
if errorlevel 1 pause

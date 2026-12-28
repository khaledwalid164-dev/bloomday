@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Uninstall-BloomDay-Windows.ps1"
set "result=%ERRORLEVEL%"
if %result% NEQ 0 (
  echo BloomDay uninstall failed. Check the error above and extract the entire ZIP before trying again.
  pause
)
exit /b %result%

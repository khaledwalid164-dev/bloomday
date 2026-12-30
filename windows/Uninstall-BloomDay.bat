@echo off
setlocal DisableDelayedExpansion
set "EXPECTED_SHA256=2ECFDE31541E100A5D8F4699485FD2F97D2B79E6F7AE86046F8944BFD0D3B9B5"
set "BLOOM_SCRIPT=%~dp0Uninstall-BloomDay-Windows.ps1"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { if ((Get-FileHash -LiteralPath $env:BLOOM_SCRIPT -Algorithm SHA256 -ErrorAction Stop).Hash -ne $env:EXPECTED_SHA256) { exit 1 } } catch { exit 1 }"
if not "%ERRORLEVEL%"=="0" (
  echo BloomDay Uninstall aborted. Missing script or SHA-256 mismatch. Extract a trusted ZIP again.
  exit /b 2
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%BLOOM_SCRIPT%"
set "result=%ERRORLEVEL%"
if %result% NEQ 0 (
  echo BloomDay uninstall failed. Check the error above and extract the entire ZIP before trying again.
  pause
)
exit /b %result%

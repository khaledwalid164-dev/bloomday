@echo off
setlocal DisableDelayedExpansion
set "EXPECTED_SHA256=0ABF948C2B0BBF83EDD419CEDFED47BEEC81D2A5FABB0D978F01B4A8F43CFFB4"
set "BLOOM_SCRIPT=%~dp0Install-BloomDay-Windows.ps1"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { if ((Get-FileHash -LiteralPath $env:BLOOM_SCRIPT -Algorithm SHA256 -ErrorAction Stop).Hash -ne $env:EXPECTED_SHA256) { exit 1 } } catch { exit 1 }"
if not "%ERRORLEVEL%"=="0" (
  echo BloomDay Install aborted. Missing script or SHA-256 mismatch. Extract a trusted ZIP again.
  exit /b 2
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%BLOOM_SCRIPT%"
set "result=%ERRORLEVEL%"
if %result% NEQ 0 (
  echo BloomDay install failed. Check the error above and extract the entire ZIP before trying again.
  pause
)
exit /b %result%

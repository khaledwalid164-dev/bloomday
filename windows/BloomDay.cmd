@echo off
setlocal
set "offline="
if /i "%~1"=="-OfflineLocal" set "offline=-OfflineLocal"
start "" "%SystemRoot%\System32\wscript.exe" "%~dp0BloomDay-Launcher.vbs" %offline%

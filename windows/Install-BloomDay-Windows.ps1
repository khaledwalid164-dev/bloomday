[CmdletBinding()]
param([string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'BloomDay'), [switch]$OfflineLocal)
$ErrorActionPreference = 'Stop'
$InstallDir = [IO.Path]::GetFullPath($InstallDir)
if (Test-Path -LiteralPath $InstallDir) {
    $existing = Get-ChildItem -LiteralPath $InstallDir -Force | Where-Object Name -ne 'data'
    if ($existing -and !(Test-Path -LiteralPath (Join-Path $InstallDir '.bloomday-installed'))) {
        throw 'Select an empty directory or a previous BloomDay installation.'
    }
}
[IO.Directory]::CreateDirectory($InstallDir) | Out-Null
foreach ($item in 'BloomDay.cmd','BloomDay-Launcher.vbs','bloomday.ico','Uninstall-BloomDay-Windows.ps1','README-WINDOWS.md','package.json','LICENSE','public','server','worker') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $item) -Destination $InstallDir -Recurse -Force
}
Set-Content -LiteralPath (Join-Path $InstallDir '.bloomday-installed') -Value $InstallDir -Encoding UTF8
$shell = New-Object -ComObject WScript.Shell
foreach ($location in 'Programs','Desktop') {
    $link = $shell.CreateShortcut((Join-Path $shell.SpecialFolders.Item($location) 'BloomDay.lnk'))
    $link.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $link.Arguments = '"' + (Join-Path $InstallDir 'BloomDay-Launcher.vbs') + '"'
    if ($OfflineLocal) { $link.Arguments += ' -OfflineLocal' }
    $link.WorkingDirectory = $InstallDir
    $link.IconLocation = (Join-Path $InstallDir 'bloomday.ico') + ',0'
    $link.Save()
}
Write-Output "Installed BloomDay in $InstallDir"

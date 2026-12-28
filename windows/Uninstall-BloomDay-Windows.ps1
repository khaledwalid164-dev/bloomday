[CmdletBinding()]
param([string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'BloomDay'), [switch]$PurgeData)
$ErrorActionPreference = 'Stop'
$InstallDir = (Resolve-Path -LiteralPath $InstallDir).ProviderPath
$marker = Join-Path $InstallDir '.bloomday-installed'
if (!(Test-Path -LiteralPath $marker) -or (Get-Content -LiteralPath $marker -Encoding UTF8) -ne $InstallDir) {
    throw 'BloomDay installation not found.'
}
$shell = New-Object -ComObject WScript.Shell
foreach ($location in 'Programs','Desktop') {
    $path = Join-Path $shell.SpecialFolders.Item($location) 'BloomDay.lnk'
    if ((Test-Path -LiteralPath $path) -and ($shell.CreateShortcut($path).WorkingDirectory -eq $InstallDir)) {
        Remove-Item -LiteralPath $path -Force
    }
}
$items = @('BloomDay.cmd','BloomDay-Launcher.vbs','bloomday.ico','README-WINDOWS.md','package.json','LICENSE','public','server','worker','Uninstall-BloomDay-Windows.ps1')
if ($PurgeData) { $items += 'data' }
foreach ($item in $items) {
    $path = Join-Path $InstallDir $item
    if (Test-Path -LiteralPath $path) {
        $resolved = (Resolve-Path -LiteralPath $path).ProviderPath
        if ((Split-Path -Parent $resolved) -ne $InstallDir -or ((Get-Item -LiteralPath $resolved -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Unexpected installation path $resolved"
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
Remove-Item -LiteralPath $marker -Force
if (!(Get-ChildItem -LiteralPath $InstallDir -Force)) { Remove-Item -LiteralPath $InstallDir }
Write-Output 'BloomDay removed. Browser storage is managed separately.'

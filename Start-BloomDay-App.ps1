param(
  [string]$AppUrl = "https://bloomday-api.khaledwalid164.workers.dev",
  [switch]$Local,
  [switch]$CreateDesktopShortcut
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetUrl = $AppUrl

if ($CreateDesktopShortcut) {
  $Desktop = [Environment]::GetFolderPath("Desktop")
  $LnkPath = Join-Path $Desktop "BloomDay.lnk"
  $Wsh = New-Object -ComObject WScript.Shell
  $Sc = $Wsh.CreateShortcut($LnkPath)
  $Sc.TargetPath = "powershell.exe"
  $Sc.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`""
  $Sc.WorkingDirectory = $ProjectRoot
  $Sc.Description = "BloomDay — Gentle Bilingual Daily Companion"
  $Sc.Save()
  Write-Output "Created Desktop shortcut: $LnkPath"
}

if ($Local) {
  $TargetUrl = "http://127.0.0.1:8787"
  $Healthy = $false
  try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "$TargetUrl/api/health"
    if ($r.StatusCode -eq 200) { $Healthy = $true }
  } catch {}
  if (-not $Healthy) {
    $ServerJs = Join-Path $ProjectRoot "server\dev-server.mjs"
    Start-Process -FilePath "node" -ArgumentList "`"$ServerJs`"" -WorkingDirectory $ProjectRoot -WindowStyle Hidden
    Start-Sleep -Seconds 2
  }
}

$Browser = $null
foreach ($Candidate in @(
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
)) {
  if (Test-Path -LiteralPath $Candidate) { $Browser = $Candidate; break }
}

if ($Browser) {
  Start-Process -FilePath $Browser -ArgumentList "--app=$TargetUrl", "--window-size=440,840"
} else {
  Start-Process $TargetUrl
}

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root "release-manifest.json"
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json

$backup = Join-Path $root $manifest.original.file
$target = $manifest.installPath
$targetDirectory = Split-Path -Parent $target

if (-not (Test-Path -LiteralPath $backup -PathType Leaf)) {
  throw "Original backup not found: $backup"
}
if (-not (Test-Path -LiteralPath $targetDirectory -PathType Container)) {
  throw "Installation directory not found: $targetDirectory"
}

function Get-Sha256([string]$Path) {
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToUpperInvariant()
}

$expected = $manifest.original.sha256.ToUpperInvariant()
if ((Get-Sha256 $backup) -ne $expected) {
  throw "The original backup failed its integrity check. Nothing was changed."
}

$running = Get-Process -Name "deadlock-mod-manager" -ErrorAction SilentlyContinue
if ($running) {
  $running | Stop-Process -Force
  Start-Sleep -Milliseconds 800
}

Copy-Item -LiteralPath $backup -Destination $target -Force

$restoredHash = Get-Sha256 $target
if ($restoredHash -ne $expected) {
  throw "Restore verification failed. The installed file does not match the original backup."
}

Write-Host ""
Write-Host "Original Deadlock Mod Manager 2.3.0 has been restored." -ForegroundColor Green
Write-Host "SHA-256: $restoredHash"
Write-Host "Location: $target"
Write-Host "The Chinese edition remains available in dist-final and can be reinstalled at any time."

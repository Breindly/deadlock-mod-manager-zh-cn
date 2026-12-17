$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root "release-manifest.json"
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json

$source = Join-Path $root $manifest.modified.file
$target = $manifest.installPath
$targetDirectory = Split-Path -Parent $target

if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
  throw "Local build not found: $source"
}
if (-not (Test-Path -LiteralPath $targetDirectory -PathType Container)) {
  throw "Installation directory not found: $targetDirectory"
}

function Get-Sha256([string]$Path) {
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToUpperInvariant()
}

$sourceHash = Get-Sha256 $source
if ($sourceHash -ne $manifest.modified.sha256.ToUpperInvariant()) {
  throw "The local build failed its integrity check. Expected $($manifest.modified.sha256), got $sourceHash."
}

$backup = Join-Path $root $manifest.original.file
if (-not (Test-Path -LiteralPath $backup -PathType Leaf)) {
  throw "Original backup not found: $backup"
}
if ((Get-Sha256 $backup) -ne $manifest.original.sha256.ToUpperInvariant()) {
  throw "The original backup failed its integrity check. Installation aborted."
}

$running = Get-Process -Name "deadlock-mod-manager" -ErrorAction SilentlyContinue
if ($running) {
  $running | Stop-Process -Force
  Start-Sleep -Milliseconds 800
}

Copy-Item -LiteralPath $source -Destination $target -Force

$installedHash = Get-Sha256 $target
if ($installedHash -ne $manifest.modified.sha256.ToUpperInvariant()) {
  Copy-Item -LiteralPath $backup -Destination $target -Force
  throw "Installation verification failed. The original program was restored automatically."
}

Write-Host ""
Write-Host "Deadlock Mod Manager 2.3.0 Chinese + AI edition is installed." -ForegroundColor Green
Write-Host "SHA-256: $installedHash"
Write-Host "Location: $target"

param(
    [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$iosRoot = Split-Path -Parent $scriptDir
$webRoot = Split-Path -Parent $iosRoot

Push-Location $webRoot
try {
    if (-not $SkipInstall -and -not (Test-Path (Join-Path $webRoot "node_modules"))) {
        npm install
        if ($LASTEXITCODE -ne 0) { throw "npm install a échoué." }
    }

    npm run build
    if ($LASTEXITCODE -ne 0) { throw "La compilation web a échoué." }
}
finally {
    Pop-Location
}

$destination = Join-Path $iosRoot "ChessCoach\Web"
if (Test-Path -LiteralPath $destination) {
    Get-ChildItem -LiteralPath $destination -Force | Remove-Item -Recurse -Force
}
else {
    New-Item -ItemType Directory -Path $destination | Out-Null
}

Copy-Item -Path (Join-Path $webRoot "dist\*") -Destination $destination -Recurse -Force

# ONNX Runtime is configured with explicit `/vision/ort/...` URLs (see
# lib/vision/fenshot.ts). Vite also copies a second, unused 12 MB wasm because
# of ORT's `new URL(..., import.meta.url)`; drop it from the iOS bundle.
$assets = Join-Path $destination "assets"
if (Test-Path -LiteralPath $assets) {
    Get-ChildItem -LiteralPath $assets -Filter "ort-wasm-*.wasm" -File -ErrorAction SilentlyContinue |
        Remove-Item -Force
}

$bytes = (Get-ChildItem -LiteralPath $destination -Recurse -File | Measure-Object -Property Length -Sum).Sum
$size = [math]::Round($bytes / 1MB, 1)
Write-Host "Bundle web copié vers $destination ($size Mo)."
Write-Host "Ouvrez ios/ChessCoach.xcodeproj (ou générez-le avec xcodegen) puis compilez sur un iPhone."

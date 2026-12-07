$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$BackendDir = Join-Path $RepoRoot "backend"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
$OutputDir = Join-Path $RepoRoot "desktop\resources\backend"
$BuildWorkDir = Join-Path $RepoRoot "desktop\resources\.pyinstaller-work"
$BuildDistDir = Join-Path $RepoRoot "desktop\resources\.pyinstaller-dist"

if (-not (Test-Path $PythonExe)) {
    throw "Python virtualenv tidak ditemukan di $PythonExe. Buat venv dan pasang requirements backend terlebih dahulu."
}

Write-Host "Memastikan PyInstaller terpasang di backend\.venv..."
& $PythonExe -m pip install --quiet pyinstaller

if (Test-Path $OutputDir) {
    Remove-Item -Recurse -Force $OutputDir
}
if (Test-Path $BuildDistDir) {
    Remove-Item -Recurse -Force $BuildDistDir
}

Write-Host "Membangun backend sidecar dengan PyInstaller..."
Push-Location $BackendDir
try {
    & $PythonExe -m PyInstaller `
        --onedir `
        --noconfirm `
        --clean `
        --name psychotest-backend `
        --paths $BackendDir `
        --collect-all rapidocr_onnxruntime `
        --distpath $BuildDistDir `
        --workpath $BuildWorkDir `
        --specpath $BuildWorkDir `
        sidecar.py
} finally {
    Pop-Location
}

$BuiltFolder = Join-Path $BuildDistDir "psychotest-backend"
if (-not (Test-Path $BuiltFolder)) {
    throw "Hasil build PyInstaller tidak ditemukan di $BuiltFolder."
}

New-Item -ItemType Directory -Force -Path (Split-Path $OutputDir -Parent) | Out-Null
Move-Item -Path $BuiltFolder -Destination $OutputDir
Remove-Item -Recurse -Force $BuildDistDir, $BuildWorkDir -ErrorAction SilentlyContinue

Write-Host "Backend sidecar berhasil dibangun di $OutputDir"

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$python = Join-Path $root '.venv\Scripts\python.exe'
$ui = Join-Path $root 'ui'
$sidecar = Join-Path $ui 'src-tauri\binaries'
$work = Join-Path $ui 'build-sidecar'

if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw 'Create .venv and install the Python development dependencies first.'
}
New-Item -ItemType Directory -Force -Path $sidecar | Out-Null
New-Item -ItemType Directory -Force -Path $work | Out-Null

Push-Location $root
try {
    & $python -m PyInstaller --noconfirm --onefile --console --name mcp-code-sidecar `
        --distpath $sidecar --workpath $work --specpath $work `
        --exclude-module PySide6 --exclude-module mcp.cli `
        (Join-Path $root 'sidecar_entry.py')
    if ($LASTEXITCODE -ne 0) { throw 'Python sidecar build failed.' }
} finally { Pop-Location }

$exe = Join-Path $sidecar 'mcp-code-sidecar.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Sidecar EXE was not created.' }

Push-Location $ui
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    & npx tauri build --config src-tauri/tauri.bundle.conf.json
    if ($LASTEXITCODE -ne 0) { throw 'Tauri build failed.' }
} finally { Pop-Location }

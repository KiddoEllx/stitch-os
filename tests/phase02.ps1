# Run from an interactive Windows session with the locked development tools installed.
param([switch]$NativeOnly)
$ErrorActionPreference = 'Stop'
function Check([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE) { throw "$Program $Arguments failed ($LASTEXITCODE)" }
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (Get-Process -Name stitch-os -ErrorAction SilentlyContinue) {
        throw 'Audit requires an unused desktop instance.'
    }
    $run = 'phase02-' + [guid]::NewGuid().ToString('N')
    $profilePath = Join-Path $env:LOCALAPPDATA "app.stitchos.$run"
    if (Test-Path -LiteralPath $profilePath) { throw 'Test profile already exists' }
    $dir = (New-Item -ItemType Directory -Path (Join-Path $PWD ".tools\$run")).FullName
    Write-Output "Evidence: $dir"
    if (!$NativeOnly) {
        Push-Location backend
        try {
            Check .\.venv\Scripts\python.exe @('-m','pip','check')
            Check .\.venv\Scripts\ruff.exe @('check','.')
            Check .\.venv\Scripts\ruff.exe @('format','--check','.')
            Check .\.venv\Scripts\python.exe @('-m','pytest','-q')
        } finally { Pop-Location }
        Push-Location frontend
        try {
            Check npm.cmd @('test')
            Check npm.cmd @('run','lint')
            Check .\node_modules\.bin\prettier.cmd @('--check','src','index.html','vite.config.ts')
            Check npm.cmd @('run','build')
        } finally { Pop-Location }
        Check node @('scripts/desktop.mjs','cargo','fmt','--check')
        Check node @('scripts/desktop.mjs','cargo','check','--locked')
        Check node @('scripts/desktop.mjs','cargo','test','--locked')
        Check node @('scripts/desktop.mjs','cargo','clippy','--locked','--all-targets','--','-D','warnings')
    }
    Push-Location backend
    try {
        Check .\.venv\Scripts\python.exe @('-m','benchmarks.phase02','prepare',$dir)
    } finally { Pop-Location }
    & .\tests\desktop.ps1 -Evidence $dir -Audit startup
    foreach ($stage in 'create','restore','workload','limits','protect','recover') {
        & .\tests\desktop.ps1 -Evidence $dir -Audit $stage -Viewer
    }
    Push-Location backend
    try {
        Check .\.venv\Scripts\python.exe @('-m','benchmarks.phase02','compare',$dir)
    } finally { Pop-Location }
} finally { Pop-Location }

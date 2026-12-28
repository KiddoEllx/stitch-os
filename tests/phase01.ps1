# Run from the repository root in an interactive Windows session.
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Join-Path $PSScriptRoot '..\backend')
try {
    & .\.venv\Scripts\python.exe -m benchmarks.phase01
    if ($LASTEXITCODE) { throw "Phase 01 verification failed ($LASTEXITCODE)" }
} finally {
    Pop-Location
}

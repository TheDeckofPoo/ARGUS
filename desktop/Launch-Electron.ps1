# ARGUS — Electron launcher
$ErrorActionPreference = "Stop"
$desktopDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $desktopDir

Write-Host ''
Write-Host '========================================' -ForegroundColor Cyan
Write-Host '  ARGUS — Live PLC Supervisor' -ForegroundColor Cyan
Write-Host '  PE chatter · tracking · advisories' -ForegroundColor Cyan
Write-Host '========================================' -ForegroundColor Cyan
Write-Host ''

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host 'ERROR: npm not found. Install Node.js from https://nodejs.org/' -ForegroundColor Red
    pause
    exit 1
}

if (-not (Test-Path (Join-Path $desktopDir 'node_modules\electron'))) {
    Write-Host 'INSTALL: Electron…' -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'npm install failed' -ForegroundColor Red
        pause
        exit 1
    }
}

Write-Host 'START: ARGUS' -ForegroundColor Green
npx electron .

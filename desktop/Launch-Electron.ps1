# ARGUS — Electron launcher
$ErrorActionPreference = "Stop"
$desktopDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $desktopDir
Set-Location $desktopDir

Write-Host ''
Write-Host '========================================' -ForegroundColor Cyan
Write-Host '  ARGUS — Live PLC Supervisor' -ForegroundColor Cyan
Write-Host '  PE chatter · tracking · advisories' -ForegroundColor Cyan
Write-Host '========================================' -ForegroundColor Cyan
Write-Host ''

# Load KEY=VALUE from ARGUS\.env (does not override vars already set in this shell)
function Import-ArgusDotEnv([string]$Path) {
    if (-not (Test-Path $Path)) { return }
    Get-Content $Path | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith('#')) { return }
        $eq = $line.IndexOf('=')
        if ($eq -le 0) { return }
        $key = $line.Substring(0, $eq).Trim()
        $val = $line.Substring($eq + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            $val = $val.Substring(1, $val.Length - 2)
        }
        if ([string]::IsNullOrWhiteSpace($key) -or [string]::IsNullOrWhiteSpace($val)) { return }
        $prev = [Environment]::GetEnvironmentVariable($key, 'Process')
        if ([string]::IsNullOrWhiteSpace($prev)) {
            Set-Item -Path "Env:$key" -Value $val
        }
    }
}
Import-ArgusDotEnv (Join-Path $repoRoot '.env')
Import-ArgusDotEnv (Join-Path $desktopDir '.env')

if ($env:XAI_API_KEY) {
    Write-Host 'SpaceXAI: XAI_API_KEY loaded' -ForegroundColor Green
} else {
    Write-Host 'SpaceXAI: no XAI_API_KEY — Explain will use heuristic coach text' -ForegroundColor Yellow
    Write-Host '  Add key to C:\dev\worktree\ARGUS\.env  (see .env.example)' -ForegroundColor DarkYellow
}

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

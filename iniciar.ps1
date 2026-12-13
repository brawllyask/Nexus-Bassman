# Iniciar Concentrador de URLs no PowerShell
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "        CONCENTRADOR DE URLs & FAVORITOS" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

Write-Host "[1/2] Verificando dependencias..." -ForegroundColor Yellow
python -m pip install -r requirements.txt --quiet

Write-Host "[2/2] Abrindo navegador e iniciando servidor..." -ForegroundColor Green
Start-Process "http://localhost:8000"

python app.py

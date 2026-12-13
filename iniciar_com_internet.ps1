# Iniciar Concentrador de URLs com Cloudflare Tunnel (Acesso Web Seguro)
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "   CONCENTRADOR DE URLs - ACESSO LOCAL + INTERNET       " -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# 1. Iniciar o servidor Python FastAPI em segundo plano
Write-Host "[1/3] Iniciando servidor FastAPI local..." -ForegroundColor Yellow
$PythonProcess = Start-Process python -ArgumentList "app.py" -PassThru -WindowStyle Minimized

# Esperar 2 segundos para o servidor subir
Start-Sleep -Seconds 2

# 2. Iniciar o Cloudflare Tunnel
Write-Host "[2/3] Conectando ao Cloudflare Tunnel..." -ForegroundColor Yellow
$Cloudflared = ".\cloudflared.exe"

if (-not (Test-Path $Cloudflared)) {
    Write-Host "ERRO: cloudflared.exe nao encontrado nesta pasta!" -ForegroundColor Red
    pause
    exit
}

# Criar arquivo temporário de log para capturar a URL do tunnel
$LogFile = [System.IO.Path]::GetTempFileName()
$TunnelProcess = Start-Process -FilePath $Cloudflared -ArgumentList "tunnel --url http://127.0.0.1:8000" -RedirectStandardError $LogFile -PassThru -WindowStyle Hidden

Write-Host "[3/3] Aguardando geracao do link seguro HTTPS..." -ForegroundColor Yellow

$PublicUrl = $null
$Timeout = 20
$Elapsed = 0

while (-not $PublicUrl -and $Elapsed -lt $Timeout) {
    Start-Sleep -Seconds 1
    $Elapsed++
    if (Test-Path $LogFile) {
        $Content = Get-Content $LogFile -Raw -ErrorAction SilentlyContinue
        if ($Content -match 'https://[a-zA-Z0-9-]+\.trycloudflare\.com') {
            $PublicUrl = $Matches[0]
        }
    }
}

Write-Host ""
if ($PublicUrl) {
    Write-Host "========================================================" -ForegroundColor Green
    Write-Host " 🎉 SEU CONCENTRADOR DE URLs ESTA ONLINE NA INTERNET!   " -ForegroundColor Green
    Write-Host "========================================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "👉 Link Publico HTTPS (Acesse do Celular ou de Qualquer Lugar):" -ForegroundColor Cyan
    Write-Host "   $PublicUrl" -ForegroundColor Yellow -NoNewline
    Write-Host "  (Copiado para a Area de Transferencia!)" -ForegroundColor Green
    Write-Host ""
    Write-Host "👉 Link Local (No seu computador):" -ForegroundColor Cyan
    Write-Host "   http://localhost:8000" -ForegroundColor White
    Write-Host ""
    Write-Host "--------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host "Pressione qualquer tecla ou feche esta janela para encerrar o servidor e o tunel." -ForegroundColor DarkGray
    
    # Copiar para a área de transferência
    try {
        Set-Clipboard -Value $PublicUrl
    } catch {}

    # Abrir link local no navegador padrão
    Start-Process "http://localhost:8000"
} else {
    Write-Host "Nao foi possivel capturar a URL automaticamente em tempo hábil." -ForegroundColor Red
    Write-Host "Verifique os logs em: $LogFile" -ForegroundColor Yellow
}

# Aguardar encerramento
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")

# Encerrar processos
Write-Host "`nEncerrando servidor e tunel..." -ForegroundColor Yellow
if ($TunnelProcess -and -not $TunnelProcess.HasExited) { Stop-Process -Id $TunnelProcess.Id -Force -ErrorAction SilentlyContinue }
if ($PythonProcess -and -not $PythonProcess.HasExited) { Stop-Process -Id $PythonProcess.Id -Force -ErrorAction SilentlyContinue }
Remove-Item $LogFile -Force -ErrorAction SilentlyContinue
Write-Host "Finalizado com sucesso." -ForegroundColor Green

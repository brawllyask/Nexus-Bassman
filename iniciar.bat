@echo off
chcp 65001 > nul
title Concentrador de URLs - Servidor Local

echo ========================================================
echo         CONCENTRADOR DE URLs & FAVORITOS
echo ========================================================
echo.
echo [1/2] Verificando dependencias...
python -m pip install -r requirements.txt --quiet

echo [2/2] Iniciando aplicacao FastAPI em http://localhost:8000...
echo.
echo Pressione Ctrl+C para encerrar o servidor a qualquer momento.
echo.

start http://localhost:8000
python app.py

pause

@echo off
chcp 65001 > nul
title Concentrador de URLs - Web + Cloudflare Tunnel

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar_com_internet.ps1"

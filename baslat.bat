@echo off
title AKKOR 3D - Koyun Takip ve Pedigri Sistemi
set PATH=C:\Program Files\nodejs;%PATH%
cd /d "%~dp0"
echo [AKKOR 3D] Sunucu baslatiliyor...
start "" http://localhost:3001
node dist/server/index.js
pause

@echo off
title AKKOR 3D Sunucusunu Kapat
echo [AKKOR 3D] Arka plandaki sunucu durduruluyor...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*akkor*dist*server*index.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo [AKKOR 3D] Sunucu kapatildi.
timeout /t 2 >nul

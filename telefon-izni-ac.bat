@echo off
title AKKOR 3D - Telefon Wi-Fi Baglanti Izni
echo [AKKOR 3D] Telefonun ayni Wi-Fi agindan bilgisayara baglanabilmesi icin 3001 portu aciliyor...
powershell -NoProfile -Command "Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile -Command New-NetFirewallRule -DisplayName \"AKKOR 3D Telefon Esitleme (TCP 3001)\" -Direction Inbound -Protocol TCP -LocalPort 3001 -Action Allow -Profile Any -ErrorAction SilentlyContinue'"
echo [AKKOR 3D] Islem tamamlandi! Artik telefonunuzla QR kodu okutup canli esitleme yapabilirsiniz.
pause

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$stageRoot = Join-Path $projectRoot 'release\AKKOR-3D'
$zipPath = Join-Path $projectRoot 'AKKOR-3D-Portable.zip'
$nodeExe = 'C:\Program Files\nodejs\node.exe'

if (-not (Test-Path $nodeExe)) {
  throw "Node.exe bulunamadi: $nodeExe"
}

Write-Host '[1/5] Temiz dagitim klasoru hazirlaniyor...'
if (Test-Path $stageRoot) { Remove-Item $stageRoot -Recurse -Force }
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
New-Item -ItemType Directory -Path $stageRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stageRoot 'runtime') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stageRoot 'public') -Force | Out-Null

Write-Host '[2/5] Uygulama dosyalari ve gomulu Node.js kopyalaniyor...'
Copy-Item (Join-Path $projectRoot 'AKKOR-3D.exe') -Destination $stageRoot
Copy-Item (Join-Path $projectRoot 'dist') -Destination (Join-Path $stageRoot 'dist') -Recurse
Copy-Item (Join-Path $projectRoot 'public\akkor.ico') -Destination (Join-Path $stageRoot 'public\akkor.ico')
Copy-Item $nodeExe -Destination (Join-Path $stageRoot 'runtime\node.exe')

Write-Host '[3/5] Sadece sunucu calisma paketleri kuruluyor (minimum boyut)...'
$runtimePkg = @{
  name = 'akkor-3d-portable'
  version = '1.0.0'
  private = $true
  type = 'module'
  dependencies = @{
    cors = '^2.8.5'
    'dejavu-fonts-ttf' = '^2.37.3'
    express = '^5.1.0'
    jimp = '^1.6.0'
    multer = '^2.0.0'
    pdfkit = '^0.16.0'
    qrcode = '^1.5.4'
  }
} | ConvertTo-Json -Depth 4
Set-Content -Path (Join-Path $stageRoot 'package.json') -Value $runtimePkg -Encoding UTF8

Push-Location $stageRoot
try {
  $env:PATH = "C:\Program Files\nodejs;$env:PATH"
  & npm.cmd install --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm install basarisiz oldu.' }
} finally {
  Pop-Location
}

Write-Host '[4/5] Yardimci kisayol ve kullanim dosyalari olusturuluyor...'

$stopBat = @"
@echo off
title AKKOR 3D Sunucusunu Kapat
echo [AKKOR 3D] Arka plandaki sunucu durduruluyor...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { `$_.CommandLine -like '*dist*server*index.js*' } | ForEach-Object { Stop-Process -Id `$_.ProcessId -Force }"
echo [AKKOR 3D] Sunucu kapatildi.
timeout /t 2 >nul
"@
Set-Content -Path (Join-Path $stageRoot 'Sunucuyu-Kapat.bat') -Value $stopBat -Encoding ASCII

$shortcutBat = @"
@echo off
title AKKOR 3D Masaustu Kisayolu
echo Masaustune AKKOR 3D kisayolu olusturuluyor...
powershell -NoProfile -Command "`$ws = New-Object -ComObject WScript.Shell; `$desktop = [Environment]::GetFolderPath('Desktop'); `$sc = `$ws.CreateShortcut((Join-Path `$desktop 'AKKOR 3D.lnk')); `$sc.TargetPath = Join-Path '%~dp0' 'AKKOR-3D.exe'; `$sc.WorkingDirectory = '%~dp0'; `$sc.IconLocation = Join-Path '%~dp0' 'public\akkor.ico'; `$sc.Description = 'AKKOR 3D - Koyun Takip ve Pedigri Sistemi'; `$sc.Save()"
echo Tamamlandi! Masaustunuzde 'AKKOR 3D' simgesi olusturuldu.
timeout /t 3 >nul
"@
Set-Content -Path (Join-Path $stageRoot 'Masaustune-Kisayol-Ekle.bat') -Value $shortcutBat -Encoding ASCII

$firewallBat = @"
@echo off
title AKKOR 3D Telefon / Tablet Wi-Fi Izni
echo Ayni Wi-Fi agindaki telefon/tabletten baglanabilmek icin 3001 portuna izin veriliyor...
netsh advfirewall firewall delete rule name="AKKOR 3D (Port 3001)" >nul 2>&1
netsh advfirewall firewall add rule name="AKKOR 3D (Port 3001)" dir=in action=allow protocol=TCP localport=3001
if %ERRORLEVEL% EQU 0 (
  echo [TAMAM] Wi-Fi erisim izni acildi. Ayarlar'daki QR kodu telefondan okutabilirsiniz.
) else (
  echo [BILGI] Lutfen bu dosyaya SAG TIKLAYIP "Yonetici olarak calistir" secin.
)
pause
"@
Set-Content -Path (Join-Path $stageRoot 'Telefon-WiFi-Izni-Ac.bat') -Value $firewallBat -Encoding ASCII

$readmeTxt = @"
====================================================================
  AKKOR 3D - 3 Boyutlu Koyun Takip & Profesyonel Pedigri Sistemi
  Tasinabilir Windows Surumu (Kurulum / Node.js Gerektirmez)
====================================================================

NASIL CALISTIRILIR?
1. Bu ZIP dosyasini once bir klasore cikarin:
   (ZIP dosyasina sag tiklayin -> "Tumunu Ayikla" deyin)
2. Cikan "AKKOR-3D" klasorunu acin ve "AKKOR-3D.exe" dosyasina
   cift tiklayin.
3. Uygulama otomatik olarak acilacaktir. Hicbir ek program
   kurmaniza gerek yoktur.

ILK KULLANIM (KENDI HESABINIZ VE CIFTLIGINIZ ICIN):
- Ilk acilista kendi KULLANICI ADINIZI, SIFRENIZI ve ciftlik
  adinizi olusturma ekrani acilir. Her bilgisayar kendi bagimsiz
  kullanici adi ve sifresiyle korunur.
- Istediginiz zaman sag ustteki kullanici simgesinden cikis
  yapabilir, baska kullanici hesabi acabilir veya Ayarlar'dan
  sifrenizi degistirebilirsiniz.
- Ornek suruyu temizleyip kendi hayvanlarinizi sifirdan girmek
  icin Ayarlar -> "Verileri Temizle" butonunu kullanabilirsiniz.
- Tum verileriniz ve fotograflariniz bu klasorun icindeki "data"
  klasorunde saklanir (baska bilgisayara tasiyabilir veya
  Ayarlar -> "Tam Yedek Indir (.json)" ile yedekleyebilirsiniz).

YARDIMCI DOSYALAR:
- Masaustune-Kisayol-Ekle.bat : Masaustune AKKOR 3D ikonu ekler.
- Sunucuyu-Kapat.bat          : Arka plan sunucusunu kapatir.
- Telefon-WiFi-Izni-Ac.bat    : Ayni Wi-Fi'deki telefon/tabletten
                                baglanmak icin izin acar (Sag tik
                                -> Yonetici olarak calistir).
"@
Set-Content -Path (Join-Path $stageRoot 'BENI-OKU.txt') -Value $readmeTxt -Encoding UTF8

Write-Host '[5/5] AKKOR-3D-Portable.zip paketi olusturuluyor...'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  (Join-Path $projectRoot 'release'),
  $zipPath,
  [System.IO.Compression.CompressionLevel]::Optimal,
  $false
)

$zipInfo = Get-Item $zipPath
Write-Host ("TAMAMLANDI: {0} ({1:N1} MB)" -f $zipInfo.FullName, ($zipInfo.Length / 1MB))

# AKKOR 3D — 3 Boyutlu Koyun Takip & Profesyonel Pedigri Sistemi

Küçükbaş hayvancılık işletmeleri için geliştirilmiş; **merkezde etkileşimli 3 boyutlu koyun modeli**, **fotoğraftan otomatik 3D model oluşturma**, **aşı & kilo takibi** ve **resmi sertifika standardında profesyonel Pedigri PDF oluşturma** uygulaması.

## Hızlı Başlatma

### Tek Tıkla Başlatma (Windows)
Klasör içindeki **`baslat.bat`** dosyasına çift tıklayın. Sunucu başlar ve tarayıcı otomatik olarak `http://localhost:3001` adresinde açılır.

### Terminal ile Geliştirme Modu
```powershell
npm run dev
```
- Web Arayüzü: `http://localhost:5173`
- API Sunucusu: `http://localhost:3001`

### Üretim Derlemesi ve Testler
```powershell
npm run build
npm test
npm start
```

## Başlıca Özellikler
- **Orta 3D Koyun Sahnesi:** 360° döndürülebilir, tıklanabilir bilgi noktalarına (küpe, kilo, aşı durumu) sahip interaktif 3D koyun modeli. Hayvanın ırkına, kilosuna, vücut kondisyon skoruna, yağlı/ince kuyruğuna, boynuz yapısına ve fotoğrafından analiz edilen yün/yüz rengine göre anında şekillenir.
- **Fotoğraftan Otomatik 3D Model (Hibrit AI):** Telefon kamerasından veya bilgisayardan 1–4 fotoğraf yüklendiğinde anında renk/doku analizi yapılır; **Ayarlar** menüsünden **Tripo3D**, **Meshy** veya **HuggingFace TRELLIS** API anahtarı eklendiğinde gerçek 3D `.glb` mesh otomatik üretilip ortadaki sahnede aktif edilir. Ayrıca hazır `.glb` / `.gltf` 3D taramaları da yüklenebilir.
- **Profesyonel Pedigri PDF Sertifikası:** A4 Yatay resmi sertifika formatında; çiftlik logosu, doğrulama QR kodu, hayvan fotoğrafı, 3D model görüntüsü, 3 nesil vektörel soyağacı şeması, canlı ağırlık gelişim grafiği, aşı geçmişi ve yetiştirici/veteriner imza alanları içerir.
- **Aşı & Kilo Takibi:** Türkiye küçükbaş aşı şablonları, geciken/yaklaşan aşı uyarıları, toplu sürü aşılama, Recharts büyüme eğrisi ve Günlük Canlı Ağırlık Artışı (GCAA g/gün) hesaplayıcısı.
- **Çoklu Cihaz Anlık Eşleme (Telefon + Tablet + PC):** SSE canlı yayın + uyandırma eşitlemesi sayesinde bir cihazda yapılan değişiklik diğer cihazlara anında yansır.
- **Bulut (Cloud) ve Docker Hazır:** `Dockerfile`, `railway.json` ve `render.yaml` ile 7/24 bulut kurulumu destekler. İsteğe bağlı `AKKOR_ACCESS_PIN` ortam değişkeni ile çiftlik giriş şifresi etkinleştirilebilir; Ayarlar menüsünden tek tıkla `.json` tam yedek indirilip geri yüklenebilir.

## Bulut Ortam Değişkenleri (Opsiyonel)
- `PORT`: Sunucu portu (varsayılan `3001`)
- `AKKOR_DATA_DIR`: Kalıcı SQLite veritabanı ve yükleme klasörü (Docker/Cloud için `/data`)
- `AKKOR_ACCESS_PIN`: Ayarlandığında uygulamayı çiftlik giriş şifresi (PIN) ile korur

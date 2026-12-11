import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CloudDownload,
  CloudUpload,
  DatabaseBackup,
  KeyRound,
  Loader2,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import type { AuthUser, FarmSettings } from '../../types/sheep';

interface SettingsModalProps {
  settings: FarmSettings;
  currentUser?: AuthUser | null;
  onClose: () => void;
  onSaved: (updated: FarmSettings) => void;
  onDataReset: () => Promise<void>;
}

export function SettingsModal({
  settings,
  currentUser = null,
  onClose,
  onSaved,
  onDataReset,
}: SettingsModalProps) {
  const [form, setForm] = useState<FarmSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [netInfo, setNetInfo] = useState<{
    mobile_url: string;
    is_cloud?: boolean;
    qr_data_url: string;
  } | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMessage, setPwdMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api.getNetworkInfo().then(setNetInfo).catch(() => {});
  }, []);

  const handleTestAi = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const res = await api.testAiProvider(form);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Bağlantı testi başarısız.',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateSettings(form);
      onSaved(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file?: File) => {
    if (!file) return;
    const res = await api.uploadFarmLogo(file);
    const updated = { ...form, farm_logo_path: res.farm_logo_path };
    setForm(updated);
    onSaved(updated);
  };

  const handleClearDemo = async () => {
    if (!window.confirm('Tüm mevcut hayvan, aşı ve kilo kayıtları silinecek. Emin misiniz?')) return;
    await api.clearDemoData();
    await onDataReset();
    onClose();
  };

  const handleRestoreDemo = async () => {
    if (!window.confirm('Örnek 3 nesil Türk damızlık sürüsü geri yüklensin mi?')) return;
    await api.restoreDemoData();
    await onDataReset();
    onClose();
  };

  const handleChangePassword = async () => {
    if (!currentPwd || newPwd.length < 4) {
      setPwdMessage({ ok: false, text: 'Mevcut şifre ve en az 4 karakterli yeni şifre girin.' });
      return;
    }
    setPwdSaving(true);
    setPwdMessage(null);
    try {
      await api.changePassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setPwdMessage({ ok: true, text: 'Şifreniz başarıyla güncellendi!' });
    } catch (err) {
      setPwdMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Şifre değiştirilemedi.',
      });
    } finally {
      setPwdSaving(false);
    }
  };

  const handleRestoreBackupFile = async (file?: File) => {
    if (!file) return;
    if (
      !window.confirm(
        'Seçilen yedek dosyası yüklenecek ve mevcut kayıtların yerine geçecek. Devam edilsin mi?'
      )
    ) {
      if (backupInputRef.current) backupInputRef.current.value = '';
      return;
    }
    setRestoringBackup(true);
    setBackupMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await api.restoreBackup(parsed);
      const latestSettings = await api.getSettings();
      setForm(latestSettings);
      onSaved(latestSettings);
      await onDataReset();
      setBackupMessage({
        ok: true,
        text: `Yedek başarıyla yüklendi (${res.sheep_count} koyun + tüm fotoğraf, aşı ve kilo kayıtları).`,
      });
    } catch (err) {
      setBackupMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Yedek dosyası okunamadı veya yüklenemedi.',
      });
    } finally {
      setRestoringBackup(false);
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSave}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h3 className="text-base font-bold text-white">İşletme, Pedigri PDF & 3D AI Ayarları</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[72vh] overflow-y-auto p-5 space-y-5">
          {/* Farm Branding for Official Pedigree PDF */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <Building2 className="h-4 w-4" />
              Çiftlik Bilgileri & Pedigri Sertifika Kimliği
            </h4>

            <div className="flex items-center gap-3 pb-1">
              {form.farm_logo_path ? (
                <img
                  src={form.farm_logo_path}
                  alt="Logo"
                  className="h-12 w-12 rounded-xl border border-emerald-500/40 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-500">
                  LOGO
                </div>
              )}
              <div>
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Çiftlik Logosu Yükle
                </button>
                <p className="mt-1 text-[10px] text-slate-500">
                  Pedigri PDF belgesinin sol üst köşesinde resmi mühür olarak yer alır.
                </p>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleLogoUpload(e.target.files?.[0])}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Çiftlik / İşletme Adı</span>
                <input
                  type="text"
                  value={form.farm_name}
                  onChange={(e) => setForm({ ...form, farm_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Resmi İşletme No</span>
                <input
                  type="text"
                  value={form.farm_code}
                  onChange={(e) => setForm({ ...form, farm_code: e.target.value })}
                  className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-amber-200"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Konum (İl / İlçe)</span>
                <input
                  type="text"
                  value={form.farm_location}
                  onChange={(e) => setForm({ ...form, farm_location: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">İşletme Sahibi / Yetiştirici</span>
                <input
                  type="text"
                  value={form.farm_owner}
                  onChange={(e) => setForm({ ...form, farm_owner: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Sorumlu Veteriner Hekim</span>
                <input
                  type="text"
                  value={form.veterinarian_name}
                  onChange={(e) => setForm({ ...form, veterinarian_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Veteriner Ruhsat / Oda No</span>
                <input
                  type="text"
                  value={form.veterinarian_license}
                  onChange={(e) => setForm({ ...form, veterinarian_license: e.target.value })}
                  className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
          </div>

          {/* Hybrid Photo-to-3D AI Provider Settings */}
          <div className="space-y-3 rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-4">
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
              <Sparkles className="h-4 w-4" />
              Fotoğraftan Otomatik 3D Model Motoru (Hibrit AI)
            </h4>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-300">Aktif 3D Dönüştürme Sağlayıcısı</span>
              <select
                value={form.ai_provider}
                onChange={(e) =>
                  setForm({ ...form, ai_provider: e.target.value as FarmSettings['ai_provider'] })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="parametric">
                  Yerel Parametrik + Fotoğraf Renk Analizi (Ücretsiz, Anında, İnternet Gerekmez)
                </option>
                <option value="tripo3d">
                  Tripo3D API (1-4 Fotoğraftan Gerçekçi 3D .GLB — Çoklu Açı Destekli)
                </option>
                <option value="meshy">Meshy AI API (Fotoğraftan PBR Dokulu 3D .GLB)</option>
                <option value="huggingface">
                  HuggingFace Space (TRELLIS / TripoSR Açık Kaynak 3D)
                </option>
              </select>
            </label>

            {form.ai_provider === 'tripo3d' && (
              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Tripo3D API Anahtarı (tsk_...)</span>
                  <input
                    type="password"
                    value={form.tripo_api_key}
                    onChange={(e) => setForm({ ...form, tripo_api_key: e.target.value })}
                    placeholder="tsk_..."
                    className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </label>
                <p className="text-[10px] text-slate-400">
                  Ücretsiz deneme anahtarı:{' '}
                  <a
                    href="https://platform.tripo3d.ai/api-keys"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline"
                  >
                    platform.tripo3d.ai/api-keys
                  </a>
                </p>
              </div>
            )}

            {form.ai_provider === 'meshy' && (
              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Meshy API Anahtarı (msy_...)</span>
                  <input
                    type="password"
                    value={form.meshy_api_key}
                    onChange={(e) => setForm({ ...form, meshy_api_key: e.target.value })}
                    placeholder="msy_..."
                    className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </label>
                <p className="text-[10px] text-slate-400">
                  API anahtarı:{' '}
                  <a
                    href="https://app.meshy.ai/api-keys"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline"
                  >
                    app.meshy.ai/api-keys
                  </a>
                </p>
              </div>
            )}

            {form.ai_provider === 'huggingface' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, hf_space_url: 'https://microsoft-trellis-2.hf.space' })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                      form.hf_space_url.includes('microsoft-trellis-2')
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    Microsoft TRELLIS.2 (Tam Renkli Göz+Yün PBR)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, hf_space_url: 'https://dylanebert-hunyuan3d-2-1.hf.space' })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                      form.hf_space_url.includes('dylanebert')
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    Hunyuan3D-2.1 (Tam Renkli PBR)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, hf_space_url: 'https://frogleo-image-to-3d.hf.space' })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                      form.hf_space_url.includes('frogleo')
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    Hunyuan3D Turbo (En Hızlı 12 sn)
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">HF Space URL</span>
                    <input
                      type="text"
                      value={form.hf_space_url}
                      onChange={(e) => setForm({ ...form, hf_space_url: e.target.value })}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">
                      HuggingFace Token (Opsiyonel — Daha Yüksek Kota)
                    </span>
                    <input
                      type="password"
                      value={form.hf_api_token}
                      onChange={(e) => setForm({ ...form, hf_api_token: e.target.value })}
                      placeholder="hf_..."
                      className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={testingAi}
                onClick={handleTestAi}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
              >
                {testingAi && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Bağlantıyı Test Et</span>
              </button>
              {testResult && (
                <span
                  className={`text-[11px] font-medium ${
                    testResult.ok ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {testResult.message}
                </span>
              )}
            </div>
          </div>

          {/* Mobile / Phone Quick Connect QR Code */}
          {netInfo && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="flex-1 min-w-[200px] space-y-1">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <Smartphone className="h-4 w-4" />
                  {netInfo.is_cloud
                    ? 'Telefon / Tabletten 7/24 Aç (Bulut Adresi)'
                    : 'Telefondan Aç & Ana Ekrana Kur (Wi-Fi)'}
                </h4>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {netInfo.is_cloud
                    ? 'Telefon veya tabletinizin kamerasıyla QR kodu okutarak internetin olduğu her yerden (4G/5G/Wi-Fi) 7/24 bağlanıp Ana Ekrana ekleyebilirsiniz.'
                    : 'Aynı Wi-Fi ağındaki telefonunuzun kamerasıyla QR kodu okutun. Açılan sayfada "Uygulamayı Yükle" veya "Ana Ekrana Ekle" diyerek telefonunuza uygulama ikonu olarak kurabilirsiniz.'}
                </p>
                <div className="font-mono-tag inline-block rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-emerald-300">
                  {netInfo.mobile_url}
                </div>
              </div>
              <img
                src={netInfo.qr_data_url}
                alt="Telefon Bağlantı QR Kodu"
                className="h-24 w-24 rounded-xl border border-emerald-500/40 bg-white p-1"
              />
            </div>
          )}

          {/* Portable Backup & Cloud Migration */}
          <div className="space-y-2.5 rounded-xl border border-amber-500/25 bg-amber-950/15 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                  <DatabaseBackup className="h-4 w-4 text-amber-400" />
                  Veri Yedekleme & Buluta Aktarım
                </div>
                <div className="text-[11px] text-slate-400">
                  Tüm koyunları, fotoğrafları, aşı ve kilo kayıtlarını tek bir .json dosyası olarak
                  indirip Bulut sunucuya veya başka bilgisayara aktarabilirsiniz.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={api.getBackupDownloadUrl()}
                  download
                  className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  Tam Yedek İndir (.json)
                </a>
                <button
                  type="button"
                  disabled={restoringBackup}
                  onClick={() => backupInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {restoringBackup ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" />
                  )}
                  Yedek Yükle (.json)
                </button>
                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => handleRestoreBackupFile(e.target.files?.[0])}
                />
              </div>
            </div>
            {backupMessage && (
              <div
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                  backupMessage.ok
                    ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {backupMessage.text}
              </div>
            )}
          </div>

          {/* User Account & Password Change */}
          {currentUser && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                  <KeyRound className="h-4 w-4 text-emerald-400" />
                  Hesap & Şifre Değiştir ({currentUser.username})
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  placeholder="Mevcut şifre"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="Yeni şifre (en az 4 krk.)"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={pwdSaving}
                  onClick={handleChangePassword}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {pwdSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Şifreyi Güncelle
                </button>
              </div>
              {pwdMessage && (
                <div
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    pwdMessage.ok
                      ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                      : 'border border-rose-500/30 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {pwdMessage.text}
                </div>
              )}
            </div>
          )}

          {/* Demo Data Management */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div>
              <div className="text-xs font-bold text-slate-200">Örnek Sürü Verisi Yönetimi</div>
              <div className="text-[11px] text-slate-400">
                Kendi sürünüzü sıfırdan girmek için demo kayıtlarını tek tıkla temizleyebilirsiniz.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRestoreDemo}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Demo Yükle
              </button>
              <button
                type="button"
                onClick={handleClearDemo}
                className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Verileri Temizle
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            Kapat
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : saved ? (
              <Check className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{saved ? 'Kaydedildi' : 'Ayarları Kaydet'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

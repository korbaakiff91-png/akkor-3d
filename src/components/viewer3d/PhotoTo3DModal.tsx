import { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileUp,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import type { FarmSettings, ModelJob, Sheep } from '../../types/sheep';

interface PhotoTo3DModalProps {
  sheep: Sheep;
  settings: FarmSettings | null;
  onClose: () => void;
  onJobStarted: (job: ModelJob) => void;
  onRefresh: () => Promise<void>;
}

interface PendingPhoto {
  file: File;
  preview: string;
  angle: 'front' | 'left' | 'right' | 'back' | 'profile';
}

const ANGLE_OPTIONS: Array<{ value: PendingPhoto['angle']; label: string }> = [
  { value: 'profile', label: 'Genel / Profil' },
  { value: 'front', label: 'Ön Açı' },
  { value: 'left', label: 'Sol Yan' },
  { value: 'right', label: 'Sağ Yan' },
  { value: 'back', label: 'Arka / Kuyruk' },
];

export function PhotoTo3DModal({
  sheep,
  settings,
  onClose,
  onJobStarted,
  onRefresh,
}: PhotoTo3DModalProps) {
  const defaultProvider = (): 'huggingface' | 'tripo3d' | 'meshy' | 'parametric' => {
    if (settings?.ai_provider === 'tripo3d' && settings.has_tripo_key) return 'tripo3d';
    if (settings?.ai_provider === 'meshy' && settings.has_meshy_key) return 'meshy';
    if (settings?.ai_provider === 'parametric') return 'parametric';
    return 'huggingface';
  };

  const [mode, setMode] = useState<'photo' | 'glb'>('photo');
  const [selectedProvider, setSelectedProvider] = useState<
    'huggingface' | 'tripo3d' | 'meshy' | 'parametric'
  >(defaultProvider);
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [generatingExisting, setGeneratingExisting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const defaultAngles: PendingPhoto['angle'][] = ['profile', 'left', 'right', 'front', 'back'];
    const next: PendingPhoto[] = [];
    Array.from(fileList)
      .slice(0, 4 - pending.length)
      .forEach((file, idx) => {
        next.push({
          file,
          preview: URL.createObjectURL(file),
          angle: defaultAngles[(pending.length + idx) % defaultAngles.length],
        });
      });
    setPending((prev) => [...prev, ...next]);
    setError(null);
  };

  const handleJobResponse = (
    job: ModelJob | null,
    colorAnalysis?: { coat_color_hex: string; face_color_hex: string } | null
  ) => {
    if (!job) return;
    onJobStarted(job);
    if (job.status === 'failed') {
      setError(job.error_message || '3D yapay zeka üretimi başlatılamadı.');
      return;
    }
    if (job.provider === 'parametric') {
      setSuccessMsg(
        `Fotoğraflar analiz edildi! Yün (${colorAnalysis?.coat_color_hex || '-'}) ve yüz renk tonları 3D modele uygulandı.`
      );
    } else {
      const label =
        job.provider === 'huggingface'
          ? 'HuggingFace Microsoft TRELLIS'
          : job.provider === 'tripo3d'
          ? 'Tripo3D'
          : 'Meshy AI';
      setSuccessMsg(
        `${label} fotogerçekçi 3D (.GLB) üretimi başlatıldı (~30-60 sn)! İlerlemeyi ortadaki 3D sahneden canlı takip edebilirsiniz; tamamlanınca gerçek 3D koyun otomatik açılır.`
      );
    }
  };

  const handleUploadAndConvert = async () => {
    if (pending.length === 0) {
      setError('Lütfen en az 1 hayvan fotoğrafı çekin veya seçin.');
      return;
    }
    setUploading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.uploadPhotosAndGenerate3D(
        sheep.id,
        pending.map((p) => p.file),
        pending.map((p) => p.angle),
        { autoGenerate3D: true, provider: selectedProvider }
      );
      await onRefresh();
      handleJobResponse(res.model_job, res.color_analysis);
      setPending([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fotoğraf yükleme başarısız.');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerateFromExisting = async () => {
    if (sheep.photos.length === 0) {
      setError('Önce en az 1 hayvan fotoğrafı yüklemelisiniz.');
      return;
    }
    setGeneratingExisting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.triggerModel3D(sheep.id, selectedProvider);
      await onRefresh();
      handleJobResponse(res.job, res.colorAnalysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : '3D üretim başlatılamadı.');
    } finally {
      setGeneratingExisting(false);
    }
  };

  const handleGlbUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await api.uploadGlbModel(sheep.id, file);
      await onRefresh();
      setSuccessMsg('3D .GLB model başarıyla yüklendi ve ortadaki sahnede aktif edildi!');
    } catch (err) {
      setError(err instanceof Error ? err.message : '3D model dosyası yüklenemedi.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteExistingPhoto = async (photoId: string) => {
    try {
      await api.deletePhoto(sheep.id, photoId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fotoğraf silinemedi.');
    }
  };

  const providers: Array<{
    id: 'huggingface' | 'tripo3d' | 'meshy' | 'parametric';
    title: string;
    subtitle: string;
    badge: string;
    disabled?: boolean;
  }> = [
    {
      id: 'huggingface',
      title: 'HuggingFace AI 3D',
      subtitle: 'Ücretsiz Hunyuan3D-2.1 / TripoSG (otomatik arka plan silmeli .GLB)',
      badge: 'Ücretsiz AI',
    },
    {
      id: 'tripo3d',
      title: 'Tripo3D API',
      subtitle: settings?.has_tripo_key
        ? 'API anahtarı bağlı — En hızlı & yüksek kalite'
        : 'Ayarlar’dan tsk_... anahtarı gerekir',
      badge: settings?.has_tripo_key ? 'Hazır' : 'Anahtar Gerekli',
      disabled: !settings?.has_tripo_key,
    },
    {
      id: 'meshy',
      title: 'Meshy AI API',
      subtitle: settings?.has_meshy_key
        ? 'API anahtarı bağlı — PBR dokulu .GLB'
        : 'Ayarlar’dan msy_... anahtarı gerekir',
      badge: settings?.has_meshy_key ? 'Hazır' : 'Anahtar Gerekli',
      disabled: !settings?.has_meshy_key,
    },
    {
      id: 'parametric',
      title: 'Yerel Parametrik',
      subtitle: 'Çevrimdışı anında yün/yüz renk analizi',
      badge: 'Anlık',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              Fotoğraftan Birebir Fotogerçekçi 3D — {sheep.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Hayvan fotoğrafını gerçek 3 boyutlu dokulu .GLB modele dönüştürün
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-slate-800 px-5 pt-3 gap-2">
          <button
            type="button"
            onClick={() => setMode('photo')}
            className={`border-b-2 pb-2.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'photo'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Fotoğraf Çek / Yükle (Otomatik AI 3D)
          </button>
          <button
            type="button"
            onClick={() => setMode('glb')}
            className={`border-b-2 pb-2.5 text-xs font-semibold transition cursor-pointer ${
              mode === 'glb'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Hazır .GLB / .GLTF 3D Tarama Yükle
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-4">
          {selectedProvider === 'huggingface' && !settings?.has_hf_token && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-emerald-100">
              <strong>Otomatik 3D Göz + Yün Dokusu Aktif:</strong> Fotoğraftan üretilen ücretsiz 3D
              modelin yüzüne <strong>gerçekçi, yatay gözbebekli ve göz kırpan 3D koyun gözleri</strong>{' '}
              otomatik olarak yerleştirilir (isterseniz sahneden <em>Konumlandır</em> ile ince ayar da
              yapabilirsiniz). Fotoğraftaki birebir 2048px renk boyaması için opsiyonel olarak Ayarlar’a{' '}
              <a
                href="https://huggingface.co/settings/tokens"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-emerald-200 underline"
              >
                HuggingFace Token (hf_...)
              </a>{' '}
              veya{' '}
              <a
                href="https://platform.tripo3d.ai/api-keys"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-emerald-200 underline"
              >
                Tripo3D Anahtarı (tsk_...)
              </a>{' '}
              ekleyebilirsiniz.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode === 'photo' ? (
            <>
              {/* Direct AI Engine Selector */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  3D Yapay Zeka Motoru Seçin
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {providers.map((p) => {
                    const active = selectedProvider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={p.disabled}
                        onClick={() => setSelectedProvider(p.id)}
                        className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                          active
                            ? 'border-emerald-400 bg-emerald-500/15 shadow-sm'
                            : p.disabled
                            ? 'border-slate-800/80 bg-slate-950/40 opacity-55 cursor-not-allowed'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 cursor-pointer'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{p.title}</span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                              p.id === 'huggingface' || p.badge === 'Hazır'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : p.disabled
                                ? 'bg-slate-800 text-slate-400'
                                : 'bg-cyan-500/20 text-cyan-300'
                            }`}
                          >
                            {p.badge}
                          </span>
                        </div>
                        <span className="mt-0.5 text-[10px] text-slate-400">{p.subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Camera Capture Button */}
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-500/40 bg-emerald-500/5 p-4 text-center transition hover:border-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                >
                  <Camera className="h-6 w-6 text-emerald-400" />
                  <span className="text-xs font-bold text-white">Kamerayla Fotoğraf Çek</span>
                  <span className="text-[11px] text-slate-400">
                    Telefon veya bilgisayar kamerasından anlık çekim
                  </span>
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />

                {/* Gallery / Multi-angle Upload */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/60 p-4 text-center transition hover:border-cyan-400/60 hover:bg-slate-800/50 cursor-pointer"
                >
                  <Upload className="h-6 w-6 text-cyan-400" />
                  <span className="text-xs font-bold text-white">Galeriden 1-4 Fotoğraf Seç</span>
                  <span className="text-[11px] text-slate-400">
                    Temiz arka planda yan/ön profil en keskin 3D sonucu verir
                  </span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* Pending Selected Photos */}
              {pending.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-300">
                    Yüklenecek Fotoğraflar ({pending.length}/4)
                  </h4>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {pending.map((item, idx) => (
                      <div
                        key={idx}
                        className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
                      >
                        <img
                          src={item.preview}
                          alt="Önizleme"
                          className="h-24 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPending((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute right-1.5 top-1.5 rounded-full bg-slate-950/80 p-1 text-rose-400 hover:bg-rose-500 hover:text-white cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <select
                          value={item.angle}
                          onChange={(e) => {
                            const val = e.target.value as PendingPhoto['angle'];
                            setPending((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, angle: val } : p))
                            );
                          }}
                          className="w-full border-t border-slate-800 bg-slate-950 px-2 py-1 text-[10px] text-slate-200 focus:outline-none"
                        >
                          {ANGLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Existing Photos + 1-Click Generate AI 3D From Existing */}
              {sheep.photos.length > 0 && (
                <div className="space-y-2.5 border-t border-slate-800 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-300">
                      Mevcut Hayvan Fotoğrafları ({sheep.photos.length})
                    </h4>
                    <button
                      type="button"
                      disabled={generatingExisting || uploading}
                      onClick={handleGenerateFromExisting}
                      className="flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      {generatingExisting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      <span>Mevcut Fotoğraftan Şimdi 3D (.GLB) Üret</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                    {sheep.photos.map((ph) => (
                      <div
                        key={ph.id}
                        className="group relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
                      >
                        <img
                          src={ph.file_path}
                          alt={ph.angle}
                          className="h-20 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteExistingPhoto(ph.id)}
                          className="absolute right-1 top-1 rounded bg-slate-950/85 p-1 text-rose-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-600 hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div
                onClick={() => glbInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-cyan-500/40 bg-cyan-500/5 p-8 text-center transition hover:border-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
              >
                <FileUp className="h-9 w-9 text-cyan-400" />
                <div>
                  <p className="text-sm font-bold text-white">.GLB veya .GLTF 3D Model Dosyası Yükle</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Polycam, KIRI Engine, Luma AI veya telefon LiDAR ile taradığınız 3D koyun modelini doğrudan ortadaki sahneye aktarabilirsiniz.
                  </p>
                </div>
              </div>
              <input
                ref={glbInputRef}
                type="file"
                accept=".glb,.gltf"
                className="hidden"
                onChange={(e) => handleGlbUpload(e.target.files?.[0])}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <p className="text-[11px] text-slate-400">
            Ücretsiz TRELLIS API anahtarsız çalışır; yoğun saatlerde Ayarlar’dan Tripo3D veya HF Token ekleyebilirsiniz.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Kapat
            </button>
            {mode === 'photo' && (
              <button
                type="button"
                disabled={uploading || pending.length === 0}
                onClick={handleUploadAndConvert}
                className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>Yükle & 3D Oluştur</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

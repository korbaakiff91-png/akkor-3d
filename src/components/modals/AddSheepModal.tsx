import { useRef, useState } from 'react';
import { Baby, Camera, Loader2, Plus, X } from 'lucide-react';
import { api } from '../../api/client';
import type { ModelJob, Sheep } from '../../types/sheep';
import {
  BIRTH_TYPE_LABELS,
  BREED_GROUPS,
  SHEEP_BREEDS,
  getBreedProfile,
  getSelectableBreeds,
} from '../../utils/breeds';
import { addDaysIso } from '../../utils/formatters';

interface AddSheepModalProps {
  allSheep: Sheep[];
  onClose: () => void;
  onCreated: (created: Sheep, job?: ModelJob | null) => Promise<void>;
}

export function AddSheepModal({ allSheep, onClose, onCreated }: AddSheepModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultBreed = SHEEP_BREEDS[0];

  const [form, setForm] = useState({
    ear_tag: `TR-42-${new Date().getFullYear()}${Math.floor(100 + Math.random() * 899)}`,
    name: '',
    breed: defaultBreed.name,
    gender: 'male' as 'male' | 'female',
    birth_date: todayIso,
    birth_type: 'single',
    birth_weight_kg: 4.5,
    current_weight_kg: '',
    bcs_score: 3.3,
    coat_color_hex: defaultBreed.defaultCoatHex,
    face_color_hex: defaultBreed.defaultFaceHex,
    tail_type: defaultBreed.tailType,
    has_horns: defaultBreed.maleHornsDefault,
    is_pregnant: false,
    mating_date: '',
    expected_birth_date: '',
    flock_group: 'Ana Damızlık Sürüsü',
    father_id: '',
    mother_id: '',
    notes: '',
  });

  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const rams = allSheep.filter((s) => s.gender === 'male');
  const ewes = allSheep.filter((s) => s.gender === 'female');
  const selectableBreeds = getSelectableBreeds(form.breed);
  const selectedBreedProfile = getBreedProfile(form.breed);

  const handleBreedChange = (breedName: string) => {
    const p = getBreedProfile(breedName);
    setForm((prev) => ({
      ...prev,
      breed: breedName,
      coat_color_hex: p.defaultCoatHex,
      face_color_hex: p.defaultFaceHex,
      tail_type: p.tailType,
      has_horns: prev.gender === 'male' ? p.maleHornsDefault : false,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.ear_tag.trim() || !form.name.trim()) {
      setError('Küpe numarası ve hayvan adı zorunludur.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createSheep({
        ...form,
        current_weight_kg: form.current_weight_kg ? Number(form.current_weight_kg) : null,
        father_id: form.father_id || null,
        mother_id: form.mother_id || null,
      });

      let modelJob: ModelJob | null = null;
      if (photoFiles.length > 0) {
        const upRes = await api.uploadPhotosAndGenerate3D(
          created.id,
          photoFiles,
          photoFiles.map((_, idx) => (idx === 0 ? 'profile' : 'left')),
          { autoGenerate3D: true }
        );
        modelJob = upRes.model_job;
      }

      await onCreated(created, modelJob);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hayvan eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h3 className="text-base font-bold text-white">Yeni Koyun / Kuzu Kaydı Ekle</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[72vh] overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Küpe Numarası *</span>
              <input
                type="text"
                required
                value={form.ear_tag}
                onChange={(e) => setForm({ ...form, ear_tag: e.target.value })}
                className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-amber-200 focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Hayvan Adı *</span>
              <input
                type="text"
                required
                placeholder="Örn. Akkor Yıldız"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Irk (3D Şekli Otomatik Uyarlanır)</span>
              <select
                value={form.breed}
                onChange={(e) => handleBreedChange(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {BREED_GROUPS.map((group) => (
                  <optgroup key={group} label={group}>
                    {selectableBreeds
                      .filter((b) => b.group === group)
                      .map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <p className="text-[10px] leading-snug text-emerald-300/80">
                {selectedBreedProfile.notes}
              </p>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Cinsiyet</span>
              <select
                value={form.gender}
                onChange={(e) => {
                  const nextGender = e.target.value as 'male' | 'female';
                  setForm({
                    ...form,
                    gender: nextGender,
                    has_horns:
                      nextGender === 'male'
                        ? getBreedProfile(form.breed).maleHornsDefault
                        : false,
                    is_pregnant: nextGender === 'female' ? form.is_pregnant : false,
                  });
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="male">Koç (Erkek)</option>
                <option value="female">Koyun (Dişi)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Doğum Tarihi</span>
              <input
                type="date"
                value={form.birth_date}
                onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Doğum Tipi</span>
              <select
                value={form.birth_type}
                onChange={(e) => setForm({ ...form, birth_type: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {Object.entries(BIRTH_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Doğum Ağırlığı (kg)</span>
              <input
                type="number"
                step="0.1"
                value={form.birth_weight_kg}
                onChange={(e) => setForm({ ...form, birth_weight_kg: Number(e.target.value) })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">
                Güncel Canlı Ağırlık (kg — Opsiyonel)
              </span>
              <input
                type="number"
                step="0.1"
                placeholder="Örn. 58.5"
                value={form.current_weight_kg}
                onChange={(e) => setForm({ ...form, current_weight_kg: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-blue-300">Baba (Koç) — Pedigri</span>
              <select
                value={form.father_id}
                onChange={(e) => setForm({ ...form, father_id: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Seçilmedi</option>
                {rams.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.ear_tag})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-rose-300">Anne (Koyun) — Pedigri</span>
              <select
                value={form.mother_id}
                onChange={(e) => setForm({ ...form, mother_id: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Seçilmedi</option>
                {ewes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.ear_tag})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {form.gender === 'female' && (
            <div className="rounded-xl border border-fuchsia-500/35 bg-fuchsia-950/20 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-fuchsia-200">
                  <Baby className="h-4 w-4 text-fuchsia-400" />
                  Hayvan Hamile (Gebe) mi?
                </span>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, is_pregnant: !prev.is_pregnant }))}
                  className={`rounded-lg border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    form.is_pregnant
                      ? 'border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-100'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {form.is_pregnant ? '✓ GEBE (HAMİLE)' : 'Hayır'}
                </button>
              </div>
              {form.is_pregnant && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-fuchsia-200/80">Koç Katım / Aşım Tarihi</span>
                    <input
                      type="date"
                      value={form.mating_date}
                      onChange={(e) => {
                        const md = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          mating_date: md,
                          expected_birth_date: md ? addDaysIso(md, 150) : prev.expected_birth_date,
                        }));
                      }}
                      className="w-full rounded-lg border border-fuchsia-500/40 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-fuchsia-200/80">Tahmini Doğum (150 Gün)</span>
                    <input
                      type="date"
                      value={form.expected_birth_date}
                      onChange={(e) => setForm({ ...form, expected_birth_date: e.target.value })}
                      className="w-full rounded-lg border border-fuchsia-500/40 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Optional Direct Photo Capture for Auto-3D */}
          <div className="rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-emerald-400" />
                <div>
                  <div className="text-xs font-bold text-white">
                    Hayvan Fotoğrafı Ekle (Otomatik 3D Model)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Kayıtla birlikte fotoğraf yüklerseniz 3D modeli otomatik oluşturulur.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
              >
                {photoFiles.length > 0 ? `${photoFiles.length} Fotoğraf Seçildi` : 'Fotoğraf Seç / Çek'}
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                capture="environment"
                className="hidden"
                onChange={(e) => setPhotoFiles(e.target.files ? Array.from(e.target.files).slice(0, 4) : [])}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            İptal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>Kaydet & 3D Sahneye Al</span>
          </button>
        </div>
      </form>
    </div>
  );
}

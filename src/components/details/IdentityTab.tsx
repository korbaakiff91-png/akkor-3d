import { useEffect, useState } from 'react';
import { Check, Loader2, Save, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep } from '../../types/sheep';
import { BIRTH_TYPE_LABELS, SHEEP_BREEDS, getBreedProfile } from '../../utils/breeds';

interface IdentityTabProps {
  sheep: Sheep;
  onUpdated: () => Promise<void>;
  onDeleted: () => Promise<void>;
}

export function IdentityTab({ sheep, onUpdated, onDeleted }: IdentityTabProps) {
  const [form, setForm] = useState({
    ear_tag: sheep.ear_tag,
    name: sheep.name,
    breed: sheep.breed,
    gender: sheep.gender,
    birth_date: sheep.birth_date,
    birth_type: sheep.birth_type,
    birth_weight_kg: sheep.birth_weight_kg,
    bcs_score: sheep.bcs_score,
    coat_color_hex: sheep.coat_color_hex,
    face_color_hex: sheep.face_color_hex,
    tail_type: sheep.tail_type,
    has_horns: sheep.has_horns,
    flock_group: sheep.flock_group,
    notes: sheep.notes,
  });

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      ear_tag: sheep.ear_tag,
      name: sheep.name,
      breed: sheep.breed,
      gender: sheep.gender,
      birth_date: sheep.birth_date,
      birth_type: sheep.birth_type,
      birth_weight_kg: sheep.birth_weight_kg,
      bcs_score: sheep.bcs_score,
      coat_color_hex: sheep.coat_color_hex,
      face_color_hex: sheep.face_color_hex,
      tail_type: sheep.tail_type,
      has_horns: sheep.has_horns,
      flock_group: sheep.flock_group,
      notes: sheep.notes,
    });
    setError(null);
  }, [sheep]);

  const handleBreedChange = (newBreed: string) => {
    const profile = getBreedProfile(newBreed);
    setForm((prev) => ({
      ...prev,
      breed: newBreed,
      tail_type: profile.tailType,
      coat_color_hex: profile.defaultCoatHex,
      face_color_hex: profile.defaultFaceHex,
      has_horns: prev.gender === 'male' ? profile.maleHornsDefault : false,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.updateSheep(sheep.id, form);
      await onUpdated();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Güncelleme başarısız.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`${sheep.name} (${sheep.ear_tag}) kaydını silmek istediğinize emin misiniz?`)) {
      return;
    }
    await api.deleteSheep(sheep.id);
    await onDeleted();
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Küpe Numarası</span>
          <input
            type="text"
            required
            value={form.ear_tag}
            onChange={(e) => setForm({ ...form, ear_tag: e.target.value })}
            className="font-mono-tag w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-amber-200 focus:border-emerald-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Hayvan Adı</span>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Irk</span>
          <select
            value={form.breed}
            onChange={(e) => handleBreedChange(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          >
            {SHEEP_BREEDS.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Cinsiyet</span>
          <select
            value={form.gender}
            onChange={(e) =>
              setForm({
                ...form,
                gender: e.target.value as 'male' | 'female',
                has_horns: e.target.value === 'male' ? getBreedProfile(form.breed).maleHornsDefault : false,
              })
            }
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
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
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Doğum Tipi</span>
          <select
            value={form.birth_type}
            onChange={(e) =>
              setForm({ ...form, birth_type: e.target.value as Sheep['birth_type'] })
            }
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          >
            {Object.entries(BIRTH_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Doğum Ağırlığı (kg)</span>
          <input
            type="number"
            step="0.1"
            min="1"
            max="12"
            value={form.birth_weight_kg}
            onChange={(e) => setForm({ ...form, birth_weight_kg: Number(e.target.value) })}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-400">Sürü / Padok</span>
          <input
            type="text"
            value={form.flock_group}
            onChange={(e) => setForm({ ...form, flock_group: e.target.value })}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        </label>
      </div>

      {/* 3D Appearance & BCS Controls */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
          3D Fiziksel Özellikler & Kondisyon
        </h4>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Yün Rengi</span>
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
              <input
                type="color"
                value={form.coat_color_hex}
                onChange={(e) => setForm({ ...form, coat_color_hex: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent"
              />
              <span className="font-mono-tag text-[10px] text-slate-300">{form.coat_color_hex}</span>
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Yüz / Ayak Rengi</span>
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
              <input
                type="color"
                value={form.face_color_hex}
                onChange={(e) => setForm({ ...form, face_color_hex: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent"
              />
              <span className="font-mono-tag text-[10px] text-slate-300">{form.face_color_hex}</span>
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Kuyruk Yapısı</span>
            <select
              value={form.tail_type}
              onChange={(e) => setForm({ ...form, tail_type: e.target.value as 'fat' | 'thin' })}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
            >
              <option value="fat">Yağlı Kuyruk</option>
              <option value="thin">İnce Kuyruk</option>
            </select>
          </label>

          <label className="flex flex-col justify-between space-y-1">
            <span className="text-[11px] text-slate-400">Boynuz</span>
            <button
              type="button"
              onClick={() => setForm({ ...form, has_horns: !form.has_horns })}
              className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition cursor-pointer ${
                form.has_horns
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              {form.has_horns ? 'Boynuzlu' : 'Boynuzsuz'}
            </button>
          </label>
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Vücut Kondisyon Skoru (VKS / BCS)</span>
            <span className="font-bold text-emerald-300">{form.bcs_score.toFixed(1)} / 5.0</span>
          </div>
          <input
            type="range"
            min="1"
            max="5"
            step="0.1"
            value={form.bcs_score}
            onChange={(e) => setForm({ ...form, bcs_score: Number(e.target.value) })}
            className="w-full accent-emerald-500"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-slate-400">Yetiştirici Notları</span>
        <textarea
          rows={2}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          placeholder="Verim, süt, karakter veya damızlık gözlemleri..."
        />
      </label>

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={handleDelete}
          className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Kaydı Sil
        </button>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : savedToast ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          <span>{savedToast ? 'Kaydedildi' : 'Değişiklikleri Kaydet'}</span>
        </button>
      </div>
    </form>
  );
}

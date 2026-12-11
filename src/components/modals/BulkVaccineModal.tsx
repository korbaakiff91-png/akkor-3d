import { useState } from 'react';
import { CheckSquare, Loader2, Square, Syringe, X } from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep } from '../../types/sheep';
import { VACCINE_TEMPLATES } from '../../utils/vaccineTemplates';

interface BulkVaccineModalProps {
  allSheep: Sheep[];
  defaultVet?: string;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export function BulkVaccineModal({
  allSheep,
  defaultVet = '',
  onClose,
  onCompleted,
}: BulkVaccineModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedIds, setSelectedIds] = useState<string[]>(allSheep.map((s) => s.id));
  const [vaccineName, setVaccineName] = useState(VACCINE_TEMPLATES[0].name);
  const [category, setCategory] = useState<string>(VACCINE_TEMPLATES[0].category);
  const [dose, setDose] = useState(VACCINE_TEMPLATES[0].defaultDose);
  const [administeredAt, setAdministeredAt] = useState(todayIso);
  const [nextDueAt, setNextDueAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 180);
    return d.toISOString().slice(0, 10);
  });
  const [batchNo, setBatchNo] = useState('');
  const [veterinarian, setVeterinarian] = useState(defaultVet);
  const [submitting, setSubmitting] = useState(false);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSelectTemplate = (name: string) => {
    setVaccineName(name);
    const tpl = VACCINE_TEMPLATES.find((t) => t.name === name);
    if (tpl) {
      setCategory(tpl.category);
      setDose(tpl.defaultDose);
      if (tpl.repeatDays) {
        const d = new Date(administeredAt);
        d.setDate(d.getDate() + tpl.repeatDays);
        setNextDueAt(d.toISOString().slice(0, 10));
      } else {
        setNextDueAt('');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setSubmitting(true);
    try {
      await api.bulkVaccinate({
        sheep_ids: selectedIds,
        vaccine_name: vaccineName,
        category,
        administered_at: administeredAt,
        next_due_at: nextDueAt || null,
        dose,
        batch_no: batchNo,
        veterinarian,
      });
      await onCompleted();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Syringe className="h-4 w-4 text-emerald-400" />
            Toplu Sürü Aşılama
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2 space-y-1">
              <span className="text-[11px] text-slate-400">Aşı Şablonu</span>
              <select
                value={vaccineName}
                onChange={(e) => handleSelectTemplate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {VACCINE_TEMPLATES.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">Uygulama Tarihi</span>
              <input
                type="date"
                value={administeredAt}
                onChange={(e) => setAdministeredAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">Sonraki Hatırlatma</span>
              <input
                type="date"
                value={nextDueAt}
                onChange={(e) => setNextDueAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>

            <input
              type="text"
              value={dose}
              onChange={(e) => setDose(e.target.value)}
              placeholder="Doz"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={batchNo}
              onChange={(e) => setBatchNo(e.target.value)}
              placeholder="Seri / Lot No"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={veterinarian}
              onChange={(e) => setVeterinarian(e.target.value)}
              placeholder="Uygulayan Veteriner"
              className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>

          {/* Animal checklist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                Uygulanacak Hayvanlar ({selectedIds.length}/{allSheep.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(selectedIds.length === allSheep.length ? [] : allSheep.map((s) => s.id))
                }
                className="text-[11px] font-semibold text-emerald-400 hover:underline cursor-pointer"
              >
                {selectedIds.length === allSheep.length ? 'Seçimi Kaldır' : 'Tümünü Seç'}
              </button>
            </div>
            <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-2 space-y-1">
              {allSheep.map((s) => {
                const checked = selectedIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleId(s.id)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-900 cursor-pointer"
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-600" />
                    )}
                    <span className="font-semibold text-slate-100">{s.name}</span>
                    <span className="font-mono-tag text-[10px] text-amber-300">{s.ear_tag}</span>
                    <span className="ml-auto text-[10px] text-slate-400">{s.breed}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            İptal
          </button>
          <button
            type="submit"
            disabled={submitting || selectedIds.length === 0}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{selectedIds.length} Hayvana Uygula</span>
          </button>
        </div>
      </form>
    </div>
  );
}

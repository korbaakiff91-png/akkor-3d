import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckSquare,
  Info,
  Loader2,
  Search,
  Square,
  Syringe,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep } from '../../types/sheep';
import { addDaysIso } from '../../utils/formatters';
import { VACCINE_CATEGORY_LABELS, VACCINE_TEMPLATES } from '../../utils/vaccineTemplates';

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
  const [selectedTpl, setSelectedTpl] = useState(VACCINE_TEMPLATES[0].name);
  const [vaccineName, setVaccineName] = useState(VACCINE_TEMPLATES[0].name);
  const [category, setCategory] = useState<string>(VACCINE_TEMPLATES[0].category);
  const [dose, setDose] = useState(VACCINE_TEMPLATES[0].defaultDose);
  const [administeredAt, setAdministeredAt] = useState(todayIso);
  const [nextDueAt, setNextDueAt] = useState(addDaysIso(todayIso, 180));
  const [reminderDaysBefore, setReminderDaysBefore] = useState(7);
  const [batchNo, setBatchNo] = useState('');
  const [veterinarian, setVeterinarian] = useState(defaultVet);
  const [notes, setNotes] = useState('');

  // Step 2: Select which animals received this exact same vaccine & dose
  const [selectedIds, setSelectedIds] = useState<string[]>(allSheep.map((s) => s.id));
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<'all' | 'female' | 'male' | 'pregnant'>('all');
  const [submitting, setSubmitting] = useState(false);

  const activeTemplate = VACCINE_TEMPLATES.find((t) => t.name === selectedTpl);

  const filteredSheep = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSheep.filter((s) => {
      if (groupFilter === 'female' && s.gender !== 'female') return false;
      if (groupFilter === 'male' && s.gender !== 'male') return false;
      if (groupFilter === 'pregnant' && !s.is_pregnant) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.ear_tag.toLowerCase().includes(q) &&
        !s.breed.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allSheep, search, groupFilter]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSelectTemplate = (name: string) => {
    setSelectedTpl(name);
    if (name === '__custom__') {
      setVaccineName('');
      return;
    }
    setVaccineName(name);
    const tpl = VACCINE_TEMPLATES.find((t) => t.name === name);
    if (tpl) {
      setCategory(tpl.category);
      setDose(tpl.defaultDose);
      setNextDueAt(tpl.repeatDays ? addDaysIso(administeredAt, tpl.repeatDays) : '');
    }
  };

  const handleDateChange = (newDate: string) => {
    setAdministeredAt(newDate);
    if (activeTemplate?.repeatDays && newDate) {
      setNextDueAt(addDaysIso(newDate, activeTemplate.repeatDays));
    }
  };

  const selectedPregnantCount = allSheep.filter(
    (s) => selectedIds.includes(s.id) && s.is_pregnant
  ).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0 || !vaccineName.trim()) return;
    setSubmitting(true);
    try {
      await api.bulkVaccinate({
        sheep_ids: selectedIds,
        vaccine_name: vaccineName.trim(),
        category,
        administered_at: administeredAt,
        next_due_at: nextDueAt || null,
        dose,
        batch_no: batchNo,
        veterinarian,
        notes: notes || `Toplu aşılama (${dose})`,
        reminder_days_before: reminderDaysBefore,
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
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Syringe className="h-4 w-4 text-emerald-400" />
              Toplu İğne / Aşı Girişi
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              1) Yapılan iğneyi ve dozu (ml / gram) girin → 2) Aynı iğne vurulan hayvanları seçin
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

        <div className="max-h-[72vh] overflow-y-auto p-5 space-y-4">
          {/* STEP 1: Injection & Dose Details */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              1. Yapılan İğne / Aşı ve Doz Bilgileri
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="sm:col-span-2 space-y-1">
                <span className="text-[11px] text-slate-400">
                  Aşı / İğne Kataloğu (Tekrar aralığı otomatik hesaplanır)
                </span>
                <select
                  value={selectedTpl}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  {VACCINE_TEMPLATES.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} — {t.defaultDose} ({t.intervalLabel})
                    </option>
                  ))}
                  <option value="__custom__">+ Özel / Başka İğne Adı Gir...</option>
                </select>
              </label>

              {activeTemplate && (
                <div className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-900/75 px-3 py-2 text-[11px] space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1 font-semibold text-emerald-300">
                      <Info className="h-3.5 w-3.5" />
                      Önerilen Aralık: {activeTemplate.intervalLabel}
                    </span>
                    {activeTemplate.firstTimeBoosterDays && (
                      <button
                        type="button"
                        onClick={() =>
                          setNextDueAt(
                            addDaysIso(administeredAt, activeTemplate.firstTimeBoosterDays!)
                          )
                        }
                        className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                      >
                        İlk doz rapeli (+{activeTemplate.firstTimeBoosterDays} gün)
                      </button>
                    )}
                  </div>
                  <p className="text-slate-400">{activeTemplate.description}</p>
                  {activeTemplate.pregnancyCaution && (
                    <p className="flex items-start gap-1 text-amber-300 font-medium">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>Gebelik Uyarısı: {activeTemplate.pregnancyCaution}</span>
                    </p>
                  )}
                </div>
              )}

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Aşı / İğne Adı *</span>
                <input
                  type="text"
                  required
                  value={vaccineName}
                  onChange={(e) => setVaccineName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Kategori</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  {Object.entries(VACCINE_CATEGORY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-emerald-300">
                  Uygulanan Doz (ml / gram) *
                </span>
                <input
                  type="text"
                  required
                  value={dose}
                  onChange={(e) => setDose(e.target.value)}
                  placeholder="Örn. 2 ml SC veya 5 gr"
                  className="w-full rounded-xl border border-emerald-500/40 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Uygulama Tarihi</span>
                <input
                  type="date"
                  value={administeredAt}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="flex items-center gap-1 text-[11px] text-amber-300">
                  <Bell className="h-3 w-3" />
                  Otomatik Sonraki Aşı Tarihi
                </span>
                <input
                  type="date"
                  value={nextDueAt}
                  onChange={(e) => setNextDueAt(e.target.value)}
                  className="w-full rounded-xl border border-amber-500/40 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-amber-200/80">Hatırlatma Uyarısı</span>
                <select
                  value={reminderDaysBefore}
                  onChange={(e) => setReminderDaysBefore(Number(e.target.value))}
                  className="w-full rounded-xl border border-amber-500/40 bg-slate-900 px-3 py-2 text-xs text-amber-100"
                >
                  <option value={1}>1 gün önce uyar</option>
                  <option value={3}>3 gün önce uyar</option>
                  <option value={7}>7 gün önce uyar</option>
                  <option value={14}>14 gün önce uyar</option>
                  <option value={30}>30 gün önce uyar</option>
                </select>
              </label>

              <input
                type="text"
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                placeholder="Seri / Lot No"
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={veterinarian}
                onChange={(e) => setVeterinarian(e.target.value)}
                placeholder="Uygulayan Veteriner"
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Not (opsiyonel)"
                className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          {/* STEP 2: Select Which Sheep Received This Exact Same Injection & Dose */}
          <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/10 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                2. Aynı İğne & Doz ({dose || '-'}) Vurulan Hayvanları Seçin ({selectedIds.length}/
                {allSheep.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(filteredSheep.map((s) => s.id))}
                  className="text-[11px] font-semibold text-emerald-400 hover:underline cursor-pointer"
                >
                  Listelenenleri Seç
                </button>
                <span className="text-slate-600">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[11px] font-semibold text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  Temizle
                </button>
              </div>
            </div>

            {activeTemplate?.pregnancyCaution && selectedPregnantCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Seçili listede {selectedPregnantCount} adet GEBE hayvan var! ({activeTemplate.pregnancyCaution})
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Küpe, ad veya ırk ara..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2.5 text-xs text-white"
                />
              </div>
              <div className="flex items-center gap-1">
                {[
                  { id: 'all' as const, label: 'Tümü' },
                  { id: 'female' as const, label: 'Koyun' },
                  { id: 'male' as const, label: 'Koç' },
                  { id: 'pregnant' as const, label: 'Gebe' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setGroupFilter(f.id)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                      groupFilter === f.id
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                        : 'border border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-2 space-y-1">
              {filteredSheep.map((s) => {
                const checked = selectedIds.includes(s.id);
                const w = s.weight_stats?.latest_weight_kg ?? s.birth_weight_kg;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleId(s.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                      checked ? 'bg-emerald-500/10' : 'hover:bg-slate-900'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 text-slate-600" />
                    )}
                    <span className="font-semibold text-slate-100">{s.name}</span>
                    <span className="font-mono-tag text-[10px] text-amber-300">{s.ear_tag}</span>
                    {s.is_pregnant && (
                      <span className="rounded bg-fuchsia-500/25 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-200">
                        GEBE
                      </span>
                    )}
                    <span className="ml-auto text-[10px] text-slate-400">
                      {s.breed} • {w ? `${w.toFixed(1)} kg` : '-'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <span className="text-[11px] text-slate-400">
            Seçili hayvanlara <strong className="text-emerald-300">{dose || '-'}</strong> dozuyla kaydedilir.
          </span>
          <div className="flex gap-2">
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
        </div>
      </form>
    </div>
  );
}

import { useState } from 'react';
import { Calendar, CheckCircle2, Clock, Plus, ShieldAlert, Syringe, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep } from '../../types/sheep';
import { VACCINE_CATEGORY_LABELS, VACCINE_TEMPLATES } from '../../utils/vaccineTemplates';

interface VaccinationTabProps {
  sheep: Sheep;
  defaultVet?: string;
  onUpdated: () => Promise<void>;
}

function addDaysToIso(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getDueBadge(nextDueAt: string | null) {
  if (!nextDueAt) {
    return { label: 'Tek Doz / Tamam', cls: 'bg-slate-800 text-slate-300' };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(nextDueAt);
  due.setHours(0, 0, 0, 0);
  const diff = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diff < 0) {
    return { label: `${Math.abs(diff)} gün gecikti`, cls: 'bg-rose-500/20 text-rose-300 border border-rose-500/40' };
  }
  if (diff <= 14) {
    return { label: `${diff} gün kaldı`, cls: 'bg-amber-500/20 text-amber-200 border border-amber-500/40' };
  }
  return { label: `Sonraki: ${nextDueAt}`, cls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' };
}

export function VaccinationTab({ sheep, defaultVet = '', onUpdated }: VaccinationTabProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [vaccineName, setVaccineName] = useState(VACCINE_TEMPLATES[0].name);
  const [category, setCategory] = useState<string>(VACCINE_TEMPLATES[0].category);
  const [administeredAt, setAdministeredAt] = useState(todayIso);
  const [nextDueAt, setNextDueAt] = useState(addDaysToIso(todayIso, 180));
  const [dose, setDose] = useState(VACCINE_TEMPLATES[0].defaultDose);
  const [batchNo, setBatchNo] = useState('');
  const [veterinarian, setVeterinarian] = useState(defaultVet);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const applyTemplate = (tplName: string) => {
    const tpl = VACCINE_TEMPLATES.find((t) => t.name === tplName);
    setVaccineName(tplName);
    if (tpl) {
      setCategory(tpl.category);
      setDose(tpl.defaultDose);
      setNextDueAt(tpl.repeatDays ? addDaysToIso(administeredAt, tpl.repeatDays) : '');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaccineName.trim()) return;
    setSubmitting(true);
    try {
      await api.addVaccine(sheep.id, {
        vaccine_name: vaccineName.trim(),
        category,
        administered_at: administeredAt,
        next_due_at: nextDueAt || null,
        dose,
        batch_no: batchNo,
        veterinarian,
        notes,
      });
      setBatchNo('');
      setNotes('');
      await onUpdated();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteVaccine(id);
    await onUpdated();
  };

  const summary = sheep.vaccine_summary;

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Toplam Aşı</div>
          <div className="mt-0.5 text-base font-bold text-white">{summary.total_count}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Geciken</div>
          <div className={`mt-0.5 text-base font-bold ${summary.overdue_count > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {summary.overdue_count}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Yaklaşan (14g)</div>
          <div className={`mt-0.5 text-base font-bold ${summary.upcoming_count > 0 ? 'text-amber-300' : 'text-slate-300'}`}>
            {summary.upcoming_count}
          </div>
        </div>
      </div>

      {/* Add New Vaccination Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
            <Syringe className="h-3.5 w-3.5" />
            Yeni Aşı / Parazit Uygulaması Ekle
          </h4>
        </div>

        {/* Quick Template Chips */}
        <div className="flex flex-wrap gap-1">
          {VACCINE_TEMPLATES.slice(0, 6).map((tpl) => (
            <button
              key={tpl.name}
              type="button"
              onClick={() => applyTemplate(tpl.name)}
              className={`rounded-lg px-2 py-1 text-[10px] font-medium transition cursor-pointer ${
                vaccineName === tpl.name
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {tpl.name.split(' (')[0]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            required
            value={vaccineName}
            onChange={(e) => setVaccineName(e.target.value)}
            placeholder="Aşı adı"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          >
            {Object.entries(VACCINE_CATEGORY_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-400">Uygulama Tarihi</span>
            <input
              type="date"
              required
              value={administeredAt}
              onChange={(e) => setAdministeredAt(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-400">Sonraki Rapel Tarihi (Opsiyonel)</span>
            <input
              type="date"
              value={nextDueAt}
              onChange={(e) => setNextDueAt(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
          </label>

          <input
            type="text"
            value={dose}
            onChange={(e) => setDose(e.target.value)}
            placeholder="Doz (örn. 2 ml SC)"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="text"
            value={batchNo}
            onChange={(e) => setBatchNo(e.target.value)}
            placeholder="Seri / Lot No"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={veterinarian}
            onChange={(e) => setVeterinarian(e.target.value)}
            placeholder="Uygulayan Veteriner Hekim"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Ekle
          </button>
        </div>
      </form>

      {/* Vaccination History List */}
      <div className="space-y-2">
        {sheep.vaccines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
            Henüz kayıtlı aşı uygulaması yok.
          </div>
        ) : (
          sheep.vaccines.map((v) => {
            const badge = getDueBadge(v.next_due_at);
            return (
              <div
                key={v.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">{v.vaccine_name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-slate-500" />
                      {v.administered_at}
                    </span>
                    <span>Doz: {v.dose || '-'}</span>
                    {v.batch_no && <span className="font-mono-tag">Lot: {v.batch_no}</span>}
                    {v.veterinarian && <span>{v.veterinarian}</span>}
                  </div>
                  {v.notes && <p className="text-[11px] text-slate-500">{v.notes}</p>}
                </div>

                <button
                  type="button"
                  onClick={() => handleDelete(v.id)}
                  title="Aşı kaydını sil"
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

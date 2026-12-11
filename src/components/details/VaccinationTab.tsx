import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  BellPlus,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  Info,
  Plus,
  Square,
  Syringe,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep, VaccinationRecord } from '../../types/sheep';
import { addDaysIso, downloadVaccineIcs } from '../../utils/formatters';
import {
  VACCINE_CATEGORY_LABELS,
  VACCINE_TEMPLATES,
  type VaccineTemplate,
} from '../../utils/vaccineTemplates';

interface VaccinationTabProps {
  sheep: Sheep;
  allSheep?: Sheep[];
  defaultVet?: string;
  onUpdated: () => Promise<void>;
}

const LEAD_DAY_OPTIONS = [
  { value: 1, label: '1 gün önce uyar' },
  { value: 3, label: '3 gün önce uyar' },
  { value: 7, label: '7 gün önce uyar' },
  { value: 14, label: '14 gün önce uyar' },
  { value: 30, label: '30 gün önce uyar' },
];

function findTemplate(name: string): VaccineTemplate | undefined {
  return VACCINE_TEMPLATES.find(
    (t) => t.name === name || t.name.toLowerCase().includes(name.toLowerCase().trim())
  );
}

function getDueState(v: VaccinationRecord): {
  label: string;
  cls: string;
  needsAction: boolean;
  isOverdue: boolean;
} {
  if (v.reminder_outcome === 'administered') {
    return {
      label: '✓ Tekrarı Vuruldu',
      cls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30',
      needsAction: false,
      isOverdue: false,
    };
  }
  if (v.reminder_outcome === 'not_needed') {
    return {
      label: 'Gerek Duyulmadı',
      cls: 'bg-slate-800 text-slate-300 border border-slate-700',
      needsAction: false,
      isOverdue: false,
    };
  }
  if (v.reminder_outcome === 'missed') {
    return {
      label: '✕ Vurulmadı',
      cls: 'bg-rose-500/15 text-rose-300 border border-rose-500/35',
      needsAction: false,
      isOverdue: false,
    };
  }

  const nextDueAt = v.next_due_at;
  if (!nextDueAt) {
    return {
      label: 'Tek Doz / Tamam',
      cls: 'bg-slate-800 text-slate-300',
      needsAction: false,
      isOverdue: false,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(nextDueAt);
  due.setHours(0, 0, 0, 0);
  const diff = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const lead = v.reminder_days_before || 7;

  if (diff < 0) {
    return {
      label: `${Math.abs(diff)} gün gecikti!`,
      cls: 'bg-rose-500/20 text-rose-200 border border-rose-500/50',
      needsAction: true,
      isOverdue: true,
    };
  }
  if (diff === 0) {
    return {
      label: 'BUGÜN AŞI GÜNÜ!',
      cls: 'bg-amber-500/30 text-amber-100 border border-amber-400/70',
      needsAction: true,
      isOverdue: false,
    };
  }
  if (diff <= Math.max(14, lead)) {
    return {
      label: `${diff} gün kaldı`,
      cls: 'bg-amber-500/20 text-amber-200 border border-amber-500/40',
      needsAction: true,
      isOverdue: false,
    };
  }
  return {
    label: `Sonraki: ${nextDueAt}`,
    cls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30',
    needsAction: false,
    isOverdue: false,
  };
}

export function VaccinationTab({
  sheep,
  allSheep = [],
  defaultVet = '',
  onUpdated,
}: VaccinationTabProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [formMode, setFormMode] = useState<'completed' | 'scheduled'>('completed');
  const [selectedTplName, setSelectedTplName] = useState(VACCINE_TEMPLATES[0].name);
  const [vaccineName, setVaccineName] = useState(VACCINE_TEMPLATES[0].name);
  const [category, setCategory] = useState<string>(VACCINE_TEMPLATES[0].category);
  const [administeredAt, setAdministeredAt] = useState(todayIso);
  const [nextDueAt, setNextDueAt] = useState(addDaysIso(todayIso, 180));
  const [reminderDaysBefore, setReminderDaysBefore] = useState(7);
  const [reminderNote, setReminderNote] = useState('');
  const [dose, setDose] = useState(VACCINE_TEMPLATES[0].defaultDose);
  const [batchNo, setBatchNo] = useState('');
  const [veterinarian, setVeterinarian] = useState(defaultVet);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Also apply this exact same vaccine & gram/ml dose to other sheep in 1 click!
  const [applyToOthers, setApplyToOthers] = useState(false);
  const [extraSheepIds, setExtraSheepIds] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Inline reminder editor for existing vaccine records
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [editDueDate, setEditDueDate] = useState('');
  const [editLeadDays, setEditLeadDays] = useState(7);
  const [editReminderNote, setEditReminderNote] = useState('');
  const [savingReminder, setSavingReminder] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const activeTemplate = VACCINE_TEMPLATES.find((t) => t.name === selectedTplName);
  const otherSheep = allSheep.filter((s) => s.id !== sheep.id);

  const applyTemplate = (tplName: string, baseDate = administeredAt, mode = formMode) => {
    setSelectedTplName(tplName);
    if (tplName === '__custom__') {
      setVaccineName('');
      return;
    }
    const tpl = VACCINE_TEMPLATES.find((t) => t.name === tplName);
    setVaccineName(tplName);
    if (tpl) {
      setCategory(tpl.category);
      setDose(tpl.defaultDose);
      if (mode === 'completed') {
        setNextDueAt(tpl.repeatDays ? addDaysIso(baseDate, tpl.repeatDays) : '');
      }
    }
  };

  const handleAdministeredDateChange = (newDate: string) => {
    setAdministeredAt(newDate);
    if (formMode === 'completed' && activeTemplate?.repeatDays && newDate) {
      setNextDueAt(addDaysIso(newDate, activeTemplate.repeatDays));
    }
  };

  const switchMode = (nextMode: 'completed' | 'scheduled') => {
    setFormMode(nextMode);
    if (nextMode === 'scheduled') {
      setNextDueAt(addDaysIso(todayIso, 14));
    } else {
      setNextDueAt(
        activeTemplate?.repeatDays
          ? addDaysIso(administeredAt, activeTemplate.repeatDays)
          : addDaysIso(todayIso, 180)
      );
    }
  };

  const toggleExtraSheep = (id: string) => {
    setExtraSheepIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaccineName.trim()) return;
    if (formMode === 'scheduled' && !nextDueAt) return;
    setSubmitting(true);
    setSavedNotice(null);
    try {
      const targetIds = applyToOthers ? [sheep.id, ...extraSheepIds] : [sheep.id];
      if (targetIds.length > 1) {
        await api.bulkVaccinate({
          sheep_ids: targetIds,
          vaccine_name: vaccineName.trim(),
          category,
          administered_at: formMode === 'scheduled' ? nextDueAt : administeredAt,
          next_due_at: nextDueAt || null,
          status: formMode,
          dose,
          batch_no: batchNo,
          veterinarian,
          notes,
          reminder_days_before: reminderDaysBefore,
          reminder_note: reminderNote.trim(),
        });
        setSavedNotice(`${targetIds.length} hayvana aynı aşı ve doz (${dose}) kaydedildi!`);
      } else {
        await api.addVaccine(sheep.id, {
          vaccine_name: vaccineName.trim(),
          category,
          administered_at: formMode === 'scheduled' ? nextDueAt : administeredAt,
          next_due_at: nextDueAt || null,
          status: formMode,
          dose,
          batch_no: batchNo,
          veterinarian,
          notes,
          reminder_days_before: reminderDaysBefore,
          reminder_note: reminderNote.trim(),
        });
        setSavedNotice(
          formMode === 'scheduled' ? 'Aşı hatırlatıcısı planlandı!' : 'Aşı kaydı ve sonraki tarih kaydedildi!'
        );
      }
      setBatchNo('');
      setNotes('');
      setReminderNote('');
      setApplyToOthers(false);
      setExtraSheepIds([]);
      await onUpdated();
      setTimeout(() => setSavedNotice(null), 3000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveOutcome = async (
    v: VaccinationRecord,
    outcome: 'administered' | 'not_needed' | 'missed'
  ) => {
    setResolvingId(v.id);
    try {
      let autoNextDue: string | null = null;
      if (outcome === 'administered') {
        const tpl = findTemplate(v.vaccine_name);
        autoNextDue = tpl?.repeatDays ? addDaysIso(todayIso, tpl.repeatDays) : null;
      }
      await api.resolveVaccineReminder(v.id, {
        outcome,
        next_due_at: autoNextDue,
      });
      await onUpdated();
    } finally {
      setResolvingId(null);
    }
  };

  const openReminderEditor = (v: VaccinationRecord) => {
    setEditingReminderId(v.id);
    setEditDueDate(v.next_due_at || addDaysIso(todayIso, 30));
    setEditLeadDays(v.reminder_days_before || 7);
    setEditReminderNote(v.reminder_note || '');
  };

  const saveReminderEdit = async (vaccineId: string) => {
    setSavingReminder(true);
    try {
      await api.updateVaccine(vaccineId, {
        next_due_at: editDueDate || null,
        reminder_days_before: editLeadDays,
        reminder_note: editReminderNote.trim(),
      });
      setEditingReminderId(null);
      await onUpdated();
    } finally {
      setSavingReminder(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteVaccine(id);
    await onUpdated();
  };

  const summary = sheep.vaccine_summary;
  const activeReminders = sheep.vaccines.filter(
    (v) =>
      Boolean(v.next_due_at) &&
      v.reminder_outcome !== 'administered' &&
      v.reminder_outcome !== 'not_needed' &&
      v.reminder_outcome !== 'missed'
  );

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Toplam Kayıt</div>
          <div className="mt-0.5 text-base font-bold text-white">{summary.total_count}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Geciken</div>
          <div
            className={`mt-0.5 text-base font-bold ${
              summary.overdue_count > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {summary.overdue_count}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Aktif Hatırlatıcı</div>
          <div
            className={`mt-0.5 text-base font-bold ${
              summary.upcoming_count > 0 ? 'text-amber-300' : 'text-cyan-300'
            }`}
          >
            {activeReminders.length}
          </div>
        </div>
      </div>

      {/* Add Vaccination or Schedule Reminder Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
      >
        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 p-1">
          <button
            type="button"
            onClick={() => switchMode('completed')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-bold transition cursor-pointer ${
              formMode === 'completed'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Syringe className="h-3.5 w-3.5" />
            Yapılan İğne / Aşı Gir
          </button>
          <button
            type="button"
            onClick={() => switchMode('scheduled')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-bold transition cursor-pointer ${
              formMode === 'scheduled'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BellPlus className="h-3.5 w-3.5" />
            Hatırlatıcı Planla
          </button>
        </div>

        {/* Researched Turkish Vaccine Catalog Selector */}
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold text-slate-400">
            Aşı / İğne Kataloğu (Tekrar aralığı & doz otomatik dolar)
          </span>
          <select
            value={selectedTplName}
            onChange={(e) => applyTemplate(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          >
            {VACCINE_TEMPLATES.map((tpl) => (
              <option key={tpl.name} value={tpl.name}>
                {tpl.shortName} — {tpl.defaultDose} ({tpl.intervalLabel})
              </option>
            ))}
            <option value="__custom__">+ Özel / Başka İğne Adı Yaz...</option>
          </select>
        </label>

        {/* Researched Veterinary Info & Pregnancy Caution */}
        {activeTemplate && (
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2.5 py-2 space-y-1 text-[10px] leading-relaxed text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="flex items-center gap-1 font-semibold text-emerald-300">
                <Info className="h-3 w-3 shrink-0" />
                Aralık: {activeTemplate.intervalLabel}
              </span>
              {formMode === 'completed' && activeTemplate.firstTimeBoosterDays && (
                <button
                  type="button"
                  onClick={() =>
                    setNextDueAt(addDaysIso(administeredAt, activeTemplate.firstTimeBoosterDays!))
                  }
                  className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                >
                  İlk doz rapeli (+{activeTemplate.firstTimeBoosterDays} gün)
                </button>
              )}
            </div>
            <p className="text-slate-400">{activeTemplate.description}</p>
            {activeTemplate.pregnancyCaution && (
              <p className="flex items-start gap-1 text-amber-300 font-medium">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                <span>
                  {sheep.is_pregnant ? 'DİKKAT (BU HAYVAN GEBE): ' : 'Gebelik Notu: '}
                  {activeTemplate.pregnancyCaution}
                </span>
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            required
            value={vaccineName}
            onChange={(e) => setVaccineName(e.target.value)}
            placeholder="Aşı / iğne adı"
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

          {formMode === 'completed' && (
            <label className="space-y-0.5">
              <span className="text-[10px] text-slate-400">Uygulama Tarihi</span>
              <input
                type="date"
                required
                value={administeredAt}
                onChange={(e) => handleAdministeredDateChange(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
          )}

          <label className="space-y-0.5">
            <span className="flex items-center gap-1 text-[10px] text-amber-300">
              <Bell className="h-3 w-3" />
              {formMode === 'scheduled'
                ? 'Hatırlatma / Aşı Tarihi *'
                : 'Otomatik Sonraki Aşı Tarihi'}
            </span>
            <input
              type="date"
              required={formMode === 'scheduled'}
              value={nextDueAt}
              onChange={(e) => setNextDueAt(e.target.value)}
              className="w-full rounded-lg border border-amber-500/40 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10px] text-slate-400">Doz / Gram / ml</span>
            <input
              type="text"
              value={dose}
              onChange={(e) => setDose(e.target.value)}
              placeholder="Örn. 2 ml SC veya 5 gr"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
          </label>

          <label className="space-y-0.5">
            <span className="text-[10px] text-amber-200/80">Uyarı Zamanı</span>
            <select
              value={reminderDaysBefore}
              onChange={(e) => setReminderDaysBefore(Number(e.target.value))}
              className="w-full rounded-lg border border-amber-500/40 bg-slate-900 px-2.5 py-1.5 text-xs text-amber-100"
            >
              {LEAD_DAY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <input
            type="text"
            value={reminderNote}
            onChange={(e) => setReminderNote(e.target.value)}
            placeholder="Hatırlatma notu (örn. aç karnına, veteriner çağır)"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />

          {formMode === 'completed' && (
            <input
              type="text"
              value={batchNo}
              onChange={(e) => setBatchNo(e.target.value)}
              placeholder="Seri / Lot No"
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            />
          )}
        </div>

        {/* Apply same vaccine + exact same gram/ml dose to other sheep right here! */}
        {otherSheep.length > 0 && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-2.5 space-y-2">
            <button
              type="button"
              onClick={() => setApplyToOthers((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-semibold text-emerald-200 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                {applyToOthers ? (
                  <CheckSquare className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Square className="h-4 w-4 text-slate-500" />
                )}
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                Aynı aşı ve dozdan ({dose || '-'}) başka hayvanlara da vuruldu — Seç
              </span>
              {applyToOthers && (
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                  +{extraSheepIds.length} hayvan
                </span>
              )}
            </button>

            {applyToOthers && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>Bu hayvana ek olarak aynı iğne vurulanları işaretleyin:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setExtraSheepIds(
                        extraSheepIds.length === otherSheep.length
                          ? []
                          : otherSheep.map((s) => s.id)
                      )
                    }
                    className="font-semibold text-emerald-300 hover:underline cursor-pointer"
                  >
                    {extraSheepIds.length === otherSheep.length ? 'Temizle' : 'Tümünü Seç'}
                  </button>
                </div>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/90 p-1.5 space-y-0.5">
                  {otherSheep.map((s) => {
                    const checked = extraSheepIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleExtraSheep(s.id)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] hover:bg-slate-900 cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-100 truncate">{s.name}</span>
                        <span className="font-mono-tag text-[10px] text-amber-300">{s.ear_tag}</span>
                        {s.is_pregnant && (
                          <span className="rounded bg-fuchsia-500/20 px-1 text-[9px] font-bold text-fuchsia-200">
                            GEBE
                          </span>
                        )}
                        <span className="ml-auto text-[10px] text-slate-500 truncate">{s.breed}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={veterinarian}
            onChange={(e) => setVeterinarian(e.target.value)}
            placeholder="Veteriner Hekim"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className={`flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold text-slate-950 transition cursor-pointer ${
              formMode === 'scheduled'
                ? 'bg-amber-400 hover:bg-amber-300'
                : 'bg-emerald-500 hover:bg-emerald-400'
            }`}
          >
            {formMode === 'scheduled' ? (
              <BellPlus className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {applyToOthers && extraSheepIds.length > 0
              ? `${extraSheepIds.length + 1} Hayvana Kaydet`
              : formMode === 'scheduled'
              ? 'Hatırlatıcı Ekle'
              : 'Kaydet'}
          </button>
        </div>

        {savedNotice && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200">
            ✓ {savedNotice}
          </div>
        )}
      </form>

      {/* Vaccination History & Active Alerts with Vuruldu / Gerek Duyulmadı / Vurulmadı */}
      <div className="space-y-2">
        {sheep.vaccines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
            Henüz kayıtlı aşı veya hatırlatıcı yok.
          </div>
        ) : (
          sheep.vaccines.map((v) => {
            const state = getDueState(v);
            const isEditing = editingReminderId === v.id;
            const isScheduled = v.status === 'scheduled';
            const isResolving = resolvingId === v.id;

            return (
              <div
                key={v.id}
                className={`rounded-xl border p-3 space-y-2 ${
                  state.isOverdue
                    ? 'border-rose-500/50 bg-rose-950/20'
                    : state.needsAction || isScheduled
                    ? 'border-amber-500/45 bg-amber-950/15'
                    : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isScheduled && v.reminder_outcome === 'pending' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                          <Bell className="h-2.5 w-2.5" />
                          PLANLI
                        </span>
                      )}
                      <span className="text-xs font-bold text-white">{v.vaccine_name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${state.cls}`}>
                        {state.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-slate-500" />
                        {isScheduled ? `Plan: ${v.next_due_at || v.administered_at}` : v.administered_at}
                      </span>
                      <span>Doz: {v.dose || '-'}</span>
                      {v.next_due_at && v.reminder_outcome === 'pending' && (
                        <span className="text-amber-300/90">
                          🔔 {v.reminder_days_before || 7}g önce uyar
                        </span>
                      )}
                      {v.veterinarian && <span>{v.veterinarian}</span>}
                    </div>

                    {v.reminder_note && (
                      <p className="text-[11px] text-amber-200/90">Hatırlatma: {v.reminder_note}</p>
                    )}
                    {v.notes && <p className="text-[11px] text-slate-500">{v.notes}</p>}
                  </div>

                  {/* Secondary Icon Actions */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingReminderId(null) : openReminderEditor(v)
                      }
                      title="Hatırlatıcı ekle / düzenle"
                      className={`rounded-lg p-1.5 transition cursor-pointer ${
                        isEditing
                          ? 'bg-amber-500/25 text-amber-200'
                          : 'text-amber-300/80 hover:bg-amber-500/15 hover:text-amber-200'
                      }`}
                    >
                      <Bell className="h-3.5 w-3.5" />
                    </button>
                    {v.next_due_at && (
                      <button
                        type="button"
                        onClick={() => downloadVaccineIcs(sheep, v)}
                        title="Telefon / PC Takvimine Alarm Olarak Ekle (.ics)"
                        className="rounded-lg p-1.5 text-cyan-300/80 transition hover:bg-cyan-500/15 hover:text-cyan-200 cursor-pointer"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(v.id)}
                      title="Kaydı sil"
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 3-Button Due / Scheduled Vaccine Action Bar: Vuruldu | Gerek Duyulmadı | Vurulmadı */}
                {(state.needsAction || (isScheduled && v.reminder_outcome === 'pending')) && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
                    <span className="mr-auto text-[10px] font-semibold text-amber-200">
                      Tarihi gelen aşı durumu:
                    </span>
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => handleResolveOutcome(v, 'administered')}
                      className="flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Vuruldu
                    </button>
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => handleResolveOutcome(v, 'not_needed')}
                      className="flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Ban className="h-3.5 w-3.5 text-slate-400" />
                      Gerek Duyulmadı
                    </button>
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => handleResolveOutcome(v, 'missed')}
                      className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Vurulmadı
                    </button>
                  </div>
                )}

                {/* Inline Reminder Editor */}
                {isEditing && (
                  <div className="rounded-lg border border-amber-500/35 bg-slate-900/95 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                      <span>Aşı Hatırlatıcısını Düzenle</span>
                      <button
                        type="button"
                        onClick={() => setEditingReminderId(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Hatırlatma Tarihi</span>
                        <input
                          type="date"
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Ne Zaman Uyarsın?</span>
                        <select
                          value={editLeadDays}
                          onChange={(e) => setEditLeadDays(Number(e.target.value))}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                        >
                          {LEAD_DAY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editReminderNote}
                        onChange={(e) => setEditReminderNote(e.target.value)}
                        placeholder="Hatırlatma notu..."
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={savingReminder}
                        onClick={() => saveReminderEdit(v.id)}
                        className="flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Kaydet
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

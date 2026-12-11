import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calendar,
  Check,
  Info,
  Loader2,
  Plus,
  Save,
  Scale,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep } from '../../types/sheep';
import { getBreedProfile, WEIGHT_STAGE_LABELS } from '../../utils/breeds';
import { addDaysIso, formatDailyWeightGain } from '../../utils/formatters';
import {
  calculateTargetWeightEta,
  estimateWeightOnDate,
  type ForecastRateMode,
} from '../../utils/weightForecast';

interface WeightTabProps {
  sheep: Sheep;
  onUpdated: () => Promise<void>;
}

export function WeightTab({ sheep, onUpdated }: WeightTabProps) {
  const breedProfile = getBreedProfile(sheep.breed);
  const breedDefaultTarget =
    sheep.gender === 'male'
      ? breedProfile.targetAdultWeightMale
      : breedProfile.targetAdultWeightFemale;

  const activeTargetKg = sheep.target_weight_kg ?? breedDefaultTarget;
  const latestMeasuredDate =
    sheep.weight_stats.latest_measured_at ||
    sheep.birth_date ||
    new Date().toISOString().slice(0, 10);

  const [measuredAt, setMeasuredAt] = useState(new Date().toISOString().slice(0, 10));
  const [weightKg, setWeightKg] = useState('');
  const [stage, setStage] = useState('routine');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [targetInput, setTargetInput] = useState(String(activeTargetKg));
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetSavedToast, setTargetSavedToast] = useState(false);

  const [rateMode, setRateMode] = useState<ForecastRateMode>('overall');
  const [queryDate, setQueryDate] = useState(() => addDaysIso(latestMeasuredDate, 90));

  useEffect(() => {
    const nextTarget = sheep.target_weight_kg ?? breedDefaultTarget;
    setTargetInput(String(nextTarget));
    const baseDate =
      sheep.weight_stats.latest_measured_at ||
      sheep.birth_date ||
      new Date().toISOString().slice(0, 10);
    setQueryDate(addDaysIso(baseDate, 90));
    setRateMode('overall');
  }, [sheep.id, sheep.target_weight_kg, breedDefaultTarget, sheep.weight_stats.latest_measured_at, sheep.birth_date]);

  const parsedTargetKg = useMemo(() => {
    const n = Number(targetInput);
    return Number.isFinite(n) && n > 0 ? n : activeTargetKg;
  }, [targetInput, activeTargetKg]);

  const stats = sheep.weight_stats;
  const hasRecentSeparateRate =
    stats.recent_monthly_gain_kg !== null &&
    stats.monthly_gain_kg !== null &&
    stats.record_count >= 3;

  const eta = useMemo(
    () => calculateTargetWeightEta(sheep, parsedTargetKg, rateMode),
    [sheep, parsedTargetKg, rateMode]
  );

  const dateEstimate = useMemo(
    () => estimateWeightOnDate(sheep, queryDate, rateMode),
    [sheep, queryDate, rateMode]
  );

  const dailyGain = formatDailyWeightGain(
    rateMode === 'recent' && stats.recent_adg_grams !== null
      ? stats.recent_adg_grams
      : stats.overall_adg_grams
  );

  const chartData = useMemo(() => {
    const realPoints = sheep.weights.map((w) => ({
      date: w.measured_at.slice(2),
      fullDate: w.measured_at,
      kg: w.weight_kg,
      forecastKg: null as number | null,
      stage: WEIGHT_STAGE_LABELS[w.stage] || w.stage,
    }));

    // Connect latest real weighing to the future queried date (or estimated target date) with a dashed projection
    if (
      realPoints.length > 0 &&
      dateEstimate.kind === 'forecast' &&
      dateEstimate.estimatedKg !== null &&
      dateEstimate.diffDaysFromLatest > 0
    ) {
      const lastReal = realPoints[realPoints.length - 1];
      lastReal.forecastKg = lastReal.kg;
      realPoints.push({
        date: `${queryDate.slice(2)}*`,
        fullDate: queryDate,
        kg: null as unknown as number,
        forecastKg: dateEstimate.estimatedKg,
        stage: 'Tahmini Ağırlık',
      });
    }

    return realPoints;
  }, [sheep.weights, dateEstimate, queryDate]);

  const handleSaveTarget = async () => {
    const num = Number(targetInput);
    if (!Number.isFinite(num) || num <= 0 || num > 300) return;
    setSavingTarget(true);
    try {
      await api.updateSheep(sheep.id, { target_weight_kg: num });
      await onUpdated();
      setTargetSavedToast(true);
      setTimeout(() => setTargetSavedToast(false), 1800);
    } finally {
      setSavingTarget(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(weightKg);
    if (!Number.isFinite(num) || num <= 0) return;
    setSubmitting(true);
    try {
      await api.addWeight(sheep.id, {
        measured_at: measuredAt,
        weight_kg: num,
        stage,
        notes,
      });
      setWeightKg('');
      setNotes('');
      await onUpdated();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteWeight(id);
    await onUpdated();
  };

  const formatSignedKg = (val: number | null) => {
    if (val === null) return '-';
    return `${val > 0 ? '+' : ''}${val.toFixed(1)} kg`;
  };

  const activeMonthlyKg = eta.monthlyGainKg;

  return (
    <div className="space-y-4">
      {/* KPI Cards: Latest, Average, Monthly Gain, Months to Target */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Son Ağırlık</div>
          <div className="mt-0.5 text-base font-bold text-emerald-300">
            {stats.latest_weight_kg ? `${stats.latest_weight_kg.toFixed(1)} kg` : '-'}
          </div>
          {stats.weight_delta_kg !== null && (
            <div
              className={`text-[10px] font-semibold ${
                stats.weight_delta_kg >= 0 ? 'text-cyan-300' : 'text-rose-400'
              }`}
            >
              Son fark: {stats.weight_delta_kg > 0 ? '+' : ''}
              {stats.weight_delta_kg} kg
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Ortalama Ağırlık</div>
          <div className="mt-0.5 text-base font-bold text-cyan-300">
            {stats.average_weight_kg ? `${stats.average_weight_kg.toFixed(1)} kg` : '-'}
          </div>
          <div className="text-[10px] text-slate-500">
            {stats.record_count} tartım ortalaması
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5" title={dailyGain.explanation}>
          <div className="text-[10px] text-slate-400">Aylık Kilo Alışı</div>
          <div className="mt-0.5 flex items-baseline gap-1 text-base font-bold text-white">
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
              {activeMonthlyKg !== null
                ? `${activeMonthlyKg > 0 ? '+' : ''}${activeMonthlyKg.toFixed(1)}`
                : '-'}
            </span>
            {activeMonthlyKg !== null && (
              <span className="text-[10px] font-medium text-slate-400">kg/ay</span>
            )}
          </div>
          <div className="text-[10px] text-slate-400">
            {dailyGain.kpiValue !== '-' ? `${dailyGain.kpiValue} ${dailyGain.kpiUnit}` : 'En az 2 tartım'}
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5">
          <div className="text-[10px] text-amber-200/80">Hedefe Kalan Süre</div>
          <div className="mt-0.5 text-base font-bold text-amber-300">
            {eta.status === 'reached'
              ? 'Ulaşıldı ✓'
              : eta.status === 'on_track' && eta.monthsNeeded !== null
              ? `${eta.monthsNeeded.toFixed(1)} ay`
              : '-'}
          </div>
          <div className="text-[10px] text-amber-200/70">
            {eta.status === 'reached'
              ? `Hedef: ${parsedTargetKg} kg`
              : eta.status === 'on_track' && eta.estimatedDate
              ? `~${eta.estimatedDate}`
              : `Hedef: ${parsedTargetKg} kg`}
          </div>
        </div>
      </div>

      {dailyGain.isUnusual && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{dailyGain.explanation}</span>
        </div>
      )}

      {/* TARGET WEIGHT & DATE-BASED WEIGHT ESTIMATOR CARD */}
      <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-slate-950/90 via-slate-950/80 to-emerald-950/20 p-3.5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
            <Target className="h-4 w-4 text-amber-400" />
            Hedef Kilo &amp; Tarih Bazlı Ortalama Kilo Hesaplama
          </h4>

          {hasRecentSeparateRate && (
            <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setRateMode('overall')}
                className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
                  rateMode === 'overall'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Genel Ort. ({stats.monthly_gain_kg! > 0 ? '+' : ''}
                {stats.monthly_gain_kg?.toFixed(1)} kg/ay)
              </button>
              <button
                type="button"
                onClick={() => setRateMode('recent')}
                className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
                  rateMode === 'recent'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Son Tartım ({stats.recent_monthly_gain_kg! > 0 ? '+' : ''}
                {stats.recent_monthly_gain_kg?.toFixed(1)} kg/ay)
              </button>
            </div>
          )}
        </div>

        {/* Section 1: Target Weight Input & Months Countdown */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <label className="space-y-1">
              <span className="text-[10px] font-medium text-slate-400">
                Hedef Kilo (kg) — Irk Varsayılanı: {breedDefaultTarget} kg
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="5"
                  max="250"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="w-28 rounded-lg border border-amber-500/40 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-amber-200 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveTarget}
                  disabled={savingTarget}
                  className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-400/50 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50 cursor-pointer"
                >
                  {savingTarget ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : targetSavedToast ? (
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{targetSavedToast ? 'Kaydedildi' : 'Hedefi Kaydet'}</span>
                </button>
              </div>
            </label>

            <div className="text-right">
              <div className="text-[10px] text-slate-400">Hedef İlerleme</div>
              <div className="text-xs font-bold text-white">
                {eta.currentKg.toFixed(1)} kg / <span className="text-amber-300">{parsedTargetKg} kg</span>{' '}
                <span className="text-emerald-300">(%{eta.progressPct})</span>
              </div>
            </div>
          </div>

          {/* Progress bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                eta.status === 'reached'
                  ? 'bg-emerald-400'
                  : 'bg-gradient-to-r from-emerald-500 to-amber-400'
              }`}
              style={{ width: `${eta.progressPct}%` }}
            />
          </div>

          {/* ETA Narrative Box */}
          {eta.status === 'reached' && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200">
              <strong>✓ Hedef kiloya ulaşıldı!</strong> Hayvan şu an hedef kilonun{' '}
              <strong>{Math.abs(eta.remainingKg).toFixed(1)} kg</strong> üzerinde.
            </div>
          )}

          {eta.status === 'on_track' && eta.monthsNeeded !== null && eta.monthlyGainKg !== null && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-100">
              Aylık ortalama <strong>+{eta.monthlyGainKg.toFixed(2)} kg</strong> kilo alışı ile{' '}
              <strong>{parsedTargetKg} kg</strong> hedefine (kalan{' '}
              <strong>{eta.remainingKg.toFixed(1)} kg</strong>) ortalama{' '}
              <strong className="text-amber-300">
                {eta.monthsNeeded.toFixed(1)} ayda (~{eta.daysNeeded} gün)
              </strong>{' '}
              ulaşır. Tahmini hedef tarihi:{' '}
              <strong className="text-emerald-300">{eta.estimatedDate}</strong>.
            </div>
          )}

          {eta.status === 'no_rate' && (
            <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-2 text-[11px] text-slate-400">
              Hedefe kaç ayda ulaşılacağını hesaplamak için farklı tarihlerde en az 2 tartım kaydı girilmelidir.
            </div>
          )}

          {eta.status === 'stalled' && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-2.5 py-2 text-[11px] text-rose-200">
              Mevcut tartımlarda aylık kilo artışı <strong>{eta.monthlyGainKg?.toFixed(2)} kg/ay</strong>{' '}
              görünüyor (artış yok). Yeni tartım girildiğinde artış oranı otomatik güncellenir.
            </div>
          )}
        </div>

        {/* Section 2: Enter Any Date -> Compute Average Estimated Weight on That Date */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-300">
              <Calendar className="h-3.5 w-3.5" />
              Tarihe Göre Ortalama Kilo Hesapla
            </span>
            <div className="flex flex-wrap gap-1">
              {[
                { label: '+1 Ay', days: 30 },
                { label: '+2 Ay', days: 60 },
                { label: '+3 Ay', days: 90 },
                { label: '+6 Ay', days: 180 },
                { label: '+1 Yıl', days: 365 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setQueryDate(addDaysIso(latestMeasuredDate, preset.days))}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 items-center">
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">
                Tarih Seçin / Yazın (O tarihteki ortalama kilo hesaplanır)
              </span>
              <input
                type="date"
                value={queryDate}
                onChange={(e) => setQueryDate(e.target.value)}
                className="w-full rounded-lg border border-cyan-500/40 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 px-3 py-2">
              <div className="flex items-center justify-between text-[10px] text-cyan-200/80">
                <span>{queryDate} Tahmini Ortalama Kilo</span>
                {dateEstimate.diffDaysFromLatest !== 0 && (
                  <span>
                    {dateEstimate.diffDaysFromLatest > 0
                      ? `+${dateEstimate.monthsFromLatest} ay (${dateEstimate.diffDaysFromLatest}g)`
                      : `${dateEstimate.monthsFromLatest} ay`}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span className="text-lg font-extrabold text-cyan-300">
                  {dateEstimate.estimatedKg !== null ? `${dateEstimate.estimatedKg.toFixed(1)} kg` : '-'}
                </span>
                {dateEstimate.diffFromLatestKg !== null && (
                  <span
                    className={`text-[11px] font-bold ${
                      dateEstimate.diffFromLatestKg >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {formatSignedKg(dateEstimate.diffFromLatestKg)}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-300/90">
                {dateEstimate.estimatedKg !== null ? (
                  dateEstimate.estimatedKg >= parsedTargetKg ? (
                    <span className="text-emerald-300 font-semibold">
                      ✓ Bu tarihte {parsedTargetKg} kg hedefini +
                      {(dateEstimate.estimatedKg - parsedTargetKg).toFixed(1)} kg geçer
                    </span>
                  ) : (
                    <span>
                      {parsedTargetKg} kg hedefine{' '}
                      <strong className="text-amber-300">
                        {(parsedTargetKg - dateEstimate.estimatedKg).toFixed(1)} kg
                      </strong>{' '}
                      kalır
                    </span>
                  )
                ) : (
                  <span>{dateEstimate.note}</span>
                )}
              </div>
            </div>
          </div>

          <p className="text-[10px] text-slate-400">
            {dateEstimate.note} • Her yeni tartım kaydı eklendiğinde aylık kilo alışı ve tahminler otomatik olarak yeniden hesaplanır.
          </p>
        </div>
      </div>

      {/* Recharts Growth + Forecast Chart */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-200">Canlı Ağırlık Gelişim &amp; Tahmin Eğrisi</h4>
          <span className="text-[10px] text-slate-400">
            Hedef Kilo: <strong className="text-amber-300">{parsedTargetKg} kg</strong>
          </span>
        </div>

        <div className="h-44 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                  formatter={(val: number, name: string) => [
                    `${Number(val).toFixed(1)} kg`,
                    name === 'forecastKg' ? 'Tahmini Ağırlık' : 'Gerçek Tartım',
                  ]}
                />
                <ReferenceLine
                  y={parsedTargetKg}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: `Hedef ${parsedTargetKg} kg`, fill: '#f59e0b', fontSize: 9, position: 'insideTopRight' }}
                />
                <Area
                  type="monotone"
                  dataKey="kg"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#weightFill)"
                  dot={{ r: 3.5, fill: '#34d399', stroke: '#020617', strokeWidth: 1.5 }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecastKg"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 4, fill: '#22d3ee', stroke: '#020617', strokeWidth: 1.5 }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              Henüz tartım kaydı yok.
            </div>
          )}
        </div>
      </div>

      {/* Add New Weight Measurement */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
      >
        <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
          <Scale className="h-3.5 w-3.5" />
          Yeni Tartım Kaydet (Aylık Artış Oranı &amp; 3D Hacim Otomatik Güncellenir)
        </h4>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <input
            type="number"
            step="0.1"
            min="0.5"
            max="250"
            required
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            placeholder="Ağırlık (kg)"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="date"
            required
            value={measuredAt}
            onChange={(e) => setMeasuredAt(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="col-span-2 sm:col-span-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          >
            {Object.entries(WEIGHT_STAGE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Tartım notu (örn. mera dönüşü, besi sonu)"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Kaydet
          </button>
        </div>
      </form>

      {/* Weight History Table */}
      <div className="space-y-1.5">
        {[...sheep.weights].reverse().map((w) => (
          <div
            key={w.id}
            className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-3">
              <span className="font-bold text-emerald-300 w-16">{w.weight_kg.toFixed(1)} kg</span>
              <div>
                <div className="font-medium text-slate-200">
                  {WEIGHT_STAGE_LABELS[w.stage] || w.stage}
                </div>
                <div className="text-[10px] text-slate-500">
                  {w.measured_at} {w.notes ? `• ${w.notes}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleDelete(w.id)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

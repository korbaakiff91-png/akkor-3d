import type { Sheep } from '../types/sheep';
import { addDaysIso } from './formatters';

export type ForecastRateMode = 'overall' | 'recent';

export interface TargetWeightEta {
  status: 'reached' | 'on_track' | 'stalled' | 'no_rate';
  currentKg: number;
  targetKg: number;
  remainingKg: number;
  progressPct: number;
  monthlyGainKg: number | null;
  dailyGainGrams: number | null;
  monthsNeeded: number | null;
  daysNeeded: number | null;
  estimatedDate: string | null;
}

export interface DateWeightEstimate {
  kind: 'recorded' | 'interpolated' | 'forecast' | 'past_estimate' | 'insufficient_data';
  targetDate: string;
  estimatedKg: number | null;
  diffFromLatestKg: number | null;
  diffDaysFromLatest: number;
  monthsFromLatest: number;
  monthlyGainKg: number | null;
  note: string;
}

function parseIsoDays(iso: string): number {
  const t = new Date(`${iso}T00:00:00Z`).getTime();
  return Number.isNaN(t) ? NaN : Math.round(t / (1000 * 60 * 60 * 24));
}

export function getActiveGainMetrics(
  sheep: Sheep,
  mode: ForecastRateMode
): { dailyGainGrams: number | null; monthlyGainKg: number | null } {
  const stats = sheep.weight_stats;
  const dailyGrams =
    mode === 'recent' && stats.recent_adg_grams !== null
      ? stats.recent_adg_grams
      : stats.overall_adg_grams;

  if (dailyGrams === null || !Number.isFinite(dailyGrams)) {
    return { dailyGainGrams: null, monthlyGainKg: null };
  }

  const monthlyKg = Number(((dailyGrams * 30) / 1000).toFixed(2));
  return { dailyGainGrams: dailyGrams, monthlyGainKg: monthlyKg };
}

export function calculateTargetWeightEta(
  sheep: Sheep,
  targetWeightKg: number,
  mode: ForecastRateMode = 'overall'
): TargetWeightEta {
  const currentKg = sheep.weight_stats.latest_weight_kg ?? sheep.birth_weight_kg ?? 0;
  const latestDate =
    sheep.weight_stats.latest_measured_at ||
    sheep.birth_date ||
    new Date().toISOString().slice(0, 10);

  const { dailyGainGrams, monthlyGainKg } = getActiveGainMetrics(sheep, mode);
  const remainingKg = Number((targetWeightKg - currentKg).toFixed(1));
  const progressPct =
    targetWeightKg > 0 ? Math.min(100, Math.max(0, Math.round((currentKg / targetWeightKg) * 100))) : 0;

  if (remainingKg <= 0) {
    return {
      status: 'reached',
      currentKg,
      targetKg: targetWeightKg,
      remainingKg,
      progressPct: 100,
      monthlyGainKg,
      dailyGainGrams,
      monthsNeeded: 0,
      daysNeeded: 0,
      estimatedDate: latestDate,
    };
  }

  if (monthlyGainKg === null) {
    return {
      status: 'no_rate',
      currentKg,
      targetKg: targetWeightKg,
      remainingKg,
      progressPct,
      monthlyGainKg: null,
      dailyGainGrams: null,
      monthsNeeded: null,
      daysNeeded: null,
      estimatedDate: null,
    };
  }

  if (monthlyGainKg <= 0) {
    return {
      status: 'stalled',
      currentKg,
      targetKg: targetWeightKg,
      remainingKg,
      progressPct,
      monthlyGainKg,
      dailyGainGrams,
      monthsNeeded: null,
      daysNeeded: null,
      estimatedDate: null,
    };
  }

  const monthsNeeded = Number((remainingKg / monthlyGainKg).toFixed(1));
  const daysNeeded = Math.max(1, Math.round((remainingKg / monthlyGainKg) * 30));
  const estimatedDate = addDaysIso(latestDate, daysNeeded);

  return {
    status: 'on_track',
    currentKg,
    targetKg: targetWeightKg,
    remainingKg,
    progressPct,
    monthlyGainKg,
    dailyGainGrams,
    monthsNeeded,
    daysNeeded,
    estimatedDate,
  };
}

export function estimateWeightOnDate(
  sheep: Sheep,
  targetDateIso: string,
  mode: ForecastRateMode = 'overall'
): DateWeightEstimate {
  const currentKg = sheep.weight_stats.latest_weight_kg ?? sheep.birth_weight_kg ?? 0;
  const latestDate =
    sheep.weight_stats.latest_measured_at ||
    sheep.birth_date ||
    new Date().toISOString().slice(0, 10);

  const { dailyGainGrams, monthlyGainKg } = getActiveGainMetrics(sheep, mode);

  const targetDay = parseIsoDays(targetDateIso);
  const latestDay = parseIsoDays(latestDate);
  if (Number.isNaN(targetDay) || Number.isNaN(latestDay)) {
    return {
      kind: 'insufficient_data',
      targetDate: targetDateIso,
      estimatedKg: null,
      diffFromLatestKg: null,
      diffDaysFromLatest: 0,
      monthsFromLatest: 0,
      monthlyGainKg,
      note: 'Geçerli bir tarih seçiniz.',
    };
  }

  const diffDaysFromLatest = targetDay - latestDay;
  const monthsFromLatest = Number((diffDaysFromLatest / 30).toFixed(1));

  // Build deduplicated sorted timeline of real weighings
  const byDate = new Map<string, number>();
  for (const w of sheep.weights) {
    byDate.set(w.measured_at, w.weight_kg);
  }
  const pts = Array.from(byDate.entries())
    .map(([date, kg]) => ({ date, day: parseIsoDays(date), kg }))
    .filter((p) => !Number.isNaN(p.day))
    .sort((a, b) => a.day - b.day);

  // 1. Exact recorded weighing match
  const exact = pts.find((p) => p.day === targetDay);
  if (exact) {
    return {
      kind: 'recorded',
      targetDate: targetDateIso,
      estimatedKg: Number(exact.kg.toFixed(1)),
      diffFromLatestKg: Number((exact.kg - currentKg).toFixed(1)),
      diffDaysFromLatest,
      monthsFromLatest,
      monthlyGainKg,
      note: 'Bu tarihte gerçek tartım kaydı mevcut.',
    };
  }

  // 2. Historical interpolation between two recorded weighings
  if (pts.length >= 2 && targetDay > pts[0].day && targetDay < pts[pts.length - 1].day) {
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      if (targetDay > p0.day && targetDay < p1.day) {
        const ratio = (targetDay - p0.day) / (p1.day - p0.day);
        const interpKg = Number((p0.kg + (p1.kg - p0.kg) * ratio).toFixed(1));
        return {
          kind: 'interpolated',
          targetDate: targetDateIso,
          estimatedKg: interpKg,
          diffFromLatestKg: Number((interpKg - currentKg).toFixed(1)),
          diffDaysFromLatest,
          monthsFromLatest,
          monthlyGainKg,
          note: `${p0.date} (${p0.kg} kg) ve ${p1.date} (${p1.kg} kg) tartımları arası ortalama hesap.`,
        };
      }
    }
  }

  // 3. Projection using active daily/monthly growth rate
  if (dailyGainGrams === null || monthlyGainKg === null) {
    return {
      kind: 'insufficient_data',
      targetDate: targetDateIso,
      estimatedKg: null,
      diffFromLatestKg: null,
      diffDaysFromLatest,
      monthsFromLatest,
      monthlyGainKg: null,
      note: 'Tarih tahmini için farklı günlerde en az 2 tartım kaydı gereklidir.',
    };
  }

  const dailyKg = dailyGainGrams / 1000;
  const rawKg = currentKg + dailyKg * diffDaysFromLatest;
  const minFloor = Math.min(sheep.birth_weight_kg || 3.5, currentKg);
  const clampedKg = Number(Math.max(diffDaysFromLatest < 0 ? minFloor : 1, rawKg).toFixed(1));

  return {
    kind: diffDaysFromLatest >= 0 ? 'forecast' : 'past_estimate',
    targetDate: targetDateIso,
    estimatedKg: clampedKg,
    diffFromLatestKg: Number((clampedKg - currentKg).toFixed(1)),
    diffDaysFromLatest,
    monthsFromLatest,
    monthlyGainKg,
    note:
      diffDaysFromLatest >= 0
        ? `Aylık ${monthlyGainKg > 0 ? '+' : ''}${monthlyGainKg.toFixed(2)} kg artış hızıyla tahmini ortalama ağırlık.`
        : 'İlk tartımdan önceki tarih için geriye dönük ortalama tahmin.',
  };
}

import { getDb } from '../db/database.js';

export interface ExternalParentInfo {
  ear_tag?: string;
  name?: string;
  breed?: string;
  birth_year?: string;
}

export interface PedigreeNode {
  id: string | null;
  ear_tag: string;
  name: string;
  breed: string;
  gender: 'male' | 'female';
  birth_date?: string;
  birth_year?: string;
  is_external: boolean;
  father: PedigreeNode | null;
  mother: PedigreeNode | null;
}

export interface PedigreeReport {
  root: PedigreeNode;
  generations_found: number;
  common_ancestors: Array<{ id: string; ear_tag: string; name: string; count: number }>;
  inbreeding_warning: boolean;
}

interface SheepRow {
  id: string;
  ear_tag: string;
  name: string;
  breed: string;
  gender: 'male' | 'female';
  birth_date: string;
  mother_id: string | null;
  father_id: string | null;
  external_mother_info: string | null;
  external_father_info: string | null;
}

function parseExternal(jsonStr: string | null, gender: 'male' | 'female'): PedigreeNode | null {
  if (!jsonStr) return null;
  try {
    const parsed = JSON.parse(jsonStr) as ExternalParentInfo;
    if (!parsed.ear_tag && !parsed.name) return null;
    return {
      id: null,
      ear_tag: parsed.ear_tag || 'Harici Kayıt',
      name: parsed.name || 'İsimsiz',
      breed: parsed.breed || '-',
      gender,
      birth_year: parsed.birth_year || '',
      is_external: true,
      father: null,
      mother: null,
    };
  } catch {
    return null;
  }
}

export function buildPedigreeTree(sheepId: string, maxDepth = 3): PedigreeReport | null {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT id, ear_tag, name, breed, gender, birth_date,
           mother_id, father_id, external_mother_info, external_father_info
    FROM sheep WHERE id = ?
  `);

  const ancestorCounts = new Map<string, { id: string; ear_tag: string; name: string; count: number }>();
  let maxDepthReached = 0;

  function resolveNode(id: string, depth: number, visitedPath: Set<string>): PedigreeNode | null {
    if (visitedPath.has(id)) return null; // cycle safety
    const row = stmt.get(id) as SheepRow | undefined;
    if (!row) return null;

    if (depth > maxDepthReached) {
      maxDepthReached = depth;
    }

    if (depth > 0) {
      const prev = ancestorCounts.get(row.id);
      if (prev) {
        prev.count += 1;
      } else {
        ancestorCounts.set(row.id, {
          id: row.id,
          ear_tag: row.ear_tag,
          name: row.name,
          count: 1,
        });
      }
    }

    const nextPath = new Set(visitedPath);
    nextPath.add(id);

    let father: PedigreeNode | null = null;
    let mother: PedigreeNode | null = null;

    if (depth < maxDepth) {
      if (row.father_id) {
        father = resolveNode(row.father_id, depth + 1, nextPath);
      } else {
        father = parseExternal(row.external_father_info, 'male');
        if (father && depth + 1 > maxDepthReached) maxDepthReached = depth + 1;
      }

      if (row.mother_id) {
        mother = resolveNode(row.mother_id, depth + 1, nextPath);
      } else {
        mother = parseExternal(row.external_mother_info, 'female');
        if (mother && depth + 1 > maxDepthReached) maxDepthReached = depth + 1;
      }
    }

    return {
      id: row.id,
      ear_tag: row.ear_tag,
      name: row.name,
      breed: row.breed,
      gender: row.gender,
      birth_date: row.birth_date,
      birth_year: row.birth_date ? row.birth_date.slice(0, 4) : '',
      is_external: false,
      father,
      mother,
    };
  }

  const root = resolveNode(sheepId, 0, new Set());
  if (!root) return null;

  const common_ancestors = Array.from(ancestorCounts.values()).filter((a) => a.count > 1);

  return {
    root,
    generations_found: maxDepthReached,
    common_ancestors,
    inbreeding_warning: common_ancestors.length > 0,
  };
}

export interface WeightStats {
  latest_weight_kg: number | null;
  latest_measured_at: string | null;
  average_weight_kg: number | null; // Tüm tartımların ortalama ağırlığı
  previous_weight_kg: number | null;
  weight_delta_kg: number | null;
  weaning_90d_kg: number | null;
  overall_adg_grams: number | null; // Günlük Canlı Ağırlık Artışı (GCAA)
  recent_adg_grams: number | null;
  monthly_gain_kg: number | null; // Aylık ortalama kilo alışı (30 gün)
  recent_monthly_gain_kg: number | null; // Son 2 tartıma göre aylık kilo alışı (30 gün)
  record_count: number;
}

export function computeWeightStats(
  birthDate: string,
  birthWeightKg: number,
  records: Array<{ measured_at: string; weight_kg: number; stage: string }>
): WeightStats {
  const sorted = [...records].sort((a, b) => a.measured_at.localeCompare(b.measured_at));
  if (sorted.length === 0) {
    return {
      latest_weight_kg: birthWeightKg || null,
      latest_measured_at: birthDate || null,
      average_weight_kg: birthWeightKg ? Number(birthWeightKg.toFixed(1)) : null,
      previous_weight_kg: null,
      weight_delta_kg: null,
      weaning_90d_kg: null,
      overall_adg_grams: null,
      recent_adg_grams: null,
      monthly_gain_kg: null,
      recent_monthly_gain_kg: null,
      record_count: 0,
    };
  }

  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const weaning = sorted.find((r) => r.stage === 'weaning_90d') ?? null;

  const avgWeight = Number(
    (sorted.reduce((sum, r) => sum + r.weight_kg, 0) / sorted.length).toFixed(1)
  );

  // Build deduplicated chronological points (keep latest measurement for any duplicate date)
  const byDate = new Map<string, { measured_at: string; weight_kg: number; stage: string }>();
  for (const r of sorted) {
    byDate.set(r.measured_at, r);
  }
  const uniquePts = Array.from(byDate.values()).sort((a, b) =>
    a.measured_at.localeCompare(b.measured_at)
  );

  // If multiple non-birth weighings exist and the birth point was a synthetic default right next to an adult weighing,
  // base the growth span on actual weighings so the monthly rate stays realistic.
  const nonBirthPts = uniquePts.filter((p) => p.stage !== 'birth');
  let baseline = uniquePts[0];
  if (nonBirthPts.length >= 2 && uniquePts[0].stage === 'birth') {
    const birthToFirstDays = Math.round(
      (new Date(nonBirthPts[0].measured_at).getTime() - new Date(uniquePts[0].measured_at).getTime()) /
        (1000 * 60 * 60 * 24)
    );
    const jumpKg = nonBirthPts[0].weight_kg - uniquePts[0].weight_kg;
    if (birthToFirstDays < 15 && jumpKg > 25) {
      baseline = nonBirthPts[0];
    }
  }

  const latestTime = new Date(latest.measured_at).getTime();
  let overall_adg_grams: number | null = null;

  if (uniquePts.length >= 2) {
    const baseTime = new Date(baseline.measured_at).getTime();
    const spanDays = Math.round((latestTime - baseTime) / (1000 * 60 * 60 * 24));
    if (spanDays > 0) {
      overall_adg_grams = Math.round(((latest.weight_kg - baseline.weight_kg) * 1000) / spanDays);
    }
  } else if (birthDate && birthWeightKg > 0) {
    const birthTime = new Date(birthDate).getTime();
    const totalDays = Math.round((latestTime - birthTime) / (1000 * 60 * 60 * 24));
    if (totalDays > 0) {
      overall_adg_grams = Math.round(((latest.weight_kg - birthWeightKg) * 1000) / totalDays);
    }
  }

  let recent_adg_grams: number | null = null;
  if (uniquePts.length >= 2) {
    const lastPt = uniquePts[uniquePts.length - 1];
    const prevPt = uniquePts[uniquePts.length - 2];
    const diffDays = Math.round(
      (new Date(lastPt.measured_at).getTime() - new Date(prevPt.measured_at).getTime()) /
        (1000 * 60 * 60 * 24)
    );
    if (diffDays > 0) {
      recent_adg_grams = Math.round(((lastPt.weight_kg - prevPt.weight_kg) * 1000) / diffDays);
    }
  }

  const monthly_gain_kg =
    overall_adg_grams !== null ? Number(((overall_adg_grams * 30) / 1000).toFixed(2)) : null;
  const recent_monthly_gain_kg =
    recent_adg_grams !== null ? Number(((recent_adg_grams * 30) / 1000).toFixed(2)) : null;

  return {
    latest_weight_kg: latest.weight_kg,
    latest_measured_at: latest.measured_at,
    average_weight_kg: avgWeight,
    previous_weight_kg: prev ? prev.weight_kg : null,
    weight_delta_kg: prev ? Number((latest.weight_kg - prev.weight_kg).toFixed(2)) : null,
    weaning_90d_kg: weaning ? weaning.weight_kg : null,
    overall_adg_grams,
    recent_adg_grams,
    monthly_gain_kg,
    recent_monthly_gain_kg,
    record_count: sorted.length,
  };
}

export type VaccineAlertLevel = 'ok' | 'upcoming' | 'overdue' | 'none';

export interface VaccineSummary {
  alert_level: VaccineAlertLevel;
  overdue_count: number;
  upcoming_count: number;
  next_due_vaccine: string | null;
  next_due_date: string | null;
  days_until_next: number | null;
  total_count: number;
}

export function computeVaccineSummary(
  records: Array<{
    vaccine_name: string;
    next_due_at: string | null;
    status: string;
    reminder_days_before?: number | null;
    reminder_outcome?: string | null;
  }>
): VaccineSummary {
  if (records.length === 0) {
    return {
      alert_level: 'none',
      overdue_count: 0,
      upcoming_count: 0,
      next_due_vaccine: null,
      next_due_date: null,
      days_until_next: null,
      total_count: 0,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let overdueCount = 0;
  let upcomingCount = 0;
  let nearest: { name: string; date: string; days: number } | null = null;

  for (const r of records) {
    if (!r.next_due_at) continue;
    // Skip reminders already resolved as administered, not_needed, or missed
    if (
      r.reminder_outcome === 'administered' ||
      r.reminder_outcome === 'not_needed' ||
      r.reminder_outcome === 'missed'
    ) {
      continue;
    }
    const due = new Date(r.next_due_at);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const leadDays =
      typeof r.reminder_days_before === 'number' && r.reminder_days_before > 0
        ? Math.max(7, r.reminder_days_before)
        : 14;

    if (diffDays < 0) {
      overdueCount += 1;
    } else if (diffDays <= leadDays) {
      upcomingCount += 1;
    }

    if (!nearest || diffDays < nearest.days) {
      nearest = { name: r.vaccine_name, date: r.next_due_at, days: diffDays };
    }
  }

  let alert_level: VaccineAlertLevel = 'ok';
  if (overdueCount > 0) alert_level = 'overdue';
  else if (upcomingCount > 0) alert_level = 'upcoming';

  return {
    alert_level,
    overdue_count: overdueCount,
    upcoming_count: upcomingCount,
    next_due_vaccine: nearest?.name ?? null,
    next_due_date: nearest?.date ?? null,
    days_until_next: nearest?.days ?? null,
    total_count: records.length,
  };
}

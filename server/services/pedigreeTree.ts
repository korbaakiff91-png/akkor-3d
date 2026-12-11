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
  previous_weight_kg: number | null;
  weight_delta_kg: number | null;
  weaning_90d_kg: number | null;
  overall_adg_grams: number | null; // Günlük Canlı Ağırlık Artışı (GCAA)
  recent_adg_grams: number | null;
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
      previous_weight_kg: null,
      weight_delta_kg: null,
      weaning_90d_kg: null,
      overall_adg_grams: null,
      recent_adg_grams: null,
      record_count: 0,
    };
  }

  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const weaning = sorted.find((r) => r.stage === 'weaning_90d') ?? null;

  const birthTime = new Date(birthDate).getTime();
  const latestTime = new Date(latest.measured_at).getTime();
  const totalDays = Math.max(0, Math.round((latestTime - birthTime) / (1000 * 60 * 60 * 24)));

  const firstWeight =
    sorted[0].stage === 'birth' ? sorted[0].weight_kg : birthWeightKg || sorted[0].weight_kg;

  const overall_adg_grams =
    totalDays > 0 ? Math.round(((latest.weight_kg - firstWeight) * 1000) / totalDays) : null;

  let recent_adg_grams: number | null = null;
  if (prev) {
    const prevTime = new Date(prev.measured_at).getTime();
    const diffDays = Math.round((latestTime - prevTime) / (1000 * 60 * 60 * 24));
    if (diffDays > 0) {
      recent_adg_grams = Math.round(((latest.weight_kg - prev.weight_kg) * 1000) / diffDays);
    }
  }

  return {
    latest_weight_kg: latest.weight_kg,
    latest_measured_at: latest.measured_at,
    previous_weight_kg: prev ? prev.weight_kg : null,
    weight_delta_kg: prev ? Number((latest.weight_kg - prev.weight_kg).toFixed(2)) : null,
    weaning_90d_kg: weaning ? weaning.weight_kg : null,
    overall_adg_grams,
    recent_adg_grams,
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

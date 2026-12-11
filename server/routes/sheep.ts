import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, setSetting } from '../db/database.js';
import { seedDemoFlock } from '../db/seed.js';
import {
  buildPedigreeTree,
  computeVaccineSummary,
  computeWeightStats,
} from '../services/pedigreeTree.js';

export const sheepRouter = Router();

interface SheepRow {
  id: string;
  ear_tag: string;
  name: string;
  breed: string;
  gender: 'male' | 'female';
  birth_date: string;
  birth_type: string;
  birth_weight_kg: number;
  target_weight_kg?: number | null;
  bcs_score: number;
  coat_color_hex: string;
  face_color_hex: string;
  tail_type: 'fat' | 'thin';
  has_horns: number;
  status: string;
  flock_group: string;
  mother_id: string | null;
  father_id: string | null;
  external_mother_info: string | null;
  external_father_info: string | null;
  active_model_type: 'parametric' | 'glb';
  model_glb_path: string | null;
  model_snapshot_path: string | null;
  glb_eyes_json?: string | null;
  is_pregnant?: number;
  mating_date?: string | null;
  expected_birth_date?: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

function enrichSheepRow(row: SheepRow) {
  const db = getDb();
  const weights = db
    .prepare('SELECT * FROM weight_records WHERE sheep_id = ? ORDER BY measured_at ASC')
    .all(row.id) as Array<{
    id: string;
    measured_at: string;
    weight_kg: number;
    stage: string;
    notes: string;
  }>;

  const vaccines = db
    .prepare('SELECT * FROM vaccination_records WHERE sheep_id = ? ORDER BY administered_at DESC')
    .all(row.id) as Array<{
    id: string;
    vaccine_name: string;
    category: string;
    administered_at: string;
    next_due_at: string | null;
    dose: string;
    batch_no: string;
    veterinarian: string;
    status: string;
    notes: string;
    reminder_days_before?: number;
    reminder_note?: string;
    reminder_outcome?: string;
  }>;

  const photos = db
    .prepare('SELECT * FROM sheep_photos WHERE sheep_id = ? ORDER BY is_primary DESC, created_at DESC')
    .all(row.id) as Array<{
    id: string;
    angle: string;
    file_path: string;
    is_primary: number;
    dominant_colors_json: string | null;
    created_at: string;
  }>;

  const latestJob = db
    .prepare('SELECT * FROM model_jobs WHERE sheep_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(row.id) as Record<string, unknown> | undefined;

  const weightStats = computeWeightStats(row.birth_date, row.birth_weight_kg, weights);
  const vaccineSummary = computeVaccineSummary(vaccines);

  return {
    ...row,
    has_horns: Boolean(row.has_horns),
    is_pregnant: Boolean(row.is_pregnant),
    mating_date: row.mating_date ?? null,
    expected_birth_date: row.expected_birth_date ?? null,
    target_weight_kg:
      row.target_weight_kg !== undefined && row.target_weight_kg !== null
        ? Number(row.target_weight_kg)
        : null,
    external_mother_info: row.external_mother_info ? JSON.parse(row.external_mother_info) : null,
    external_father_info: row.external_father_info ? JSON.parse(row.external_father_info) : null,
    glb_eyes_config: row.glb_eyes_json ? JSON.parse(row.glb_eyes_json) : null,
    primary_photo: photos[0]?.file_path ?? null,
    photo_count: photos.length,
    weight_stats: weightStats,
    vaccine_summary: vaccineSummary,
    latest_model_job: latestJob ?? null,
    weights,
    vaccines,
    photos,
  };
}

// GET /api/sheep — list all sheep with enriched summaries
sheepRouter.get('/', (req, res) => {
  try {
    const db = getDb();
    const search = String(req.query.search || '').trim().toLowerCase();
    const breed = String(req.query.breed || '').trim();
    const gender = String(req.query.gender || '').trim();
    const alert = String(req.query.alert || '').trim();

    const rows = db
      .prepare('SELECT * FROM sheep ORDER BY created_at DESC, name ASC')
      .all() as unknown as SheepRow[];

    let items = rows.map((row) => enrichSheepRow(row));

    if (search) {
      items = items.filter(
        (s) =>
          s.name.toLowerCase().includes(search) ||
          s.ear_tag.toLowerCase().includes(search) ||
          s.breed.toLowerCase().includes(search) ||
          s.flock_group.toLowerCase().includes(search)
      );
    }
    if (breed && breed !== 'all') {
      items = items.filter((s) => s.breed === breed);
    }
    if (gender && gender !== 'all') {
      items = items.filter((s) => s.gender === gender);
    }
    if (alert === 'due') {
      items = items.filter(
        (s) => s.vaccine_summary.alert_level === 'overdue' || s.vaccine_summary.alert_level === 'upcoming'
      );
    }

    // Dashboard KPI summary
    const totalAnimals = rows.length;
    const overdueAlerts = items.filter((s) => s.vaccine_summary.alert_level === 'overdue').length;
    const upcomingAlerts = items.filter((s) => s.vaccine_summary.alert_level === 'upcoming').length;
    const with3dGlb = items.filter((s) => Boolean(s.model_glb_path)).length;
    const avgWeight =
      items.length > 0
        ? Number(
            (
              items.reduce((acc, s) => acc + (s.weight_stats.latest_weight_kg || 0), 0) /
              items.length
            ).toFixed(1)
          )
        : 0;

    res.json({
      items,
      stats: {
        total_animals: totalAnimals,
        overdue_alerts: overdueAlerts,
        upcoming_alerts: upcomingAlerts,
        glb_model_count: with3dGlb,
        avg_weight_kg: avgWeight,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Sürü listesi alınamadı.' });
  }
});

// GET /api/sheep/:id — detailed record + 3-gen pedigree
sheepRouter.get('/:id', (req, res) => {
  try {
    const db = getDb();
    const row = db.prepare('SELECT * FROM sheep WHERE id = ?').get(req.params.id) as
      | SheepRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Hayvan kaydı bulunamadı.' });
      return;
    }
    const enriched = enrichSheepRow(row);
    const pedigree = buildPedigreeTree(row.id, 3);
    res.json({ ...enriched, pedigree });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Kayıt alınamadı.' });
  }
});

// GET /api/sheep/:id/pedigree
sheepRouter.get('/:id/pedigree', (req, res) => {
  try {
    const depth = Math.min(4, Math.max(1, Number(req.query.depth) || 3));
    const tree = buildPedigreeTree(req.params.id, depth);
    if (!tree) {
      res.status(404).json({ error: 'Hayvan kaydı bulunamadı.' });
      return;
    }
    res.json(tree);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Soyağacı alınamadı.' });
  }
});

// POST /api/sheep — create new sheep
sheepRouter.post('/', (req, res) => {
  try {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const earTag = String(b.ear_tag || '').trim();
    const name = String(b.name || '').trim();
    if (!earTag || !name) {
      res.status(400).json({ error: 'Küpe numarası ve hayvan adı zorunludur.' });
      return;
    }

    const id = `shp-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const gender = b.gender === 'male' ? 'male' : 'female';
    const birthDate = String(b.birth_date || now.slice(0, 10));
    const birthWeight = Number(b.birth_weight_kg) || 4.2;
    const targetWeight =
      b.target_weight_kg !== undefined && b.target_weight_kg !== null && b.target_weight_kg !== ''
        ? Number(b.target_weight_kg)
        : null;
    const currentWeight = b.current_weight_kg ? Number(b.current_weight_kg) : null;

    db.prepare(`
      INSERT INTO sheep (
        id, ear_tag, name, breed, gender, birth_date, birth_type, birth_weight_kg, target_weight_kg,
        bcs_score, coat_color_hex, face_color_hex, tail_type, has_horns, status,
        flock_group, mother_id, father_id, external_mother_info, external_father_info,
        active_model_type, is_pregnant, mating_date, expected_birth_date, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'parametric', ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      earTag,
      name,
      String(b.breed || 'Akkaraman'),
      gender,
      birthDate,
      String(b.birth_type || 'single'),
      birthWeight,
      targetWeight && Number.isFinite(targetWeight) && targetWeight > 0 ? targetWeight : null,
      Number(b.bcs_score) || 3.2,
      String(b.coat_color_hex || '#f3efe6'),
      String(b.face_color_hex || '#2d2926'),
      b.tail_type === 'thin' ? 'thin' : 'fat',
      b.has_horns ? 1 : 0,
      String(b.status || 'active'),
      String(b.flock_group || 'Ana Damızlık Sürüsü'),
      b.mother_id ? String(b.mother_id) : null,
      b.father_id ? String(b.father_id) : null,
      b.external_mother_info ? JSON.stringify(b.external_mother_info) : null,
      b.external_father_info ? JSON.stringify(b.external_father_info) : null,
      gender === 'female' && b.is_pregnant ? 1 : 0,
      gender === 'female' && b.mating_date ? String(b.mating_date) : null,
      gender === 'female' && b.expected_birth_date ? String(b.expected_birth_date) : null,
      String(b.notes || ''),
      now,
      now
    );

    // Record initial birth weight automatically
    db.prepare(`
      INSERT INTO weight_records (id, sheep_id, measured_at, weight_kg, stage, notes, created_at)
      VALUES (?, ?, ?, ?, 'birth', 'Doğum ağırlığı', ?)
    `).run(`w-${crypto.randomUUID().slice(0, 8)}`, id, birthDate, birthWeight, now);

    // If user also supplied current weight > birth weight, add a routine measurement
    if (currentWeight && currentWeight > birthWeight) {
      db.prepare(`
        INSERT INTO weight_records (id, sheep_id, measured_at, weight_kg, stage, notes, created_at)
        VALUES (?, ?, ?, ?, 'routine', 'Kayıt anı güncel ağırlık', ?)
      `).run(`w-${crypto.randomUUID().slice(0, 8)}`, id, now.slice(0, 10), currentWeight, now);
    }

    const created = db.prepare('SELECT * FROM sheep WHERE id = ?').get(id) as unknown as SheepRow;
    res.status(201).json({ ...enrichSheepRow(created), pedigree: buildPedigreeTree(id, 3) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hayvan kaydedilemedi.';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Bu küpe numarası zaten kayıtlı.' });
      return;
    }
    res.status(500).json({ error: msg });
  }
});

// PUT /api/sheep/:id — update sheep fields
sheepRouter.put('/:id', (req, res) => {
  try {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM sheep WHERE id = ?').get(req.params.id) as
      | SheepRow
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Hayvan kaydı bulunamadı.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    const now = new Date().toISOString();

    const motherId = b.mother_id !== undefined ? (b.mother_id ? String(b.mother_id) : null) : existing.mother_id;
    const fatherId = b.father_id !== undefined ? (b.father_id ? String(b.father_id) : null) : existing.father_id;
    if (motherId === req.params.id || fatherId === req.params.id) {
      res.status(400).json({ error: 'Bir hayvan kendi annesi veya babası olamaz.' });
      return;
    }

    db.prepare(`
      UPDATE sheep SET
        ear_tag = ?,
        name = ?,
        breed = ?,
        gender = ?,
        birth_date = ?,
        birth_type = ?,
        birth_weight_kg = ?,
        target_weight_kg = ?,
        bcs_score = ?,
        coat_color_hex = ?,
        face_color_hex = ?,
        tail_type = ?,
        has_horns = ?,
        status = ?,
        flock_group = ?,
        mother_id = ?,
        father_id = ?,
        external_mother_info = ?,
        external_father_info = ?,
        active_model_type = ?,
        glb_eyes_json = ?,
        is_pregnant = ?,
        mating_date = ?,
        expected_birth_date = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      b.ear_tag !== undefined ? String(b.ear_tag).trim() : existing.ear_tag,
      b.name !== undefined ? String(b.name).trim() : existing.name,
      b.breed !== undefined ? String(b.breed) : existing.breed,
      b.gender !== undefined ? String(b.gender) : existing.gender,
      b.birth_date !== undefined ? String(b.birth_date) : existing.birth_date,
      b.birth_type !== undefined ? String(b.birth_type) : existing.birth_type,
      b.birth_weight_kg !== undefined ? Number(b.birth_weight_kg) : existing.birth_weight_kg,
      b.target_weight_kg !== undefined
        ? b.target_weight_kg !== null && b.target_weight_kg !== '' && Number(b.target_weight_kg) > 0
          ? Number(b.target_weight_kg)
          : null
        : (existing.target_weight_kg ?? null),
      b.bcs_score !== undefined ? Number(b.bcs_score) : existing.bcs_score,
      b.coat_color_hex !== undefined ? String(b.coat_color_hex) : existing.coat_color_hex,
      b.face_color_hex !== undefined ? String(b.face_color_hex) : existing.face_color_hex,
      b.tail_type !== undefined ? String(b.tail_type) : existing.tail_type,
      b.has_horns !== undefined ? (b.has_horns ? 1 : 0) : existing.has_horns,
      b.status !== undefined ? String(b.status) : existing.status,
      b.flock_group !== undefined ? String(b.flock_group) : existing.flock_group,
      motherId,
      fatherId,
      b.external_mother_info !== undefined
        ? b.external_mother_info
          ? JSON.stringify(b.external_mother_info)
          : null
        : existing.external_mother_info,
      b.external_father_info !== undefined
        ? b.external_father_info
          ? JSON.stringify(b.external_father_info)
          : null
        : existing.external_father_info,
      b.active_model_type !== undefined ? String(b.active_model_type) : existing.active_model_type,
      b.glb_eyes_config !== undefined
        ? b.glb_eyes_config
          ? JSON.stringify(b.glb_eyes_config)
          : null
        : (existing.glb_eyes_json ?? null),
      b.is_pregnant !== undefined ? (b.is_pregnant ? 1 : 0) : (existing.is_pregnant ?? 0),
      b.mating_date !== undefined
        ? b.mating_date
          ? String(b.mating_date)
          : null
        : (existing.mating_date ?? null),
      b.expected_birth_date !== undefined
        ? b.expected_birth_date
          ? String(b.expected_birth_date)
          : null
        : (existing.expected_birth_date ?? null),
      b.notes !== undefined ? String(b.notes) : existing.notes,
      now,
      req.params.id
    );

    const updated = db.prepare('SELECT * FROM sheep WHERE id = ?').get(req.params.id) as unknown as SheepRow;
    res.json({ ...enrichSheepRow(updated), pedigree: buildPedigreeTree(updated.id, 3) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Güncelleme başarısız.';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Bu küpe numarası başka bir hayvana ait.' });
      return;
    }
    res.status(500).json({ error: msg });
  }
});

// DELETE /api/sheep/:id
sheepRouter.delete('/:id', (req, res) => {
  try {
    const db = getDb();
    const info = db.prepare('DELETE FROM sheep WHERE id = ?').run(req.params.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Hayvan kaydı bulunamadı.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Silme işlemi başarısız.' });
  }
});

// POST /api/sheep/demo/clear — wipe all demo/flock data so user can start fresh
sheepRouter.post('/demo/clear', (_req, res) => {
  try {
    const db = getDb();
    db.exec('DELETE FROM model_jobs; DELETE FROM vaccination_records; DELETE FROM weight_records; DELETE FROM sheep_photos; DELETE FROM sheep;');
    setSetting('demo_seeded', '1');
    res.json({ cleared: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Veriler temizlenemedi.' });
  }
});

// POST /api/sheep/demo/restore — restore 3-gen sample flock
sheepRouter.post('/demo/restore', (_req, res) => {
  try {
    const db = getDb();
    db.exec('DELETE FROM model_jobs; DELETE FROM vaccination_records; DELETE FROM weight_records; DELETE FROM sheep_photos; DELETE FROM sheep;');
    const result = seedDemoFlock(true);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Demo verisi yüklenemedi.' });
  }
});

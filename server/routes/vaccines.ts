import crypto from 'node:crypto';
import { Router } from 'express';
import { getAllSettings, getDb } from '../db/database.js';

export const vaccinesRouter = Router();

// POST /api/sheep/:id/vaccines
vaccinesRouter.post('/:id/vaccines', (req, res) => {
  try {
    const db = getDb();
    const sheepId = req.params.id;
    const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sheepId);
    if (!exists) {
      res.status(404).json({ error: 'Hayvan bulunamadı.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    const vaccineName = String(b.vaccine_name || '').trim();
    if (!vaccineName) {
      res.status(400).json({ error: 'Aşı adı zorunludur.' });
      return;
    }

    const settings = getAllSettings();
    const id = `v-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO vaccination_records (
        id, sheep_id, vaccine_name, category, administered_at, next_due_at,
        dose, batch_no, veterinarian, status, notes, reminder_days_before, reminder_note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      sheepId,
      vaccineName,
      String(b.category || 'mandatory'),
      String(b.administered_at || now.slice(0, 10)),
      b.next_due_at ? String(b.next_due_at) : null,
      String(b.dose || '2 ml SC'),
      String(b.batch_no || ''),
      String(b.veterinarian || settings.veterinarian_name || ''),
      b.status === 'scheduled' ? 'scheduled' : 'completed',
      String(b.notes || ''),
      Number(b.reminder_days_before) > 0 ? Number(b.reminder_days_before) : 7,
      String(b.reminder_note || ''),
      now
    );

    const record = db.prepare('SELECT * FROM vaccination_records WHERE id = ?').get(id);
    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Aşı kaydı eklenemedi.' });
  }
});

// POST /api/vaccines/bulk — apply a vaccination to multiple sheep in one click
vaccinesRouter.post('/bulk', (req, res) => {
  try {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const sheepIds = Array.isArray(b.sheep_ids) ? (b.sheep_ids as string[]) : [];
    const vaccineName = String(b.vaccine_name || '').trim();

    if (sheepIds.length === 0 || !vaccineName) {
      res.status(400).json({ error: 'En az bir hayvan ve aşı adı seçilmelidir.' });
      return;
    }

    const settings = getAllSettings();
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO vaccination_records (
        id, sheep_id, vaccine_name, category, administered_at, next_due_at,
        dose, batch_no, veterinarian, status, notes, reminder_days_before, reminder_note, reminder_outcome, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `);

    const leadDays = Number(b.reminder_days_before) > 0 ? Number(b.reminder_days_before) : 7;
    const status = b.status === 'scheduled' ? 'scheduled' : 'completed';

    const ids: string[] = [];
    for (const sid of sheepIds) {
      const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sid);
      if (!exists) continue;
      const vid = `v-${crypto.randomUUID().slice(0, 8)}`;
      stmt.run(
        vid,
        sid,
        vaccineName,
        String(b.category || 'mandatory'),
        String(b.administered_at || now.slice(0, 10)),
        b.next_due_at ? String(b.next_due_at) : null,
        String(b.dose || '2 ml SC'),
        String(b.batch_no || ''),
        String(b.veterinarian || settings.veterinarian_name || ''),
        status,
        String(b.notes || 'Toplu sürü aşılama'),
        leadDays,
        String(b.reminder_note || ''),
        now
      );
      ids.push(vid);
    }

    res.status(201).json({ inserted: ids.length, ids });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Toplu aşılama kaydedilemedi.' });
  }
});

// PUT /api/vaccines/records/:vaccineId — update reminder date, lead days, note, or mark scheduled vaccine completed
vaccinesRouter.put('/records/:vaccineId', (req, res) => {
  try {
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM vaccination_records WHERE id = ?')
      .get(req.params.vaccineId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Aşı kaydı bulunamadı.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    const nextStatus =
      b.status === 'scheduled' || b.status === 'completed'
        ? b.status
        : String(existing.status || 'completed');

    db.prepare(`
      UPDATE vaccination_records SET
        administered_at = ?,
        next_due_at = ?,
        status = ?,
        notes = ?,
        reminder_days_before = ?,
        reminder_note = ?
      WHERE id = ?
    `).run(
      b.administered_at !== undefined ? String(b.administered_at) : String(existing.administered_at),
      b.next_due_at !== undefined
        ? b.next_due_at
          ? String(b.next_due_at)
          : null
        : existing.next_due_at
        ? String(existing.next_due_at)
        : null,
      nextStatus,
      b.notes !== undefined ? String(b.notes) : String(existing.notes || ''),
      b.reminder_days_before !== undefined
        ? Math.max(1, Number(b.reminder_days_before) || 7)
        : Number(existing.reminder_days_before) || 7,
      b.reminder_note !== undefined ? String(b.reminder_note) : String(existing.reminder_note || ''),
      req.params.vaccineId
    );

    const updated = db
      .prepare('SELECT * FROM vaccination_records WHERE id = ?')
      .get(req.params.vaccineId);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Aşı hatırlatıcısı güncellenemedi.' });
  }
});

// POST /api/vaccines/records/:vaccineId/resolve — mark due vaccine as Vuruldu (administered), Gerek Duyulmadı (not_needed), or Vurulmadı (missed)
vaccinesRouter.post('/records/:vaccineId/resolve', (req, res) => {
  try {
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM vaccination_records WHERE id = ?')
      .get(req.params.vaccineId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Aşı kaydı bulunamadı.' });
      return;
    }

    const b = (req.body || {}) as {
      outcome?: string;
      next_due_at?: string | null;
      note?: string;
    };
    const outcome = b.outcome;
    if (outcome !== 'administered' && outcome !== 'not_needed' && outcome !== 'missed') {
      res.status(400).json({ error: 'Geçersiz aşı sonucu.' });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const extraNote = String(b.note || '').trim();

    if (outcome === 'administered') {
      if (existing.status === 'scheduled') {
        // Convert scheduled reminder into a completed shot and schedule next repeat if provided
        db.prepare(`
          UPDATE vaccination_records SET
            status = 'completed',
            administered_at = ?,
            next_due_at = ?,
            reminder_outcome = ?,
            notes = ?
          WHERE id = ?
        `).run(
          todayIso,
          b.next_due_at ? String(b.next_due_at) : null,
          b.next_due_at ? 'pending' : 'administered',
          extraNote || String(existing.notes || ''),
          req.params.vaccineId
        );
      } else {
        // Mark previous record's reminder resolved and insert today's newly administered booster
        db.prepare("UPDATE vaccination_records SET reminder_outcome = 'administered' WHERE id = ?").run(
          req.params.vaccineId
        );
        const newId = `v-${crypto.randomUUID().slice(0, 8)}`;
        db.prepare(`
          INSERT INTO vaccination_records (
            id, sheep_id, vaccine_name, category, administered_at, next_due_at,
            dose, batch_no, veterinarian, status, notes, reminder_days_before, reminder_note, reminder_outcome, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, 'pending', ?)
        `).run(
          newId,
          String(existing.sheep_id),
          String(existing.vaccine_name),
          String(existing.category || 'mandatory'),
          todayIso,
          b.next_due_at ? String(b.next_due_at) : null,
          String(existing.dose || '2 ml SC'),
          String(existing.batch_no || ''),
          String(existing.veterinarian || ''),
          extraNote || 'Hatırlatma takvimine göre tekrar dozu uygulandı',
          Number(existing.reminder_days_before) || 7,
          String(existing.reminder_note || ''),
          now
        );
      }
      res.json({ ok: true, outcome: 'administered' });
      return;
    }

    // not_needed or missed
    const existingNotes = String(existing.notes || '');
    const mergedNotes = extraNote
      ? existingNotes
        ? `${existingNotes} • ${extraNote}`
        : extraNote
      : existingNotes;

    db.prepare(
      'UPDATE vaccination_records SET reminder_outcome = ?, notes = ? WHERE id = ?'
    ).run(outcome, mergedNotes, req.params.vaccineId);

    res.json({ ok: true, outcome });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Aşı durumu güncellenemedi.' });
  }
});

// DELETE /api/vaccines/records/:vaccineId
vaccinesRouter.delete('/records/:vaccineId', (req, res) => {
  try {
    const db = getDb();
    const info = db.prepare('DELETE FROM vaccination_records WHERE id = ?').run(req.params.vaccineId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Aşı kaydı bulunamadı.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Aşı kaydı silinemedi.' });
  }
});

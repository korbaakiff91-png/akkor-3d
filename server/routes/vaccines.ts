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
        dose, batch_no, veterinarian, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      String(b.status || 'completed'),
      String(b.notes || ''),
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
        dose, batch_no, veterinarian, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)
    `);

    let inserted = 0;
    for (const sid of sheepIds) {
      const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sid);
      if (!exists) continue;
      stmt.run(
        `v-${crypto.randomUUID().slice(0, 8)}`,
        sid,
        vaccineName,
        String(b.category || 'mandatory'),
        String(b.administered_at || now.slice(0, 10)),
        b.next_due_at ? String(b.next_due_at) : null,
        String(b.dose || '2 ml SC'),
        String(b.batch_no || ''),
        String(b.veterinarian || settings.veterinarian_name || ''),
        String(b.notes || 'Toplu sürü aşılama'),
        now
      );
      inserted += 1;
    }

    res.status(201).json({ inserted });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Toplu aşılama kaydedilemedi.' });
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

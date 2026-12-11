import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/database.js';

export const weightsRouter = Router();

// POST /api/sheep/:id/weights
weightsRouter.post('/:id/weights', (req, res) => {
  try {
    const db = getDb();
    const sheepId = req.params.id;
    const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sheepId);
    if (!exists) {
      res.status(404).json({ error: 'Hayvan bulunamadı.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    const weightKg = Number(b.weight_kg);
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 300) {
      res.status(400).json({ error: 'Geçerli bir ağırlık değeri (0 - 300 kg) giriniz.' });
      return;
    }

    const measuredAt = String(b.measured_at || new Date().toISOString().slice(0, 10));
    const stage = String(b.stage || 'routine');
    const notes = String(b.notes || '');
    const id = `w-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO weight_records (id, sheep_id, measured_at, weight_kg, stage, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, sheepId, measuredAt, weightKg, stage, notes, now);

    const record = db.prepare('SELECT * FROM weight_records WHERE id = ?').get(id);
    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Kilo kaydı eklenemedi.' });
  }
});

// DELETE /api/weights/:weightId
weightsRouter.delete('/records/:weightId', (req, res) => {
  try {
    const db = getDb();
    const info = db.prepare('DELETE FROM weight_records WHERE id = ?').run(req.params.weightId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Tartım kaydı bulunamadı.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Tartım kaydı silinemedi.' });
  }
});

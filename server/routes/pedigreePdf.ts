import { Router } from 'express';
import { getDb } from '../db/database.js';
import { generatePedigreePdfBuffer } from '../services/pdfGenerator.js';

export const pedigreePdfRouter = Router();

// GET /api/sheep/:id/pedigree.pdf?download=1
pedigreePdfRouter.get('/:id/pedigree.pdf', async (req, res) => {
  try {
    const db = getDb();
    const sheep = db.prepare('SELECT ear_tag, name FROM sheep WHERE id = ?').get(req.params.id) as
      | { ear_tag: string; name: string }
      | undefined;

    if (!sheep) {
      res.status(404).json({ error: 'Hayvan kaydı bulunamadı.' });
      return;
    }

    const buffer = await generatePedigreePdfBuffer(req.params.id);
    const safeName = `${sheep.ear_tag}-${sheep.name}`
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_');

    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="Pedigri_${safeName}.pdf"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Pedigri PDF oluşturulamadı.' });
  }
});

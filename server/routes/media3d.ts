import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { getDb, getDbPaths } from '../db/database.js';
import { pollModel3DJob, startModel3DJob } from '../services/model3d/manager.js';

export const media3dRouter = Router();

const photoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, getDbPaths().photosDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `${req.params.id}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}${ext}`);
  },
});

const modelStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, getDbPaths().modelsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.glb';
    cb(null, `${req.params.id}-${Date.now()}${ext}`);
  },
});

const uploadPhotos = multer({
  storage: photoStorage,
  limits: { fileSize: 30 * 1024 * 1024, files: 10 },
});

const uploadGlb = multer({
  storage: modelStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

// POST /api/sheep/:id/photos — upload 1..4 photos and automatically kick off 3D generation
media3dRouter.post('/:id/photos', (req, res, next) => {
  uploadPhotos.array('photos', 10)(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Fotoğraf dosyası yüklenemedi.';
      res.status(400).json({ error: `Yükleme hatası: ${msg}` });
      return;
    }
    next();
  });
}, async (req, res) => {
  try {
    const db = getDb();
    const sheepId = String(req.params.id);
    const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sheepId);
    if (!exists) {
      res.status(404).json({ error: 'Hayvan bulunamadı.' });
      return;
    }

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'En az bir fotoğraf dosyası yükleyiniz.' });
      return;
    }

    let angles: string[] = [];
    if (typeof req.body.angles === 'string') {
      try {
        angles = JSON.parse(req.body.angles);
      } catch {
        angles = [req.body.angles];
      }
    } else if (Array.isArray(req.body.angles)) {
      angles = req.body.angles.map(String);
    }

    const autoGenerate3D = req.body.auto_generate_3d !== 'false';
    const requestedProvider = req.body.provider ? String(req.body.provider) : undefined;
    const now = new Date().toISOString();

    // Promote the newly uploaded first photo as primary so avatar & Pedigree PDF immediately update
    db.prepare('UPDATE sheep_photos SET is_primary = 0 WHERE sheep_id = ?').run(sheepId);

    const insertedPhotos: Array<Record<string, unknown>> = [];
    const insertStmt = db.prepare(`
      INSERT INTO sheep_photos (id, sheep_id, angle, file_path, is_primary, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const validAngles = new Set(['front', 'left', 'right', 'back', 'profile']);
    files.forEach((f, idx) => {
      const id = `ph-${crypto.randomUUID().slice(0, 8)}`;
      const angleCandidate = angles[idx] || (idx === 0 ? 'profile' : 'left');
      const angle = validAngles.has(angleCandidate) ? angleCandidate : 'profile';
      const publicPath = `/uploads/photos/${f.filename}`;
      const isPrimary = idx === 0 ? 1 : 0;

      insertStmt.run(id, sheepId, angle, publicPath, isPrimary, now);
      insertedPhotos.push({ id, sheep_id: sheepId, angle, file_path: publicPath, is_primary: isPrimary });
    });

    let jobResult: Awaited<ReturnType<typeof startModel3DJob>> | null = null;
    if (autoGenerate3D) {
      jobResult = await startModel3DJob(sheepId, requestedProvider);
    }

    res.status(201).json({
      photos: insertedPhotos,
      model_job: jobResult?.job ?? null,
      color_analysis: jobResult?.colorAnalysis ?? null,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Fotoğraf yüklenemedi.' });
  }
});

// DELETE /api/sheep/:id/photos/:photoId
media3dRouter.delete('/:id/photos/:photoId', (req, res) => {
  try {
    const db = getDb();
    const photo = db
      .prepare('SELECT * FROM sheep_photos WHERE id = ? AND sheep_id = ?')
      .get(req.params.photoId, req.params.id) as { file_path: string } | undefined;

    if (!photo) {
      res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
      return;
    }

    const abs = path.join(getDbPaths().uploadsDir, photo.file_path.replace(/^\/uploads\//, ''));
    if (fs.existsSync(abs)) {
      try {
        fs.unlinkSync(abs);
      } catch {
        // ignore file unlock error
      }
    }

    db.prepare('DELETE FROM sheep_photos WHERE id = ?').run(req.params.photoId);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Fotoğraf silinemedi.' });
  }
});

// POST /api/sheep/:id/model3d/generate — manually trigger or re-run 3D model generation from existing photos
media3dRouter.post('/:id/model3d/generate', async (req, res) => {
  try {
    const db = getDb();
    const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Hayvan bulunamadı.' });
      return;
    }

    const provider = req.body?.provider ? String(req.body.provider) : undefined;
    const result = await startModel3DJob(req.params.id, provider);
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '3D üretim başlatılamadı.' });
  }
});

// POST /api/sheep/:id/model3d/upload-glb — directly upload a .glb / .gltf 3D scan
media3dRouter.post('/:id/model3d/upload-glb', uploadGlb.single('model'), (req, res) => {
  try {
    const db = getDb();
    const sheepId = String(req.params.id);
    const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sheepId);
    if (!exists) {
      res.status(404).json({ error: 'Hayvan bulunamadı.' });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Lütfen .glb veya .gltf uzantılı 3D model dosyası seçiniz.' });
      return;
    }

    const publicPath = `/uploads/models/${file.filename}`;
    const now = new Date().toISOString();
    db.prepare(
      "UPDATE sheep SET active_model_type = 'glb', model_glb_path = ?, updated_at = ? WHERE id = ?"
    ).run(publicPath, now, sheepId);

    res.status(201).json({
      active_model_type: 'glb',
      model_glb_path: publicPath,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '3D model yüklenemedi.' });
  }
});

// POST /api/sheep/:id/model3d/snapshot — saves a PNG snapshot of the 3D WebGL canvas for inclusion in Pedigree PDF
media3dRouter.post('/:id/model3d/snapshot', (req, res) => {
  try {
    const db = getDb();
    const sheepId = req.params.id;
    const exists = db.prepare('SELECT id FROM sheep WHERE id = ?').get(sheepId);
    if (!exists) {
      res.status(404).json({ error: 'Hayvan bulunamadı.' });
      return;
    }

    const dataUrl = String(req.body?.data_url || '');
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Geçersiz snapshot görüntüsü.' });
      return;
    }

    const ext = match[1] === 'png' ? 'png' : 'jpg';
    const fileName = `${sheepId}-snap.${ext}`;
    const absPath = path.join(getDbPaths().snapshotsDir, fileName);
    fs.writeFileSync(absPath, Buffer.from(match[2], 'base64'));

    const publicPath = `/uploads/snapshots/${fileName}`;
    db.prepare('UPDATE sheep SET model_snapshot_path = ?, updated_at = ? WHERE id = ?').run(
      publicPath,
      new Date().toISOString(),
      sheepId
    );

    res.json({ model_snapshot_path: publicPath });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Snapshot kaydedilemedi.' });
  }
});

// GET /api/model-jobs/:jobId — poll status of an async 3D generation job
media3dRouter.get('/jobs/:jobId', async (req, res) => {
  try {
    const job = await pollModel3DJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: '3D üretim görevi bulunamadı.' });
      return;
    }
    res.json(job);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Görev durumu alınamadı.' });
  }
});

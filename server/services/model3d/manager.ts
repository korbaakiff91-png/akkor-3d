import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAllSettings, getDb, getDbPaths } from '../../db/database.js';
import { broadcastSync } from '../liveSync.js';
import { analyzeSheepPhoto } from '../photoAnalyzer.js';
import { HuggingFaceProvider } from './hfProvider.js';
import { MeshyProvider } from './meshyProvider.js';
import { Tripo3DProvider } from './tripoProvider.js';
import type { IModel3DProvider, Model3DProviderName } from './types.js';

const providers: Record<Exclude<Model3DProviderName, 'parametric'>, IModel3DProvider> = {
  tripo3d: new Tripo3DProvider(),
  meshy: new MeshyProvider(),
  huggingface: new HuggingFaceProvider(),
};

export interface ModelJobRow {
  id: string;
  sheep_id: string;
  provider: Model3DProviderName;
  external_task_id: string | null;
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  progress: number;
  error_message: string | null;
  output_glb_path: string | null;
  source_photo_ids_json: string | null;
  created_at: string;
  updated_at: string;
}

function selectActiveProvider(settings: Record<string, string>, requested?: string): Model3DProviderName {
  const chosen = (requested || settings.ai_provider || 'parametric') as Model3DProviderName;
  if (chosen === 'tripo3d' && settings.tripo_api_key?.trim()) return 'tripo3d';
  if (chosen === 'meshy' && settings.meshy_api_key?.trim()) return 'meshy';
  if (chosen === 'huggingface' && settings.hf_space_url?.trim()) return 'huggingface';
  return 'parametric';
}

export async function startModel3DJob(
  sheepId: string,
  requestedProvider?: string
): Promise<{ job: ModelJobRow; colorAnalysis?: { coat_color_hex: string; face_color_hex: string } }> {
  const db = getDb();
  const settings = getAllSettings();
  const paths = getDbPaths();

  const photos = db
    .prepare(
      'SELECT id, file_path, is_primary FROM sheep_photos WHERE sheep_id = ? ORDER BY is_primary DESC, created_at DESC'
    )
    .all(sheepId) as Array<{ id: string; file_path: string; is_primary: number }>;

  const absolutePhotoPaths = photos
    .map((p) => path.join(paths.uploadsDir, p.file_path.replace(/^\/uploads\//, '')))
    .filter((abs) => fs.existsSync(abs));

  // Step 1: Always run instant local color analysis on primary photo so parametric 3D sheep updates immediately!
  let colorAnalysis: { coat_color_hex: string; face_color_hex: string } | undefined;
  if (absolutePhotoPaths.length > 0) {
    const analysis = await analyzeSheepPhoto(absolutePhotoPaths[0]);
    colorAnalysis = {
      coat_color_hex: analysis.coat_color_hex,
      face_color_hex: analysis.face_color_hex,
    };
    db.prepare('UPDATE sheep SET coat_color_hex = ?, face_color_hex = ?, updated_at = ? WHERE id = ?').run(
      analysis.coat_color_hex,
      analysis.face_color_hex,
      new Date().toISOString(),
      sheepId
    );
    db.prepare('UPDATE sheep_photos SET dominant_colors_json = ? WHERE id = ?').run(
      JSON.stringify(analysis),
      photos[0].id
    );
  }

  const providerName = selectActiveProvider(settings, requestedProvider);
  const jobId = `job-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const photoIdsJson = JSON.stringify(photos.map((p) => p.id));

  // Step 2: If parametric mode (no external AI key configured or chosen), complete immediately!
  if (providerName === 'parametric') {
    db.prepare(`
      INSERT INTO model_jobs (id, sheep_id, provider, external_task_id, status, progress, source_photo_ids_json, created_at, updated_at)
      VALUES (?, ?, 'parametric', NULL, 'succeeded', 100, ?, ?, ?)
    `).run(jobId, sheepId, photoIdsJson, now, now);

    const job = db.prepare('SELECT * FROM model_jobs WHERE id = ?').get(jobId) as unknown as ModelJobRow;
    return { job, colorAnalysis };
  }

  // Step 3: External AI Provider (Tripo3D / Meshy / HuggingFace)
  db.prepare(`
    INSERT INTO model_jobs (id, sheep_id, provider, external_task_id, status, progress, source_photo_ids_json, created_at, updated_at)
    VALUES (?, ?, ?, NULL, 'queued', 5, ?, ?, ?)
  `).run(jobId, sheepId, providerName, photoIdsJson, now, now);

  const provider = providers[providerName];
  try {
    const startResult = await provider.startJob(absolutePhotoPaths, settings);
    db.prepare(
      'UPDATE model_jobs SET external_task_id = ?, status = ?, progress = 15, updated_at = ? WHERE id = ?'
    ).run(startResult.externalTaskId, 'processing', new Date().toISOString(), jobId);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bilinmeyen 3D API hatası';
    db.prepare(
      'UPDATE model_jobs SET status = ?, progress = 0, error_message = ?, updated_at = ? WHERE id = ?'
    ).run('failed', message, new Date().toISOString(), jobId);
  }

  const job = db.prepare('SELECT * FROM model_jobs WHERE id = ?').get(jobId) as unknown as ModelJobRow;
  return { job, colorAnalysis };
}

export async function pollModel3DJob(jobId: string): Promise<ModelJobRow | null> {
  const db = getDb();
  const job = db.prepare('SELECT * FROM model_jobs WHERE id = ?').get(jobId) as unknown as ModelJobRow | undefined;
  if (!job) return null;

  if (job.status === 'succeeded' || job.status === 'failed' || job.provider === 'parametric' || !job.external_task_id) {
    return job;
  }

  const settings = getAllSettings();
  const provider = providers[job.provider];
  const pollRes = await provider.pollJob(job.external_task_id, settings);

  if (pollRes.status === 'succeeded' && pollRes.glbDownloadUrl) {
    try {
      const downloadHeaders: Record<string, string> = {};
      if (job.provider === 'huggingface' && settings.hf_api_token?.trim()) {
        downloadHeaders.Authorization = `Bearer ${settings.hf_api_token.trim()}`;
      }
      const glbRes = await fetch(pollRes.glbDownloadUrl, { headers: downloadHeaders });
      if (!glbRes.ok) {
        throw new Error(`GLB dosyası indirilemedi (${glbRes.status})`);
      }
      const arrayBuf = await glbRes.arrayBuffer();
      const paths = getDbPaths();
      const fileName = `${job.sheep_id}-${Date.now()}.glb`;
      const absOut = path.join(paths.modelsDir, fileName);
      fs.writeFileSync(absOut, Buffer.from(arrayBuf));
      const publicPath = `/uploads/models/${fileName}`;

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE model_jobs SET status = ?, progress = 100, output_glb_path = ?, updated_at = ? WHERE id = ?'
      ).run('succeeded', publicPath, now, job.id);

      db.prepare(
        "UPDATE sheep SET active_model_type = 'glb', model_glb_path = ?, glb_eyes_json = NULL, updated_at = ? WHERE id = ?"
      ).run(publicPath, now, job.sheep_id);

      broadcastSync('model3d', 'COMPLETED');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GLB indirme hatası';
      db.prepare(
        'UPDATE model_jobs SET status = ?, error_message = ?, updated_at = ? WHERE id = ?'
      ).run('failed', msg, new Date().toISOString(), job.id);
    }
  } else if (pollRes.status === 'failed') {
    db.prepare(
      'UPDATE model_jobs SET status = ?, error_message = ?, updated_at = ? WHERE id = ?'
    ).run('failed', pollRes.error || '3D model üretimi başarısız', new Date().toISOString(), job.id);
  } else {
    db.prepare(
      'UPDATE model_jobs SET status = ?, progress = ?, updated_at = ? WHERE id = ?'
    ).run(pollRes.status, pollRes.progress, new Date().toISOString(), job.id);
  }

  return db.prepare('SELECT * FROM model_jobs WHERE id = ?').get(job.id) as unknown as ModelJobRow;
}

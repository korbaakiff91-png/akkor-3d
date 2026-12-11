import fs from 'node:fs';
import path from 'node:path';
import type { IModel3DProvider, Model3DStartResult, Model3DStatusResult } from './types.js';

const MESHY_BASE = 'https://api.meshy.ai/openapi/v1/image-to-3d';

export class MeshyProvider implements IModel3DProvider {
  name = 'meshy' as const;

  async startJob(photoPaths: string[], settings: Record<string, string>): Promise<Model3DStartResult> {
    const apiKey = settings.meshy_api_key?.trim();
    if (!apiKey) {
      throw new Error('Meshy API anahtarı yapılandırılmamış.');
    }
    if (photoPaths.length === 0) {
      throw new Error('3D üretimi için en az 1 fotoğraf gereklidir.');
    }

    const filePath = photoPaths[0];
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'jpeg';
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const dataUri = `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;

    const res = await fetch(MESHY_BASE, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        image_url: dataUri,
        enable_pbr: true,
        should_remesh: true,
        should_texture: true,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Meshy görev başlatma hatası (${res.status}): ${text}`);
    }

    const json = (await res.json()) as { result?: string };
    if (!json.result) {
      throw new Error('Meshy task ID döndürmedi.');
    }
    return { externalTaskId: json.result };
  }

  async pollJob(externalTaskId: string, settings: Record<string, string>): Promise<Model3DStatusResult> {
    const apiKey = settings.meshy_api_key?.trim();
    if (!apiKey) {
      return { status: 'failed', progress: 0, error: 'Meshy API anahtarı eksik.' };
    }

    const res = await fetch(`${MESHY_BASE}/${encodeURIComponent(externalTaskId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      return { status: 'failed', progress: 0, error: `Meshy durum sorgu hatası (${res.status})` };
    }

    const json = (await res.json()) as {
      status?: string;
      progress?: number;
      model_urls?: { glb?: string };
      task_error?: { message?: string };
    };

    const rawStatus = json.status || 'PENDING';
    const progress = typeof json.progress === 'number' ? json.progress : 15;

    if (rawStatus === 'SUCCEEDED') {
      const url = json.model_urls?.glb;
      if (!url) {
        return { status: 'failed', progress: 100, error: 'Meshy GLB bağlantısı döndürmedi.' };
      }
      return { status: 'succeeded', progress: 100, glbDownloadUrl: url };
    }

    if (rawStatus === 'FAILED' || rawStatus === 'EXPIRED') {
      return {
        status: 'failed',
        progress,
        error: json.task_error?.message || `Meshy görevi başarısız: ${rawStatus}`,
      };
    }

    return {
      status: rawStatus === 'PENDING' ? 'queued' : 'processing',
      progress: Math.max(10, Math.min(95, progress)),
    };
  }
}

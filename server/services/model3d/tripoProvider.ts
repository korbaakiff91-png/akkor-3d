import fs from 'node:fs';
import path from 'node:path';
import type { IModel3DProvider, Model3DStartResult, Model3DStatusResult } from './types.js';

const TRIPO_BASE = 'https://api.tripo3d.ai/v2/openapi';

export class Tripo3DProvider implements IModel3DProvider {
  name = 'tripo3d' as const;

  private async uploadPhoto(filePath: string, apiKey: string): Promise<string> {
    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'jpg';
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mime }), path.basename(filePath));

    const res = await fetch(`${TRIPO_BASE}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Tripo3D yükleme hatası (${res.status}): ${text}`);
    }
    const json = (await res.json()) as { data?: { image_token?: string } };
    if (!json.data?.image_token) {
      throw new Error('Tripo3D image_token döndürmedi.');
    }
    return json.data.image_token;
  }

  async startJob(photoPaths: string[], settings: Record<string, string>): Promise<Model3DStartResult> {
    const apiKey = settings.tripo_api_key?.trim();
    if (!apiKey) {
      throw new Error('Tripo3D API anahtarı yapılandırılmamış.');
    }
    if (photoPaths.length === 0) {
      throw new Error('3D üretimi için en az 1 fotoğraf gereklidir.');
    }

    const tokens: string[] = [];
    for (const p of photoPaths.slice(0, 4)) {
      tokens.push(await this.uploadPhoto(p, apiKey));
    }

    const ext = path.extname(photoPaths[0]).toLowerCase().replace('.', '') || 'jpg';
    const body =
      tokens.length >= 2
        ? {
            type: 'multiview_to_model',
            files: tokens.map((token) => ({ type: ext, file_token: token })),
          }
        : {
            type: 'image_to_model',
            file: { type: ext, file_token: tokens[0] },
          };

    const res = await fetch(`${TRIPO_BASE}/task`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Tripo3D görev başlatma hatası (${res.status}): ${text}`);
    }

    const json = (await res.json()) as { data?: { task_id?: string } };
    if (!json.data?.task_id) {
      throw new Error('Tripo3D task_id döndürmedi.');
    }
    return { externalTaskId: json.data.task_id };
  }

  async pollJob(externalTaskId: string, settings: Record<string, string>): Promise<Model3DStatusResult> {
    const apiKey = settings.tripo_api_key?.trim();
    if (!apiKey) {
      return { status: 'failed', progress: 0, error: 'Tripo3D API anahtarı eksik.' };
    }

    const res = await fetch(`${TRIPO_BASE}/task/${encodeURIComponent(externalTaskId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      return { status: 'failed', progress: 0, error: `Tripo3D durum sorgu hatası (${res.status})` };
    }

    const json = (await res.json()) as {
      data?: {
        status?: string;
        progress?: number;
        output?: { pbr_model?: string; model?: string };
      };
    };

    const data = json.data;
    const rawStatus = data?.status || 'queued';
    const progress = typeof data?.progress === 'number' ? data.progress : 15;

    if (rawStatus === 'success') {
      const url = data?.output?.pbr_model || data?.output?.model;
      if (!url) {
        return { status: 'failed', progress: 100, error: 'Tripo3D GLB indirme bağlantısı bulunamadı.' };
      }
      return { status: 'succeeded', progress: 100, glbDownloadUrl: url };
    }

    if (rawStatus === 'failed' || rawStatus === 'cancelled' || rawStatus === 'unknown') {
      return { status: 'failed', progress, error: `Tripo3D görevi başarısız: ${rawStatus}` };
    }

    return {
      status: rawStatus === 'queued' ? 'queued' : 'processing',
      progress: Math.max(10, Math.min(95, progress)),
    };
  }
}

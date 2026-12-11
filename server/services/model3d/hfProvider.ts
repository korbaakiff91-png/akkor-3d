import fs from 'node:fs';
import path from 'node:path';
import type { IModel3DProvider, Model3DStartResult, Model3DStatusResult } from './types.js';

interface LiveJobState {
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  progress: number;
  glbDownloadUrl?: string;
  error?: string;
  startedAt: number;
}

interface GradioParam {
  parameter_name: string;
  parameter_default: unknown;
}

interface GradioInfo {
  named_endpoints?: Record<string, { parameters?: GradioParam[] }>;
}

/**
 * Schema-driven Gradio 4/5 async SSE client for public & HF-token HuggingFace Image-to-3D Spaces.
 * Automatically inspects the target Space's API schema and supports:
 *  - Tencent Hunyuan3D-2.1 (https://tencent-hunyuan3d-2-1.hf.space) — PBR textured .GLB + auto bg removal
 *  - Tencent Hunyuan3D-2   (https://tencent-hunyuan3d-2.hf.space)
 *  - VAST-AI TripoSG       (https://vast-ai-triposg.hf.space)
 *  - Microsoft TRELLIS     (https://trellis-community-trellis.hf.space)
 */
export class HuggingFaceProvider implements IModel3DProvider {
  name = 'huggingface' as const;
  private liveJobs = new Map<string, LiveJobState>();

  private extractGlbUrl(parsed: unknown, spaceUrl: string, apiPrefix: string): string | null {
    const queue: unknown[] = [parsed];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (!cur) continue;
      if (typeof cur === 'string') {
        if (cur.toLowerCase().includes('.glb')) {
          if (cur.startsWith('http')) return cur;
          if (cur.startsWith('/static/') || cur.startsWith('/gradio_api/') || cur.startsWith('/file=')) {
            return `${spaceUrl}${cur}`;
          }
          return `${spaceUrl}${apiPrefix}/file=${cur}`;
        }
      } else if (Array.isArray(cur)) {
        for (const item of cur) queue.push(item);
      } else if (typeof cur === 'object') {
        const obj = cur as Record<string, unknown>;
        if (typeof obj.url === 'string' && obj.url.toLowerCase().includes('.glb')) {
          return obj.url;
        }
        if (typeof obj.path === 'string' && obj.path.toLowerCase().includes('.glb')) {
          return `${spaceUrl}${apiPrefix}/file=${obj.path}`;
        }
        for (const v of Object.values(obj)) {
          if (v && typeof v === 'object') queue.push(v);
        }
      }
    }
    return null;
  }

  private async uploadFileToGradio(
    spaceUrl: string,
    apiPrefix: string,
    filePath: string,
    headers: Record<string, string>
  ): Promise<string> {
    const buf = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    const form = new FormData();
    form.append('files', new Blob([buf], { type: mime }), path.basename(filePath));

    const res = await fetch(`${spaceUrl}${apiPrefix}/upload`, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(
        `HuggingFace Space dosya yükleme hatası (${res.status}). ${txt.slice(0, 140)}`
      );
    }
    const uploaded = (await res.json()) as string[];
    if (!uploaded?.[0]) {
      throw new Error('HuggingFace Space geçerli yükleme yolu döndürmedi.');
    }
    return uploaded[0];
  }

  private runBackgroundSseStream(
    taskKey: string,
    streamUrl: string,
    spaceUrl: string,
    apiPrefix: string,
    headers: Record<string, string>
  ): void {
    const state = this.liveJobs.get(taskKey);
    if (!state) return;

    (async () => {
      try {
        const res = await fetch(streamUrl, {
          headers,
          signal: AbortSignal.timeout(180000),
        });
        if (!res.ok || !res.body) {
          state.status = 'failed';
          state.error = `HuggingFace akış hatası (${res.status})`;
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
              if (currentEvent === 'heartbeat') {
                const elapsedSec = (Date.now() - state.startedAt) / 1000;
                state.status = 'processing';
                state.progress = Math.min(88, Math.max(20, Math.round(18 + elapsedSec * 1.1)));
              }
            } else if (line.startsWith('data:')) {
              const payload = line.slice(5).trim();
              if (currentEvent === 'error') {
                let errMsg = payload && payload !== 'null'
                  ? payload
                  : 'HuggingFace ücretsiz GPU kuyruğu bu isteği reddetti (ZeroGPU yoğunluğu veya oturum sınırı). Ayarlar’dan ücretsiz bir HuggingFace Token (hf_...) veya Tripo3D API anahtarı eklemeniz önerilir.';
                try {
                  const parsedErr = JSON.parse(payload) as { message?: string } | string | null;
                  if (typeof parsedErr === 'string' && parsedErr) errMsg = parsedErr;
                  else if (parsedErr && typeof parsedErr === 'object' && parsedErr.message) {
                    errMsg = parsedErr.message;
                  }
                } catch {
                  // keep raw message
                }
                if (/zerogpu|quota|limit/i.test(errMsg)) {
                  errMsg =
                    'HuggingFace ücretsiz ZeroGPU kotası geçici olarak dolu. Ayarlar’dan ücretsiz HuggingFace Token (hf_...) veya Tripo3D API anahtarı ekleyip hemen devam edebilirsiniz.';
                }
                state.status = 'failed';
                state.error = errMsg;
                return;
              }

              if (currentEvent === 'complete') {
                try {
                  const parsed = JSON.parse(payload);
                  const glbUrl = this.extractGlbUrl(parsed, spaceUrl, apiPrefix);
                  if (glbUrl) {
                    state.status = 'succeeded';
                    state.progress = 100;
                    state.glbDownloadUrl = glbUrl;
                  } else {
                    state.status = 'failed';
                    state.error = 'HuggingFace çıktısında .glb 3D model dosyası bulunamadı.';
                  }
                } catch {
                  state.status = 'failed';
                  state.error = 'HuggingFace 3D yanıtı ayrıştırılamadı.';
                }
                return;
              }
            }
          }
        }

        if (state.status !== 'succeeded' && state.status !== 'failed') {
          state.status = 'failed';
          state.error = 'HuggingFace bağlantısı tamamlanmadan kapandı. Lütfen tekrar deneyin.';
        }
      } catch (err) {
        state.status = 'failed';
        state.error =
          err instanceof Error && err.name === 'TimeoutError'
            ? 'HuggingFace ücretsiz GPU sırası 3 dakikadan uzun sürdü. Daha hızlı sonuç için Ayarlar’dan Tripo3D API (15-30 sn) veya HF Token kullanabilirsiniz.'
            : err instanceof Error
            ? err.message
            : 'HuggingFace bağlantı hatası.';
      }
    })();
  }

  async startJob(photoPaths: string[], settings: Record<string, string>): Promise<Model3DStartResult> {
    const requestedSpaceUrl = (settings.hf_space_url || 'https://frogleo-image-to-3d.hf.space')
      .trim()
      .replace(/\/+$/, '');
    const token = settings.hf_api_token?.trim();

    if (photoPaths.length === 0) {
      throw new Error('3D üretimi için en az 1 fotoğraf gereklidir.');
    }

    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    // If user configured a free HuggingFace Token (hf_...), ALWAYS prioritize full-color 2048px PBR spaces
    // (Microsoft TRELLIS.2 -> Tencent Hunyuan3D-2.1 -> dylanebert Hunyuan3D-2.1 -> Tencent Hunyuan3D-2)
    // so real photo eyes, face, pink nose, ear tags, and wool textures are painted onto the .GLB!
    const candidateSpaces: string[] = [];
    if (token) {
      const isUntexturedDefault = requestedSpaceUrl.includes('frogleo');
      if (!isUntexturedDefault && requestedSpaceUrl) {
        candidateSpaces.push(requestedSpaceUrl);
      }
      for (const pbrSpace of [
        'https://microsoft-trellis-2.hf.space',
        'https://tencent-hunyuan3d-2-1.hf.space',
        'https://dylanebert-hunyuan3d-2-1.hf.space',
        'https://tencent-hunyuan3d-2.hf.space',
      ]) {
        if (!candidateSpaces.includes(pbrSpace)) candidateSpaces.push(pbrSpace);
      }
    } else {
      candidateSpaces.push(requestedSpaceUrl);
      if (!candidateSpaces.includes('https://frogleo-image-to-3d.hf.space')) {
        candidateSpaces.push('https://frogleo-image-to-3d.hf.space');
      }
    }

    let spaceUrl = requestedSpaceUrl;
    let apiPrefix = '/gradio_api';
    let infoJson: GradioInfo | null = null;

    for (const candidate of candidateSpaces) {
      try {
        const r1 = await fetch(`${candidate}/gradio_api/info`, {
          headers,
          signal: AbortSignal.timeout(12000),
        });
        if (r1.ok) {
          spaceUrl = candidate;
          apiPrefix = '/gradio_api';
          infoJson = (await r1.json()) as GradioInfo;
          break;
        }
        const r2 = await fetch(`${candidate}/info`, {
          headers,
          signal: AbortSignal.timeout(12000),
        });
        if (r2.ok) {
          spaceUrl = candidate;
          apiPrefix = '';
          infoJson = (await r2.json()) as GradioInfo;
          break;
        }
      } catch {
        // try next fallback space
      }
    }

    if (!infoJson) {
      throw new Error(
        `HuggingFace 3D Space şu an yanıt vermiyor veya yoğun. Ayarlar’dan Tripo3D API kullanabilirsiniz.`
      );
    }

    const named = infoJson.named_endpoints || {};
    const remotePath = await this.uploadFileToGradio(spaceUrl, apiPrefix, photoPaths[0], headers);
    const primaryFile = {
      path: remotePath,
      url: `${spaceUrl}${apiPrefix}/file=${remotePath}`,
      orig_name: path.basename(photoPaths[0]),
      meta: { _type: 'gradio.FileData' },
    };

    // Choose best available Image-to-3D endpoint in priority order
    // Prefer full PBR textured endpoints (/generate_glb on TRELLIS.2, /generation_all on Hunyuan3D-2.1)
    // before untextured geometry fallback (/gen_shape on frogleo turbo)
    const candidateEndpoints = [
      '/generate_glb',
      '/generation_all',
      '/generate_and_extract_glb',
      '/image_to_3d',
      '/gen_shape',
    ];
    const matchedKey = candidateEndpoints.find((ep) => Boolean(named[ep]));
    if (!matchedKey) {
      throw new Error(`Bu HuggingFace Space uyumlu bir Image-to-3D uç noktası içermiyor.`);
    }

    const params = named[matchedKey]?.parameters || [];
    const payloadData = params.map((p) => {
      if (p.parameter_name === 'image' || p.parameter_name === 'input_image') {
        return primaryFile;
      }
      if (p.parameter_name === 'check_box_rembg') return true;
      if (p.parameter_name === 'octree_resolution') return 384;
      if (p.parameter_name === 'target_face_num') return 60000;
      if (p.parameter_name === 'decimation_target') return 120000;
      if (p.parameter_name === 'texture_size') return 2048;
      if (p.parameter_name === 'steps' || p.parameter_name === 'num_inference_steps') {
        const def = Number(p.parameter_default) || 10;
        return def <= 10 ? Math.max(def, 10) : Math.min(def, 30);
      }
      return p.parameter_default ?? null;
    });

    const endpointName = matchedKey.replace(/^\//, '');
    const callUrl = `${spaceUrl}${apiPrefix}/call/${endpointName}`;
    const callRes = await fetch(callUrl, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: payloadData }),
      signal: AbortSignal.timeout(25000),
    });

    if (!callRes.ok) {
      const txt = await callRes.text().catch(() => '');
      throw new Error(
        `HuggingFace 3D çağrısı başlatılamadı (${callRes.status}): ${txt.slice(0, 160)}`
      );
    }

    const { event_id } = (await callRes.json()) as { event_id?: string };
    if (!event_id) {
      throw new Error('HuggingFace geçerli bir görev kimliği (event_id) döndürmedi.');
    }

    const taskKey = `${spaceUrl}::${apiPrefix}::${endpointName}::${event_id}`;
    this.liveJobs.set(taskKey, {
      status: 'processing',
      progress: 18,
      startedAt: Date.now(),
    });

    const streamUrl = `${spaceUrl}${apiPrefix}/call/${endpointName}/${encodeURIComponent(event_id)}`;
    this.runBackgroundSseStream(taskKey, streamUrl, spaceUrl, apiPrefix, headers);

    return { externalTaskId: taskKey };
  }

  async pollJob(externalTaskId: string): Promise<Model3DStatusResult> {
    const state = this.liveJobs.get(externalTaskId);
    if (!state) {
      return {
        status: 'failed',
        progress: 0,
        error: '3D üretim oturumu sonlandı. Lütfen tekrar başlatın.',
      };
    }

    if (state.status === 'processing') {
      const elapsedSec = (Date.now() - state.startedAt) / 1000;
      state.progress = Math.min(92, Math.max(state.progress, Math.round(18 + elapsedSec * 1.1)));
    }

    return {
      status: state.status,
      progress: state.progress,
      glbDownloadUrl: state.glbDownloadUrl,
      error: state.error,
    };
  }
}

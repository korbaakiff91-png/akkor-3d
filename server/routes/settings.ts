import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { getAllSettings, getDb, getDbPaths, setSetting } from '../db/database.js';

export const settingsRouter = Router();

const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, getDbPaths().brandingDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `farm-logo-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const ALLOWED_KEYS = [
  'farm_name',
  'farm_code',
  'farm_location',
  'farm_owner',
  'veterinarian_name',
  'veterinarian_license',
  'ai_provider',
  'tripo_api_key',
  'meshy_api_key',
  'hf_api_token',
  'hf_space_url',
];

settingsRouter.get('/', (_req, res) => {
  try {
    const settings = getAllSettings();
    res.json({
      ...settings,
      has_tripo_key: Boolean(settings.tripo_api_key?.trim()),
      has_meshy_key: Boolean(settings.meshy_api_key?.trim()),
      has_hf_token: Boolean(settings.hf_api_token?.trim()),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ayarlar alınamadı.' });
  }
});

settingsRouter.put('/', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    for (const key of ALLOWED_KEYS) {
      if (body[key] !== undefined) {
        setSetting(key, String(body[key]));
      }
    }
    const updated = getAllSettings();
    res.json({
      ...updated,
      has_tripo_key: Boolean(updated.tripo_api_key?.trim()),
      has_meshy_key: Boolean(updated.meshy_api_key?.trim()),
      has_hf_token: Boolean(updated.hf_api_token?.trim()),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.' });
  }
});

settingsRouter.post('/logo', logoUpload.single('logo'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Logo dosyası seçilmedi.' });
      return;
    }
    const publicPath = `/uploads/branding/${req.file.filename}`;
    setSetting('farm_logo_path', publicPath);
    res.json({ farm_logo_path: publicPath });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Logo yüklenemedi.' });
  }
});

// POST /api/settings/test-ai — live connectivity & credential check for 3D AI providers
settingsRouter.post('/test-ai', async (req, res) => {
  try {
    const stored = getAllSettings();
    const b = (req.body || {}) as Record<string, string>;
    const provider = b.ai_provider || stored.ai_provider || 'huggingface';

    if (provider === 'parametric') {
      res.json({ ok: true, message: 'Yerel parametrik 3D motoru çevrimdışı olarak anında çalışır.' });
      return;
    }

    if (provider === 'tripo3d') {
      const key = (b.tripo_api_key ?? stored.tripo_api_key ?? '').trim();
      if (!key) {
        res.status(400).json({ ok: false, message: 'Tripo3D API anahtarı (tsk_...) girilmemiş.' });
        return;
      }
      const r = await fetch('https://api.tripo3d.ai/v2/openapi/user/balance', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!r.ok) {
        res.status(400).json({ ok: false, message: `Tripo3D anahtarı doğrulanamadı (HTTP ${r.status}).` });
        return;
      }
      const j = (await r.json()) as { data?: { balance?: number } };
      res.json({
        ok: true,
        message: `Tripo3D bağlantısı başarılı! Kalan bakiye: ${j.data?.balance ?? 'Aktif'} kredi.`,
      });
      return;
    }

    if (provider === 'meshy') {
      const key = (b.meshy_api_key ?? stored.meshy_api_key ?? '').trim();
      if (!key) {
        res.status(400).json({ ok: false, message: 'Meshy API anahtarı (msy_...) girilmemiş.' });
        return;
      }
      const r = await fetch('https://api.meshy.ai/openapi/v1/image-to-3d?page_size=1', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!r.ok) {
        res.status(400).json({ ok: false, message: `Meshy anahtarı doğrulanamadı (HTTP ${r.status}).` });
        return;
      }
      res.json({ ok: true, message: 'Meshy AI API bağlantısı doğrulandı ve hazır!' });
      return;
    }

    if (provider === 'huggingface') {
      const spaceUrl = (b.hf_space_url || stored.hf_space_url || 'https://trellis-community-trellis.hf.space')
        .trim()
        .replace(/\/+$/, '');
      const token = (b.hf_api_token ?? stored.hf_api_token ?? '').trim();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const r1 = await fetch(`${spaceUrl}/gradio_api/info`, { headers });
      const r2 = r1.ok ? r1 : await fetch(`${spaceUrl}/info`, { headers });
      if (!r2.ok) {
        res.status(400).json({
          ok: false,
          message: `HuggingFace Space erişilemedi (HTTP ${r2.status}). Space uyku modunda olabilir.`,
        });
        return;
      }
      res.json({
        ok: true,
        message: `HuggingFace 3D Space aktif ve hazır! (${spaceUrl.replace('https://', '')})`,
      });
      return;
    }

    res.status(400).json({ ok: false, message: 'Bilinmeyen sağlayıcı.' });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Bağlantı testi başarısız.',
    });
  }
});

// GET /api/settings/network-info — local Wi-Fi URL + QR code so the user can open & install on phone in 1 scan
settingsRouter.get('/network-info', async (req, res) => {
  try {
    const port = Number(process.env.PORT) || 3001;
    const nets = os.networkInterfaces();
    let lanIp = '127.0.0.1';
    for (const iface of Object.values(nets)) {
      if (!iface) continue;
      for (const addr of iface) {
        if (addr.family === 'IPv4' && !addr.internal) {
          lanIp = addr.address;
          break;
        }
      }
      if (lanIp !== '127.0.0.1') break;
    }
    const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const hostHeader = String(req.headers.host || '').trim();
    const isPublicHost =
      Boolean(hostHeader) &&
      !hostHeader.startsWith('localhost') &&
      !hostHeader.startsWith('127.') &&
      !hostHeader.startsWith('192.168.') &&
      !hostHeader.startsWith('10.') &&
      !hostHeader.startsWith('172.');
    const mobileUrl = isPublicHost
      ? `${fwdProto || 'https'}://${hostHeader}`
      : `http://${lanIp}:${port}`;
    const qrDataUrl = await QRCode.toDataURL(mobileUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#064e3b', light: '#ffffff' },
    });
    res.json({
      lan_ip: lanIp,
      port,
      mobile_url: mobileUrl,
      is_cloud: isPublicHost,
      qr_data_url: qrDataUrl,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Ağ bilgisi alınamadı.' });
  }
});

// GET /api/settings/backup — export full portable JSON backup (sheep, weights, vaccines, photos, settings)
settingsRouter.get('/backup', (_req, res) => {
  try {
    const db = getDb();
    const paths = getDbPaths();
    const sheep = db.prepare('SELECT * FROM sheep').all();
    const weights = db.prepare('SELECT * FROM weight_records').all();
    const vaccines = db.prepare('SELECT * FROM vaccination_records').all();
    const photosRaw = db.prepare('SELECT * FROM sheep_photos').all() as Array<Record<string, unknown>>;
    const settings = getAllSettings();

    const photos = photosRaw.map((p) => {
      const rel = String(p.file_path || '').replace(/^\/uploads\//, '');
      const abs = path.join(paths.uploadsDir, rel);
      let base64: string | null = null;
      if (rel && fs.existsSync(abs)) {
        try {
          base64 = fs.readFileSync(abs).toString('base64');
        } catch {
          base64 = null;
        }
      }
      return { ...p, file_base64: base64 };
    });

    const payload = {
      format: 'akkor-3d-backup-v1',
      exported_at: new Date().toISOString(),
      settings,
      sheep,
      weights,
      vaccines,
      photos,
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="akkor-3d-yedek-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(payload));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Yedek dışa aktarılamadı.' });
  }
});

// POST /api/settings/restore — restore full portable JSON backup into this server (e.g. PC -> Cloud migration!)
settingsRouter.post('/restore', (req, res) => {
  try {
    const body = req.body as {
      format?: string;
      settings?: Record<string, string>;
      sheep?: Array<Record<string, unknown>>;
      weights?: Array<Record<string, unknown>>;
      vaccines?: Array<Record<string, unknown>>;
      photos?: Array<Record<string, unknown>>;
    };
    if (body?.format !== 'akkor-3d-backup-v1' || !Array.isArray(body.sheep)) {
      res.status(400).json({ error: 'Geçersiz AKKOR 3D yedek dosyası.' });
      return;
    }

    const db = getDb();
    const paths = getDbPaths();

    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(
        'DELETE FROM model_jobs; DELETE FROM vaccination_records; DELETE FROM weight_records; DELETE FROM sheep_photos; DELETE FROM sheep;'
      );

      const insSheep = db.prepare(`
        INSERT INTO sheep (
          id, ear_tag, name, breed, gender, birth_date, birth_type, birth_weight_kg, target_weight_kg,
          bcs_score, coat_color_hex, face_color_hex, tail_type, has_horns, status,
          flock_group, mother_id, father_id, external_mother_info, external_father_info,
          active_model_type, model_glb_path, model_snapshot_path, is_pregnant, mating_date, expected_birth_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of body.sheep) {
        insSheep.run(
          String(s.id),
          String(s.ear_tag),
          String(s.name),
          String(s.breed || 'Akkaraman'),
          String(s.gender || 'female'),
          String(s.birth_date || ''),
          String(s.birth_type || 'single'),
          Number(s.birth_weight_kg) || 4.2,
          s.target_weight_kg !== undefined && s.target_weight_kg !== null ? Number(s.target_weight_kg) : null,
          Number(s.bcs_score) || 3.2,
          String(s.coat_color_hex || '#f3efe6'),
          String(s.face_color_hex || '#2d2926'),
          String(s.tail_type || 'fat'),
          s.has_horns ? 1 : 0,
          String(s.status || 'active'),
          String(s.flock_group || 'Ana Damızlık Sürüsü'),
          s.mother_id ? String(s.mother_id) : null,
          s.father_id ? String(s.father_id) : null,
          s.external_mother_info ? String(s.external_mother_info) : null,
          s.external_father_info ? String(s.external_father_info) : null,
          'parametric',
          null,
          null,
          s.is_pregnant ? 1 : 0,
          s.mating_date ? String(s.mating_date) : null,
          s.expected_birth_date ? String(s.expected_birth_date) : null,
          String(s.notes || ''),
          String(s.created_at || new Date().toISOString()),
          String(s.updated_at || new Date().toISOString())
        );
      }

      const insWeight = db.prepare(`
        INSERT INTO weight_records (id, sheep_id, measured_at, weight_kg, stage, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const w of body.weights || []) {
        insWeight.run(
          String(w.id),
          String(w.sheep_id),
          String(w.measured_at),
          Number(w.weight_kg),
          String(w.stage || 'routine'),
          String(w.notes || ''),
          String(w.created_at || new Date().toISOString())
        );
      }

      const insVac = db.prepare(`
        INSERT INTO vaccination_records (
          id, sheep_id, vaccine_name, category, administered_at, next_due_at,
          dose, batch_no, veterinarian, status, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const v of body.vaccines || []) {
        insVac.run(
          String(v.id),
          String(v.sheep_id),
          String(v.vaccine_name),
          String(v.category || 'mandatory'),
          String(v.administered_at),
          v.next_due_at ? String(v.next_due_at) : null,
          String(v.dose || '2 ml'),
          String(v.batch_no || ''),
          String(v.veterinarian || ''),
          String(v.status || 'completed'),
          String(v.notes || ''),
          String(v.created_at || new Date().toISOString())
        );
      }

      const insPhoto = db.prepare(`
        INSERT INTO sheep_photos (id, sheep_id, angle, file_path, is_primary, dominant_colors_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of body.photos || []) {
        let publicPath = String(p.file_path || '');
        if (typeof p.file_base64 === 'string' && p.file_base64.length > 0) {
          const fname = path.basename(publicPath) || `${String(p.id)}.jpg`;
          const abs = path.join(paths.photosDir, fname);
          fs.writeFileSync(abs, Buffer.from(p.file_base64, 'base64'));
          publicPath = `/uploads/photos/${fname}`;
        }
        insPhoto.run(
          String(p.id),
          String(p.sheep_id),
          String(p.angle || 'profile'),
          publicPath,
          p.is_primary ? 1 : 0,
          p.dominant_colors_json ? String(p.dominant_colors_json) : null,
          String(p.created_at || new Date().toISOString())
        );
      }

      if (body.settings) {
        for (const [k, v] of Object.entries(body.settings)) {
          if (ALLOWED_KEYS.includes(k)) setSetting(k, String(v));
        }
      }
      setSetting('demo_seeded', '1');
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }

    res.json({ restored: true, sheep_count: body.sheep.length });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Yedek geri yüklenemedi.' });
  }
});

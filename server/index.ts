import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { getDb, getDbPaths } from './db/database.js';
import { seedDemoFlock } from './db/seed.js';
import { media3dRouter } from './routes/media3d.js';
import { pedigreePdfRouter } from './routes/pedigreePdf.js';
import { settingsRouter } from './routes/settings.js';
import { sheepRouter } from './routes/sheep.js';
import { vaccinesRouter } from './routes/vaccines.js';
import { weightsRouter } from './routes/weights.js';
import { broadcastSync, getConnectedClientCount, getSyncState, registerSyncClient } from './services/liveSync.js';

export function createApp(options?: { seedDemo?: boolean }) {
  getDb();
  if (options?.seedDemo !== false) {
    seedDemoFlock(false);
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded photos, 3D GLB models, snapshots and farm logos
  app.use('/uploads', express.static(getDbPaths().uploadsDir));

  // Never cache dynamic API data on Phone/Tablet/Desktop browsers (guarantees instant fresh sync)
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // Health check (always public for cloud platform health probes)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'akkor-3d-api',
      connected_devices: getConnectedClientCount(),
      timestamp: new Date().toISOString(),
    });
  });

  // Optional Cloud Access PIN security (enabled automatically whenever AKKOR_ACCESS_PIN env var is set)
  const accessPin = (process.env.AKKOR_ACCESS_PIN || '').trim();
  const makeSessionToken = (pin: string) =>
    crypto.createHmac('sha256', `akkor-pin-secret-${pin}`).update(pin).digest('hex');

  const isRequestAuthenticated = (req: express.Request): boolean => {
    if (!accessPin) return true;
    const cookieHeader = String(req.headers.cookie || '');
    const match = cookieHeader.match(/(?:^|;\s*)akkor_session=([^;]+)/);
    const token = match?.[1] || '';
    return token === makeSessionToken(accessPin);
  };

  app.get('/api/auth/status', (req, res) => {
    res.json({
      pin_required: Boolean(accessPin),
      authenticated: isRequestAuthenticated(req),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!accessPin) {
      res.json({ ok: true, authenticated: true });
      return;
    }
    const provided = String((req.body as { pin?: string })?.pin || '').trim();
    if (provided !== accessPin) {
      res.status(401).json({ error: 'Hatalı çiftlik giriş şifresi (PIN).' });
      return;
    }
    const token = makeSessionToken(accessPin);
    res.setHeader(
      'Set-Cookie',
      `akkor_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
    );
    res.json({ ok: true, authenticated: true });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.setHeader('Set-Cookie', 'akkor_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    res.json({ ok: true });
  });

  // Protect all data endpoints when AKKOR_ACCESS_PIN is configured on Cloud
  if (accessPin) {
    app.use('/api', (req, res, next) => {
      if (req.path === '/health' || req.path.startsWith('/auth/')) {
        next();
        return;
      }
      if (!isRequestAuthenticated(req)) {
        res.status(401).json({ error: 'Oturum gerekli. Lütfen çiftlik PIN kodunu girin.' });
        return;
      }
      next();
    });
  }

  // Lightweight sync version watchdog endpoint for mobile/tablet wake-from-sleep reliability
  app.get('/api/sync-version', (_req, res) => {
    res.json(getSyncState());
  });

  // Real-time two-way multi-device live sync stream (PC <-> Phone <-> Tablet)
  app.get('/api/events', (_req, res) => {
    registerSyncClient(res);
  });

  // Automatically broadcast live sync events on any successful data mutation
  app.use('/api', (req, res, next) => {
    const isMutation =
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE';
    if (
      isMutation &&
      !req.path.includes('/test-ai') &&
      !req.path.includes('/snapshot') &&
      !req.path.startsWith('/auth/')
    ) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const entity = req.path.split('/').filter(Boolean)[0] || 'data';
          broadcastSync(entity, req.method);
        }
      });
    }
    next();
  });

  // Domain API Routes
  app.use('/api/sheep', sheepRouter);
  app.use('/api/sheep', weightsRouter);
  app.use('/api/sheep', vaccinesRouter);
  app.use('/api/sheep', media3dRouter);
  app.use('/api/sheep', pedigreePdfRouter);
  app.use('/api/weights', weightsRouter);
  app.use('/api/vaccines', vaccinesRouter);
  app.use('/api/model-jobs', media3dRouter);
  app.use('/api/settings', settingsRouter);

  // Serve built frontend in production
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server\\index.ts') ||
    process.argv[1].endsWith('server/index.ts') ||
    process.argv[1].endsWith('server\\index.js') ||
    process.argv[1].endsWith('server/index.js'));

if (isDirectRun) {
  const port = Number(process.env.PORT) || 3001;
  const app = createApp({ seedDemo: true });
  app.listen(port, '0.0.0.0', () => {
    console.log(`[AKKOR 3D API] Sunucu hazır: http://localhost:${port}`);
  });
}

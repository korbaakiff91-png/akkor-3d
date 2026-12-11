import crypto from 'node:crypto';
import type express from 'express';
import { Router } from 'express';
import { getDb, setSetting } from '../db/database.js';

export interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  role: string;
}

const SESSION_COOKIE = 'akkor_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // Max 12h server-side validity; cookie itself is session-only (cleared when app closes)

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function readSessionCookie(req: express.Request): string | null {
  const cookieHeader = String(req.headers.cookie || '');
  const match = cookieHeader.match(/(?:^|;\s*)akkor_session=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function setSessionCookie(res: express.Response, token: string): void {
  // No Max-Age / Expires -> browser session cookie: automatically expires when the app window closes!
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function createSessionForUser(userId: string): string {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  db.prepare(
    'INSERT INTO user_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export function getAuthenticatedUser(req: express.Request): AuthUser | null {
  const token = readSessionCookie(req);
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(`
      SELECT u.id, u.username, u.display_name, u.role, s.expires_at
      FROM user_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
    `)
    .get(token) as (AuthUser & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM user_sessions WHERE token = ?').run(token);
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
  };
}

export function getUserCount(): number {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function createAuthRouter(options?: { disableAuth?: boolean }) {
  const router = Router();
  const accessPin = (process.env.AKKOR_ACCESS_PIN || '').trim();
  const makePinToken = (pin: string) =>
    `pin_${crypto.createHmac('sha256', `akkor-pin-secret-${pin}`).update(pin).digest('hex')}`;

  const isPinAuthenticated = (req: express.Request): boolean => {
    if (!accessPin) return false;
    return readSessionCookie(req) === makePinToken(accessPin);
  };

  // Clear any old sessions whenever the server starts fresh (e.g. PC restart or server restart)
  if (!options?.disableAuth) {
    try {
      getDb().prepare('DELETE FROM user_sessions').run();
    } catch {
      // ignore if table not ready
    }
  }

  // GET /api/auth/status
  router.get('/status', (req, res) => {
    if (options?.disableAuth) {
      res.json({
        setup_required: false,
        auth_required: false,
        pin_required: false,
        authenticated: true,
        user: null,
        last_username: null,
      });
      return;
    }

    const count = getUserCount();
    const user = getAuthenticatedUser(req);
    const pinAuthed = isPinAuthenticated(req);
    const firstUser = getDb()
      .prepare('SELECT username FROM users ORDER BY created_at ASC LIMIT 1')
      .get() as { username: string } | undefined;

    res.json({
      setup_required: count === 0 && !accessPin,
      auth_required: true,
      pin_required: Boolean(accessPin) && count === 0,
      authenticated: Boolean(user) || pinAuthed,
      user,
      last_username: firstUser?.username ?? null,
    });
  });

  // POST /api/auth/register — create user account (first user becomes farm owner & sets farm name/owner)
  router.post('/register', (req, res) => {
    try {
      const b = (req.body || {}) as {
        username?: string;
        password?: string;
        display_name?: string;
        farm_name?: string;
      };

      const username = String(b.username || '').trim();
      const password = String(b.password || '');
      const displayName = String(b.display_name || '').trim() || username;
      const farmName = String(b.farm_name || '').trim();

      if (username.length < 3 || username.length > 32) {
        res.status(400).json({ error: 'Kullanıcı adı en az 3, en fazla 32 karakter olmalıdır.' });
        return;
      }
      if (!/^[a-zA-Z0-9çğıöşüÇĞİÖŞÜ._-]+$/.test(username)) {
        res.status(400).json({
          error: 'Kullanıcı adında sadece harf, rakam, nokta (.), tire (-) veya alt çizgi (_) kullanabilirsiniz.',
        });
        return;
      }
      if (password.length < 4) {
        res.status(400).json({ error: 'Şifre en az 4 karakter olmalıdır.' });
        return;
      }

      const db = getDb();
      const existing = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
        .get(username);
      if (existing) {
        res.status(409).json({ error: 'Bu kullanıcı adı zaten kayıtlı. Farklı bir kullanıcı adı seçin.' });
        return;
      }

      const isFirstUser = getUserCount() === 0;
      const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
      const { hash, salt } = hashPassword(password);
      const role = isFirstUser ? 'owner' : 'user';
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO users (id, username, display_name, password_hash, password_salt, role, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, username, displayName, hash, salt, role, now);

      // On first-run setup, personalize farm owner & farm name automatically
      if (isFirstUser) {
        if (displayName) setSetting('farm_owner', displayName);
        if (farmName) setSetting('farm_name', farmName);
      }

      const token = createSessionForUser(id);
      setSessionCookie(res, token);

      res.status(201).json({
        ok: true,
        authenticated: true,
        user: { id, username, display_name: displayName, role },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Hesap oluşturulamadı.',
      });
    }
  });

  // POST /api/auth/login — sign in with username + password (or cloud PIN if configured)
  router.post('/login', (req, res) => {
    try {
      const b = (req.body || {}) as { username?: string; password?: string; pin?: string };

      // Legacy / Cloud PIN fallback when no username passed
      if (accessPin && b.pin && !b.username) {
        if (String(b.pin).trim() !== accessPin) {
          res.status(401).json({ error: 'Hatalı çiftlik giriş şifresi (PIN).' });
          return;
        }
        setSessionCookie(res, makePinToken(accessPin));
        res.json({ ok: true, authenticated: true, user: null });
        return;
      }

      const username = String(b.username || '').trim();
      const password = String(b.password || '');
      if (!username || !password) {
        res.status(400).json({ error: 'Kullanıcı adı ve şifre zorunludur.' });
        return;
      }

      const db = getDb();
      const row = db
        .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
        .get(username) as
        | (AuthUser & { password_hash: string; password_salt: string })
        | undefined;

      if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
        res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
        return;
      }

      const token = createSessionForUser(row.id);
      setSessionCookie(res, token);

      res.json({
        ok: true,
        authenticated: true,
        user: {
          id: row.id,
          username: row.username,
          display_name: row.display_name,
          role: row.role,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Giriş yapılamadı.' });
    }
  });

  // POST /api/auth/change-password — update password for signed-in user
  router.post('/change-password', (req, res) => {
    try {
      const user = getAuthenticatedUser(req);
      if (!user) {
        res.status(401).json({ error: 'Şifre değiştirmek için önce giriş yapmalısınız.' });
        return;
      }
      const b = (req.body || {}) as { current_password?: string; new_password?: string };
      const currentPassword = String(b.current_password || '');
      const newPassword = String(b.new_password || '');

      if (newPassword.length < 4) {
        res.status(400).json({ error: 'Yeni şifre en az 4 karakter olmalıdır.' });
        return;
      }

      const db = getDb();
      const row = db.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').get(user.id) as
        | { password_hash: string; password_salt: string }
        | undefined;

      if (!row || !verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
        res.status(401).json({ error: 'Mevcut şifreniz hatalı.' });
        return;
      }

      const { hash, salt } = hashPassword(newPassword);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(
        hash,
        salt,
        user.id
      );

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Şifre güncellenemedi.' });
    }
  });

  // POST /api/auth/logout
  router.post('/logout', (req, res) => {
    const token = readSessionCookie(req);
    if (token) {
      try {
        getDb().prepare('DELETE FROM user_sessions WHERE token = ?').run(token);
      } catch {
        // ignore
      }
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  return {
    router,
    isAuthenticated: (req: express.Request) =>
      Boolean(options?.disableAuth) || Boolean(getAuthenticatedUser(req)) || isPinAuthenticated(req),
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface DbPaths {
  dataDir: string;
  dbPath: string;
  uploadsDir: string;
  photosDir: string;
  modelsDir: string;
  snapshotsDir: string;
  brandingDir: string;
}

let dbInstance: DatabaseSync | null = null;
let cachedPaths: DbPaths | null = null;

export function getDbPaths(): DbPaths {
  if (cachedPaths) return cachedPaths;
  const dataDir = process.env.AKKOR_DATA_DIR
    ? path.resolve(process.env.AKKOR_DATA_DIR)
    : path.resolve(process.cwd(), 'data');

  const uploadsDir = path.join(dataDir, 'uploads');
  const photosDir = path.join(uploadsDir, 'photos');
  const modelsDir = path.join(uploadsDir, 'models');
  const snapshotsDir = path.join(uploadsDir, 'snapshots');
  const brandingDir = path.join(uploadsDir, 'branding');

  for (const dir of [dataDir, uploadsDir, photosDir, modelsDir, snapshotsDir, brandingDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  cachedPaths = {
    dataDir,
    dbPath: path.join(dataDir, 'akkor.sqlite'),
    uploadsDir,
    photosDir,
    modelsDir,
    snapshotsDir,
    brandingDir,
  };
  return cachedPaths;
}

export function resetDbForTests(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
  cachedPaths = null;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const paths = getDbPaths();
  const db = new DatabaseSync(paths.dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS sheep (
      id TEXT PRIMARY KEY,
      ear_tag TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      breed TEXT NOT NULL DEFAULT 'Akkaraman',
      gender TEXT NOT NULL CHECK(gender IN ('male', 'female')),
      birth_date TEXT NOT NULL,
      birth_type TEXT NOT NULL DEFAULT 'single' CHECK(birth_type IN ('single', 'twin', 'triplet', 'quad')),
      birth_weight_kg REAL NOT NULL DEFAULT 4.2,
      bcs_score REAL NOT NULL DEFAULT 3.2,
      coat_color_hex TEXT NOT NULL DEFAULT '#f3efe6',
      face_color_hex TEXT NOT NULL DEFAULT '#2d2926',
      tail_type TEXT NOT NULL DEFAULT 'fat' CHECK(tail_type IN ('fat', 'thin')),
      has_horns INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'sold', 'deceased')),
      flock_group TEXT NOT NULL DEFAULT 'Ana Damızlık Sürüsü',
      mother_id TEXT REFERENCES sheep(id) ON DELETE SET NULL,
      father_id TEXT REFERENCES sheep(id) ON DELETE SET NULL,
      external_mother_info TEXT,
      external_father_info TEXT,
      active_model_type TEXT NOT NULL DEFAULT 'parametric' CHECK(active_model_type IN ('parametric', 'glb')),
      model_glb_path TEXT,
      model_snapshot_path TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sheep_photos (
      id TEXT PRIMARY KEY,
      sheep_id TEXT NOT NULL REFERENCES sheep(id) ON DELETE CASCADE,
      angle TEXT NOT NULL DEFAULT 'profile' CHECK(angle IN ('front', 'left', 'right', 'back', 'profile')),
      file_path TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      dominant_colors_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weight_records (
      id TEXT PRIMARY KEY,
      sheep_id TEXT NOT NULL REFERENCES sheep(id) ON DELETE CASCADE,
      measured_at TEXT NOT NULL,
      weight_kg REAL NOT NULL,
      stage TEXT NOT NULL DEFAULT 'routine' CHECK(stage IN ('birth', 'weaning_90d', 'month_6', 'year_1', 'routine')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vaccination_records (
      id TEXT PRIMARY KEY,
      sheep_id TEXT NOT NULL REFERENCES sheep(id) ON DELETE CASCADE,
      vaccine_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'mandatory' CHECK(category IN ('mandatory', 'seasonal', 'parasite', 'treatment')),
      administered_at TEXT NOT NULL,
      next_due_at TEXT,
      dose TEXT NOT NULL DEFAULT '2 ml',
      batch_no TEXT NOT NULL DEFAULT '',
      veterinarian TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed', 'scheduled')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS model_jobs (
      id TEXT PRIMARY KEY,
      sheep_id TEXT NOT NULL REFERENCES sheep(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      external_task_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('queued', 'processing', 'succeeded', 'failed')),
      progress INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      output_glb_path TEXT,
      source_photo_ids_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farm_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL COLLATE NOCASE,
      display_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_weights_sheep ON weight_records(sheep_id, measured_at);
    CREATE INDEX IF NOT EXISTS idx_vaccines_sheep ON vaccination_records(sheep_id, next_due_at);
    CREATE INDEX IF NOT EXISTS idx_photos_sheep ON sheep_photos(sheep_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_sheep ON model_jobs(sheep_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
  `);

  // Safe idempotent schema migrations for existing databases
  const sheepCols = db.prepare('PRAGMA table_info(sheep)').all() as Array<{ name: string }>;
  if (!sheepCols.some((c) => c.name === 'glb_eyes_json')) {
    db.exec('ALTER TABLE sheep ADD COLUMN glb_eyes_json TEXT;');
  }
  if (!sheepCols.some((c) => c.name === 'is_pregnant')) {
    db.exec('ALTER TABLE sheep ADD COLUMN is_pregnant INTEGER NOT NULL DEFAULT 0;');
  }
  if (!sheepCols.some((c) => c.name === 'mating_date')) {
    db.exec('ALTER TABLE sheep ADD COLUMN mating_date TEXT;');
  }
  if (!sheepCols.some((c) => c.name === 'expected_birth_date')) {
    db.exec('ALTER TABLE sheep ADD COLUMN expected_birth_date TEXT;');
  }
  if (!sheepCols.some((c) => c.name === 'target_weight_kg')) {
    db.exec('ALTER TABLE sheep ADD COLUMN target_weight_kg REAL DEFAULT NULL;');
  }

  const vacCols = db.prepare('PRAGMA table_info(vaccination_records)').all() as Array<{ name: string }>;
  if (!vacCols.some((c) => c.name === 'reminder_days_before')) {
    db.exec('ALTER TABLE vaccination_records ADD COLUMN reminder_days_before INTEGER NOT NULL DEFAULT 7;');
  }
  if (!vacCols.some((c) => c.name === 'reminder_note')) {
    db.exec("ALTER TABLE vaccination_records ADD COLUMN reminder_note TEXT NOT NULL DEFAULT '';");
  }
  if (!vacCols.some((c) => c.name === 'reminder_outcome')) {
    db.exec("ALTER TABLE vaccination_records ADD COLUMN reminder_outcome TEXT NOT NULL DEFAULT 'pending';");
  }

  const defaultSettings: Record<string, string> = {
    farm_name: 'AKKOR Damızlık Koyunculuk İşletmesi',
    farm_code: 'TR-00-000001',
    farm_location: 'Türkiye',
    farm_owner: 'İşletme Sahibi',
    veterinarian_name: 'Sorumlu Veteriner Hekim',
    veterinarian_license: 'TVHB-00-0000',
    farm_logo_path: '',
    ai_provider: 'parametric',
    tripo_api_key: '',
    meshy_api_key: '',
    hf_api_token: '',
    hf_space_url: 'https://frogleo-image-to-3d.hf.space',
    demo_seeded: '0',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO farm_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  dbInstance = db;
  return db;
}

export function getAllSettings(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM farm_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO farm_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { Jimp } from 'jimp';
import { resetDbForTests } from '../db/database.js';
import { createApp } from '../index.js';

describe('AKKOR 3D Full-Stack API Integration Tests', () => {
  let tmpDir: string;
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let baseUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'akkor-test-'));
    process.env.AKKOR_DATA_DIR = tmpDir;
    resetDbForTests();

    const app = createApp({ seedDemo: true, disableAuth: true });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    resetDbForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds a 3-generation demo flock and exposes flock KPIs', async () => {
    const res = await fetch(`${baseUrl}/api/sheep`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      items: Array<{ id: string; ear_tag: string; name: string }>;
      stats: { total_animals: number; overdue_alerts: number; upcoming_alerts: number };
    };
    assert.equal(data.items.length, 9);
    assert.equal(data.stats.total_animals, 9);
    assert.ok(data.stats.overdue_alerts >= 1);
    assert.ok(data.stats.upcoming_alerts >= 1);
  });

  it('resolves a full 3-generation pedigree tree for Akkor Alparslan', async () => {
    const res = await fetch(`${baseUrl}/api/sheep/shp-g1-hero/pedigree?depth=3`);
    assert.equal(res.status, 200);
    const ped = (await res.json()) as {
      generations_found: number;
      inbreeding_warning: boolean;
      root: {
        name: string;
        father?: { name: string; father?: { name: string; father?: { name: string } } };
        mother?: { name: string; mother?: { name: string } };
      };
    };
    assert.equal(ped.root.name, 'Akkor Alparslan');
    assert.equal(ped.root.father?.name, 'Akkor Poyraz');
    assert.equal(ped.root.father?.father?.name, 'Bozkurt');
    assert.equal(ped.root.mother?.name, 'Sultan');
    assert.equal(ped.root.mother?.mother?.name, 'Duru');
    assert.equal(ped.generations_found, 3);
    assert.equal(ped.inbreeding_warning, false);
  });

  it('creates a sheep, records weights, computes ADG (GCAA), and handles vaccines', async () => {
    const createRes = await fetch(`${baseUrl}/api/sheep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ear_tag: 'TR-42-TEST999',
        name: 'Test Kuzu',
        breed: 'Akkaraman',
        gender: 'male',
        birth_date: '2026-01-01',
        birth_type: 'twin',
        birth_weight_kg: 4.5,
        father_id: 'shp-g2-sire',
        mother_id: 'shp-g2-dam',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { id: string; ear_tag: string };
    assert.equal(created.ear_tag, 'TR-42-TEST999');

    // Add 90-day weight
    const wRes = await fetch(`${baseUrl}/api/sheep/${created.id}/weights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        measured_at: '2026-04-01',
        weight_kg: 36.0,
        stage: 'weaning_90d',
        notes: '90. gün tartım',
      }),
    });
    assert.equal(wRes.status, 201);

    // Add overdue vaccine
    const vRes = await fetch(`${baseUrl}/api/sheep/${created.id}/vaccines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vaccine_name: 'Enterotoksemi',
        category: 'mandatory',
        administered_at: '2025-05-01',
        next_due_at: '2025-11-01',
        dose: '2 ml SC',
      }),
    });
    assert.equal(vRes.status, 201);

    const detailRes = await fetch(`${baseUrl}/api/sheep/${created.id}`);
    const detail = (await detailRes.json()) as {
      weight_stats: { latest_weight_kg: number; weaning_90d_kg: number; overall_adg_grams: number };
      vaccine_summary: { alert_level: string; overdue_count: number };
    };
    assert.equal(detail.weight_stats.latest_weight_kg, 36.0);
    assert.equal(detail.weight_stats.weaning_90d_kg, 36.0);
    assert.equal(detail.weight_stats.overall_adg_grams, 350); // (36 - 4.5) * 1000 / 90 = 350 g/day
    assert.equal(detail.vaccine_summary.alert_level, 'overdue');
    assert.equal(detail.vaccine_summary.overdue_count, 1);
  });

  it('uploads a sheep photo, extracts coat/face colors, and completes automatic 3D job', async () => {
    // Generate a small real PNG image with warm wool cream center + dark edges
    const img = new Jimp({ width: 64, height: 64, color: 0xf4efe0ff });
    for (let y = 14; y < 24; y++) {
      for (let x = 14; x < 26; x++) {
        img.setPixelColor(0x2d241fff, x, y);
      }
    }
    const pngBuf = await img.getBuffer('image/png');

    const form = new FormData();
    form.append('photos', new Blob([new Uint8Array(pngBuf)], { type: 'image/png' }), 'koyun-test.png');
    form.append('angles', JSON.stringify(['profile']));
    form.append('auto_generate_3d', 'true');

    const res = await fetch(`${baseUrl}/api/sheep/shp-g1-hero/photos`, {
      method: 'POST',
      body: form,
    });
    assert.equal(res.status, 201);
    const data = (await res.json()) as {
      photos: Array<{ file_path: string }>;
      model_job: { status: string; progress: number; provider: string };
      color_analysis: { coat_color_hex: string; face_color_hex: string };
    };
    assert.equal(data.photos.length, 1);
    assert.equal(data.model_job.status, 'succeeded');
    assert.equal(data.model_job.progress, 100);
    assert.match(data.color_analysis.coat_color_hex, /^#[0-9a-f]{6}$/i);
    assert.match(data.color_analysis.face_color_hex, /^#[0-9a-f]{6}$/i);
  });

  it('generates a valid professional A4 Landscape Pedigree PDF with Turkish text & QR code', async () => {
    const res = await fetch(`${baseUrl}/api/sheep/shp-g1-hero/pedigree.pdf`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(buf.length > 15000, `Expected substantial PDF (>15KB), got ${buf.length} bytes`);
  });

  it('supports Cloud auth status and portable JSON backup/restore', async () => {
    const authRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(authRes.status, 200);
    const auth = (await authRes.json()) as { pin_required: boolean; authenticated: boolean };
    assert.equal(auth.pin_required, false);
    assert.equal(auth.authenticated, true);

    const backupRes = await fetch(`${baseUrl}/api/settings/backup`);
    assert.equal(backupRes.status, 200);
    const backup = (await backupRes.json()) as {
      format: string;
      sheep: Array<Record<string, unknown>>;
      photos: Array<{ file_base64: string | null }>;
    };
    assert.equal(backup.format, 'akkor-3d-backup-v1');
    assert.ok(backup.sheep.length >= 9);
    assert.ok(backup.photos.length >= 1);
    assert.ok(typeof backup.photos[0].file_base64 === 'string' && backup.photos[0].file_base64.length > 10);

    const restoreRes = await fetch(`${baseUrl}/api/settings/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backup),
    });
    assert.equal(restoreRes.status, 200);
    const restored = (await restoreRes.json()) as { restored: boolean; sheep_count: number };
    assert.equal(restored.restored, true);
    assert.equal(restored.sheep_count, backup.sheep.length);
  });

  it('supports bulk same-dose vaccination and 3-outcome due reminder resolution (administered / not_needed / missed)', async () => {
    const listRes = await fetch(`${baseUrl}/api/sheep`);
    const listBody = (await listRes.json()) as { items: Array<{ id: string }> };
    const list = listBody.items;
    assert.ok(list.length >= 2);
    const targetIds = [list[0].id, list[1].id];

    // 1. Bulk assign same injection & dose with an already-due repeat date
    const bulkRes = await fetch(`${baseUrl}/api/vaccines/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheep_ids: targetIds,
        vaccine_name: 'Enterotoksemi (Karma / Çelerme)',
        dose: '2 ml (Deri Altı)',
        administered_at: '2025-01-10',
        next_due_at: '2025-07-10',
        reminder_days_before: 7,
        reminder_note: 'Test hatırlatıcı',
      }),
    });
    assert.equal(bulkRes.status, 201);
    const bulkBody = (await bulkRes.json()) as { inserted: number; ids: string[] };
    assert.equal(bulkBody.inserted, 2);

    // 2. Resolve first sheep's overdue reminder as 'not_needed' -> verify DB outcome
    const resNotNeeded = await fetch(
      `${baseUrl}/api/vaccines/records/${bulkBody.ids[0]}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome: 'not_needed' }),
      }
    );
    assert.equal(resNotNeeded.status, 200);
    const bodyNotNeeded = (await resNotNeeded.json()) as { ok: boolean; outcome: string };
    assert.equal(bodyNotNeeded.ok, true);
    assert.equal(bodyNotNeeded.outcome, 'not_needed');

    const sheep0After = (await fetch(`${baseUrl}/api/sheep/${targetIds[0]}`).then((r) =>
      r.json()
    )) as { vaccines: Array<{ id: string; reminder_outcome: string }> };
    const rec0 = sheep0After.vaccines.find((v) => v.id === bulkBody.ids[0]);
    assert.equal(rec0?.reminder_outcome, 'not_needed');

    // 3. Resolve second sheep's overdue reminder as 'administered' with auto next repeat date
    const resAdmin = await fetch(
      `${baseUrl}/api/vaccines/records/${bulkBody.ids[1]}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outcome: 'administered',
          next_due_at: '2027-06-11',
        }),
      }
    );
    assert.equal(resAdmin.status, 200);
    const bodyAdmin = (await resAdmin.json()) as { ok: boolean; outcome: string };
    assert.equal(bodyAdmin.ok, true);
    assert.equal(bodyAdmin.outcome, 'administered');

    const sheep1After = (await fetch(`${baseUrl}/api/sheep/${targetIds[1]}`).then((r) =>
      r.json()
    )) as { vaccines: Array<{ id: string; vaccine_name: string; next_due_at: string | null; reminder_outcome: string }> };
    const origRec1 = sheep1After.vaccines.find((v) => v.id === bulkBody.ids[1]);
    assert.equal(origRec1?.reminder_outcome, 'administered');
    const boosterRec = sheep1After.vaccines.find(
      (v) => v.id !== bulkBody.ids[1] && v.next_due_at === '2027-06-11'
    );
    assert.ok(boosterRec);
    assert.equal(boosterRec?.vaccine_name, 'Enterotoksemi (Karma / Çelerme)');

    // 4. Also test 'missed' outcome on a freshly scheduled record
    const schedRes = await fetch(`${baseUrl}/api/sheep/${targetIds[0]}/vaccines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vaccine_name: 'Şap (FMD) Aşısı',
        dose: '2 ml',
        administered_at: '2025-05-01',
        next_due_at: '2025-05-01',
        status: 'scheduled',
      }),
    });
    assert.equal(schedRes.status, 201);
    const schedRec = (await schedRes.json()) as { id: string };
    const resMissed = await fetch(`${baseUrl}/api/vaccines/records/${schedRec.id}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome: 'missed' }),
    });
    assert.equal(resMissed.status, 200);
    const bodyMissed = (await resMissed.json()) as { ok: boolean; outcome: string };
    assert.equal(bodyMissed.ok, true);
    assert.equal(bodyMissed.outcome, 'missed');
  });

  it('persists target_weight_kg and dynamically recalculates average weight & monthly weight gain on each weighing', async () => {
    // Create a young Polatlı Merinosu lamb with initial birth weight
    const createRes = await fetch(`${baseUrl}/api/sheep`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ear_tag: 'TR-06-2026999',
        name: 'Hedef Test Kuzusu',
        breed: 'Polatlı Merinosu',
        gender: 'male',
        birth_date: '2026-01-01',
        birth_weight_kg: 5,
        target_weight_kg: 80,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { id: string; target_weight_kg: number | null };
    assert.equal(created.target_weight_kg, 80);

    // Add weighing 1 after 30 days: 14 kg (+9.0 kg/month)
    await fetch(`${baseUrl}/api/sheep/${created.id}/weights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ measured_at: '2026-01-31', weight_kg: 14, stage: 'routine' }),
    });
    const after1 = (await fetch(`${baseUrl}/api/sheep/${created.id}`).then((r) => r.json())) as {
      weight_stats: {
        average_weight_kg: number;
        monthly_gain_kg: number;
        recent_monthly_gain_kg: number;
      };
    };
    assert.equal(after1.weight_stats.average_weight_kg, 9.5);
    assert.equal(after1.weight_stats.monthly_gain_kg, 9);

    // Add weighing 2 after another 30 days: 20 kg (overall: +15 kg / 2 mo = 7.5 kg/mo, recent: +6 kg/mo)
    await fetch(`${baseUrl}/api/sheep/${created.id}/weights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ measured_at: '2026-03-02', weight_kg: 20, stage: 'routine' }),
    });
    const after2 = (await fetch(`${baseUrl}/api/sheep/${created.id}`).then((r) => r.json())) as {
      weight_stats: {
        average_weight_kg: number;
        monthly_gain_kg: number;
        recent_monthly_gain_kg: number;
      };
    };
    assert.equal(after2.weight_stats.average_weight_kg, 13);
    assert.equal(after2.weight_stats.monthly_gain_kg, 7.5);
    assert.equal(after2.weight_stats.recent_monthly_gain_kg, 6);

    // Update target_weight_kg via PUT
    const putRes = await fetch(`${baseUrl}/api/sheep/${created.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_weight_kg: 95 }),
    });
    assert.equal(putRes.status, 200);
    const updated = (await putRes.json()) as { target_weight_kg: number | null };
    assert.equal(updated.target_weight_kg, 95);
  });
});

describe('AKKOR 3D User Accounts & First-Run Setup Tests', () => {
  let tmpDir: string;
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let baseUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'akkor-auth-test-'));
    process.env.AKKOR_DATA_DIR = tmpDir;
    resetDbForTests();

    const app = createApp({ seedDemo: true });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    resetDbForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('requires first-run user registration, blocks unauthenticated API calls, and supports login/password/logout', async () => {
    const status1 = (await fetch(`${baseUrl}/api/auth/status`).then((r) => r.json())) as {
      setup_required: boolean;
      authenticated: boolean;
    };
    assert.equal(status1.setup_required, true);
    assert.equal(status1.authenticated, false);

    // Unauthenticated access to /api/sheep must return 401
    const unauthRes = await fetch(`${baseUrl}/api/sheep`);
    assert.equal(unauthRes.status, 401);

    // Register first user (sets username, password, display name & farm name)
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'mehmet42',
        password: 'gizli123',
        display_name: 'Mehmet Kaya',
        farm_name: 'Kaya Damızlık Çiftliği',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = regRes.headers.get('set-cookie')?.split(';')[0] || '';
    assert.ok(cookie.startsWith('akkor_session='));

    // Authenticated access succeeds & farm name was personalized
    const settingsRes = await fetch(`${baseUrl}/api/settings`, { headers: { Cookie: cookie } });
    assert.equal(settingsRes.status, 200);
    const settings = (await settingsRes.json()) as { farm_name: string; farm_owner: string };
    assert.equal(settings.farm_name, 'Kaya Damızlık Çiftliği');
    assert.equal(settings.farm_owner, 'Mehmet Kaya');

    // Change password
    const chgRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ current_password: 'gizli123', new_password: 'yeni456' }),
    });
    assert.equal(chgRes.status, 200);

    // Logout revokes session
    await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
    const afterLogout = await fetch(`${baseUrl}/api/sheep`, { headers: { Cookie: cookie } });
    assert.equal(afterLogout.status, 401);

    // Old password fails, new password succeeds
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mehmet42', password: 'gizli123' }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mehmet42', password: 'yeni456' }),
    });
    assert.equal(goodLogin.status, 200);
  });
});

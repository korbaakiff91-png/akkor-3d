import { getDb, getAllSettings, setSetting } from './database.js';

export function seedDemoFlock(force = false): { seeded: boolean; count: number } {
  const db = getDb();
  const settings = getAllSettings();
  const existing = db.prepare('SELECT COUNT(*) as c FROM sheep').get() as { c: number };

  if (!force && (existing.c > 0 || settings.demo_seeded === '1')) {
    return { seeded: false, count: existing.c };
  }

  const now = new Date().toISOString();

  // Helper to format dates relative to today so vaccination alerts always look live & realistic
  const daysFromNow = (offsetDays: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };

  // 3-Generation Realistic Turkish Damızlık Flock (9 animals forming a full 3-generation pedigree!)
  const sheepList = [
    // Generation 3 (Grandparents - 4 animals)
    {
      id: 'shp-g3-sire-p',
      ear_tag: 'TR-42-2019001',
      name: 'Bozkurt',
      breed: 'Kangal Akkaraman',
      gender: 'male',
      birth_date: '2019-03-14',
      birth_type: 'single',
      birth_weight_kg: 5.1,
      bcs_score: 3.8,
      coat_color_hex: '#f2ede1',
      face_color_hex: '#2b2522',
      tail_type: 'fat',
      has_horns: 1,
      status: 'active',
      flock_group: 'Elit Koç Padoku',
      mother_id: null,
      father_id: null,
      external_mother_info: JSON.stringify({ ear_tag: 'TR-58-2016044', name: 'Sivas Güzeli', breed: 'Kangal Akkaraman', birth_year: '2016' }),
      external_father_info: JSON.stringify({ ear_tag: 'TR-58-2015012', name: 'Efsane Sultan', breed: 'Kangal Akkaraman', birth_year: '2015' }),
      notes: 'TİGEM kökenli elit damızlık koç. Yüksek karkas verimi ve güçlü kemik yapısı.',
    },
    {
      id: 'shp-g3-dam-p',
      ear_tag: 'TR-42-2020018',
      name: 'İnci',
      breed: 'Akkaraman',
      gender: 'female',
      birth_date: '2020-02-22',
      birth_type: 'twin',
      birth_weight_kg: 4.3,
      bcs_score: 3.5,
      coat_color_hex: '#f6f2e8',
      face_color_hex: '#3b332d',
      tail_type: 'fat',
      has_horns: 0,
      status: 'active',
      flock_group: 'Ana Damızlık Sürüsü',
      mother_id: null,
      father_id: null,
      external_mother_info: JSON.stringify({ ear_tag: 'TR-42-2017110', name: 'Pamuk Ana', breed: 'Akkaraman', birth_year: '2017' }),
      external_father_info: JSON.stringify({ ear_tag: 'TR-42-2016088', name: 'Karadağ', breed: 'Akkaraman', birth_year: '2016' }),
      notes: 'İkizlik oranı %165 olan yüksek süt verimli anaç koyun.',
    },
    {
      id: 'shp-g3-sire-m',
      ear_tag: 'TR-42-2019042',
      name: 'Kral Merinos',
      breed: 'Anadolu Merinosu',
      gender: 'male',
      birth_date: '2019-04-05',
      birth_type: 'twin',
      birth_weight_kg: 4.8,
      bcs_score: 3.7,
      coat_color_hex: '#fbf9f3',
      face_color_hex: '#e8d7c5',
      tail_type: 'thin',
      has_horns: 1,
      status: 'active',
      flock_group: 'Elit Koç Padoku',
      mother_id: null,
      father_id: null,
      external_mother_info: JSON.stringify({ ear_tag: 'TR-06-2016201', name: 'Polatlı 201', breed: 'Anadolu Merinosu', birth_year: '2016' }),
      external_father_info: JSON.stringify({ ear_tag: 'TR-06-2015077', name: 'Altın Yapağı', breed: 'Anadolu Merinosu', birth_year: '2015' }),
      notes: 'Yapağı kalitesi ve hızlı kuzu gelişimi tescilli damızlık koç.',
    },
    {
      id: 'shp-g3-dam-m',
      ear_tag: 'TR-42-2020065',
      name: 'Duru',
      breed: 'Akkaraman',
      gender: 'female',
      birth_date: '2020-03-11',
      birth_type: 'twin',
      birth_weight_kg: 4.1,
      bcs_score: 3.4,
      coat_color_hex: '#efe9dc',
      face_color_hex: '#463b33',
      tail_type: 'fat',
      has_horns: 0,
      status: 'active',
      flock_group: 'Ana Damızlık Sürüsü',
      mother_id: null,
      father_id: null,
      external_mother_info: JSON.stringify({ ear_tag: 'TR-42-2017054', name: 'Yayla', breed: 'Akkaraman', birth_year: '2017' }),
      external_father_info: JSON.stringify({ ear_tag: 'TR-42-2017009', name: 'Toros', breed: 'Akkaraman', birth_year: '2017' }),
      notes: 'Annelik içgüdüsü çok güçlü, ikiz kuzu büyütme başarısı %100.',
    },

    // Generation 2 (Parents - 2 animals)
    {
      id: 'shp-g2-sire',
      ear_tag: 'TR-42-2022104',
      name: 'Akkor Poyraz',
      breed: 'Kangal Akkaraman',
      gender: 'male',
      birth_date: '2022-03-02',
      birth_type: 'twin',
      birth_weight_kg: 4.9,
      bcs_score: 4.0,
      coat_color_hex: '#f4f0e6',
      face_color_hex: '#221e1b',
      tail_type: 'fat',
      has_horns: 1,
      status: 'active',
      flock_group: 'Elit Koç Padoku',
      mother_id: 'shp-g3-dam-p',
      father_id: 'shp-g3-sire-p',
      external_mother_info: null,
      external_father_info: null,
      notes: 'İşletmenin baş damızlık koçu. 112 kg canlı ağırlık, kusursuz sırt hattı ve güçlü sağrı.',
    },
    {
      id: 'shp-g2-dam',
      ear_tag: 'TR-42-2022189',
      name: 'Sultan',
      breed: 'Akkaraman',
      gender: 'female',
      birth_date: '2022-03-19',
      birth_type: 'twin',
      birth_weight_kg: 4.4,
      bcs_score: 3.6,
      coat_color_hex: '#f7f3ea',
      face_color_hex: '#574639',
      tail_type: 'fat',
      has_horns: 0,
      status: 'active',
      flock_group: 'Ana Damızlık Sürüsü',
      mother_id: 'shp-g3-dam-m',
      father_id: 'shp-g3-sire-m',
      external_mother_info: null,
      external_father_info: null,
      notes: 'Üstün süt verimli, ikiz doğuran elit dişi damızlık.',
    },

    // Generation 1 (Flagship Offspring - 3 animals)
    {
      id: 'shp-g1-hero',
      ear_tag: 'TR-42-2025001',
      name: 'Akkor Alparslan',
      breed: 'Kangal Akkaraman',
      gender: 'male',
      birth_date: '2025-02-18',
      birth_type: 'twin',
      birth_weight_kg: 4.8,
      bcs_score: 3.9,
      coat_color_hex: '#f5f1e6',
      face_color_hex: '#231f1d',
      tail_type: 'fat',
      has_horns: 1,
      status: 'active',
      flock_group: 'Genç Damızlık Adayları',
      mother_id: 'shp-g2-dam',
      father_id: 'shp-g2-sire',
      external_mother_info: null,
      external_father_info: null,
      notes: '2025 doğumlu şampiyon aday genç koç. 90. gün 36.4 kg sütten kesim ağırlığı ile sürü birincisi.',
    },
    {
      id: 'shp-g1-sister',
      ear_tag: 'TR-42-2025002',
      name: 'Akkor Zeynep',
      breed: 'Kangal Akkaraman',
      gender: 'female',
      birth_date: '2025-02-18',
      birth_type: 'twin',
      birth_weight_kg: 4.5,
      bcs_score: 3.5,
      coat_color_hex: '#f8f5ee',
      face_color_hex: '#3b302a',
      tail_type: 'fat',
      has_horns: 0,
      status: 'active',
      flock_group: 'Genç Damızlık Adayları',
      mother_id: 'shp-g2-dam',
      father_id: 'shp-g2-sire',
      external_mother_info: null,
      external_father_info: null,
      notes: 'Alparslan ile ikiz doğumlu seçkin toklu. Dengeli vücut kondisyonu ve yüksek gelişim hızı.',
    },
    {
      id: 'shp-g1-ivesi',
      ear_tag: 'TR-42-2024312',
      name: 'Harran Gülü',
      breed: 'İvesi',
      gender: 'female',
      birth_date: '2024-03-10',
      birth_type: 'single',
      birth_weight_kg: 4.6,
      bcs_score: 3.3,
      coat_color_hex: '#efe5d1',
      face_color_hex: '#6d3c23',
      tail_type: 'fat',
      has_horns: 0,
      status: 'active',
      flock_group: 'Sütçü Sürü',
      mother_id: null,
      father_id: null,
      external_mother_info: JSON.stringify({ ear_tag: 'TR-63-2021098', name: 'Ceylanpınar 98', breed: 'İvesi', birth_year: '2021' }),
      external_father_info: JSON.stringify({ ear_tag: 'TR-63-2020033', name: 'Urfa Şahini', breed: 'İvesi', birth_year: '2020' }),
      notes: 'Yüksek laktasyon süt verimli (320 lt/laktasyon) safkan İvesi damızlık.',
    },
  ];

  const insertSheep = db.prepare(`
    INSERT INTO sheep (
      id, ear_tag, name, breed, gender, birth_date, birth_type, birth_weight_kg,
      bcs_score, coat_color_hex, face_color_hex, tail_type, has_horns, status,
      flock_group, mother_id, father_id, external_mother_info, external_father_info,
      active_model_type, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'parametric', ?, ?, ?)
  `);

  for (const s of sheepList) {
    insertSheep.run(
      s.id, s.ear_tag, s.name, s.breed, s.gender, s.birth_date, s.birth_type, s.birth_weight_kg,
      s.bcs_score, s.coat_color_hex, s.face_color_hex, s.tail_type, s.has_horns, s.status,
      s.flock_group, s.mother_id, s.father_id, s.external_mother_info, s.external_father_info,
      s.notes, now, now
    );
  }

  // Weight histories
  const weights = [
    // Akkor Alparslan (Hero young ram)
    { id: 'w-hero-1', sheep_id: 'shp-g1-hero', measured_at: '2025-02-18', weight_kg: 4.8, stage: 'birth', notes: 'İkiz doğum ağırlığı' },
    { id: 'w-hero-2', sheep_id: 'shp-g1-hero', measured_at: '2025-04-05', weight_kg: 19.6, stage: 'routine', notes: '45. gün kuzu tartımı' },
    { id: 'w-hero-3', sheep_id: 'shp-g1-hero', measured_at: '2025-05-19', weight_kg: 36.4, stage: 'weaning_90d', notes: '90. gün sütten kesim tartımı — Sürü 1.si' },
    { id: 'w-hero-4', sheep_id: 'shp-g1-hero', measured_at: '2025-08-18', weight_kg: 58.2, stage: 'month_6', notes: '6. ay mera sonrası tartım' },
    { id: 'w-hero-5', sheep_id: 'shp-g1-hero', measured_at: '2026-02-18', weight_kg: 84.5, stage: 'year_1', notes: '1 yaş damızlık koç değerlendirme tartımı' },
    { id: 'w-hero-6', sheep_id: 'shp-g1-hero', measured_at: daysFromNow(-12), weight_kg: 96.8, stage: 'routine', notes: 'Güncel son tartım, kondisyon mükemmel' },

    // Akkor Zeynep (Twin sister)
    { id: 'w-sis-1', sheep_id: 'shp-g1-sister', measured_at: '2025-02-18', weight_kg: 4.5, stage: 'birth', notes: 'İkiz doğum' },
    { id: 'w-sis-2', sheep_id: 'shp-g1-sister', measured_at: '2025-05-19', weight_kg: 33.1, stage: 'weaning_90d', notes: '90. gün sütten kesim' },
    { id: 'w-sis-3', sheep_id: 'shp-g1-sister', measured_at: '2025-08-18', weight_kg: 49.4, stage: 'month_6', notes: '6. ay tartımı' },
    { id: 'w-sis-4', sheep_id: 'shp-g1-sister', measured_at: daysFromNow(-12), weight_kg: 68.2, stage: 'routine', notes: 'Güncel toklu ağırlığı' },

    // Akkor Poyraz (Father)
    { id: 'w-poy-1', sheep_id: 'shp-g2-sire', measured_at: '2022-03-02', weight_kg: 4.9, stage: 'birth', notes: 'Doğum' },
    { id: 'w-poy-2', sheep_id: 'shp-g2-sire', measured_at: '2022-06-01', weight_kg: 37.8, stage: 'weaning_90d', notes: 'Sütten kesim' },
    { id: 'w-poy-3', sheep_id: 'shp-g2-sire', measured_at: '2023-03-02', weight_kg: 89.0, stage: 'year_1', notes: '1 yaş' },
    { id: 'w-poy-4', sheep_id: 'shp-g2-sire', measured_at: daysFromNow(-18), weight_kg: 112.4, stage: 'routine', notes: 'Koç katımı öncesi canlı ağırlık' },

    // Sultan (Mother)
    { id: 'w-sul-1', sheep_id: 'shp-g2-dam', measured_at: '2022-03-19', weight_kg: 4.4, stage: 'birth', notes: 'Doğum' },
    { id: 'w-sul-2', sheep_id: 'shp-g2-dam', measured_at: '2022-06-18', weight_kg: 32.5, stage: 'weaning_90d', notes: 'Sütten kesim' },
    { id: 'w-sul-3', sheep_id: 'shp-g2-dam', measured_at: daysFromNow(-15), weight_kg: 74.6, stage: 'routine', notes: 'Güncel anaç ağırlığı' },

    // Harran Gülü (İvesi)
    { id: 'w-ive-1', sheep_id: 'shp-g1-ivesi', measured_at: '2024-03-10', weight_kg: 4.6, stage: 'birth', notes: 'Doğum' },
    { id: 'w-ive-2', sheep_id: 'shp-g1-ivesi', measured_at: '2024-06-10', weight_kg: 30.8, stage: 'weaning_90d', notes: 'Sütten kesim' },
    { id: 'w-ive-3', sheep_id: 'shp-g1-ivesi', measured_at: daysFromNow(-10), weight_kg: 64.5, stage: 'routine', notes: 'Laktasyon ortası tartım' },

    // Grandparents current weights
    { id: 'w-g3-1', sheep_id: 'shp-g3-sire-p', measured_at: daysFromNow(-25), weight_kg: 118.0, stage: 'routine', notes: 'Damızlık koç tartımı' },
    { id: 'w-g3-2', sheep_id: 'shp-g3-dam-p', measured_at: daysFromNow(-25), weight_kg: 76.2, stage: 'routine', notes: 'Anaç tartımı' },
    { id: 'w-g3-3', sheep_id: 'shp-g3-sire-m', measured_at: daysFromNow(-25), weight_kg: 104.5, stage: 'routine', notes: 'Merinos koç tartımı' },
    { id: 'w-g3-4', sheep_id: 'shp-g3-dam-m', measured_at: daysFromNow(-25), weight_kg: 71.8, stage: 'routine', notes: 'Anaç tartımı' },
  ];

  const insertWeight = db.prepare(`
    INSERT INTO weight_records (id, sheep_id, measured_at, weight_kg, stage, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const w of weights) {
    insertWeight.run(w.id, w.sheep_id, w.measured_at, w.weight_kg, w.stage, w.notes, now);
  }

  // Vaccination records (mix of completed, upcoming in 5 days, and overdue for realistic alerts!)
  const vaccines = [
    {
      id: 'v-hero-1',
      sheep_id: 'shp-g1-hero',
      vaccine_name: 'Enterotoksemi (Karma Çelerme)',
      category: 'mandatory',
      administered_at: daysFromNow(-150),
      next_due_at: daysFromNow(30),
      dose: '2 ml SC',
      batch_no: 'ENT-2026-041',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: '6 aylık rapel dozu planlandı',
    },
    {
      id: 'v-hero-2',
      sheep_id: 'shp-g1-hero',
      vaccine_name: 'Şap Aşısı (Trivalan)',
      category: 'mandatory',
      administered_at: daysFromNow(-176),
      next_due_at: daysFromNow(4), // Upcoming alert!
      dose: '1 ml SC',
      batch_no: 'SAP-2026-119',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Sonbahar/İlkbahar kampanyası rapeli yaklaşıyor',
    },
    {
      id: 'v-hero-3',
      sheep_id: 'shp-g1-hero',
      vaccine_name: 'Koyun-Keçi Çiçeği',
      category: 'mandatory',
      administered_at: daysFromNow(-90),
      next_due_at: daysFromNow(275),
      dose: '0.5 ml SC',
      batch_no: 'CCK-2026-088',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Yıllık koruyucu aşılama',
    },
    {
      id: 'v-hero-4',
      sheep_id: 'shp-g1-hero',
      vaccine_name: 'İç/Dış Parazit (İvermektin + Albendazol)',
      category: 'parasite',
      administered_at: daysFromNow(-45),
      next_due_at: daysFromNow(75),
      dose: '1.5 ml SC',
      batch_no: 'PRZ-2026-302',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Mera çıkışı öncesi parazit mücadelesi',
    },
    {
      id: 'v-sis-1',
      sheep_id: 'shp-g1-sister',
      vaccine_name: 'Brusella (Rev-1 Göz Damlası)',
      category: 'mandatory',
      administered_at: '2025-07-10',
      next_due_at: null,
      dose: '1 damla oküler',
      batch_no: 'BRU-2025-774',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Genç dişi damızlık ömür boyu bağışıklık',
    },
    {
      id: 'v-sis-2',
      sheep_id: 'shp-g1-sister',
      vaccine_name: 'Enterotoksemi (Karma Çelerme)',
      category: 'mandatory',
      administered_at: daysFromNow(-185),
      next_due_at: daysFromNow(-5), // Overdue alert!
      dose: '2 ml SC',
      batch_no: 'ENT-2025-902',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Rapel dozu gecikti — acil uygulanmalı',
    },
    {
      id: 'v-poy-1',
      sheep_id: 'shp-g2-sire',
      vaccine_name: 'Enterotoksemi (Karma Çelerme)',
      category: 'mandatory',
      administered_at: daysFromNow(-60),
      next_due_at: daysFromNow(120),
      dose: '2 ml SC',
      batch_no: 'ENT-2026-041',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Güncel',
    },
    {
      id: 'v-poy-2',
      sheep_id: 'shp-g2-sire',
      vaccine_name: 'Koyun-Keçi Vebası (PPR)',
      category: 'mandatory',
      administered_at: daysFromNow(-210),
      next_due_at: daysFromNow(155),
      dose: '1 ml SC',
      batch_no: 'PPR-2025-512',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Güncel',
    },
    {
      id: 'v-ive-1',
      sheep_id: 'shp-g1-ivesi',
      vaccine_name: 'Agalaksi (Süt Kesen) Aşısı',
      category: 'seasonal',
      administered_at: daysFromNow(-174),
      next_due_at: daysFromNow(6), // Upcoming
      dose: '2 ml SC',
      batch_no: 'AGL-2026-205',
      veterinarian: 'Vet. Hek. Mehmet Yılmaz',
      status: 'completed',
      notes: 'Sağım dönemi koruyucu aşılama',
    },
  ];

  const insertVaccine = db.prepare(`
    INSERT INTO vaccination_records (
      id, sheep_id, vaccine_name, category, administered_at, next_due_at,
      dose, batch_no, veterinarian, status, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const v of vaccines) {
    insertVaccine.run(
      v.id, v.sheep_id, v.vaccine_name, v.category, v.administered_at, v.next_due_at,
      v.dose, v.batch_no, v.veterinarian, v.status, v.notes, now
    );
  }

  setSetting('demo_seeded', '1');
  return { seeded: true, count: sheepList.length };
}

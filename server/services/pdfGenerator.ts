import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { getAllSettings, getDb, getDbPaths } from '../db/database.js';
import {
  buildPedigreeTree,
  computeVaccineSummary,
  computeWeightStats,
  type PedigreeNode,
} from './pedigreeTree.js';

interface FontSet {
  sans: string;
  sansBold: string;
  serif: string;
  serifBold: string;
}

function resolveTurkishFonts(): FontSet {
  const winFonts = 'C:\\Windows\\Fonts';
  const dejavuDir = path.resolve(process.cwd(), 'node_modules', 'dejavu-fonts-ttf', 'ttf');

  const pick = (candidates: string[], fallback: string): string => {
    for (const full of candidates) {
      if (fs.existsSync(full)) return full;
    }
    return fallback;
  };

  return {
    sans: pick(
      [
        path.join(winFonts, 'segoeui.ttf'),
        path.join(winFonts, 'arial.ttf'),
        path.join(dejavuDir, 'DejaVuSans.ttf'),
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      ],
      'Helvetica'
    ),
    sansBold: pick(
      [
        path.join(winFonts, 'segoeuib.ttf'),
        path.join(winFonts, 'arialbd.ttf'),
        path.join(dejavuDir, 'DejaVuSans-Bold.ttf'),
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
      ],
      'Helvetica-Bold'
    ),
    serif: pick(
      [
        path.join(winFonts, 'georgia.ttf'),
        path.join(dejavuDir, 'DejaVuSerif.ttf'),
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
      ],
      'Times-Roman'
    ),
    serifBold: pick(
      [
        path.join(winFonts, 'georgiab.ttf'),
        path.join(dejavuDir, 'DejaVuSerif-Bold.ttf'),
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
      ],
      'Times-Bold'
    ),
  };
}

const BIRTH_TYPE_TR: Record<string, string> = {
  single: 'Tekiz',
  twin: 'İkiz',
  triplet: 'Üçüz',
  quad: 'Dördüz',
};

function formatDateTR(iso?: string | null): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function resolveUploadAbs(publicPath: string | null | undefined): string | null {
  if (!publicPath) return null;
  const paths = getDbPaths();
  const rel = publicPath.replace(/^\/uploads\//, '');
  const abs = path.join(paths.uploadsDir, rel);
  return fs.existsSync(abs) ? abs : null;
}

export async function generatePedigreePdfBuffer(sheepId: string): Promise<Buffer> {
  const db = getDb();
  const settings = getAllSettings();

  const sheep = db.prepare('SELECT * FROM sheep WHERE id = ?').get(sheepId) as
    | Record<string, unknown>
    | undefined;
  if (!sheep) {
    throw new Error('Hayvan kaydı bulunamadı.');
  }

  const pedigree = buildPedigreeTree(sheepId, 3);
  if (!pedigree) {
    throw new Error('Soyağacı oluşturulamadı.');
  }

  const weights = db
    .prepare('SELECT * FROM weight_records WHERE sheep_id = ? ORDER BY measured_at ASC')
    .all(sheepId) as Array<{
    measured_at: string;
    weight_kg: number;
    stage: string;
    notes: string;
  }>;

  const vaccines = db
    .prepare('SELECT * FROM vaccination_records WHERE sheep_id = ? ORDER BY administered_at DESC')
    .all(sheepId) as Array<{
    vaccine_name: string;
    administered_at: string;
    next_due_at: string | null;
    dose: string;
    batch_no: string;
    veterinarian: string;
    status: string;
  }>;

  const primaryPhoto = db
    .prepare(
      'SELECT file_path FROM sheep_photos WHERE sheep_id = ? ORDER BY is_primary DESC, created_at DESC LIMIT 1'
    )
    .get(sheepId) as { file_path: string } | undefined;

  const weightStats = computeWeightStats(
    String(sheep.birth_date || ''),
    Number(sheep.birth_weight_kg || 0),
    weights
  );
  const vaccineSummary = computeVaccineSummary(vaccines);

  const issueDate = new Date();
  const certNo = `PED-${issueDate.getFullYear()}-${String(sheep.ear_tag)
    .replace(/[^A-Z0-9]/gi, '')
    .slice(-6)
    .toUpperCase()}`;

  const qrPayload = JSON.stringify({
    belge: certNo,
    isletme: settings.farm_code || 'AKKOR',
    kupe: sheep.ear_tag,
    ad: sheep.name,
    irk: sheep.breed,
    dogum: sheep.birth_date,
    baba: pedigree.root.father?.ear_tag || '-',
    anne: pedigree.root.mother?.ear_tag || '-',
    kilo: weightStats.latest_weight_kg,
  });

  const qrBuffer = await QRCode.toBuffer(qrPayload, {
    width: 140,
    margin: 1,
    color: { dark: '#0f3d2e', light: '#fcfbf7' },
  });

  const fonts = resolveTurkishFonts();

  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: [841.89, 595.28], // A4 Landscape
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      info: {
        Title: `Pedigri Sertifikası - ${sheep.name} (${sheep.ear_tag})`,
        Author: settings.farm_name || 'AKKOR 3D',
        Subject: 'Resmi Damızlık Koyun Pedigri Belgesi',
        Creator: 'AKKOR 3D Koyun Takip Sistemi',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Register fonts
    const useCustomFonts = fonts.sans !== 'Helvetica';
    if (useCustomFonts) {
      doc.registerFont('Sans', fonts.sans);
      doc.registerFont('SansBold', fonts.sansBold);
      doc.registerFont('Serif', fonts.serif);
      doc.registerFont('SerifBold', fonts.serifBold);
    }
    const F_SANS = useCustomFonts ? 'Sans' : 'Helvetica';
    const F_SANS_B = useCustomFonts ? 'SansBold' : 'Helvetica-Bold';
    const F_SERIF = useCustomFonts ? 'Serif' : 'Times-Roman';
    const F_SERIF_B = useCustomFonts ? 'SerifBold' : 'Times-Bold';

    const W = 841.89;
    const H = 595.28;
    const EMERALD = '#0f3d2e';
    const EMERALD_LIGHT = '#166534';
    const GOLD = '#b8923a';
    const GOLD_SOFT = '#e8dbb8';
    const IVORY = '#fcfbf7';
    const INK = '#1e293b';
    const MUTED = '#475569';
    const SIRE_BORDER = '#1d4ed8';
    const SIRE_BG = '#eff6ff';
    const DAM_BORDER = '#be123c';
    const DAM_BG = '#fff1f2';

    // 1. Background Ivory Paper & Ornate Double Certificate Frame
    doc.rect(0, 0, W, H).fill(IVORY);

    // Subtle watermark
    doc.save();
    doc.translate(W / 2, H / 2 + 20);
    doc.rotate(-22);
    doc
      .font(F_SERIF_B)
      .fontSize(46)
      .fillColor('#0f3d2e')
      .fillOpacity(0.035)
      .text('AKKOR DAMIZLIK PEDİGRİ', -300, -24, { width: 600, align: 'center' });
    doc.restore();
    doc.fillOpacity(1);

    // Outer deep emerald border
    doc.rect(14, 14, W - 28, H - 28).lineWidth(2.4).strokeColor(EMERALD).stroke();
    // Inner antique gold border
    doc.rect(20, 20, W - 40, H - 40).lineWidth(0.9).strokeColor(GOLD).stroke();

    // Corner gold diamonds
    const corners: Array<[number, number]> = [
      [20, 20],
      [W - 20, 20],
      [20, H - 20],
      [W - 20, H - 20],
    ];
    for (const [cx, cy] of corners) {
      doc
        .polygon([cx, cy - 4], [cx + 4, cy], [cx, cy + 4], [cx - 4, cy])
        .fillColor(GOLD)
        .fill();
    }

    // 2. HEADER BANNER (y: 28..88)
    const logoAbs = resolveUploadAbs(settings.farm_logo_path);
    if (logoAbs) {
      try {
        doc.image(logoAbs, 32, 30, { fit: [52, 52], align: 'center', valign: 'center' });
      } catch {
        drawEmblem(doc, 32, 30, 52, EMERALD, GOLD, F_SERIF_B);
      }
    } else {
      drawEmblem(doc, 32, 30, 52, EMERALD, GOLD, F_SERIF_B);
    }

    doc
      .font(F_SANS_B)
      .fontSize(9.2)
      .fillColor(EMERALD)
      .text(settings.farm_name || 'AKKOR Damızlık Koyunculuk İşletmesi', 90, 32, { width: 170 });
    doc
      .font(F_SANS)
      .fontSize(7.6)
      .fillColor(MUTED)
      .text(`İşletme No: ${settings.farm_code || '-'}`, 90, 56, { width: 170 })
      .text(settings.farm_location || '', 90, 67, { width: 170 });

    // Center Official Title
    doc
      .font(F_SERIF_B)
      .fontSize(12.8)
      .fillColor(EMERALD)
      .text('RESMİ DAMIZLIK PEDİGRİ SERTİFİKASI', 268, 34, {
        width: 318,
        align: 'center',
        lineBreak: false,
      });
    doc
      .moveTo(310, 53)
      .lineTo(544, 53)
      .lineWidth(1.2)
      .strokeColor(GOLD)
      .stroke();
    doc
      .font(F_SANS)
      .fontSize(7.5)
      .fillColor(GOLD)
      .text('SOY KÜTÜĞÜ, GELİŞİM VE SAĞLIK PERFORMANS BELGESİ', 268, 58, {
        width: 318,
        align: 'center',
        lineBreak: false,
      });

    // Right QR & Certificate Serial
    doc.image(qrBuffer, W - 86, 28, { width: 54, height: 54 });
    doc
      .font(F_SANS_B)
      .fontSize(8.5)
      .fillColor(EMERALD)
      .text(`Belge No: ${certNo}`, W - 225, 34, { width: 132, align: 'right' });
    doc
      .font(F_SANS)
      .fontSize(7.8)
      .fillColor(MUTED)
      .text(`Düzenleme: ${formatDateTR(issueDate.toISOString())}`, W - 225, 48, {
        width: 132,
        align: 'right',
      })
      .text(`Doğrulama: QR Kod`, W - 225, 61, { width: 132, align: 'right' });

    // Header separator line
    doc
      .moveTo(30, 88)
      .lineTo(W - 30, 88)
      .lineWidth(0.8)
      .strokeColor(GOLD_SOFT)
      .stroke();

    // 3. SUBJECT IDENTITY & VISUALS BAND (y: 94..194)
    const bandY = 94;
    const bandH = 98;

    // Visual Box (Photo + 3D Snapshot side-by-side)
    const visX = 32;
    const visW = 204;
    doc
      .roundedRect(visX, bandY, visW, bandH, 6)
      .fillColor('#ffffff')
      .fill()
      .lineWidth(0.8)
      .strokeColor(GOLD_SOFT)
      .stroke();

    const photoAbs = resolveUploadAbs(primaryPhoto?.file_path);
    const snapAbs = resolveUploadAbs(String(sheep.model_snapshot_path || ''));

    // Left slot: Real Photo
    drawVisualSlot(doc, visX + 6, bandY + 6, 92, 74, photoAbs, 'Hayvan Fotoğrafı', F_SANS, MUTED);
    // Right slot: 3D Model Render Snapshot
    drawVisualSlot(doc, visX + 106, bandY + 6, 92, 74, snapAbs, '3D Model Görünümü', F_SANS, EMERALD_LIGHT);

    // Subject Identity Table Card
    const idX = visX + visW + 10;
    const idW = W - 32 - idX;
    doc
      .roundedRect(idX, bandY, idW, bandH, 6)
      .fillColor('#ffffff')
      .fill()
      .lineWidth(0.8)
      .strokeColor(GOLD_SOFT)
      .stroke();

    // Top emerald strip inside identity card
    doc.roundedRect(idX, bandY, idW, 24, 6).fillColor(EMERALD).fill();
    doc.rect(idX, bandY + 14, idW, 10).fillColor(EMERALD).fill();

    const genderLabel = sheep.gender === 'male' ? 'KOÇ (ERKEK)' : 'KOYUN (DİŞİ)';
    doc
      .font(F_SANS_B)
      .fontSize(11)
      .fillColor('#ffffff')
      .text(`${String(sheep.name).toUpperCase()}  •  ${sheep.ear_tag}`, idX + 10, bandY + 5, {
        width: idW - 145,
      });

    doc
      .font(F_SANS_B)
      .fontSize(8.2)
      .fillColor('#fde68a')
      .text(`${String(sheep.breed).toUpperCase()}  |  ${genderLabel}`, idX + idW - 220, bandY + 7, {
        width: 210,
        align: 'right',
      });

    // Identity 2-row x 5-col metadata grid
    const cells: Array<[string, string]> = [
      ['Doğum Tarihi', formatDateTR(String(sheep.birth_date))],
      ['Doğum Tipi', BIRTH_TYPE_TR[String(sheep.birth_type)] || 'Tekiz'],
      ['Doğum Ağırlığı', `${Number(sheep.birth_weight_kg || 0).toFixed(1)} kg`],
      [
        '90. Gün Ağırlık',
        weightStats.weaning_90d_kg ? `${weightStats.weaning_90d_kg.toFixed(1)} kg` : '-',
      ],
      [
        'Son Canlı Ağırlık',
        weightStats.latest_weight_kg ? `${weightStats.latest_weight_kg.toFixed(1)} kg` : '-',
      ],
      [
        'Günlük Kilo Artışı',
        weightStats.overall_adg_grams
          ? Math.abs(weightStats.overall_adg_grams) >= 1000
            ? `${weightStats.overall_adg_grams > 0 ? '+' : ''}${(weightStats.overall_adg_grams / 1000).toFixed(1)} kg/gün`
            : `${weightStats.overall_adg_grams > 0 ? '+' : ''}${weightStats.overall_adg_grams} gr/gün`
          : '-',
      ],
      ['Vücut Kondisyon (VKS)', `${Number(sheep.bcs_score || 3).toFixed(1)} / 5.0`],
      ['Kuyruk / Boynuz', `${sheep.tail_type === 'fat' ? 'Yağlı' : 'İnce'} / ${sheep.has_horns ? 'Boynuzlu' : 'Boynuzsuz'}`],
      ['Sürü / Padok', String(sheep.flock_group || '-')],
      [
        'Akrabalık Kontrolü',
        pedigree.inbreeding_warning ? 'Ortak Ata Mevcut' : 'Temiz (Akrabalık Yok)',
      ],
    ];

    const colW = idW / 5;
    for (let i = 0; i < cells.length; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const cx = idX + col * colW + 8;
      const cy = bandY + 29 + row * 34;

      if (col > 0) {
        doc
          .moveTo(idX + col * colW, bandY + 28)
          .lineTo(idX + col * colW, bandY + bandH - 4)
          .lineWidth(0.4)
          .strokeColor('#e2e8f0')
          .stroke();
      }
      if (row === 1 && col === 0) {
        doc
          .moveTo(idX + 6, bandY + 60)
          .lineTo(idX + idW - 6, bandY + 60)
          .lineWidth(0.4)
          .strokeColor('#e2e8f0')
          .stroke();
      }

      doc
        .font(F_SANS)
        .fontSize(6.8)
        .fillColor(MUTED)
        .text(cells[i][0], cx, cy, { width: colW - 14 });
      const isAlert = i === 9 && pedigree.inbreeding_warning;
      doc
        .font(F_SANS_B)
        .fontSize(8.5)
        .fillColor(isAlert ? '#b91c1c' : INK)
        .text(cells[i][1], cx, cy + 10, { width: colW - 14, ellipsis: true, lineBreak: false });
    }

    // 4. 3-GENERATION HORIZONTAL PEDIGREE TREE (y: 200..426)
    const treeTop = 200;
    doc
      .font(F_SANS_B)
      .fontSize(8.5)
      .fillColor(EMERALD)
      .text('3 NESİL SOYAĞACI ŞEMASI — BABA (ÜST) VE ANNE (ALT) HATTI', 32, treeTop);

    const col1X = 32;
    const col2X = 294;
    const col3X = 556;
    const boxW = 250;
    const treeStartY = treeTop + 14;
    const treeH = 208;

    const gen1Nodes: Array<{ node: PedigreeNode | null; role: string; isSire: boolean }> = [
      { node: pedigree.root.father, role: 'BABA (SİRE)', isSire: true },
      { node: pedigree.root.mother, role: 'ANNE (DAM)', isSire: false },
    ];

    const gen2Nodes: Array<{ node: PedigreeNode | null; role: string; isSire: boolean }> = [
      { node: pedigree.root.father?.father ?? null, role: 'BABA TARAF DEDE', isSire: true },
      { node: pedigree.root.father?.mother ?? null, role: 'BABAANNE', isSire: false },
      { node: pedigree.root.mother?.father ?? null, role: 'ANNE TARAF DEDE', isSire: true },
      { node: pedigree.root.mother?.mother ?? null, role: 'ANNEANNE', isSire: false },
    ];

    const gen3Nodes: Array<{ node: PedigreeNode | null; role: string; isSire: boolean }> = [
      { node: pedigree.root.father?.father?.father ?? null, role: 'B. DEDE (B-B-B)', isSire: true },
      { node: pedigree.root.father?.father?.mother ?? null, role: 'B. NİNE (B-B-A)', isSire: false },
      { node: pedigree.root.father?.mother?.father ?? null, role: 'B. DEDE (B-A-B)', isSire: true },
      { node: pedigree.root.father?.mother?.mother ?? null, role: 'B. NİNE (B-A-A)', isSire: false },
      { node: pedigree.root.mother?.father?.father ?? null, role: 'B. DEDE (A-B-B)', isSire: true },
      { node: pedigree.root.mother?.father?.mother ?? null, role: 'B. NİNE (A-B-A)', isSire: false },
      { node: pedigree.root.mother?.mother?.father ?? null, role: 'B. DEDE (A-A-B)', isSire: true },
      { node: pedigree.root.mother?.mother?.mother ?? null, role: 'B. NİNE (A-A-A)', isSire: false },
    ];

    // Calculate centered Y slots
    const g1Centers: number[] = [];
    const g2Centers: number[] = [];
    const g3Centers: number[] = [];

    const g1H = 56;
    for (let i = 0; i < 2; i++) {
      const slotH = treeH / 2;
      const y = treeStartY + i * slotH + (slotH - g1H) / 2;
      g1Centers.push(y + g1H / 2);
      drawPedigreeBox(doc, col1X, y, boxW, g1H, gen1Nodes[i], F_SANS, F_SANS_B, SIRE_BORDER, SIRE_BG, DAM_BORDER, DAM_BG, false);
    }

    const g2H = 42;
    for (let i = 0; i < 4; i++) {
      const slotH = treeH / 4;
      const y = treeStartY + i * slotH + (slotH - g2H) / 2;
      g2Centers.push(y + g2H / 2);
      drawPedigreeBox(doc, col2X, y, boxW, g2H, gen2Nodes[i], F_SANS, F_SANS_B, SIRE_BORDER, SIRE_BG, DAM_BORDER, DAM_BG, false);
    }

    const g3H = 22.5;
    for (let i = 0; i < 8; i++) {
      const slotH = treeH / 8;
      const y = treeStartY + i * slotH + (slotH - g3H) / 2;
      g3Centers.push(y + g3H / 2);
      drawPedigreeBox(doc, col3X, y, 253, g3H, gen3Nodes[i], F_SANS, F_SANS_B, SIRE_BORDER, SIRE_BG, DAM_BORDER, DAM_BG, true);
    }

    // Elbow connector lines Gen1 -> Gen2
    for (let i = 0; i < 2; i++) {
      const x1 = col1X + boxW;
      const x2 = col2X;
      const midX = (x1 + x2) / 2;
      const yParent = g1Centers[i];
      const yTop = g2Centers[i * 2];
      const yBot = g2Centers[i * 2 + 1];

      doc.lineWidth(0.9).strokeColor(GOLD);
      doc.moveTo(x1, yParent).lineTo(midX, yParent).stroke();
      doc.moveTo(midX, yTop).lineTo(midX, yBot).stroke();
      doc.moveTo(midX, yTop).lineTo(x2, yTop).stroke();
      doc.moveTo(midX, yBot).lineTo(x2, yBot).stroke();
    }

    // Elbow connector lines Gen2 -> Gen3
    for (let i = 0; i < 4; i++) {
      const x1 = col2X + boxW;
      const x2 = col3X;
      const midX = (x1 + x2) / 2;
      const yParent = g2Centers[i];
      const yTop = g3Centers[i * 2];
      const yBot = g3Centers[i * 2 + 1];

      doc.lineWidth(0.75).strokeColor('#cbd5e1');
      doc.moveTo(x1, yParent).lineTo(midX, yParent).stroke();
      doc.moveTo(midX, yTop).lineTo(midX, yBot).stroke();
      doc.moveTo(midX, yTop).lineTo(x2, yTop).stroke();
      doc.moveTo(midX, yBot).lineTo(x2, yBot).stroke();
    }

    // 5. BOTTOM PERFORMANCE & HEALTH SUMMARY ROW (y: 430..532)
    const botY = 430;
    const botH = 100;
    const halfW = (W - 64 - 12) / 2;

    // Left Column: Weight Growth Curve
    doc
      .roundedRect(32, botY, halfW, botH, 6)
      .fillColor('#ffffff')
      .fill()
      .lineWidth(0.8)
      .strokeColor(GOLD_SOFT)
      .stroke();

    doc
      .font(F_SANS_B)
      .fontSize(8)
      .fillColor(EMERALD)
      .text('CANLI AĞIRLIK GELİŞİM GRAFİĞİ', 42, botY + 7);
    doc
      .font(F_SANS)
      .fontSize(7.2)
      .fillColor(MUTED)
      .text(
        `Toplam ${weights.length} tartım  |  Günlük Artış: ${
          weightStats.overall_adg_grams !== null
            ? Math.abs(weightStats.overall_adg_grams) >= 1000
              ? `${(weightStats.overall_adg_grams / 1000).toFixed(1)} kg/gün`
              : `${weightStats.overall_adg_grams} gr/gün`
            : '-'
        }`,
        42 + 165,
        botY + 7.5,
        { width: halfW - 180, align: 'right' }
      );

    drawMiniWeightChart(doc, 46, botY + 24, halfW - 28, 64, weights, F_SANS, F_SANS_B, EMERALD_LIGHT, GOLD);

    // Right Column: Vaccination & Health History
    const rightX = 32 + halfW + 12;
    doc
      .roundedRect(rightX, botY, halfW, botH, 6)
      .fillColor('#ffffff')
      .fill()
      .lineWidth(0.8)
      .strokeColor(GOLD_SOFT)
      .stroke();

    doc
      .font(F_SANS_B)
      .fontSize(8)
      .fillColor(EMERALD)
      .text('AŞI VE SAĞLIK GEÇMİŞİ', rightX + 10, botY + 7);

    const healthBadgeText =
      vaccineSummary.alert_level === 'overdue'
        ? `Geciken Aşı: ${vaccineSummary.overdue_count}`
        : vaccineSummary.alert_level === 'upcoming'
        ? `Yaklaşan Aşı: ${vaccineSummary.upcoming_count}`
        : 'Aşı Takvimi Güncel';
    const healthBadgeColor =
      vaccineSummary.alert_level === 'overdue'
        ? '#b91c1c'
        : vaccineSummary.alert_level === 'upcoming'
        ? '#b45309'
        : '#15803d';

    doc
      .font(F_SANS_B)
      .fontSize(7.2)
      .fillColor(healthBadgeColor)
      .text(healthBadgeText, rightX + halfW - 135, botY + 7.5, { width: 125, align: 'right' });

    // Table header
    const tY = botY + 21;
    doc.rect(rightX + 8, tY, halfW - 16, 13).fillColor('#f1f5f9').fill();
    doc
      .font(F_SANS_B)
      .fontSize(6.6)
      .fillColor(MUTED)
      .text('Aşı / Uygulama', rightX + 12, tY + 3, { width: 148 })
      .text('Tarih', rightX + 162, tY + 3, { width: 52 })
      .text('Doz', rightX + 216, tY + 3, { width: 48 })
      .text('Sonraki', rightX + 266, tY + 3, { width: 55 })
      .text('Seri No', rightX + 322, tY + 3, { width: 52 });

    const topVaccines = vaccines.slice(0, 4);
    if (topVaccines.length === 0) {
      doc
        .font(F_SANS)
        .fontSize(7.5)
        .fillColor(MUTED)
        .text('Kayıtlı aşı uygulaması bulunmamaktadır.', rightX + 12, tY + 24);
    } else {
      topVaccines.forEach((v, idx) => {
        const ry = tY + 16 + idx * 15;
        if (idx % 2 === 1) {
          doc.rect(rightX + 8, ry - 2, halfW - 16, 14).fillColor('#f8fafc').fill();
        }
        doc
          .font(F_SANS)
          .fontSize(6.9)
          .fillColor(INK)
          .text(v.vaccine_name, rightX + 12, ry, { width: 148, ellipsis: true, lineBreak: false })
          .text(formatDateTR(v.administered_at), rightX + 162, ry, { width: 52 })
          .text(v.dose || '-', rightX + 216, ry, { width: 48, ellipsis: true, lineBreak: false })
          .text(v.next_due_at ? formatDateTR(v.next_due_at) : 'Tek Doz', rightX + 266, ry, { width: 55 })
          .text(v.batch_no || '-', rightX + 322, ry, { width: 52, ellipsis: true, lineBreak: false });
      });
    }

    // 6. OFFICIAL SIGNATURE FOOTER (y: 538..569)
    const footY = 539;
    doc
      .moveTo(42, footY + 14)
      .lineTo(230, footY + 14)
      .lineWidth(0.7)
      .strokeColor(MUTED)
      .stroke();
    doc
      .font(F_SANS_B)
      .fontSize(7.5)
      .fillColor(INK)
      .text(settings.farm_owner || 'İşletme Sahibi / Yetiştirici', 42, footY + 17, {
        width: 188,
        align: 'center',
      });
    doc
      .font(F_SANS)
      .fontSize(6.5)
      .fillColor(MUTED)
      .text('Yetiştirici / İşletme Yetkilisi İmza', 42, footY + 26, { width: 188, align: 'center' });

    doc
      .font(F_SANS)
      .fontSize(6.8)
      .fillColor(MUTED)
      .text(
        `Bu belge AKKOR 3D Koyun Takip Sistemi tarafından ${formatDateTR(issueDate.toISOString())} tarihinde dijital olarak oluşturulmuştur.`,
        260,
        footY + 12,
        { width: 320, align: 'center' }
      )
      .font(F_SANS_B)
      .fillColor(EMERALD)
      .text(`Doğrulama Kodu: ${certNo}  •  ${settings.farm_code || ''}`, 260, footY + 24, {
        width: 320,
        align: 'center',
      });

    doc
      .moveTo(W - 230, footY + 14)
      .lineTo(W - 42, footY + 14)
      .lineWidth(0.7)
      .strokeColor(MUTED)
      .stroke();
    doc
      .font(F_SANS_B)
      .fontSize(7.5)
      .fillColor(INK)
      .text(settings.veterinarian_name || 'Sorumlu Veteriner Hekim', W - 230, footY + 17, {
        width: 188,
        align: 'center',
      });
    doc
      .font(F_SANS)
      .fontSize(6.5)
      .fillColor(MUTED)
      .text(
        `Sorumlu Veteriner Hekim Kaşe & İmza (${settings.veterinarian_license || 'Ruhsat No'})`,
        W - 230,
        footY + 26,
        { width: 188, align: 'center' }
      );

    doc.end();
  });
}

function drawEmblem(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  size: number,
  emerald: string,
  gold: string,
  fontBold: string
): void {
  const cx = x + size / 2;
  const cy = y + size / 2;
  doc.circle(cx, cy, size / 2).fillColor(emerald).fill();
  doc.circle(cx, cy, size / 2 - 3).lineWidth(1).strokeColor(gold).stroke();
  doc
    .font(fontBold)
    .fontSize(12)
    .fillColor('#fde68a')
    .text('AK', x, cy - 11, { width: size, align: 'center' });
  doc
    .font(fontBold)
    .fontSize(6)
    .fillColor('#ffffff')
    .text('3D', x, cy + 5, { width: size, align: 'center' });
}

function drawVisualSlot(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  imgAbs: string | null,
  label: string,
  font: string,
  labelColor: string
): void {
  doc
    .roundedRect(x, y, w, h, 4)
    .fillColor('#f8fafc')
    .fill()
    .lineWidth(0.6)
    .strokeColor('#e2e8f0')
    .stroke();

  if (imgAbs) {
    try {
      doc.save();
      doc.roundedRect(x + 1, y + 1, w - 2, h - 2, 3).clip();
      doc.image(imgAbs, x + 1, y + 1, { cover: [w - 2, h - 2], align: 'center', valign: 'center' });
      doc.restore();
    } catch {
      doc
        .font(font)
        .fontSize(6.5)
        .fillColor('#94a3b8')
        .text('Görsel Yok', x, y + h / 2 - 4, { width: w, align: 'center' });
    }
  } else {
    doc
      .font(font)
      .fontSize(6.5)
      .fillColor('#94a3b8')
      .text('Görsel Henüz\nYüklenmedi', x + 4, y + h / 2 - 9, { width: w - 8, align: 'center' });
  }

  doc
    .font(font)
    .fontSize(6.4)
    .fillColor(labelColor)
    .text(label, x, y + h + 3, { width: w, align: 'center' });
}

function drawPedigreeBox(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  entry: { node: PedigreeNode | null; role: string; isSire: boolean },
  font: string,
  fontBold: string,
  sireBorder: string,
  sireBg: string,
  damBorder: string,
  damBg: string,
  compact: boolean
): void {
  const accent = entry.isSire ? sireBorder : damBorder;
  const bg = entry.node ? (entry.isSire ? sireBg : damBg) : '#f8fafc';
  const borderColor = entry.node ? accent : '#cbd5e1';

  doc.roundedRect(x, y, w, h, 4).fillColor(bg).fill();
  doc.lineWidth(entry.node ? 0.9 : 0.6).strokeColor(borderColor).stroke();

  // Left color bar
  doc.rect(x, y + 2, 3.5, h - 4).fillColor(entry.node ? accent : '#cbd5e1').fill();

  if (!entry.node) {
    doc
      .font(font)
      .fontSize(compact ? 6.3 : 7.2)
      .fillColor('#94a3b8')
      .text(`${entry.role} — Kayıt Girilmemiş`, x + 9, y + h / 2 - 4, {
        width: w - 14,
        ellipsis: true,
        lineBreak: false,
      });
    return;
  }

  if (compact) {
    doc
      .font(fontBold)
      .fontSize(7.1)
      .fillColor('#0f172a')
      .text(`${entry.node.name}`, x + 8, y + 3, { width: 98, ellipsis: true, lineBreak: false });
    doc
      .font(font)
      .fontSize(6.5)
      .fillColor(accent)
      .text(entry.node.ear_tag, x + 108, y + 3.3, { width: 85, ellipsis: true, lineBreak: false });
    doc
      .font(font)
      .fontSize(6.2)
      .fillColor('#64748b')
      .text(`${entry.node.breed} ${entry.node.birth_year || ''}`, x + 8, y + 12.5, {
        width: w - 14,
        ellipsis: true,
        lineBreak: false,
      });
  } else {
    doc
      .font(fontBold)
      .fontSize(6.2)
      .fillColor(accent)
      .text(entry.role, x + 9, y + 4, { width: w - 16 });
    doc
      .font(fontBold)
      .fontSize(h > 48 ? 9.5 : 8.2)
      .fillColor('#0f172a')
      .text(entry.node.name, x + 9, y + 13, { width: w - 16, ellipsis: true, lineBreak: false });
    doc
      .font(font)
      .fontSize(h > 48 ? 7.6 : 6.8)
      .fillColor('#334155')
      .text(
        `Küpe: ${entry.node.ear_tag}  •  ${entry.node.breed}${entry.node.birth_year ? ` (${entry.node.birth_year})` : ''}`,
        x + 9,
        y + (h > 48 ? 27 : 25),
        { width: w - 16, ellipsis: true, lineBreak: false }
      );
    if (h > 48) {
      doc
        .font(font)
        .fontSize(6.5)
        .fillColor('#64748b')
        .text(entry.node.is_external ? 'Harici Damızlık Kaydı' : 'İşletme Soy Kütüğü Kayıtlı', x + 9, y + 40);
    }
  }
}

function drawMiniWeightChart(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  weights: Array<{ measured_at: string; weight_kg: number }>,
  font: string,
  fontBold: string,
  lineColor: string,
  dotColor: string
): void {
  if (weights.length === 0) {
    doc
      .font(font)
      .fontSize(7.5)
      .fillColor('#94a3b8')
      .text('Tartım kaydı eklendiğinde büyüme grafiği otomatik çizilir.', x, y + h / 2 - 5, {
        width: w,
        align: 'center',
      });
    return;
  }

  const pts = weights.slice(-8);
  const minW = Math.max(0, Math.min(...pts.map((p) => p.weight_kg)) - 5);
  const maxW = Math.max(...pts.map((p) => p.weight_kg)) + 5;
  const spanW = Math.max(1, maxW - minW);

  const chartLeft = x + 26;
  const chartW = w - 34;
  const chartBottom = y + h - 12;
  const chartH = h - 18;

  // Horizontal grid lines
  for (let i = 0; i <= 2; i++) {
    const gy = chartBottom - (chartH * i) / 2;
    const val = minW + (spanW * i) / 2;
    doc.moveTo(chartLeft, gy).lineTo(chartLeft + chartW, gy).lineWidth(0.4).strokeColor('#e2e8f0').stroke();
    doc
      .font(font)
      .fontSize(6)
      .fillColor('#64748b')
      .text(`${Math.round(val)}kg`, x - 2, gy - 3, { width: 24, align: 'right' });
  }

  const coords = pts.map((p, idx) => {
    const px =
      pts.length === 1 ? chartLeft + chartW / 2 : chartLeft + (chartW * idx) / (pts.length - 1);
    const py = chartBottom - ((p.weight_kg - minW) / spanW) * chartH;
    return { px, py, kg: p.weight_kg, date: p.measured_at };
  });

  // Polyline
  if (coords.length > 1) {
    doc.moveTo(coords[0].px, coords[0].py);
    for (let i = 1; i < coords.length; i++) {
      doc.lineTo(coords[i].px, coords[i].py);
    }
    doc.lineWidth(1.6).strokeColor(lineColor).stroke();
  }

  // Points + Labels
  coords.forEach((c, idx) => {
    doc.circle(c.px, c.py, 2.8).fillColor(dotColor).fill().strokeColor('#ffffff').lineWidth(0.8).stroke();
    doc
      .font(fontBold)
      .fontSize(6)
      .fillColor('#0f172a')
      .text(`${c.kg.toFixed(1)}`, c.px - 14, c.py - 10, { width: 28, align: 'center' });
    if (idx === 0 || idx === coords.length - 1 || coords.length <= 5) {
      doc
        .font(font)
        .fontSize(5.6)
        .fillColor('#64748b')
        .text(c.date.slice(2, 10), c.px - 18, chartBottom + 3, { width: 36, align: 'center' });
    }
  });
}

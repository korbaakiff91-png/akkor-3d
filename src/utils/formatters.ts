import type { Sheep, VaccinationRecord } from '../types/sheep';

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Formats daily live weight gain (GCAA) into crystal-clear Turkish so users never see confusing
 * raw numbers like "12583g/gün". Automatically converts >= 1000g to kg/gün and adds a helpful
 * explanation when birth date and first adult weighing are very close together.
 */
export function formatDailyWeightGain(grams: number | null | undefined): {
  shortBadge: string | null;
  kpiValue: string;
  kpiUnit: string;
  explanation: string;
  isUnusual: boolean;
} {
  if (grams === null || grams === undefined || !Number.isFinite(grams)) {
    return {
      shortBadge: null,
      kpiValue: '-',
      kpiUnit: 'gr / gün',
      explanation: 'Günlük ortalama kilo artışı (en az 2 farklı gün tartımı gerekir)',
      isUnusual: false,
    };
  }

  const sign = grams > 0 ? '+' : '';
  const abs = Math.abs(grams);

  if (abs >= 1000) {
    const kgVal = (grams / 1000).toLocaleString('tr-TR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return {
      shortBadge: `Günlük ${sign}${kgVal} kg`,
      kpiValue: `${sign}${kgVal}`,
      kpiUnit: 'kg / gün',
      explanation:
        'Doğum tarihi ile tartım tarihi birbirine çok yakın olduğu için yüksek görünüyor — Künye sekmesinden gerçek doğum tarihini güncelleyebilirsiniz.',
      isUnusual: true,
    };
  }

  const formattedGrams = Math.round(grams).toLocaleString('tr-TR');
  return {
    shortBadge: `Günlük ${sign}${formattedGrams} gr`,
    kpiValue: `${sign}${formattedGrams}`,
    kpiUnit: 'gr / gün',
    explanation: 'Hayvanın tartımlar arası ortalama günlük kilo artışı',
    isUnusual: false,
  };
}

/**
 * Computes sheep pregnancy display badge & 150-day lambing countdown.
 */
export function getPregnancyInfo(sheep: Sheep): {
  isPregnant: boolean;
  daysLeft: number | null;
  progressPct: number | null;
  shortLabel: string;
  stageLabel: string;
} {
  if (!sheep.is_pregnant) {
    return {
      isPregnant: false,
      daysLeft: null,
      progressPct: null,
      shortLabel: '',
      stageLabel: '',
    };
  }

  const expected =
    sheep.expected_birth_date ||
    (sheep.mating_date ? addDaysIso(sheep.mating_date, 150) : null);

  if (!expected) {
    return {
      isPregnant: true,
      daysLeft: null,
      progressPct: null,
      shortLabel: 'GEBE (HAMİLE)',
      stageLabel: 'GEBE • Doğum tarihi girilmedi',
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(expected);
  target.setHours(0, 0, 0, 0);
  const daysLeft = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const elapsed = Math.max(0, Math.min(150, 150 - daysLeft));
  const progressPct = Math.round((elapsed / 150) * 100);

  if (daysLeft < 0) {
    return {
      isPregnant: true,
      daysLeft,
      progressPct: 100,
      shortLabel: `GEBE • ${Math.abs(daysLeft)}g geçti`,
      stageLabel: `GEBE (HAMİLE) • Doğum ${Math.abs(daysLeft)} gün gecikti (${expected})`,
    };
  }
  if (daysLeft === 0) {
    return {
      isPregnant: true,
      daysLeft: 0,
      progressPct: 100,
      shortLabel: 'GEBE • Doğum Bugün!',
      stageLabel: 'GEBE (HAMİLE) • Tahmini Doğum Bugün!',
    };
  }
  return {
    isPregnant: true,
    daysLeft,
    progressPct,
    shortLabel: `GEBE • ${daysLeft}g kaldı`,
    stageLabel: `GEBE (HAMİLE) • Doğuma ${daysLeft} gün (${expected})`,
  };
}

/**
 * Generates and downloads a universal .ics calendar reminder file (works on iPhone, Android,
 * Google Calendar & Windows Calendar) with a built-in alarm notification!
 */
export function downloadVaccineIcs(sheep: Sheep, vaccine: VaccinationRecord): void {
  const targetDate = vaccine.next_due_at || vaccine.administered_at;
  if (!targetDate) return;

  const ymd = targetDate.replace(/-/g, '');
  const nextDayYmd = addDaysIso(targetDate, 1).replace(/-/g, '');
  const leadDays = Math.max(1, vaccine.reminder_days_before || 7);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const summary = `Aşı Hatırlatma: ${vaccine.vaccine_name} — ${sheep.name} (${sheep.ear_tag})`;
  const desc = [
    `Hayvan: ${sheep.name} (${sheep.ear_tag})`,
    `Aşı: ${vaccine.vaccine_name}`,
    `Doz: ${vaccine.dose || '-'}`,
    vaccine.reminder_note ? `Hatırlatma Notu: ${vaccine.reminder_note}` : '',
    vaccine.notes ? `Not: ${vaccine.notes}` : '',
  ]
    .filter(Boolean)
    .join('\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AKKOR 3D//Asi Hatirlatici//TR',
    'BEGIN:VEVENT',
    `UID:${vaccine.id}@akkor3d`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd}`,
    `DTEND;VALUE=DATE:${nextDayYmd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    `TRIGGER:-P${leadDays}D`,
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:PT9H',
    'ACTION:DISPLAY',
    `DESCRIPTION:BUGÜN AŞI GÜNÜ: ${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Asi-Hatirlatici-${sheep.ear_tag}-${ymd}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

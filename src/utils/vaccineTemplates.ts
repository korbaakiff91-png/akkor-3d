export interface VaccineTemplate {
  name: string;
  shortName: string;
  category: 'mandatory' | 'seasonal' | 'parasite' | 'treatment';
  defaultDose: string;
  repeatDays: number | null;
  intervalLabel: string;
  firstTimeBoosterDays?: number | null;
  pregnancyCaution?: string;
  description: string;
}

/**
 * Researched Turkish Ministry of Agriculture (Tarım ve Orman Bakanlığı) & veterinary
 * small-ruminant vaccination & injection schedule with standard doses, repeat intervals,
 * and pregnancy safety notes.
 */
export const VACCINE_TEMPLATES: VaccineTemplate[] = [
  {
    name: 'Enterotoksemi (Karma Çelerme — Cl. perfringens)',
    shortName: 'Enterotoksemi',
    category: 'mandatory',
    defaultDose: '2 ml SC',
    repeatDays: 180,
    intervalLabel: 'Her 6 ayda bir (180 gün)',
    firstTimeBoosterDays: 21,
    description:
      'İlkbahar/sonbahar yem ve mera geçişinden 2 hafta önce yılda 2 kez; ilk kez yapılan kuzulara 15-21 gün sonra rapel. Gebelere doğuma 1 ay kala önerilir.',
  },
  {
    name: 'Şap Aşısı (Trivalan — Bakanlık Programı)',
    shortName: 'Şap Aşısı',
    category: 'mandatory',
    defaultDose: '1 ml SC',
    repeatDays: 180,
    intervalLabel: 'Her 6 ayda bir (180 gün)',
    firstTimeBoosterDays: 30,
    description:
      '2 aylıktan büyük tüm koyunlara İlkbahar ve Sonbahar dönemlerinde yılda 2 kez uygulanır.',
  },
  {
    name: 'Koyun-Keçi Çiçeği Aşısı',
    shortName: 'Çiçek Aşısı',
    category: 'mandatory',
    defaultDose: '0.5 ml SC (Kuzu 0.2 ml)',
    repeatDays: 365,
    intervalLabel: 'Yılda 1 kez (365 gün)',
    pregnancyCaution: 'Gebeliğin son döneminde (salgın yoksa) uygulanması önerilmez.',
    description:
      'Yetişkinlere 0.5 ml, 6-12 haftalık kuzulara 0.2 ml deri altı (SC) yılda 1 kez uygulanır.',
  },
  {
    name: 'Koyun-Keçi Vebası (PPR)',
    shortName: 'PPR (Veba)',
    category: 'mandatory',
    defaultDose: '1 ml SC',
    repeatDays: 365,
    intervalLabel: 'Yılda 1 kez / Resmi program',
    description:
      'Tarım Bakanlığı zorunlu mücadele kapsamında gençlere ve yetişkinlere uygulanır.',
  },
  {
    name: 'Brusella (Rev-1 Göz Damlası)',
    shortName: 'Brusella Rev-1',
    category: 'mandatory',
    defaultDose: '1 damla göze (Oküler)',
    repeatDays: null,
    intervalLabel: 'Tek doz (Ömür boyu)',
    pregnancyCaution: 'Gebe hayvanlara yapılmaz; 2-5 aylık gençlere veya kuru dönemde uygulanır.',
    description:
      '2-5 aylık genç dişi kuzulara göz içi damla olarak tek seferlik ömür boyu koruma sağlar.',
  },
  {
    name: 'Agalaksi (Süt Kesen) Aşısı',
    shortName: 'Agalaksi',
    category: 'seasonal',
    defaultDose: '2 ml SC',
    repeatDays: 180,
    intervalLabel: 'Her 6 ayda bir (180 gün)',
    pregnancyCaution: 'Gebeliğin son 2 ayında uygulanması tavsiye edilmez.',
    description:
      'Süt verimi ve meme sağlığını korumak için erken sonbahar ve ilkbaharda yılda 2 kez yapılır.',
  },
  {
    name: 'Mavi Dil Aşısı',
    shortName: 'Mavi Dil',
    category: 'seasonal',
    defaultDose: '1 ml SC',
    repeatDays: 365,
    intervalLabel: 'Yılda 1 kez (365 gün)',
    pregnancyCaution: 'Koç katımı öncesi veya gebeliğin ilk yarısı dışında uygulanması önerilir.',
    description: 'Sivrisinek sezonu başlamadan önce yılda 1 kez koruyucu aşılama.',
  },
  {
    name: 'Şarbon (Antraks) Aşısı',
    shortName: 'Şarbon',
    category: 'mandatory',
    defaultDose: '0.5 ml SC',
    repeatDays: 365,
    intervalLabel: 'Yılda 1 kez (365 gün)',
    pregnancyCaution: 'Gebeliğin son 1 ayında yapılmamalıdır.',
    description: 'Şarbon riski bulunan meralarda otlatılan sürülere yılda 1 kez uygulanır.',
  },
  {
    name: 'Ektima (Ağız Yarası) Aşısı',
    shortName: 'Ektima',
    category: 'seasonal',
    defaultDose: '1 doz (Deri çizik / SC)',
    repeatDays: 365,
    intervalLabel: 'Yılda 1 kez (365 gün)',
    description: 'Kuzulara ve riskli işletmelerde anaçlara yılda 1 kez uygulanır.',
  },
  {
    name: 'Yavru Atma (Chlamydia / Enzootik Abort)',
    shortName: 'Yavru Atma',
    category: 'seasonal',
    defaultDose: '2 ml SC',
    repeatDays: 365,
    intervalLabel: 'Koç katımından 4 hafta önce (365 gün)',
    pregnancyCaution: 'Gebe hayvanlara değil, koç katımından 4 hafta önce uygulanır.',
    description: 'Düşük (abort) vakalarını önlemek için koç katımı öncesi yıllık aşılama.',
  },
  {
    name: 'Piyeten (Ayak Çürüğü) Aşısı',
    shortName: 'Piyeten',
    category: 'seasonal',
    defaultDose: '1 ml SC',
    repeatDays: 180,
    intervalLabel: 'Her 6 ayda bir (180 gün)',
    firstTimeBoosterDays: 30,
    description: 'Yağışlı/çamurlu mevsim öncesi ayak çürüğüne karşı 6 ayda bir uygulanır.',
  },
  {
    name: 'İç & Dış Parazit (İvermektin %1 İğne)',
    shortName: 'İvermektin',
    category: 'parasite',
    defaultDose: '1 ml / 50 kg SC',
    repeatDays: 120,
    intervalLabel: 'Her 4 ayda bir (120 gün)',
    description: 'Mera çıkışı, yaz ortası ve ahır girişinde iç-dış parazit mücadelesi.',
  },
  {
    name: 'Karaciğer Kelebeği İğnesi (Klozantel / Nitroksinil)',
    shortName: 'Kelebek İğnesi',
    category: 'parasite',
    defaultDose: '2 ml / 20 kg SC',
    repeatDays: 180,
    intervalLabel: 'Her 6 ayda bir (180 gün)',
    description: 'Sulak meralarda otlayan sürülerde sonbahar ve ilkbaharda kelebek paraziti koruması.',
  },
  {
    name: 'Selenyum + E Vitamini (Yeldif / Beyaz Kas)',
    shortName: 'Yeldif (Se+E)',
    category: 'treatment',
    defaultDose: '2 ml SC/IM (Kuzu 1 ml)',
    repeatDays: 90,
    intervalLabel: 'Her 3 ayda bir (90 gün)',
    description: 'Gebe koyunlarda doğuma 1 ay kala ve yeni doğan kuzularda beyaz kas hastalığını önler.',
  },
  {
    name: 'AD3E + B Kompleks Vitamin İğnesi',
    shortName: 'AD3E Vitamin',
    category: 'treatment',
    defaultDose: '3 ml IM (Kuzu 1 ml)',
    repeatDays: 90,
    intervalLabel: 'Her 3 ayda bir (90 gün)',
    description: 'Koç katımı, gebelik ve mevsim geçişlerinde bağışıklık ve gelişim desteği.',
  },
];

export const VACCINE_CATEGORY_LABELS: Record<string, string> = {
  mandatory: 'Zorunlu Aşı',
  seasonal: 'Mevsimsel Aşı',
  parasite: 'Parazit İğnesi',
  treatment: 'Vitamin / Tedavi İğnesi',
};

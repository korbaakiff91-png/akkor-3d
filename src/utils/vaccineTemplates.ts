export interface VaccineTemplate {
  name: string;
  category: 'mandatory' | 'seasonal' | 'parasite' | 'treatment';
  defaultDose: string;
  repeatDays: number | null;
  description: string;
}

export const VACCINE_TEMPLATES: VaccineTemplate[] = [
  {
    name: 'Enterotoksemi (Karma Çelerme)',
    category: 'mandatory',
    defaultDose: '2 ml SC',
    repeatDays: 180,
    description: 'Kuzular ve anaçlarda 6 ayda bir koruyucu karma aşılama',
  },
  {
    name: 'Şap Aşısı (Trivalan)',
    category: 'mandatory',
    defaultDose: '1 ml SC',
    repeatDays: 180,
    description: 'İlkbahar ve sonbahar dönemlerinde 6 ayda bir',
  },
  {
    name: 'Koyun-Keçi Çiçeği',
    category: 'mandatory',
    defaultDose: '0.5 ml SC',
    repeatDays: 365,
    description: 'Yılda bir kez koruyucu çiçek aşısı',
  },
  {
    name: 'Koyun-Keçi Vebası (PPR)',
    category: 'mandatory',
    defaultDose: '1 ml SC',
    repeatDays: 365,
    description: 'Zorunlu bulaşıcı veba koruyucu aşısı',
  },
  {
    name: 'Brusella (Rev-1 Göz Damlası)',
    category: 'mandatory',
    defaultDose: '1 damla oküler',
    repeatDays: null,
    description: '3-6 aylık genç dişi kuzularda tek seferlik ömür boyu bağışıklık',
  },
  {
    name: 'Agalaksi (Süt Kesen) Aşısı',
    category: 'seasonal',
    defaultDose: '2 ml SC',
    repeatDays: 180,
    description: 'Sağmal ve gebe koyunlarda 6 ayda bir',
  },
  {
    name: 'Mavi Dil Aşısı',
    category: 'seasonal',
    defaultDose: '1 ml SC',
    repeatDays: 365,
    description: 'Sivrisinek sezonu öncesi yıllık aşılama',
  },
  {
    name: 'İç/Dış Parazit (İvermektin + Albendazol)',
    category: 'parasite',
    defaultDose: '1.5 ml SC',
    repeatDays: 120,
    description: 'Mera çıkışı ve ahıra girişte 4 ayda bir parazit mücadelesi',
  },
];

export const VACCINE_CATEGORY_LABELS: Record<string, string> = {
  mandatory: 'Zorunlu Aşı',
  seasonal: 'Mevsimsel',
  parasite: 'Parazit Mücadelesi',
  treatment: 'Tedavi / Destek',
};

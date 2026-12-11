export interface BreedProfile {
  name: string;
  defaultCoatHex: string;
  defaultFaceHex: string;
  tailType: 'fat' | 'thin';
  maleHornsDefault: boolean;
  targetAdultWeightMale: number;
  targetAdultWeightFemale: number;
  targetWeaning90d: number;
}

export const SHEEP_BREEDS: BreedProfile[] = [
  {
    name: 'Kangal Akkaraman',
    defaultCoatHex: '#f4f0e6',
    defaultFaceHex: '#25201d',
    tailType: 'fat',
    maleHornsDefault: true,
    targetAdultWeightMale: 110,
    targetAdultWeightFemale: 75,
    targetWeaning90d: 35,
  },
  {
    name: 'Akkaraman',
    defaultCoatHex: '#f5f1e8',
    defaultFaceHex: '#3c322c',
    tailType: 'fat',
    maleHornsDefault: true,
    targetAdultWeightMale: 95,
    targetAdultWeightFemale: 68,
    targetWeaning90d: 32,
  },
  {
    name: 'Anadolu Merinosu',
    defaultCoatHex: '#fbf9f3',
    defaultFaceHex: '#e6d7c5',
    tailType: 'thin',
    maleHornsDefault: true,
    targetAdultWeightMale: 105,
    targetAdultWeightFemale: 70,
    targetWeaning90d: 33,
  },
  {
    name: 'İvesi',
    defaultCoatHex: '#efe5d1',
    defaultFaceHex: '#6c3b22',
    tailType: 'fat',
    maleHornsDefault: true,
    targetAdultWeightMale: 90,
    targetAdultWeightFemale: 62,
    targetWeaning90d: 30,
  },
  {
    name: 'Kıvırcık',
    defaultCoatHex: '#f7f4ec',
    defaultFaceHex: '#d8c5b0',
    tailType: 'thin',
    maleHornsDefault: true,
    targetAdultWeightMale: 85,
    targetAdultWeightFemale: 58,
    targetWeaning90d: 29,
  },
  {
    name: 'Sakız',
    defaultCoatHex: '#faf7f2',
    defaultFaceHex: '#232020',
    tailType: 'thin',
    maleHornsDefault: true,
    targetAdultWeightMale: 88,
    targetAdultWeightFemale: 60,
    targetWeaning90d: 28,
  },
  {
    name: 'Suffolk',
    defaultCoatHex: '#eee8dd',
    defaultFaceHex: '#18181b',
    tailType: 'thin',
    maleHornsDefault: false,
    targetAdultWeightMale: 125,
    targetAdultWeightFemale: 85,
    targetWeaning90d: 39,
  },
  {
    name: 'Île-de-France',
    defaultCoatHex: '#f9f6ef',
    defaultFaceHex: '#e5d4c2',
    tailType: 'thin',
    maleHornsDefault: false,
    targetAdultWeightMale: 120,
    targetAdultWeightFemale: 80,
    targetWeaning90d: 37,
  },
  {
    name: 'Bafra',
    defaultCoatHex: '#f4f1ea',
    defaultFaceHex: '#332b27',
    tailType: 'thin',
    maleHornsDefault: false,
    targetAdultWeightMale: 92,
    targetAdultWeightFemale: 64,
    targetWeaning90d: 31,
  },
  {
    name: 'Romanov',
    defaultCoatHex: '#8d8c8a',
    defaultFaceHex: '#1f1f22',
    tailType: 'thin',
    maleHornsDefault: false,
    targetAdultWeightMale: 78,
    targetAdultWeightFemale: 54,
    targetWeaning90d: 26,
  },
];

export function getBreedProfile(breedName: string): BreedProfile {
  return SHEEP_BREEDS.find((b) => b.name === breedName) ?? SHEEP_BREEDS[0];
}

export const BIRTH_TYPE_LABELS: Record<string, string> = {
  single: 'Tekiz',
  twin: 'İkiz',
  triplet: 'Üçüz',
  quad: 'Dördüz',
};

export const WEIGHT_STAGE_LABELS: Record<string, string> = {
  birth: 'Doğum',
  weaning_90d: '90. Gün (Sütten Kesim)',
  month_6: '6. Ay',
  year_1: '1 Yaş',
  routine: 'Periyodik Tartım',
};

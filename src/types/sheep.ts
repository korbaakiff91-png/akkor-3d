export interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  role: string;
}

export interface AuthStatus {
  setup_required: boolean;
  auth_required: boolean;
  pin_required: boolean;
  authenticated: boolean;
  user: AuthUser | null;
  last_username?: string | null;
}

export interface ExternalParentInfo {
  ear_tag?: string;
  name?: string;
  breed?: string;
  birth_year?: string;
}

export interface PedigreeNode {
  id: string | null;
  ear_tag: string;
  name: string;
  breed: string;
  gender: 'male' | 'female';
  birth_date?: string;
  birth_year?: string;
  is_external: boolean;
  father: PedigreeNode | null;
  mother: PedigreeNode | null;
}

export interface PedigreeReport {
  root: PedigreeNode;
  generations_found: number;
  common_ancestors: Array<{ id: string; ear_tag: string; name: string; count: number }>;
  inbreeding_warning: boolean;
}

export interface WeightRecord {
  id: string;
  sheep_id: string;
  measured_at: string;
  weight_kg: number;
  stage: 'birth' | 'weaning_90d' | 'month_6' | 'year_1' | 'routine';
  notes: string;
}

export interface VaccinationRecord {
  id: string;
  sheep_id: string;
  vaccine_name: string;
  category: 'mandatory' | 'seasonal' | 'parasite' | 'treatment';
  administered_at: string;
  next_due_at: string | null;
  dose: string;
  batch_no: string;
  veterinarian: string;
  status: 'completed' | 'scheduled';
  notes: string;
  reminder_days_before?: number;
  reminder_note?: string;
  reminder_outcome?: 'pending' | 'administered' | 'not_needed' | 'missed';
}

export interface SheepPhoto {
  id: string;
  sheep_id: string;
  angle: 'front' | 'left' | 'right' | 'back' | 'profile';
  file_path: string;
  is_primary: number;
  dominant_colors_json: string | null;
  created_at: string;
}

export interface ModelJob {
  id: string;
  sheep_id: string;
  provider: 'parametric' | 'tripo3d' | 'meshy' | 'huggingface';
  external_task_id: string | null;
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  progress: number;
  error_message: string | null;
  output_glb_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeightStats {
  latest_weight_kg: number | null;
  latest_measured_at: string | null;
  average_weight_kg: number | null;
  previous_weight_kg: number | null;
  weight_delta_kg: number | null;
  weaning_90d_kg: number | null;
  overall_adg_grams: number | null;
  recent_adg_grams: number | null;
  monthly_gain_kg: number | null;
  recent_monthly_gain_kg: number | null;
  record_count: number;
}

export interface VaccineSummary {
  alert_level: 'ok' | 'upcoming' | 'overdue' | 'none';
  overdue_count: number;
  upcoming_count: number;
  next_due_vaccine: string | null;
  next_due_date: string | null;
  days_until_next: number | null;
  total_count: number;
}

export interface GlbEyePlacement {
  pos: [number, number, number];
  normal: [number, number, number];
}

export interface GlbEyesConfig {
  enabled: boolean;
  scale?: number;
  left?: GlbEyePlacement | null;
  right?: GlbEyePlacement | null;
}

export interface Sheep {
  id: string;
  ear_tag: string;
  name: string;
  breed: string;
  gender: 'male' | 'female';
  birth_date: string;
  birth_type: 'single' | 'twin' | 'triplet' | 'quad';
  birth_weight_kg: number;
  target_weight_kg?: number | null;
  bcs_score: number;
  coat_color_hex: string;
  face_color_hex: string;
  tail_type: 'fat' | 'thin';
  has_horns: boolean;
  is_pregnant?: boolean;
  mating_date?: string | null;
  expected_birth_date?: string | null;
  status: 'active' | 'sold' | 'deceased';
  flock_group: string;
  mother_id: string | null;
  father_id: string | null;
  external_mother_info: ExternalParentInfo | null;
  external_father_info: ExternalParentInfo | null;
  active_model_type: 'parametric' | 'glb';
  model_glb_path: string | null;
  model_snapshot_path: string | null;
  glb_eyes_config?: GlbEyesConfig | null;
  notes: string;
  primary_photo: string | null;
  photo_count: number;
  weight_stats: WeightStats;
  vaccine_summary: VaccineSummary;
  latest_model_job: ModelJob | null;
  weights: WeightRecord[];
  vaccines: VaccinationRecord[];
  photos: SheepPhoto[];
  pedigree?: PedigreeReport | null;
}

export interface FlockStats {
  total_animals: number;
  overdue_alerts: number;
  upcoming_alerts: number;
  glb_model_count: number;
  avg_weight_kg: number;
}

export interface FarmSettings {
  farm_name: string;
  farm_code: string;
  farm_location: string;
  farm_owner: string;
  veterinarian_name: string;
  veterinarian_license: string;
  farm_logo_path: string;
  ai_provider: 'parametric' | 'tripo3d' | 'meshy' | 'huggingface';
  tripo_api_key: string;
  meshy_api_key: string;
  hf_api_token: string;
  hf_space_url: string;
  has_tripo_key?: boolean;
  has_meshy_key?: boolean;
  has_hf_token?: boolean;
}

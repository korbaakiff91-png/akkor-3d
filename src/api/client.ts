import type {
  AuthStatus,
  AuthUser,
  FarmSettings,
  FlockStats,
  ModelJob,
  PedigreeReport,
  Sheep,
  VaccinationRecord,
  WeightRecord,
} from '../types/sheep';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  if (!res.ok) {
    let msg = `İstek başarısız (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) msg = errBody.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  listSheep(params?: { search?: string; breed?: string; gender?: string; alert?: string }) {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.breed) qs.set('breed', params.breed);
    if (params?.gender) qs.set('gender', params.gender);
    if (params?.alert) qs.set('alert', params.alert);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: Sheep[]; stats: FlockStats }>(`/api/sheep${query}`);
  },

  getSheep(id: string) {
    return request<Sheep>(`/api/sheep/${encodeURIComponent(id)}`);
  },

  createSheep(payload: Record<string, unknown>) {
    return request<Sheep>('/api/sheep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  updateSheep(id: string, payload: Record<string, unknown>) {
    return request<Sheep>(`/api/sheep/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteSheep(id: string) {
    return request<{ deleted: boolean }>(`/api/sheep/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getPedigree(id: string, depth = 3) {
    return request<PedigreeReport>(`/api/sheep/${encodeURIComponent(id)}/pedigree?depth=${depth}`);
  },

  addWeight(sheepId: string, payload: { measured_at: string; weight_kg: number; stage: string; notes?: string }) {
    return request<WeightRecord>(`/api/sheep/${encodeURIComponent(sheepId)}/weights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteWeight(weightId: string) {
    return request<{ deleted: boolean }>(`/api/weights/records/${encodeURIComponent(weightId)}`, {
      method: 'DELETE',
    });
  },

  addVaccine(
    sheepId: string,
    payload: {
      vaccine_name: string;
      category: string;
      administered_at: string;
      next_due_at?: string | null;
      dose?: string;
      batch_no?: string;
      veterinarian?: string;
      status?: 'completed' | 'scheduled';
      notes?: string;
      reminder_days_before?: number;
      reminder_note?: string;
    }
  ) {
    return request<VaccinationRecord>(`/api/sheep/${encodeURIComponent(sheepId)}/vaccines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  bulkVaccinate(payload: {
    sheep_ids: string[];
    vaccine_name: string;
    category: string;
    administered_at: string;
    next_due_at?: string | null;
    dose?: string;
    batch_no?: string;
    veterinarian?: string;
    status?: 'completed' | 'scheduled';
    notes?: string;
    reminder_days_before?: number;
    reminder_note?: string;
  }) {
    return request<{ inserted: number }>('/api/vaccines/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  resolveVaccineReminder(
    vaccineId: string,
    payload: {
      outcome: 'administered' | 'not_needed' | 'missed';
      next_due_at?: string | null;
      note?: string;
    }
  ) {
    return request<{ ok: boolean; outcome: string }>(
      `/api/vaccines/records/${encodeURIComponent(vaccineId)}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  updateVaccine(
    vaccineId: string,
    payload: {
      administered_at?: string;
      next_due_at?: string | null;
      status?: 'completed' | 'scheduled';
      notes?: string;
      reminder_days_before?: number;
      reminder_note?: string;
    }
  ) {
    return request<VaccinationRecord>(`/api/vaccines/records/${encodeURIComponent(vaccineId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteVaccine(vaccineId: string) {
    return request<{ deleted: boolean }>(`/api/vaccines/records/${encodeURIComponent(vaccineId)}`, {
      method: 'DELETE',
    });
  },

  uploadPhotosAndGenerate3D(
    sheepId: string,
    files: File[],
    angles: string[],
    options?: { autoGenerate3D?: boolean; provider?: string }
  ) {
    const form = new FormData();
    files.forEach((file) => form.append('photos', file));
    form.append('angles', JSON.stringify(angles));
    form.append('auto_generate_3d', options?.autoGenerate3D === false ? 'false' : 'true');
    if (options?.provider) form.append('provider', options.provider);

    return request<{
      photos: Array<{ id: string; file_path: string; angle: string }>;
      model_job: ModelJob | null;
      color_analysis: { coat_color_hex: string; face_color_hex: string } | null;
    }>(`/api/sheep/${encodeURIComponent(sheepId)}/photos`, {
      method: 'POST',
      body: form,
    });
  },

  deletePhoto(sheepId: string, photoId: string) {
    return request<{ deleted: boolean }>(
      `/api/sheep/${encodeURIComponent(sheepId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE' }
    );
  },

  triggerModel3D(sheepId: string, provider?: string) {
    return request<{ job: ModelJob; colorAnalysis?: { coat_color_hex: string; face_color_hex: string } }>(
      `/api/sheep/${encodeURIComponent(sheepId)}/model3d/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      }
    );
  },

  pollModelJob(jobId: string) {
    return request<ModelJob>(`/api/model-jobs/jobs/${encodeURIComponent(jobId)}`);
  },

  uploadGlbModel(sheepId: string, file: File) {
    const form = new FormData();
    form.append('model', file);
    return request<{ active_model_type: 'glb'; model_glb_path: string }>(
      `/api/sheep/${encodeURIComponent(sheepId)}/model3d/upload-glb`,
      { method: 'POST', body: form }
    );
  },

  saveModelSnapshot(sheepId: string, dataUrl: string) {
    return request<{ model_snapshot_path: string }>(
      `/api/sheep/${encodeURIComponent(sheepId)}/model3d/snapshot`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data_url: dataUrl }),
      }
    );
  },

  getSettings() {
    return request<FarmSettings>('/api/settings');
  },

  updateSettings(payload: Partial<FarmSettings>) {
    return request<FarmSettings>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  uploadFarmLogo(file: File) {
    const form = new FormData();
    form.append('logo', file);
    return request<{ farm_logo_path: string }>('/api/settings/logo', {
      method: 'POST',
      body: form,
    });
  },

  testAiProvider(payload: Partial<FarmSettings>) {
    return request<{ ok: boolean; message: string }>('/api/settings/test-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getNetworkInfo() {
    return request<{
      lan_ip: string;
      port: number;
      mobile_url: string;
      is_cloud?: boolean;
      qr_data_url: string;
    }>('/api/settings/network-info');
  },

  getAuthStatus() {
    return request<AuthStatus>('/api/auth/status');
  },

  registerUser(payload: {
    username: string;
    password: string;
    display_name?: string;
    farm_name?: string;
  }) {
    return request<{ ok: boolean; authenticated: boolean; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  loginUser(username: string, password: string) {
    return request<{ ok: boolean; authenticated: boolean; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  },

  loginPin(pin: string) {
    return request<{ ok: boolean; authenticated: boolean; user: AuthUser | null }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
  },

  changePassword(current_password: string, new_password: string) {
    return request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password, new_password }),
    });
  },

  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getBackupDownloadUrl() {
    return '/api/settings/backup';
  },

  restoreBackup(backupJson: unknown) {
    return request<{ restored: boolean; sheep_count: number }>('/api/settings/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backupJson),
    });
  },

  getSyncVersion() {
    return request<{
      version: number;
      connected_devices: number;
      last_entity: string;
      timestamp: string;
    }>('/api/sync-version');
  },

  clearDemoData() {
    return request<{ cleared: boolean }>('/api/sheep/demo/clear', { method: 'POST' });
  },

  restoreDemoData() {
    return request<{ seeded: boolean; count: number }>('/api/sheep/demo/restore', { method: 'POST' });
  },

  getPedigreePdfUrl(sheepId: string, download = false) {
    return `/api/sheep/${encodeURIComponent(sheepId)}/pedigree.pdf${download ? '?download=1' : ''}`;
  },
};

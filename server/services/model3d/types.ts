export type Model3DProviderName = 'parametric' | 'tripo3d' | 'meshy' | 'huggingface';

export interface Model3DStartResult {
  externalTaskId: string;
  immediateGlbPath?: string;
}

export interface Model3DStatusResult {
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  progress: number;
  glbDownloadUrl?: string;
  error?: string;
}

export interface IModel3DProvider {
  name: Model3DProviderName;
  startJob(photoPaths: string[], settings: Record<string, string>): Promise<Model3DStartResult>;
  pollJob(externalTaskId: string, settings: Record<string, string>): Promise<Model3DStatusResult>;
}

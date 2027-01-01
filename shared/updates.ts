export interface UpdateState {
  installedVersion: string;
  status: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'installing' | 'blocked' | 'error';
  automatic: boolean;
  portable: boolean;
  supported: boolean;
  lastChecked?: string;
  version?: string;
  progress?: number;
  error?: string;
}

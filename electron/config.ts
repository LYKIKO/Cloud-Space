import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import defaults from '../app.config.json';

export interface AppConfig {
  version: string;
  installed: boolean;
  storagePath: string;
  windowBounds: { width: number; height: number; x?: number; y?: number };
  sidebarState: 'expanded' | 'collapsed' | 'hidden';
  viewMode: 'grid' | 'list';
  theme: 'light' | 'dark';
  animations: boolean;
  language: string;
  launchOnStartup: boolean;
  trashRetentionDays: number;
  autoUpdate: boolean;
  discoverable?: boolean;
  lastUpdateCheck?: string;
}

const DEFAULT_CONFIG: AppConfig = {
  version: defaults.version,
  installed: false,
  storagePath: '',
  windowBounds: { width: 1284, height: 866 },
  sidebarState: 'expanded',
  viewMode: 'grid',
  theme: 'light',
  animations: true,
  language: 'en',
  launchOnStartup: false,
  trashRetentionDays: 30,
  autoUpdate: defaults.autoUpdate,
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'cloudspace-bootstrap.json');
}

export function loadBootstrapConfig(): AppConfig {
  try {
    const file = getConfigPath();
    if (!fs.existsSync(file)) return { ...DEFAULT_CONFIG };
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
    // Discard endpoints saved by older versions before returning any preferences.
    delete raw.updateSource;
    return { ...DEFAULT_CONFIG, ...raw, version: app.getVersion() };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveBootstrapConfig(partial: Partial<AppConfig>): AppConfig {
  const current = loadBootstrapConfig();
  const next = { ...current, ...partial, version: app.getVersion() };
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

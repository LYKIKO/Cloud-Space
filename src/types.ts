import type { UpdateState } from '../shared/updates';
import type { ShareAction, ShareState } from '../shared/share';

export type NavView =
  | 'all'
  | 'recent'
  | 'favorites'
  | 'images'
  | 'videos'
  | 'documents'
  | 'audio'
  | 'trash'
  | 'share'
  | 'settings';

export interface FileItem {
  name: string;
  path: string;
  fullPath: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  ext: string;
  category: 'folder' | 'image' | 'video' | 'document' | 'audio' | 'other';
  mimeType: string;
  isFavorite: boolean;
  lastOpened: string | null;
  trashedFrom: string | null;
}

export interface StorageSummary {
  storagePath: string;
  totalDiskBytes: number;
  freeDiskBytes: number;
  cloudSpaceUsedBytes: number;
  lowSpaceWarning: boolean;
  categories: {
    image: number;
    video: number;
    document: number;
    audio: number;
    other: number;
  };
}

export interface AppConfig {
  version: string;
  installed: boolean;
  storagePath: string;
  sidebarState: 'expanded' | 'collapsed' | 'hidden';
  viewMode: 'grid' | 'list';
  theme: 'light' | 'dark';
  animations: boolean;
  language: string;
  launchOnStartup: boolean;
  trashRetentionDays: number;
}

declare global {
  interface Window {
    cloudspace: {
      share: (action: ShareAction, id?: string) => Promise<ShareState>;
      startApp: () => Promise<boolean>;
      getUpdateState: () => Promise<UpdateState>;
      setBackgroundUpdates: (enabled: boolean) => Promise<string | null>;
      checkForUpdates: () => Promise<void>;
      downloadUpdate: () => Promise<void>;
      installUpdate: () => Promise<void>;
      onUpdateState: (callback: (state: UpdateState) => void) => () => void;
      getBootstrapInfo: () => Promise<{ config: AppConfig; storageOk: boolean; apiUrl: string | null; apiToken: string | null; version: string }>;
      selectFolder: () => Promise<string | null>;
      checkFolder: (dirPath: string) => Promise<{ ok: boolean; freeBytes?: number; totalBytes?: number; error?: string }>;
      install: (storagePath: string) => Promise<{ ok: boolean; config: AppConfig; apiUrl: string; apiToken: string }>;
      savePreferences: (prefs: Partial<AppConfig>) => Promise<AppConfig>;
      openExternal: (filePath: string) => Promise<string>;
      showInExplorer: (filePath: string) => Promise<void>;
      windowControl: (action: 'minimize' | 'maximize' | 'close') => void;
      migrateStorage: (newPath: string) => Promise<{ ok: boolean; apiUrl?: string; apiToken?: string; error?: string }>;
    };
  }
}

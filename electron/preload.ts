import { contextBridge, ipcRenderer } from 'electron';
import type { UpdateState } from '../shared/updates';

contextBridge.exposeInMainWorld('cloudspace', {
  share: (action: string, id?: string) => ipcRenderer.invoke('share', action, id),
  startApp: () => ipcRenderer.invoke('app:start'),
  getUpdateState: () => ipcRenderer.invoke('updates:state'),
  setBackgroundUpdates: (enabled: boolean) => ipcRenderer.invoke('updates:background', enabled),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  onUpdateState: (callback: (state: UpdateState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => callback(state);
    ipcRenderer.on('updates:changed', listener);
    return () => { ipcRenderer.removeListener('updates:changed', listener); };
  },
  getBootstrapInfo: () => ipcRenderer.invoke('app:get-bootstrap-info'),
  selectFolder: () => ipcRenderer.invoke('dialog:select-folder'),
  checkFolder: (dirPath: string) => ipcRenderer.invoke('fs:check-folder', dirPath),
  install: (storagePath: string) => ipcRenderer.invoke('app:install', storagePath),
  savePreferences: (prefs: Record<string, unknown>) => ipcRenderer.invoke('app:save-preferences', prefs),
  openExternal: (filePath: string) => ipcRenderer.invoke('shell:open-path', filePath),
  showInExplorer: (filePath: string) => ipcRenderer.invoke('shell:show-in-folder', filePath),
  windowControl: (action: 'minimize' | 'maximize' | 'close') => ipcRenderer.send('window:control', action),
  migrateStorage: (newPath: string) => ipcRenderer.invoke('storage:migrate', newPath),
});

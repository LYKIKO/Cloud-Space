import React from 'react';
import { FolderOpen, HardDrive, Trash2 } from 'lucide-react';
import { AppConfig, StorageSummary } from '../types';
import { api, configureApi, formatBytes } from '../lib/api';
import { UpdateSettings } from './UpdateSettings';
import type { UpdateState } from '../../shared/updates';

interface Props {
  config: AppConfig;
  storage: StorageSummary | null;
  version: string;
  updates?: UpdateState;
  uploading: boolean;
  onUpdateConfig: (partial: Partial<AppConfig>) => void;
  onRefreshStorage: () => void;
}

export const SettingsPage: React.FC<Props> = ({ config, storage, version, updates, uploading, onUpdateConfig, onRefreshStorage }) => {
  const [migrating, setMigrating] = React.useState(false);
  const changeStorage = async () => {
    const newPath = await window.cloudspace.selectFolder();
    if (!newPath) return;
    if (!confirm('Migrate all CloudSpace files and database to the new location?')) return;
    setMigrating(true);
    const res = await window.cloudspace.migrateStorage(newPath).finally(() => setMigrating(false));
    if (res.apiUrl && res.apiToken) configureApi(res.apiUrl, res.apiToken);
    if (res.ok) {
      onUpdateConfig({ storagePath: newPath });
      onRefreshStorage();
    } else {
      alert(res.error || 'Migration failed');
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6 overflow-y-auto h-full">
      <h1 className="text-xl font-semibold text-[#111827] dark:text-white">Settings</h1>

      {updates && <UpdateSettings state={updates} version={version} working={uploading || migrating} />}

      <section className="bg-white dark:bg-slate-900 rounded-xl border border-[#E5E7EB] dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#111827] dark:text-white">General</h2>
        <label className="flex items-center justify-between text-sm">
          <span>Default file view</span>
          <select value={config.viewMode} onChange={(e) => onUpdateConfig({ viewMode: e.target.value as any })} className="h-8 px-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] dark:bg-slate-800">
            <option value="grid">Grid</option>
            <option value="list">List</option>
          </select>
        </label>
        <label className="flex items-center justify-between text-sm">
          <span>Launch on system startup</span>
          <input type="checkbox" checked={config.launchOnStartup} onChange={(e) => onUpdateConfig({ launchOnStartup: e.target.checked })} className="accent-[#2563EB]" />
        </label>
      </section>

      <section className="bg-white dark:bg-slate-900 rounded-xl border border-[#E5E7EB] dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#111827] dark:text-white">Appearance</h2>
        <label className="flex items-center justify-between text-sm">
          <span>Theme</span>
          <select value={config.theme} onChange={(e) => onUpdateConfig({ theme: e.target.value as any })} className="h-8 px-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] dark:bg-slate-800">
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="flex items-center justify-between text-sm">
          <span>Enable smooth animations</span>
          <input type="checkbox" checked={config.animations} onChange={(e) => onUpdateConfig({ animations: e.target.checked })} className="accent-[#2563EB]" />
        </label>
      </section>

      <section className="bg-white dark:bg-slate-900 rounded-xl border border-[#E5E7EB] dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#111827] dark:text-white">Storage</h2>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#64748B]">Current location</p>
            <p className="text-sm font-mono truncate">{config.storagePath}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={() => window.cloudspace.openExternal(config.storagePath)} className="px-3 h-8 rounded-lg border border-[#E5E7EB] text-xs font-medium flex items-center gap-1.5 hover:bg-[#F8FAFC]">
              <FolderOpen className="w-3.5 h-3.5" /> Open
            </button>
            <button disabled={migrating} onClick={changeStorage} className="px-3 h-8 rounded-lg bg-[#2563EB] text-white text-xs font-medium flex items-center gap-1.5 hover:bg-blue-700">
              <HardDrive className="w-3.5 h-3.5" /> Migrate
            </button>
          </div>
        </div>
        {storage && (
          <div className="grid grid-cols-4 gap-2 text-xs text-[#64748B] pt-2 border-t border-[#E5E7EB]">
            <div>Images: <strong className="text-[#111827]">{formatBytes(storage.categories.image)}</strong></div>
            <div>Videos: <strong className="text-[#111827]">{formatBytes(storage.categories.video)}</strong></div>
            <div>Docs: <strong className="text-[#111827]">{formatBytes(storage.categories.document)}</strong></div>
            <div>Audio: <strong className="text-[#111827]">{formatBytes(storage.categories.audio)}</strong></div>
          </div>
        )}
        <button onClick={() => api.clearCache().then(() => alert('Thumbnail cache cleared.'))} className="px-3 h-8 rounded-lg border border-[#E5E7EB] text-xs font-medium flex items-center gap-1.5 hover:bg-[#F8FAFC]">
          <Trash2 className="w-3.5 h-3.5" /> Clear thumbnail cache
        </button>
      </section>

      <section className="bg-white dark:bg-slate-900 rounded-xl border border-[#E5E7EB] dark:border-slate-800 p-5 text-sm space-y-1 text-[#64748B]">
        <h2 className="text-sm font-semibold text-[#111827] dark:text-white mb-2">About</h2>
        <p>CloudSpace v{version}</p>
        <p>Local server: <span className="text-[#16A34A] font-medium">Running on 127.0.0.1</span></p>
      </section>
    </div>
  );
};

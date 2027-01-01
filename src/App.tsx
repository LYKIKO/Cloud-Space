import React, { useEffect, useRef, useState } from 'react';
import { FileBrowser } from './components/FileBrowser';
import { AppConfig, FileItem, NavView, StorageSummary } from './types';
import { api, configureApi } from './lib/api';
import { TitleBar } from './components/TitleBar';
import { SetupWizard } from './components/SetupWizard';
import { RecoveryScreen } from './components/RecoveryScreen';
import { Sidebar } from './components/Sidebar';
import { SharePage } from './components/SharePage';
import { SettingsPage } from './components/SettingsPage';
import type { UpdateState } from '../shared/updates';

export default function App() {
  const [boot, setBoot] = useState<'loading' | 'setup' | 'recovery' | 'ready'>('loading');
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [version, setVersion] = useState('');
  const [updates, setUpdates] = useState<UpdateState>();
  const [view, setView] = useState<NavView>('all');
  const [currentPath, setCurrentPath] = useState('');
  const [search, setSearch] = useState('');
  const scope = JSON.stringify([view, currentPath, search]);
  const [listing, setListing] = useState<{ scope: string; items: FileItem[] }>();
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  const searchInput = useRef<HTMLInputElement>(null);
  const clipboard = useRef<string[]>([]);
  const [sortBy, setSortBy] = useState<'name' | 'size' | 'date'>('name');
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [nameDialog, setNameDialog] = useState<{ item?: FileItem; error?: string } | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [uploads, setUploads] = useState<Array<{ id: string; name: string; progress: number; cancel: () => void }>>([]);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toastTimer = useRef<number>();
  const notify = (msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    const unsubscribe = window.cloudspace.onUpdateState(setUpdates);
    window.cloudspace.getUpdateState().then(setUpdates);
    return unsubscribe;
  }, []);

  useEffect(() => {
    window.cloudspace.getBootstrapInfo().then((info) => {
      setConfig(info.config);
      setVersion(info.version);
      if (info.config.theme === 'dark') document.documentElement.classList.add('dark');
      if (!info.config.installed) return setBoot('setup');
      if (!info.storageOk || !info.apiUrl || !info.apiToken) return setBoot('recovery');
      configureApi(info.apiUrl, info.apiToken);
      setBoot('ready');
    });
  }, []);

  // Discard late results when navigating or typing a new search.
  useEffect(() => {
    if (boot !== 'ready') return;
    let active = true;
    const failed = (err: unknown) => {
      if (active) notify(err instanceof Error ? err.message : 'Could not refresh storage.');
    };
    if (view !== 'settings' && view !== 'share') {
      api.list(view, currentPath, search)
        .then(({ items }) => { if (active) setListing({ scope, items }); })
        .catch(failed);
    }
    api.storage().then(summary => { if (active) setStorage(summary); }).catch(failed);
    return () => { active = false; };
  }, [boot, scope, view, currentPath, search, revision]);

  useEffect(() => { clipboard.current = []; }, [config?.storagePath]);

  const updateConfig = async (partial: Partial<AppConfig>) => {
    const next = await window.cloudspace.savePreferences(partial);
    setConfig(next);
    if (partial.theme) {
      document.documentElement.classList.toggle('dark', partial.theme === 'dark');
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    for (const file of arr) {
      const id = `${file.name}-${Date.now()}-${Math.random()}`;
      const rel = (file as any).webkitRelativePath || file.name;
      const task = api.uploadWithProgress(file, currentPath, rel, 'rename', (pct) => {
        setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, progress: pct } : u)));
      });
      setUploads((prev) => [...prev, { id, name: file.name, progress: 0, cancel: task.cancel }]);
      try {
        await task.promise;
        notify(`Uploaded ${file.name}`);
      } catch (err) {
        notify(err instanceof DOMException && err.name === 'AbortError' ? 'Upload cancelled' : `Failed: ${file.name}`);
      } finally {
        setUploads((prev) => prev.filter((u) => u.id !== id));
      }
    }
    refresh();
  };

  const submitName = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!nameDialog || savingName) return;
    const name = String(new FormData(e.currentTarget).get('name') || '').trim();
    const { item } = nameDialog;
    setSavingName(true);
    try {
      if (item) {
        if (item.name !== name) await api.rename(item.path, name);
      } else {
        await api.createFolder(currentPath, name);
      }
      setNameDialog(null);
      notify(item ? `Renamed to "${name}"` : `Created folder "${name}"`);
      refresh();
    } catch (err) {
      setNameDialog({ item, error: err instanceof Error ? err.message : 'Could not save name.' });
    } finally {
      setSavingName(false);
    }
  };

  if (boot === 'loading') return <div className="h-full flex items-center justify-center text-sm text-[#64748B]">Loading CloudSpace...</div>;

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-950 text-[#111827] dark:text-slate-100">
      <TitleBar
        searchRef={searchInput}
        search={search}
        onSearchChange={(v) => { setSearch(v); if (view === 'settings' || view === 'share') setView('all'); }}
        onToggleSidebar={() => {
          if (!config) return;
          const next = config.sidebarState === 'expanded' ? 'collapsed' : config.sidebarState === 'collapsed' ? 'hidden' : 'expanded';
          updateConfig({ sidebarState: next });
        }}
        onOpenSettings={() => setView('settings')}
        showSearch={boot === 'ready'}
        updateMessage={updates?.status === 'checking' ? 'Checking for updates…'
          : updates?.status === 'downloading' ? `Downloading update · ${updates.progress}%`
          : updates?.status === 'ready' ? 'Update ready' : undefined}
      />

      {boot === 'setup' && (
        <SetupWizard
          onComplete={async (data) => {
            configureApi(data.apiUrl, data.apiToken);
            const info = await window.cloudspace.getBootstrapInfo();
            setConfig(info.config);
            setBoot('ready');
          }}
        />
      )}

      {boot === 'recovery' && config && (
        <RecoveryScreen
          lastPath={config.storagePath}
          onReconnected={async () => {
            const info = await window.cloudspace.getBootstrapInfo();
            if (info.apiUrl && info.apiToken) configureApi(info.apiUrl, info.apiToken);
            setConfig(info.config);
            setBoot('ready');
          }}
        />
      )}

      {boot === 'ready' && config && (
        <div className="flex-1 flex min-h-0">
          <Sidebar
            state={config.sidebarState}
            activeView={view}
            storage={storage}
            onSelectView={(v) => { setView(v); setSearch(''); setCurrentPath(''); }}
            onNewClick={() => fileInputRef.current?.click()}
          />

          <main
            className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-950"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleUploadFiles(e.dataTransfer.files); }}
          >
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => e.target.files && handleUploadFiles(e.target.files)} />

            <SharePage visible={view === 'share'} open={() => setView('share')} />
            {view === 'share' ? null : view === 'settings' ? (
              <SettingsPage config={config} storage={storage} version={version} updates={updates}
                uploading={uploads.length > 0} onUpdateConfig={updateConfig} onRefreshStorage={refresh} />
            ) : (
              <FileBrowser
                key={scope}
                items={listing?.scope === scope ? listing.items : []}
                view={view}
                currentPath={currentPath}
                mode={config.viewMode}
                sortBy={sortBy}
                onSort={setSortBy}
                onToggleMode={() => updateConfig({ viewMode: config.viewMode === 'grid' ? 'list' : 'grid' })}
                onNavigate={(path) => { setView('all'); setSearch(''); setCurrentPath(path); }}
                onUpload={() => fileInputRef.current?.click()}
                onNewFolder={() => setNameDialog({})}
                onRename={(item) => setNameDialog({ item })}
                onFind={() => { searchInput.current?.focus(); searchInput.current?.select(); }}
                dialogOpen={!!nameDialog}
                clipboard={clipboard}
                refresh={refresh}
                notify={notify}
              />
            )}
          </main>
        </div>
      )}

      {nameDialog && (
        <dialog
          ref={(el) => { if (el && !el.open) el.showModal(); }}
          aria-labelledby="name-title"
          onCancel={(event) => savingName ? event.preventDefault() : setNameDialog(null)}
          className="w-96 rounded-2xl p-6 shadow-xl backdrop:bg-black/30 dark:bg-slate-900 dark:text-white"
        >
          <form onSubmit={submitName} className="space-y-4">
            <h2 id="name-title" className="text-lg font-semibold">{nameDialog.item ? 'Rename' : 'New folder'}</h2>
            <input name="name" aria-label="Name" required autoFocus maxLength={255}
              defaultValue={nameDialog.item?.name} onFocus={(e) => e.target.select()}
              className="w-full rounded-lg border px-3 py-2 text-sm dark:bg-slate-800" />
            {nameDialog.error && <p role="alert" className="text-sm text-red-500">{nameDialog.error}</p>}
            <div className="flex justify-end gap-2 text-sm">
              <button type="button" disabled={savingName} onClick={() => setNameDialog(null)} className="px-4 py-2">Cancel</button>
              <button type="submit" disabled={savingName} className="rounded-lg bg-[#2563EB] px-4 py-2 text-white">
                {nameDialog.item ? 'Rename' : 'Create'}
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* Upload Progress Tray */}
      {uploads.length > 0 && (
        <div className="fixed bottom-4 right-4 w-72 bg-white border border-[#E5E7EB] rounded-xl shadow-lg p-3 space-y-2 z-40">
          {uploads.map((u) => (
            <div key={u.id} className="text-xs">
              <div className="flex justify-between mb-1">
                <span className="truncate font-medium">{u.name}</span>
                <button onClick={u.cancel} className="text-[#EF4444] ml-2">Cancel</button>
              </div>
              <div className="h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
                <div className="h-full bg-[#2563EB]" style={{ width: `${u.progress}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div role="status" className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#111827] text-white text-xs font-medium shadow-lg z-50">
          {toast}
        </div>
      )}

    </div>
  );
}

import { useState } from 'react';
import { ArrowDownToLine, CheckCircle2, CircleAlert, RefreshCw } from 'lucide-react';
import type { UpdateState } from '../../shared/updates';

function describe(state: UpdateState) {
  if (!state.supported) return 'Updates are available in the packaged Windows app.';
  switch (state.status) {
    case 'idle': return 'Ready to check for updates.';
    case 'checking': return 'Checking for updates…';
    case 'current': return 'CloudSpace is up to date.';
    case 'available': return `CloudSpace ${state.version} is available.`;
    case 'blocked': return `Update detected. ${state.error} Try again after the release is fixed.`;
    case 'downloading': return `Downloading ${state.version} · ${state.progress}%`;
    case 'ready':
      if (state.portable) return `Version ${state.version} is saved next to this app. Open the new EXE to switch versions.`;
      return `Version ${state.version} is ready. ${state.automatic ? 'It will install when you quit.' : 'Restart to install it.'}`;
    case 'installing': return 'Restarting CloudSpace…';
    case 'error': return state.error;
  }
}

export function UpdateSettings({ state, version, working }: { state: UpdateState; version: string; working: boolean }) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = saving || ['checking', 'downloading', 'installing'].includes(state.status);
  const ready = state.status === 'ready';
  const available = state.status === 'available';
  const restartBlocked = ready && !state.portable && working;
  const problem = state.status === 'blocked' || state.status === 'error';
  const Icon = problem ? CircleAlert : ready || state.status === 'current' ? CheckCircle2 : available ? ArrowDownToLine : RefreshCw;

  async function save(automatic: boolean) {
    setSaving(true);
    try {
      const problem = await window.cloudspace.setBackgroundUpdates(automatic);
      setError(problem || '');
    } catch {
      setError('Could not save your update settings.');
    } finally {
      setSaving(false);
    }
  }

  function action() {
    if (ready) {
      if (state.portable || confirm('Restart CloudSpace now to install the update?')) {
        void window.cloudspace.installUpdate();
      }
    } else if (available) void window.cloudspace.downloadUpdate();
    else void window.cloudspace.checkForUpdates();
  }

  return (
    <section aria-labelledby="updates-title" className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <h2 id="updates-title" className="text-sm font-semibold">Updates</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">v{version}{state.portable && ' · Portable'}</span>
      </div>
      <div className="my-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Icon size={19} className={`shrink-0 ${busy ? 'animate-spin' : ''} ${problem ? 'text-amber-600' : 'text-blue-600'}`} />
          <div>
            <p role="status" className="text-sm">{describe(state)}</p>
            {state.lastChecked && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Last checked {new Date(state.lastChecked).toLocaleString()}</p>}
            {restartBlocked && <p className="text-xs">Wait for file transfers to finish before restarting.</p>}
          </div>
        </div>
        <button disabled={busy || !state.supported || restartBlocked} onClick={action}
          className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {ready ? (state.portable ? 'Show downloaded EXE' : 'Restart and install') :
            available ? 'Download update' : state.status === 'downloading' ? 'Downloading…' : 'Check for updates'}
        </button>
      </div>
      {state.status === 'downloading' && <progress aria-label="Update progress" className="mb-3 h-1.5 w-full accent-blue-600" value={state.progress} max={100} />}
      <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
        {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        <div className="flex items-center justify-between gap-3">
          <div>
            <label htmlFor="auto-update" className="text-sm">Background updates</label>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              CloudSpace updates automatically at startup. Also check every six hours while the app is open.
            </p>
          </div>
          <input id="auto-update" type="checkbox" checked={state.automatic} disabled={busy}
            className="h-4 w-4 shrink-0 accent-blue-600" onChange={e => void save(e.target.checked)} />
        </div>
      </div>
    </section>
  );
}

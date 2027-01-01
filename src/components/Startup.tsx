import { useEffect, useState } from 'react';
import { ArrowDownToLine, CheckCircle2, CircleAlert, Cloud, RefreshCw, WifiOff, X } from 'lucide-react';
import { version } from '../../app.config.json';
import type { UpdateState } from '../../shared/updates';
import App from '../App';

export function Startup() {
  const [opened, setOpened] = useState(false);
  const [state, setState] = useState<UpdateState>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (opened) return;
    let active = true;
    const unsubscribe = window.cloudspace.onUpdateState(setState);
    window.cloudspace.startApp()
      .then(ready => { if (active && ready) setOpened(true); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; unsubscribe(); };
  }, [opened]);

  if (opened) return <App />;
  const downloading = state?.status === 'downloading';
  const installing = state?.status === 'installing' || state?.status === 'ready';
  const offline = state?.status === 'error';
  const blocked = state?.status === 'blocked';
  const Icon = blocked ? CircleAlert : failed || offline ? WifiOff : downloading ? ArrowDownToLine : installing ? CheckCircle2 : RefreshCw;
  const title = blocked ? 'UPDATE DETECTED' : failed ? 'STARTUP FAILED' : offline ? 'UPDATE UNAVAILABLE' :
    downloading ? 'DOWNLOADING UPDATE' : installing ? 'APPLYING UPDATE' : 'CHECKING UPDATE';
  const detail = blocked ? `${state.error} Opening your current version.` :
    failed ? 'Close CloudSpace and try again.' : offline ? 'Opening your current version.' :
    downloading ? `Downloading CloudSpace ${state.version}` : installing ? `Starting CloudSpace ${state.version}…` :
    'Looking for the latest version of CloudSpace.';

  return (
    <main aria-label="CloudSpace startup" className="drag-region relative flex h-full select-none flex-col justify-between overflow-hidden bg-gradient-to-br from-blue-50 via-white to-white px-7 pb-6 pt-7">
      <button aria-label="Close" onClick={() => window.cloudspace.windowControl('close')}
        className="no-drag absolute right-3 top-3 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800">
        <X size={16} />
      </button>
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-blue-600 p-2.5 text-white shadow-sm shadow-blue-200"><Cloud size={25} /></span>
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">CloudSpace</h1>
          <p className="text-xs text-slate-500">Version {state?.installedVersion ?? version}</p>
        </div>
      </div>
      <div role="status">
        <div className={`mb-3 flex items-center gap-2 ${blocked ? 'text-amber-700' : 'text-blue-600'}`}>
          <Icon size={15} className={Icon === RefreshCw ? 'animate-spin' : ''} />
          <span className="flex-1 text-[11px] font-semibold tracking-[0.12em]">{title}</span>
          {downloading && <span className="text-xs tabular-nums">{state.progress}%</span>}
        </div>
        {!blocked && <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={title}
          aria-valuenow={downloading ? state.progress : installing ? 100 : undefined}>
          <div className={`h-full rounded-full bg-blue-600 ${Icon === RefreshCw ? 'checking-progress' : 'transition-all'}`}
            style={{ width: downloading ? `${state.progress}%` : installing ? '100%' : offline || failed ? '0%' : '40%' }} />
        </div>}
        <p className="mt-3 text-xs text-slate-500">{detail}</p>
      </div>
    </main>
  );
}

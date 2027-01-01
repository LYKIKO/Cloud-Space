import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Laptop, Radar, ShieldCheck, Send } from 'lucide-react';
import type { ShareAction, ShareState } from '../../shared/share';
import { formatBytes } from '../lib/api';

const code = (id: string) => id.slice(0, 8);
const primary = 'rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50';
const panel = 'rounded-2xl border border-slate-200 p-5 dark:border-slate-800';
export function SharePage({ visible, open }: { visible: boolean; open: () => void }) {
  const [state, setState] = useState<ShareState>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const poll = () => window.cloudspace.share('status').then(s => { if (active) setState(s); }).catch(() => {});
    void poll();
    const timer = setInterval(poll, visible ? 600 : 2000);
    return () => { active = false; clearInterval(timer); };
  }, [visible]);
  async function run(action: ShareAction, id?: string) {
    setBusy(true);
    setError('');
    try { setState(await window.cloudspace.share(action, id)); }
    catch { setError('Unable to start the transfer. Check the file and device connection.'); }
    finally { setBusy(false); }
  }
  const t = state?.transfer;
  const offer = t?.incoming && t.status === 'waiting';
  const active = t?.status === 'transferring' || t?.status === 'waiting';
  if (!visible) return offer ? <button className="bg-blue-600 px-4 py-3 text-sm text-white truncate" onClick={open}>
    {t.peer.name} wants to send {t.file} · Review request
  </button> : null;
  if (!state) return <p className="p-8">Starting Share…</p>;
  const Icon = t?.incoming ? ArrowDownToLine : ArrowUpFromLine;
  const status = t && ({
    waiting: t.incoming ? 'Wants to send you a file' : 'Waiting for acceptance…',
    transferring: formatBytes(t.bytes) + ' of ' + formatBytes(t.size),
    complete: t.incoming ? 'File received' : 'File sent', declined: 'Transfer declined',
    failed: 'Transfer failed. Check the connection and choose a new filename.', cancelled: 'Transfer cancelled'
  })[t.status];
  return <section className="flex-1 overflow-y-auto p-7 text-sm">
    <div className="mx-auto max-w-3xl space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Share</h1>
        <p className="mt-1 text-slate-500">Send a file directly to another computer on your local network.</p></div>
      <div className="flex items-center gap-4 rounded-2xl bg-blue-50 p-5 dark:bg-blue-950/50">
        <Laptop className="text-blue-600" size={28}/>
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{state.name} · This computer</p>
          <p className="mt-1 text-xs text-slate-500">{state.enabled ? state.id ? 'Device code ' + code(state.id) : 'Starting discovery…' : 'Discovery off'}</p></div>
        <button role="switch" aria-checked={state.enabled} aria-label="Discoverable" disabled={busy}
          onClick={() => run(state.enabled ? 'disable' : 'enable')} className="flex items-center gap-3 font-medium">
          Discoverable <span className={'flex h-6 w-11 rounded-full p-1 ' + (state.enabled ? 'bg-blue-600 justify-end' : 'bg-slate-400')}><span className="size-4 rounded-full bg-white"/></span>
        </button>
      </div>
      {(error || state.error) && <p role="alert" className="text-amber-600">{error || state.error}</p>}
      {t && <div className={panel} role="status">
        <div className="flex items-center gap-3"><Icon className="text-blue-600"/>
          <div className="min-w-0 flex-1"><p className="font-semibold truncate">{t.file}</p>
            <p className="text-xs text-slate-500">{formatBytes(t.size)} · {t.peer.name} · {code(t.peer.id)}</p></div>
          {offer && <button disabled={busy} className={primary} onClick={() => run('accept')}>Accept and save</button>}
          <button disabled={busy} onClick={() => run(offer ? 'decline' : active ? 'cancel' : 'dismiss')}>{offer ? 'Decline' : active ? 'Cancel' : 'Dismiss'}</button>
        </div>
        <p className="mt-3 text-slate-500">{offer ? t.peer.name + ' wants to send you this file. Check the device code before accepting.' : status}</p>
        {t.status === 'transferring' && <progress className="mt-3 w-full" value={t.bytes} max={t.size || 1}/>}
      </div>}
      {(!active || state.peers.length > 0) && <h2 className="font-semibold">Nearby computers</h2>}
      {!active && state.peers.length === 0 && <div className={panel + ' text-center'}>
        <Radar size={36} className="mx-auto mb-3 text-blue-500"/>
        <p className="font-medium">{state.enabled ? 'Looking for computers…' : 'Discovery is off'}</p>
        <p className="mx-auto mt-2 max-w-md text-slate-500">Open CloudSpace on both computers, turn on Discoverable and connect to the same private network. Allow CloudSpace through the private network firewall if prompted.</p>
      </div>}
      {state.peers.map(peer => <div key={peer.id} className={panel + ' flex items-center gap-4'}>
        <Laptop className="text-blue-600"/>
        <div className="min-w-0 flex-1"><p className="font-semibold truncate">{peer.name}</p>
          <p className="text-xs text-slate-500">{peer.address} · Device code {code(peer.id)}</p></div>
        <button className={primary + ' flex items-center gap-2'} disabled={active || busy} onClick={() => run('send', peer.id)}><Send size={15}/> Send file</button>
      </div>)}
      <p className="flex gap-2 text-xs leading-5 text-slate-500"><ShieldCheck size={18} className="shrink-0"/>Transfers are encrypted. Compare device codes on both screens before sharing. Turn off discovery on untrusted networks.</p>
    </div>
  </section>;
}

import { Keyboard, X } from 'lucide-react';

const groups = {
  Selection: [
    ['Ctrl + Click', 'Toggle one item'],
    ['Shift + Click', 'Select a range'],
    ['Ctrl + Shift + Click', 'Add a range'],
    ['Ctrl + A', 'Select all visible items'],
    ['Ctrl + I', 'Invert selection'],
    ['Esc / Ctrl + D', 'Clear selection'],
    ['Space', 'Toggle focused item'],
    ['Shift + Arrows', 'Extend selection'],
  ],
  Navigation: [
    ['Arrows', 'Move selection'],
    ['Ctrl + Arrows', 'Move focus only'],
    ['Home / End', 'First or last item'],
    ['Enter', 'Open folder or preview'],
    ['← / →', 'Previous or next preview'],
    ['Alt + ↑', 'Parent folder'],
    ['Ctrl + F', 'Find files'],
    ['F5', 'Refresh'],
  ],
  Files: [
    ['Ctrl + Shift + N', 'New folder'],
    ['Ctrl + U', 'Upload files'],
    ['F2', 'Rename one item'],
    ['Ctrl + C / Ctrl + V', 'Copy and paste in My Cloud'],
    ['Delete', 'Move to Trash'],
    ['Ctrl + Enter', 'Restore from Trash'],
    ['F1', 'Show shortcuts'],
    ['Esc', 'Close preview or dialog'],
  ],
};

export function ShortcutGuide({ close }: { close: () => void }) {
  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onCancel={close}
      aria-labelledby="shortcut-title"
      className="w-[900px] max-w-[94vw] rounded-2xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/40 dark:bg-slate-900 dark:text-white">
      <header className="mb-5 flex items-center gap-2">
        <Keyboard className="w-5 text-blue-600" />
        <h2 id="shortcut-title" className="flex-1 text-lg font-semibold">Keyboard shortcuts</h2>
        <button aria-label="Close shortcuts" onClick={close} className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button>
      </header>
      <div className="grid gap-6 md:grid-cols-3">
        {Object.entries(groups).map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-2 text-sm font-semibold text-blue-600 dark:text-blue-400">{title}</h3>
            <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {rows.map(([keys, label]) => (
                <div key={keys} className="flex items-center justify-between gap-2 py-2">
                  <dt>{label}</dt>
                  <dd><kbd className="whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] dark:border-slate-700 dark:bg-slate-800">{keys}</kbd></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </dialog>
  );
}

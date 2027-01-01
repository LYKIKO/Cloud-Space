import { useEffect, useLayoutEffect, useRef } from 'react';

export interface FileAction {
  label: string;
  shortcut?: string;
  danger?: boolean;
  run: () => void;
}

interface Props {
  position: { x: number; y: number };
  actions: FileAction[];
  close: () => void;
}

export function ContextMenu({ position, actions, close }: Props) {
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = menu.current!;
    el.style.left = Math.max(4, Math.min(position.x, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = Math.max(4, Math.min(position.y, innerHeight - el.offsetHeight - 8)) + 'px';
  }, [position]);
  useEffect(() => {
    function outside(event: MouseEvent) {
      if (!menu.current?.contains(event.target as Node)) close();
    }
    window.addEventListener('mousedown', outside);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', outside);
      window.removeEventListener('blur', close);
    };
  }, [close]);

  return (
    <div ref={menu} role="group" aria-label="File actions"
      className="fixed z-50 w-60 rounded-xl border border-slate-200 bg-white py-1.5 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      {actions.map(({ label, shortcut, danger, run }) => (
        <button key={label} onClick={() => { close(); run(); }}
          className={`flex w-full justify-between px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 ${danger ? 'text-red-500' : ''}`}>
          {label}
          {shortcut && <kbd aria-hidden="true" className="font-sans text-slate-500">{shortcut}</kbd>}
        </button>
      ))}
    </div>
  );
}

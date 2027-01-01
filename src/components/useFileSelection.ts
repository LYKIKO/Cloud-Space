import { useEffect, useMemo, useRef, useState } from 'react';
import type { FileItem } from '../types';

type Modifiers = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>;

export function useFileSelection(items: FileItem[]) {
  const area = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState(new Set<string>());
  const [cursor, setCursor] = useState<string>();
  const anchor = useRef<string>();
  const selected = useMemo(() => items.filter(i => paths.has(i.path)), [items, paths]);
  const index = items.findIndex(i => i.path === cursor);

  useEffect(() => {
    if (selected.length !== paths.size) setPaths(new Set(selected.map(i => i.path)));
    if (anchor.current && !items.some(i => i.path === anchor.current)) anchor.current = undefined;
    if (cursor && index < 0) setCursor(undefined);
  }, [items, paths, selected, cursor, index]);

  function clear() {
    setPaths(new Set());
    setCursor(undefined);
    anchor.current = undefined;
  }

  function focus(at: number) {
    setCursor(items[at].path);
    const el = area.current?.querySelector<HTMLElement>(`[data-file-index="${at}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function choose(at: number, modifiers?: Modifiers) {
    const path = items[at].path;
    const additive = modifiers?.ctrlKey || modifiers?.metaKey;
    const next = additive ? new Set(paths) : new Set<string>();
    if (modifiers?.shiftKey) {
      // Keep the original anchor while the moving end of the range changes.
      const start = Math.max(0, items.findIndex(i => i.path === anchor.current));
      anchor.current = items[start].path;
      for (let i = Math.min(start, at); i <= Math.max(start, at); i++) next.add(items[i].path);
    } else {
      anchor.current = path;
      if (next.has(path)) next.delete(path);
      else next.add(path);
    }
    setPaths(next);
    focus(at);
  }

  function selectAll(invert = false) {
    const next = items.filter(i => !invert || !paths.has(i.path));
    if (!next.length) return clear();
    setPaths(new Set(next.map(i => i.path)));
    anchor.current = next[0].path;
    focus(items.indexOf(next[0]));
  }

  function move(event: KeyboardEvent) {
    if (!items.length) return;
    const grid = area.current?.querySelector('[role="listbox"]');
    const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1;
    const last = items.length - 1;
    let to = index;
    switch (event.key) {
      case 'Home': to = 0; break;
      case 'End': to = last; break;
      case 'ArrowLeft': to--; break;
      case 'ArrowRight': to++; break;
      case 'ArrowUp': to -= columns; break;
      case 'ArrowDown': to += columns; break;
    }
    if (index < 0 && event.key !== 'End') to = 0;
    to = Math.max(0, Math.min(last, to));
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey) focus(to);
    else choose(to, event);
  }

  return { area, selected, paths, index, choose, clear, move, selectAll, setCursor };
}

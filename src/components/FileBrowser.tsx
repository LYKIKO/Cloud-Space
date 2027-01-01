import React, { useEffect, useMemo, useState } from 'react';
import {
  Check, File, FileText, Folder, Grid, Heart, Image, Keyboard, LayoutList,
  Music, RotateCcw, Trash2, Upload, Video, X,
} from 'lucide-react';
import type { FileItem, NavView } from '../types';
import { api, formatBytes, thumbUrl } from '../lib/api';
import { ContextMenu, FileAction } from './ContextMenu';
import { PreviewModal } from './PreviewModal';
import { ShortcutGuide } from './ShortcutGuide';
import { useFileSelection } from './useFileSelection';

type Sort = 'name' | 'size' | 'date';

interface Props {
  items: FileItem[];
  view: NavView;
  currentPath: string;
  mode: 'list' | 'grid';
  sortBy: Sort;
  onSort: (sort: Sort) => void;
  onToggleMode: () => void;
  onNavigate: (path: string) => void;
  onUpload: () => void;
  onNewFolder: () => void;
  onRename: (item: FileItem) => void;
  onFind: () => void;
  dialogOpen: boolean;
  clipboard: React.MutableRefObject<string[]>;
  refresh: () => void;
  notify: (text: string) => void;
}

// Recursive search results can contain both a folder and its descendants.
// Copying or moving the folder already includes those children.
function topLevel(items: FileItem[]) {
  const folders = new Set(items.filter(i => i.isDirectory).map(i => i.path));
  return items.filter(({ path }) => {
    for (let end = path.indexOf('/'); end !== -1; end = path.indexOf('/', end + 1)) {
      if (folders.has(path.slice(0, end))) return false;
    }
    return true;
  }).map(i => i.path);
}

export function FileBrowser({
  items, view, currentPath, mode, sortBy, onSort, onToggleMode, onNavigate,
  onUpload, onNewFolder, onRename, onFind, dialogOpen, clipboard, refresh, notify,
}: Props) {
  const sorted = useMemo(() => [...items].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    if (sortBy === 'size') return b.size - a.size;
    if (sortBy === 'date') return new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime();
    return a.name.localeCompare(b.name);
  }), [items, sortBy]);

  const renderIcon = (item: FileItem) => {
    if (item.isDirectory) return <Folder className="w-8 h-8 text-[#2563EB] fill-[#EFF6FF]" />;
    if (item.category === 'image') return <Image className="w-8 h-8 text-[#16A34A]" />;
    if (item.category === 'video') return <Video className="w-8 h-8 text-[#2563EB]" />;
    if (item.category === 'audio') return <Music className="w-8 h-8 text-amber-500" />;
    if (item.category === 'document') return <FileText className="w-8 h-8 text-slate-600" />;
    return <File className="w-8 h-8 text-[#64748B]" />;
  };

  const selection = useFileSelection(sorted);
  const { selected, paths } = selection;
  const [previewItem, setPreviewItem] = useState<FileItem | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const trash = view === 'trash';
  const single = selected.length === 1 ? selected[0] : undefined;
  const favoriting = selected.some(item => !item.isFavorite);

  function open(item: FileItem) {
    if (trash) return;
    if (item.isDirectory) onNavigate(item.path);
    else setPreviewItem(item);
  }

  async function batch(targets: string[], execute: (path: string) => Promise<unknown>, success: string) {
    if (busy || !targets.length) return;
    setBusy(true);
    let failures = 0;
    let message = '';
    try {
      // Bound local disk operations and refresh the listing once per batch.
      for (const path of targets) {
        try {
          await execute(path);
        } catch (err) {
          failures++;
          message = err instanceof Error ? err.message : 'File operation failed.';
        }
      }
      selection.clear();
      refresh();
      if (!failures) notify(success);
      else notify(targets.length === 1 ? message : `${failures} of ${targets.length} failed. ${message}`);
    } finally {
      setBusy(false);
    }
  }

  const favorite = () => batch(selected.map(i => i.path), path => api.favorite(path, favoriting),
    favoriting ? 'Added to favorites' : 'Removed from favorites');
  const restore = () => batch(selected.map(i => i.path), api.restore, 'Restored');

  function remove() {
    if (!selected.length) return;
    const target = single ? `"${single.name}"` : `${selected.length} selected items`;
    if (trash) {
      if (confirm(`Permanently delete ${target}? This cannot be undone.`)) {
        batch(selected.map(i => i.path), api.deletePermanent, 'Permanently deleted');
      }
    } else if (single || confirm(`Move ${target} to Trash? Selected folders include all their contents.`)) {
      batch(topLevel(selected), api.trash, 'Moved to Trash');
    }
  }

  function copy() {
    clipboard.current = topLevel(selected);
    notify(`${clipboard.current.length} copied. Use Ctrl+V in My Cloud to paste.`);
  }

  function paste() {
    if (view !== 'all') return notify('Open a folder in My Cloud to paste.');
    if (!clipboard.current.length) return notify('Copy files in CloudSpace first.');
    batch(clipboard.current, path => api.copy(path, currentPath), 'Pasted into this folder');
  }

  const actions: FileAction[] = [];
  if (trash) {
    actions.push({ label: 'Restore', shortcut: 'Ctrl+Enter', run: restore });
  } else {
    if (single) {
      actions.push(
        { label: single.isDirectory ? 'Open folder' : 'Open / Preview', shortcut: 'Enter', run: () => open(single) },
        { label: 'Show in Explorer', run: () => window.cloudspace.showInExplorer(single.fullPath) },
        { label: 'Rename', shortcut: 'F2', run: () => onRename(single) },
      );
    }
    actions.push(
      { label: 'Copy', shortcut: 'Ctrl+C', run: copy },
      { label: favoriting ? 'Add to favorites' : 'Remove favorite', run: favorite },
    );
  }
  actions.push({ label: trash ? 'Delete Permanently' : 'Move to Trash', shortcut: 'Delete', danger: true, run: remove });

  function itemProps(item: FileItem, i: number) {
    return {
      'data-file-index': i,
      'aria-selected': paths.has(item.path),
      tabIndex: i === Math.max(0, selection.index) ? 0 : -1,
      onFocus: () => selection.setCursor(item.path),
      onClick: (e: React.MouseEvent) => selection.choose(i, e),
      onDoubleClick: (e: React.MouseEvent) => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) open(item);
      },
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        if (!paths.has(item.path)) selection.choose(i);
        setMenu({ x: e.clientX, y: e.clientY });
      },
    };
  }

  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || dialogOpen || help || previewItem || busy) return;
      const target = e.target as HTMLElement;
      if (target.isContentEditable || target.closest('input,textarea,select,dialog,[role="textbox"]')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const onButton = target.closest('button,a');
      let run: (() => void) | undefined;
      if (e.altKey) {
        if (!ctrl && key === 'arrowup' && currentPath) run = () => onNavigate(currentPath.split('/').slice(0, -1).join('/'));
      } else if (key === 'escape') {
        run = menu ? () => setMenu(undefined) : selection.clear;
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end'].includes(key)) {
        run = () => selection.move(e);
      } else if (key === ' ' && !onButton && sorted.length) {
        run = () => selection.choose(Math.max(0, selection.index), { ctrlKey: true, metaKey: false, shiftKey: false });
      } else if (ctrl) {
        if (e.shiftKey && key === 'n' && view === 'all') run = onNewFolder;
        if (!e.shiftKey) {
          if (key === 'a') run = () => selection.selectAll();
          if (key === 'i') run = () => selection.selectAll(true);
          if (key === 'd') run = selection.clear;
          if (key === 'f') run = onFind;
          if (key === 'u' && view === 'all') run = onUpload;
          if (key === 'c' && selected.length && !trash) run = copy;
          if (key === 'v') run = paste;
          if (key === 'enter' && trash && selected.length) run = restore;
        }
      } else if (!e.shiftKey) {
        if (key === 'f1') run = () => setHelp(true);
        if (key === 'f5') run = refresh;
        if (key === 'f2' && single && !trash) run = () => onRename(single);
        if (key === 'enter' && single && !trash && !onButton) run = () => open(single);
        if (key === 'delete' && selected.length) run = remove;
        if (key === 'backspace' && currentPath) run = () => onNavigate(currentPath.split('/').slice(0, -1).join('/'));
      }
      if (!run) return;
      e.preventDefault();
      if (e.repeat && !key.startsWith('arrow')) return;
      setMenu(undefined);
      run();
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  return (
    <>
      <div className="h-14 shrink-0 gap-3 px-6 border-b border-[#E5E7EB] dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm min-w-0 overflow-x-auto whitespace-nowrap">
          <button onClick={() => view === 'all' && onNavigate('')} className="font-semibold hover:text-[#2563EB]">
            {view === 'all' ? 'My Cloud' : view.charAt(0).toUpperCase() + view.slice(1)}
          </button>
          {currentPath && currentPath.split('/').filter(Boolean).map((seg, idx, arr) => (
            <React.Fragment key={idx}>
              <span className="text-[#64748B]">/</span>
              <button onClick={() => onNavigate(arr.slice(0, idx + 1).join('/'))} className="hover:text-[#2563EB]">{seg}</button>
            </React.Fragment>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {view === 'all' && (
            <>
              <button onClick={onNewFolder} title="New folder (Ctrl+Shift+N)" className="px-3 h-8 rounded-lg border border-[#E5E7EB] text-xs font-medium hover:bg-[#F8FAFC]">New folder</button>
              <button onClick={onUpload} title="Upload (Ctrl+U)" className="px-3 h-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] text-xs font-medium flex items-center gap-1.5 hover:bg-blue-100">
                <Upload className="w-3.5 h-3.5" /> Upload
              </button>
            </>
          )}
          <select aria-label="Sort files" value={sortBy} onChange={(e) => onSort(e.target.value as Sort)} className="h-8 px-2 rounded-lg border border-[#E5E7EB] text-xs bg-[#F8FAFC] dark:bg-slate-900">
            <option value="name">Sort: Name</option>
            <option value="date">Sort: Date</option>
            <option value="size">Sort: Size</option>
          </select>
          <button onClick={onToggleMode} aria-label={mode === 'grid' ? 'List view' : 'Grid view'} className="p-1.5 rounded-lg border border-[#E5E7EB] text-[#64748B] hover:text-[#111827]">
            {mode === 'grid' ? <LayoutList className="w-4 h-4" /> : <Grid className="w-4 h-4" />}
          </button>
          <button title="Keyboard shortcuts (F1)" aria-label="Keyboard shortcuts" onClick={() => setHelp(true)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <Keyboard size={18} />
          </button>
        </div>
      </div>

      <div ref={selection.area} className="flex-1 overflow-y-auto p-6 select-none" onScroll={() => setMenu(undefined)}
        onClick={e => { if (!(e.target as HTMLElement).closest('[data-file-index]')) selection.clear(); }}>
        {sorted.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-[#64748B]">
            <Folder className="w-12 h-12 mb-3 stroke-[1.25] text-[#CBD5E1]" />
            <p className="text-sm font-medium">No files here yet</p>
            <p className="text-xs mt-1">Drag and drop files here or click Upload to get started.</p>
          </div>
        ) : mode === 'grid' ? (
          <div role="listbox" aria-label="Files" aria-multiselectable="true" className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {sorted.map((item, i) => (
              <div
                key={item.path}
                {...itemProps(item, i)}
                role="option" aria-label={item.name}
                className="relative aria-selected:border-blue-600 aria-selected:bg-blue-50 dark:aria-selected:border-blue-400 dark:aria-selected:bg-blue-950 focus-visible:outline-blue-500 focus-visible:outline-offset-2 p-3 rounded-xl border border-[#E5E7EB] dark:border-slate-800 hover:border-[#2563EB] hover:shadow-sm bg-white dark:bg-slate-900 cursor-pointer transition-all"
              >
                {paths.has(item.path) && (
                  <span className="absolute right-2 top-2 rounded-full bg-blue-600 p-1 text-white shadow-sm" aria-hidden="true">
                    <Check size={13} strokeWidth={3} />
                  </span>
                )}
                <div className="h-28 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 flex items-center justify-center overflow-hidden mb-2.5">
                  {item.category === 'image' && view !== 'trash' ? (
                    <img draggable={false} src={thumbUrl(item.path)} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    renderIcon(item)
                  )}
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium truncate">{item.name}</span>
                  {item.isFavorite && <Heart className="w-3.5 h-3.5 text-[#EF4444] fill-[#EF4444] shrink-0" />}
                </div>
                <p className="text-[11px] text-[#64748B] mt-0.5">{item.isDirectory ? 'Folder' : formatBytes(item.size)}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="border border-[#E5E7EB] dark:border-slate-800 rounded-xl overflow-hidden">
            <table role="grid" aria-label="Files" aria-multiselectable="true" className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] dark:bg-slate-900 text-xs text-[#64748B] border-b border-[#E5E7EB]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">Size</th>
                  <th className="py-2.5 px-4 font-medium">Modified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
                {sorted.map((item, i) => (
                  <tr
                    key={item.path}
                    {...itemProps(item, i)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800 aria-selected:bg-blue-50 aria-selected:hover:bg-blue-100 dark:aria-selected:bg-blue-950 dark:aria-selected:hover:bg-blue-900 focus-visible:outline-blue-500 focus-visible:-outline-offset-2 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-medium flex items-center gap-2.5">
                      <span className="flex w-8 h-8 shrink-0 items-center justify-center">
                        {paths.has(item.path) ? <Check size={18} className="text-blue-600 dark:text-blue-400" /> : <span className="scale-75">{renderIcon(item)}</span>}
                      </span>
                      <span className="truncate">{item.name}</span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#64748B]">{item.isDirectory ? '—' : formatBytes(item.size)}</td>
                    <td className="py-2.5 px-4 text-xs text-[#64748B]">{new Date(item.modifiedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <div className="flex h-12 shrink-0 items-center gap-4 border-t border-blue-100 bg-blue-50 px-6 text-xs font-medium text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300">
          <button onClick={selection.clear} aria-label="Clear selection" title="Clear selection (Esc)"><X size={16} /></button>
          <span aria-live="polite" className="mr-auto">{selected.length} selected</span>
          {busy ? <span>Working…</span> : <>
            <button onClick={() => selection.selectAll()} className="hover:underline">Select all</button>
            {trash ? (
              <button onClick={restore} aria-label="Restore selection" className="flex items-center gap-1"><RotateCcw size={14} />Restore</button>
            ) : (
              <button onClick={favorite} aria-label="Toggle favorites for selection" className="flex items-center gap-1">
                <Heart size={14} />{favoriting ? 'Add to favorites' : 'Remove from favorites'}
              </button>
            )}
            <button onClick={remove} aria-label={trash ? 'Delete selection permanently' : 'Move selection to Trash'}
              className="flex items-center gap-1 text-red-600 dark:text-red-400">
              <Trash2 size={14} />{trash ? 'Delete permanently' : 'Move to Trash'}
            </button>
          </>}
        </div>
      )}
      {menu && selected.length > 0 && !busy && (
        <ContextMenu position={menu} actions={actions} close={() => setMenu(undefined)} />
      )}
      {help && <ShortcutGuide close={() => setHelp(false)} />}
      {previewItem && (
        <PreviewModal
          item={previewItem}
          onClose={() => setPreviewItem(null)}
          onPrev={() => {
            const filesOnly = sorted.filter((i) => !i.isDirectory);
            const idx = filesOnly.findIndex((i) => i.path === previewItem.path);
            if (idx > 0) setPreviewItem(filesOnly[idx - 1]);
          }}
          onNext={() => {
            const filesOnly = sorted.filter((i) => !i.isDirectory);
            const idx = filesOnly.findIndex((i) => i.path === previewItem.path);
            if (idx < filesOnly.length - 1) setPreviewItem(filesOnly[idx + 1]);
          }}
        />
      )}
    </>
  );
}

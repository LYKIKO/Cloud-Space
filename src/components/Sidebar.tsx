import React from 'react';
import { Clock, FileText, Folder, Heart, Image, Music, Plus, Settings, Share2, Trash2, Video } from 'lucide-react';
import { NavView, StorageSummary } from '../types';
import { formatBytes } from '../lib/api';

interface Props {
  state: 'expanded' | 'collapsed' | 'hidden';
  activeView: NavView;
  storage: StorageSummary | null;
  onSelectView: (v: NavView) => void;
  onNewClick: () => void;
}

const NAV: Array<{ id: NavView; label: string; icon: React.FC<any> }> = [
  { id: 'all', label: 'My Cloud', icon: Folder },
  { id: 'recent', label: 'Recent', icon: Clock },
  { id: 'favorites', label: 'Favorites', icon: Heart },
  { id: 'images', label: 'Images', icon: Image },
  { id: 'videos', label: 'Videos', icon: Video },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'audio', label: 'Audio', icon: Music },
  { id: 'share', label: 'Share', icon: Share2 },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

export const Sidebar: React.FC<Props> = ({ state, activeView, storage, onSelectView, onNewClick }) => {
  if (state === 'hidden') return null;
  const collapsed = state === 'collapsed';
  const usedPct = storage && storage.totalDiskBytes ? Math.min(100, (storage.cloudSpaceUsedBytes / storage.totalDiskBytes) * 100) : 0;

  return (
    <aside className={`${collapsed ? 'w-[68px]' : 'w-[230px]'} shrink-0 border-r border-[#E5E7EB] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 flex flex-col p-3 transition-all duration-200 select-none`}>
      <button
        onClick={onNewClick}
        title="New"
        className={`h-10 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-medium text-sm flex items-center justify-center gap-2 shadow-sm transition-colors mb-4 ${collapsed ? 'px-0' : 'px-4'}`}
      >
        <Plus className="w-4 h-4 shrink-0" />
        {!collapsed && <span>New</span>}
      </button>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              title={collapsed ? item.label : undefined}
              onClick={() => onSelectView(item.id)}
              className={`w-full h-9 rounded-lg flex items-center gap-3 px-2.5 text-sm transition-colors ${
                active
                  ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] font-medium'
                  : 'text-[#64748B] hover:bg-white dark:hover:bg-slate-800 hover:text-[#111827] dark:hover:text-white'
              } ${collapsed ? 'justify-center' : ''}`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {!collapsed && storage && (
        <div className="mt-4 p-3 rounded-xl bg-white dark:bg-slate-950 border border-[#E5E7EB] dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium text-[#111827] dark:text-slate-100 mb-1.5">
            <span>Storage</span>
            <span className="text-[#64748B]">{formatBytes(storage.cloudSpaceUsedBytes)}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#E5E7EB] dark:bg-slate-800 overflow-hidden">
            <div className={`h-full rounded-full ${storage.lowSpaceWarning ? 'bg-[#EF4444]' : 'bg-[#2563EB]'}`} style={{ width: `${Math.max(usedPct, 2)}%` }} />
          </div>
          <p className="text-[11px] text-[#64748B] mt-1.5">
            {formatBytes(storage.freeDiskBytes)} free of {formatBytes(storage.totalDiskBytes)}
          </p>
        </div>
      )}

      <button
        onClick={() => onSelectView('settings')}
        title={collapsed ? 'Settings' : undefined}
        className={`mt-2 w-full h-9 rounded-lg flex items-center gap-3 px-2.5 text-sm transition-colors ${
          activeView === 'settings' ? 'bg-[#EFF6FF] text-[#2563EB] font-medium' : 'text-[#64748B] hover:bg-white hover:text-[#111827]'
        } ${collapsed ? 'justify-center' : ''}`}
      >
        <Settings className="w-4 h-4 shrink-0" />
        {!collapsed && <span>Settings</span>}
      </button>
    </aside>
  );
};

import React from 'react';
import { Cloud, Menu, Minus, Search, Settings, Square, X } from 'lucide-react';

interface Props {
  searchRef: React.RefObject<HTMLInputElement>;
  search: string;
  onSearchChange: (v: string) => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
  showSearch?: boolean;
  updateMessage?: string;
}

export const TitleBar: React.FC<Props> = ({ searchRef, search, onSearchChange, onToggleSidebar, onOpenSettings, showSearch = true, updateMessage }) => (
  <header className="drag-region h-12 shrink-0 flex items-center justify-between px-3 border-b border-[#E5E7EB] dark:border-slate-800 bg-white dark:bg-slate-950 select-none">
    <div className="flex items-center gap-2.5 no-drag">
      <button onClick={onToggleSidebar} title="Toggle sidebar" className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827] dark:hover:bg-slate-800 transition-colors">
        <Menu className="w-4 h-4" />
      </button>
      <div className="flex items-center gap-2 font-semibold text-sm tracking-tight">
        <div className="w-6 h-6 rounded-md bg-[#2563EB] flex items-center justify-center text-white">
          <Cloud className="w-3.5 h-3.5" />
        </div>
        <span>CloudSpace</span>
      </div>
    </div>

    {showSearch && (
      <div className="no-drag flex-1 max-w-md mx-6">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
          <input
            ref={searchRef}
            aria-label="Search files"
            title="Search files (Ctrl+F)"
            onKeyDown={(event) => {
              if (event.key === 'Escape') onSearchChange('');
              if (event.key === 'Escape' || event.key === 'Enter') event.currentTarget.blur();
            }}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search files..."
            className="w-full h-8 pl-9 pr-3 text-sm rounded-lg bg-[#F8FAFC] dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#EFF6FF] transition-all"
          />
        </div>
      </div>
    )}

    <div className="flex items-center gap-1 no-drag">
      {updateMessage && (
        <button disabled={!showSearch} onClick={onOpenSettings} className="whitespace-nowrap rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200">
          {updateMessage}
        </button>
      )}
      <button onClick={onOpenSettings} title="Settings" className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827] dark:hover:bg-slate-800 transition-colors">
        <Settings className="w-4 h-4" />
      </button>
      <div className="w-px h-4 bg-[#E5E7EB] dark:bg-slate-800 mx-1" />
      <button onClick={() => window.cloudspace.windowControl('minimize')} className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
        <Minus className="w-3.5 h-3.5" />
      </button>
      <button onClick={() => window.cloudspace.windowControl('maximize')} className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
        <Square className="w-3 h-3" />
      </button>
      <button onClick={() => window.cloudspace.windowControl('close')} className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#EF4444] hover:text-white transition-colors">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  </header>
);

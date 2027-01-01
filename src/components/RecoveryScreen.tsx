import React from 'react';
import { AlertTriangle, FolderSearch } from 'lucide-react';

export const RecoveryScreen: React.FC<{ lastPath: string; onReconnected: (p: string) => void }> = ({ lastPath, onReconnected }) => {
  const [error, setError] = React.useState('');
  const locate = async () => {
    const chosen = await window.cloudspace.selectFolder();
    if (!chosen) return;
    try {
      const res = await window.cloudspace.install(chosen);
      if (res.ok) onReconnected(chosen);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this storage folder.');
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center bg-[#F8FAFC] p-6">
      <div className="max-w-md w-full bg-white rounded-2xl border border-[#E5E7EB] p-8 text-center shadow-sm">
        <AlertTriangle className="w-10 h-10 text-[#EF4444] mx-auto mb-4" />
        <h2 className="text-lg font-semibold text-[#111827]">Storage Directory Unavailable</h2>
        <p className="text-sm text-[#64748B] mt-2">
          CloudSpace could not access your storage folder. Your existing files have not been modified or deleted.
        </p>
        <div className="mt-3 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E5E7EB] text-xs font-mono text-[#64748B] truncate">{lastPath}</div>
        {error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}
        <button onClick={locate} className="mt-6 w-full h-10 rounded-xl bg-[#2563EB] text-white text-sm font-medium flex items-center justify-center gap-2 hover:bg-blue-700">
          <FolderSearch className="w-4 h-4" /> Locate Storage Folder
        </button>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Cloud, FolderOpen, HardDrive, ShieldCheck } from 'lucide-react';
import { formatBytes } from '../lib/api';

interface Props {
  onComplete: (data: { apiUrl: string; apiToken: string; storagePath: string }) => void;
}

export const SetupWizard: React.FC<Props> = ({ onComplete }) => {
  const [step, setStep] = useState(1);
  const [folder, setFolder] = useState('');
  const [diskInfo, setDiskInfo] = useState<{ freeBytes: number; totalBytes: number } | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Preparing directories...');

  const pickFolder = async () => {
    setError('');
    const chosen = await window.cloudspace.selectFolder();
    if (!chosen) return;
    const check = await window.cloudspace.checkFolder(chosen);
    if (!check.ok) {
      setError(check.error || 'Selected folder is not writable.');
      return;
    }
    setFolder(chosen);
    setDiskInfo({ freeBytes: check.freeBytes || 0, totalBytes: check.totalBytes || 0 });
  };

  const runInstall = async () => {
    setStep(3);
    setError('');
    const stages = [
      { p: 25, msg: 'Creating CloudSpace directory structure...' },
      { p: 55, msg: 'Initializing local SQLite database...' },
      { p: 85, msg: 'Saving application configuration...' },
    ];
    for (const s of stages) {
      setProgress(s.p);
      setStatus(s.msg);
      await new Promise((r) => setTimeout(r, 400));
    }
    try {
      const res = await window.cloudspace.install(folder);
      setProgress(100);
      setStatus('Ready!');
      setTimeout(() => {
        setStep(4);
        (window as any).__cloudspacePending = res;
      }, 300);
    } catch (err: any) {
      setError(err.message || 'Installation failed.');
      setStep(2);
    }
  };

  const finish = () => {
    const res = (window as any).__cloudspacePending;
    onComplete({ apiUrl: res.apiUrl, apiToken: res.apiToken, storagePath: res.config.storagePath });
  };

  return (
    <div className="flex-1 flex items-center justify-center bg-[#F8FAFC] p-6">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-8">
        <div className="flex gap-1.5 mb-8">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? 'bg-[#2563EB]' : 'bg-[#E5E7EB]'}`} />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div key="s1" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="text-center">
              <div className="w-14 h-14 mx-auto mb-5 rounded-2xl bg-[#2563EB] flex items-center justify-center text-white shadow-sm">
                <Cloud className="w-7 h-7" />
              </div>
              <h1 className="text-2xl font-semibold text-[#111827]">Welcome to CloudSpace</h1>
              <p className="text-sm text-[#64748B] mt-2 leading-relaxed">
                Your private, self-hosted cloud storage running 100% locally on your computer. Fast, offline-ready, and completely under your control.
              </p>
              <button onClick={() => setStep(2)} className="mt-8 w-full h-10 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-medium text-sm transition-colors">
                Get Started
              </button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="s2" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <h2 className="text-xl font-semibold text-[#111827]">Select Storage Location</h2>
              <p className="text-sm text-[#64748B] mt-1">All files, thumbnails, and the database will be stored in this directory.</p>

              <div className="mt-5 p-4 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FolderOpen className="w-5 h-5 text-[#2563EB] shrink-0" />
                    <span className="text-sm truncate font-medium text-[#111827]">{folder || 'No folder selected'}</span>
                  </div>
                  <button onClick={pickFolder} className="px-3 h-8 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#EFF6FF] hover:text-[#2563EB] text-xs font-medium shrink-0 transition-colors">
                    {folder ? 'Change' : 'Browse'}
                  </button>
                </div>

                {diskInfo && (
                  <div className="mt-4 pt-3 border-t border-[#E5E7EB] flex items-center justify-between text-xs text-[#64748B]">
                    <span className="flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> {formatBytes(diskInfo.freeBytes)} available of {formatBytes(diskInfo.totalBytes)}</span>
                    <span className="flex items-center gap-1 text-[#16A34A] font-medium"><ShieldCheck className="w-3.5 h-3.5" /> Read/Write OK</span>
                  </div>
                )}
              </div>

              {error && <p className="mt-3 text-xs text-[#EF4444]">{error}</p>}

              <div className="mt-8 flex justify-between">
                <button onClick={() => setStep(1)} className="px-4 h-10 rounded-xl text-sm font-medium text-[#64748B] hover:bg-[#F8FAFC]">Back</button>
                <button disabled={!folder} onClick={runInstall} className="px-6 h-10 rounded-xl bg-[#2563EB] disabled:opacity-40 text-white text-sm font-medium hover:bg-blue-700 transition-colors">
                  Install CloudSpace
                </button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div key="s3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-6">
              <h2 className="text-lg font-semibold text-[#111827]">Installing CloudSpace</h2>
              <p className="text-sm text-[#64748B] mt-1">{status}</p>
              <div className="mt-6 h-2 w-full bg-[#E5E7EB] rounded-full overflow-hidden">
                <motion.div className="h-full bg-[#2563EB]" animate={{ width: `${progress}%` }} transition={{ duration: 0.3 }} />
              </div>
            </motion.div>
          )}

          {step === 4 && (
            <motion.div key="s4" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
              <CheckCircle2 className="w-12 h-12 mx-auto text-[#16A34A] mb-4" />
              <h2 className="text-xl font-semibold text-[#111827]">Installation Complete</h2>
              <p className="text-sm text-[#64748B] mt-2">Your local storage is configured at:</p>
              <div className="mt-3 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E5E7EB] text-xs font-mono text-[#111827] truncate">{folder}</div>
              <button onClick={finish} className="mt-8 w-full h-10 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-medium text-sm transition-colors">
                Open CloudSpace
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
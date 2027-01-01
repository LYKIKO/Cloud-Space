import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { FileItem } from '../types';
import { formatBytes, rawUrl, videoUrl } from '../lib/api';

function VideoPlayer({ item }: { item: FileItem }) {
  const [mode, setMode] = useState<'native' | 'convert' | 'failed'>('native');
  const [loading, setLoading] = useState(true);
  const fallback = () => { setLoading(true); setMode(mode === 'native' ? 'convert' : 'failed'); };
  if (mode === 'failed') return <div className="text-center text-white">
    <p>This video could not be decoded. It may be damaged or unsupported.</p>
    <button className="mt-4 rounded-lg bg-blue-600 px-4 py-2" onClick={() => window.cloudspace.openExternal(item.fullPath)}>Open in system player</button>
  </div>;
  return <div className="relative flex h-full min-h-0 w-full flex-col items-center justify-center gap-2 px-12">
    <video key={mode} src={mode === 'native' ? rawUrl(item.path) : videoUrl(item.path)}
      controls autoPlay playsInline preload="auto" className="w-full min-h-0 flex-1 rounded-lg bg-black object-contain"
      onError={fallback} onLoadedMetadata={e => { if (!e.currentTarget.videoWidth) fallback(); }}
      onLoadedData={() => setLoading(false)} />
    {loading && <p className="pointer-events-none absolute text-sm text-white">{mode === 'native' ? 'Loading video…' : 'Preparing compatible video…'}</p>}
    {mode === 'native' ? <button className="text-xs text-white/80 hover:text-white" onClick={fallback}>Playback issues? Use compatibility mode</button>
      : <p className="text-xs text-white/80">Compatibility mode · Streaming locally</p>}
  </div>;
}

interface Props {
  item: FileItem;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}

export const PreviewModal: React.FC<Props> = ({ item, onClose, onPrev, onNext }) => {
  const [zoom, setZoom] = useState(1);
  const [textContent, setTextContent] = useState<string | null>(null);

  useEffect(() => {
    setZoom(1);
    setTextContent(null);
    if (['.txt', '.md', '.json'].includes(item.ext.toLowerCase())) {
      const controller = new AbortController();
      fetch(rawUrl(item.path), { signal: controller.signal }).then((r) => r.text()).then(setTextContent)
        .catch(() => { if (!controller.signal.aborted) setTextContent('Unable to read file.'); });
      return () => controller.abort();
    }
  }, [item]);

  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }}
      aria-label="File preview" onCancel={onClose}
      onKeyDown={e => {
        if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('video,audio')) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); onPrev(); }
        if (e.key === 'ArrowRight') { e.preventDefault(); onNext(); }
      }}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-black/75 backdrop-blur-sm flex flex-col">
      <div className="h-12 px-4 flex items-center justify-between text-white border-b border-white/10">
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{item.name}</p>
          <p className="text-[11px] text-white/60">{formatBytes(item.size)} · {item.mimeType}</p>
        </div>
        <div className="flex items-center gap-2">
          {item.category === 'image' && (
            <>
              <button onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} className="p-1.5 rounded-lg hover:bg-white/10"><ZoomOut className="w-4 h-4" /></button>
              <button onClick={() => setZoom((z) => Math.min(3, z + 0.25))} className="p-1.5 rounded-lg hover:bg-white/10"><ZoomIn className="w-4 h-4" /></button>
            </>
          )}
          <a href={rawUrl(item.path, true)} className="p-1.5 rounded-lg hover:bg-white/10" title="Download"><Download className="w-4 h-4" /></a>
          <button onClick={() => window.cloudspace.openExternal(item.fullPath)} className="p-1.5 rounded-lg hover:bg-white/10" title="Open with default app"><ExternalLink className="w-4 h-4" /></button>
          <button onClick={() => document.documentElement.requestFullscreen?.()} className="p-1.5 rounded-lg hover:bg-white/10" title="Fullscreen"><Maximize2 className="w-4 h-4" /></button>
          <button onClick={onClose} aria-label="Close preview" title="Close (Esc)" className="p-1.5 rounded-lg hover:bg-white/10"><X className="w-4 h-4" /></button>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative flex items-center justify-center p-6 overflow-auto [&>button]:z-10">
        <button onClick={onPrev} className="absolute left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"><ChevronLeft className="w-5 h-5" /></button>
        <button onClick={onNext} className="absolute right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"><ChevronRight className="w-5 h-5" /></button>

        {item.category === 'image' && (
          <img src={rawUrl(item.path)} alt={item.name} style={{ transform: `scale(${zoom})` }} className="max-h-full max-w-full rounded-lg transition-transform" />
        )}
        {item.category === 'video' && (
          <VideoPlayer key={item.path} item={item} />
        )}
        {item.category === 'audio' && (
          <div className="bg-white/10 p-8 rounded-2xl w-full max-w-md text-center text-white">
            <p className="font-medium mb-4 truncate">{item.name}</p>
            <audio src={rawUrl(item.path)} controls className="w-full" />
          </div>
        )}
        {item.ext.toLowerCase() === '.pdf' && (
          <iframe src={rawUrl(item.path)} className="w-full max-w-4xl h-full rounded-lg bg-white" />
        )}
        {textContent !== null && (
          <pre className="w-full max-w-4xl max-h-full overflow-auto bg-white text-[#111827] p-6 rounded-xl text-xs font-mono whitespace-pre-wrap">{textContent}</pre>
        )}
        {!['image', 'video', 'audio'].includes(item.category) && item.ext.toLowerCase() !== '.pdf' && textContent === null && (
          <div className="bg-white/10 text-white p-8 rounded-2xl text-center">
            <p className="text-sm mb-4">Preview is not available for this file type.</p>
            <button onClick={() => window.cloudspace.openExternal(item.fullPath)} className="px-4 h-9 rounded-lg bg-[#2563EB] text-sm font-medium">Open in System App</button>
          </div>
        )}
      </div>
    </dialog>
  );
};

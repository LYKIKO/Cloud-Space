let BASE_URL = '';
let TOKEN = '';

export function configureApi(url: string, token: string) {
  BASE_URL = url;
  TOKEN = token;
}

export function rawUrl(relPath: string, download = false) {
  return `${BASE_URL}/api/raw?path=${encodeURIComponent(relPath)}&token=${encodeURIComponent(TOKEN)}${download ? '&download=1' : ''}`;
}

export function videoUrl(relPath: string) {
  return rawUrl(relPath).replace('/api/raw?', '/api/video?');
}

export function thumbUrl(relPath: string) {
  return `${BASE_URL}/api/thumbnail?path=${encodeURIComponent(relPath)}&token=${encodeURIComponent(TOKEN)}`;
}

async function req<T>(endpoint: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...init,
    headers: {
      'x-cloudspace-token': TOKEN,
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

export const api = {
  list: (view: string, path = '', q = '') =>
    req<{ items: any[] }>(`/api/files?view=${encodeURIComponent(view)}&path=${encodeURIComponent(path)}&q=${encodeURIComponent(q)}`),
  createFolder: (path: string, name: string) =>
    req('/api/folders', { method: 'POST', body: JSON.stringify({ path, name }) }),
  rename: (oldPath: string, newName: string) =>
    req('/api/rename', { method: 'POST', body: JSON.stringify({ oldPath, newName }) }),
  copy: (srcPath: string, destDir: string) =>
    req('/api/copy', { method: 'POST', body: JSON.stringify({ srcPath, destDir }) }),
  favorite: (relPath: string, isFavorite: boolean) =>
    req('/api/favorite', { method: 'POST', body: JSON.stringify({ relPath, isFavorite }) }),
  trash: (relPath: string) =>
    req('/api/trash', { method: 'POST', body: JSON.stringify({ relPath }) }),
  restore: (relPath: string) =>
    req('/api/restore', { method: 'POST', body: JSON.stringify({ relPath }) }),
  deletePermanent: (relPath: string) =>
    req(`/api/trash?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' }),
  storage: () => req<any>('/api/storage'),
  clearCache: () => req('/api/storage/clear-cache', { method: 'POST' }),
  uploadWithProgress: (file: File, targetPath: string, relativePath: string, conflict: string, onProgress: (pct: number) => void) => {
    const xhr = new XMLHttpRequest();
    const promise = new Promise<any>((resolve, reject) => {
      xhr.open('POST', `${BASE_URL}/api/upload`);
      xhr.setRequestHeader('x-cloudspace-token', TOKEN);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(xhr.responseText)));
      xhr.onerror = () => reject(new Error('Upload failed'));
      xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
      const fd = new FormData();
      fd.append('path', targetPath);
      fd.append('relativePath', relativePath);
      fd.append('conflict', conflict);
      fd.append('file', file);
      xhr.send(fd);
    });
    return { promise, cancel: () => xhr.abort() };
  },
};

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

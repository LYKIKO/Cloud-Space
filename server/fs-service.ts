import path from 'node:path';
import fs from 'node:fs';

export function entryName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(value)) {
    throw new Error('Enter a valid file or folder name.');
  }
  return value;
}

export function safeResolve(baseDir: string, relativePath: string): string {
  const normalized = relativePath.replace(/^[/\\]+/, '');
  const resolved = path.resolve(baseDir, normalized);
  const baseResolved = path.resolve(baseDir);
  if (!resolved.startsWith(baseResolved + path.sep) && resolved !== baseResolved) {
    throw new Error('Forbidden: path traversal detected');
  }
  return resolved;
}

export function getCategory(ext: string): 'image' | 'video' | 'document' | 'audio' | 'other' {
  const e = ext.toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.bmp'].includes(e)) return 'image';
  if (['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v', '.wmv', '.flv', '.mpg', '.mpeg', '.3gp', '.mts', '.m2ts'].includes(e)) return 'video';
  if (['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac'].includes(e)) return 'audio';
  if (['.pdf', '.txt', '.md', '.json', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.csv'].includes(e)) return 'document';
  return 'other';
}

export function walkDir(rootDir: string, currentDir = rootDir): Array<{ fullPath: string; relPath: string; stats: fs.Stats; isDirectory: boolean }> {
  const results: Array<{ fullPath: string; relPath: string; stats: fs.Stats; isDirectory: boolean }> = [];
  if (!fs.existsSync(currentDir)) return results;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    const stats = fs.statSync(fullPath);
    const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
    results.push({ fullPath, relPath, stats, isDirectory: entry.isDirectory() });
    if (entry.isDirectory()) {
      results.push(...walkDir(rootDir, fullPath));
    }
  }
  return results;
}

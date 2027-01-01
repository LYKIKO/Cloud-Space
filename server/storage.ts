import fs from 'node:fs';
import path from 'node:path';
import { getCategory, walkDir } from './fs-service';

export async function getDiskSpace(storagePath: string) {
  const { bsize, blocks, bavail } = await fs.promises.statfs(storagePath);
  return { free: bsize * bavail, size: bsize * blocks };
}

export async function getStorageSummary(storagePath: string) {
  const filesDir = path.join(storagePath, 'Files');
  const disk = await getDiskSpace(storagePath);
  const entries = walkDir(filesDir).filter((e) => !e.isDirectory);

  const categories = { image: 0, video: 0, document: 0, audio: 0, other: 0 };
  let usedBytes = 0;

  for (const item of entries) {
    const size = item.stats.size;
    usedBytes += size;
    const cat = getCategory(path.extname(item.fullPath));
    categories[cat] += size;
  }

  return {
    storagePath,
    totalDiskBytes: disk.size,
    freeDiskBytes: disk.free,
    cloudSpaceUsedBytes: usedBytes,
    lowSpaceWarning: disk.free < 5 * 1024 * 1024 * 1024, // < 5 GB
    categories,
  };
}

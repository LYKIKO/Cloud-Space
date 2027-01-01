import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import sharp from 'sharp';

export async function getOrCreateThumbnail(storagePath: string, fullFilePath: string): Promise<string | null> {
  const ext = path.extname(fullFilePath).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) return null;

  const stats = fs.statSync(fullFilePath);
  const hash = crypto.createHash('md5').update(`${fullFilePath}:${stats.mtimeMs}`).digest('hex');
  const thumbPath = path.join(storagePath, 'Thumbnails', `${hash}.webp`);

  if (!fs.existsSync(thumbPath)) {
    await sharp(fullFilePath)
      .resize(320, 320, { fit: 'cover' })
      .webp({ quality: 80 })
      .toFile(thumbPath);
  }
  return thumbPath;
}
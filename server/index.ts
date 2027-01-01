import express from 'express';
import http from 'node:http';
import { spawn } from 'node:child_process';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import mime from 'mime-types';
import { v4 as uuidv4 } from 'uuid';
import { initDatabase } from './db';
import { entryName, getCategory, safeResolve, walkDir } from './fs-service';
import { getOrCreateThumbnail } from './thumbnail';
import { getStorageSummary } from './storage';

let serverInstance: http.Server | null = null;

export function stopLocalServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!serverInstance) return resolve();
    serverInstance.close(() => {
      serverInstance = null;
      resolve();
    });
  });
}

export function startLocalServer(opts: { storagePath: string; token: string }): Promise<number> {
  const { storagePath, token } = opts;
  const filesRoot = path.join(storagePath, 'Files');
  const trashRoot = path.join(storagePath, 'Trash');
  const tempRoot = path.join(storagePath, 'Temp');
  const thumbsRoot = path.join(storagePath, 'Thumbnails');

  const db = initDatabase(storagePath);
  const app = express();

  app.use(cors({ origin: '*' }));
  app.use(express.json());

  // Security middleware: enforce token on all API routes
  app.use('/api', (req, res, next) => {
    const provided = req.headers['x-cloudspace-token'] || req.query.token;
    if (provided !== token) {
      return res.status(401).json({ error: 'Unauthorized local API request' });
    }
    next();
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, tempRoot),
      filename: (_req, file, cb) => cb(null, `${uuidv4()}-${file.originalname}`),
    }),
  });

  // List files for any view
  app.get('/api/files', (req, res) => {
    try {
      const view = String(req.query.view || 'all');
      const relDir = String(req.query.path || '');
      const search = String(req.query.q || '').toLowerCase();

      const metaRows = db.prepare('SELECT * FROM file_meta').all() as any[];
      const metaMap = new Map(metaRows.map((r) => [r.rel_path, r]));

      const mapEntry = (fullPath: string, relPath: string, stats: fs.Stats, isDirectory: boolean) => {
        const ext = isDirectory ? '' : path.extname(fullPath);
        const meta = metaMap.get(relPath);
        return {
          name: path.basename(fullPath),
          path: relPath,
          fullPath,
          isDirectory,
          size: isDirectory ? 0 : stats.size,
          modifiedAt: stats.mtime.toISOString(),
          ext,
          category: isDirectory ? 'folder' : getCategory(ext),
          mimeType: isDirectory ? 'inode/directory' : (mime.lookup(ext) || 'application/octet-stream'),
          isFavorite: Boolean(meta?.is_favorite),
          lastOpened: meta?.last_opened || null,
          trashedFrom: meta?.trashed_from || null,
        };
      };

      if (view === 'trash') {
        const items = fs.existsSync(trashRoot)
          ? fs.readdirSync(trashRoot).map((name) => {
              const fp = path.join(trashRoot, name);
              return mapEntry(fp, name, fs.statSync(fp), fs.statSync(fp).isDirectory());
            })
          : [];
        return res.json({ items });
      }

      if (search || ['recent', 'favorites', 'images', 'videos', 'documents', 'audio'].includes(view)) {
        let items = walkDir(filesRoot).map((e) => mapEntry(e.fullPath, e.relPath, e.stats, e.isDirectory));
        if (search) items = items.filter((i) => i.name.toLowerCase().includes(search));
        if (view === 'favorites') items = items.filter((i) => i.isFavorite);
        if (view === 'images') items = items.filter((i) => i.category === 'image');
        if (view === 'videos') items = items.filter((i) => i.category === 'video');
        if (view === 'documents') items = items.filter((i) => i.category === 'document');
        if (view === 'audio') items = items.filter((i) => i.category === 'audio');
        if (view === 'recent') {
          items = items
            .filter((i) => !i.isDirectory)
            .sort((a, b) => new Date(b.lastOpened || b.modifiedAt).getTime() - new Date(a.lastOpened || a.modifiedAt).getTime())
            .slice(0, 50);
        }
        return res.json({ items });
      }

      const target = safeResolve(filesRoot, relDir);
      if (!fs.existsSync(target)) return res.json({ items: [] });
      const items = fs.readdirSync(target).map((name) => {
        const fp = path.join(target, name);
        const rel = path.relative(filesRoot, fp).replace(/\\/g, '/');
        const st = fs.statSync(fp);
        return mapEntry(fp, rel, st, st.isDirectory());
      });
      res.json({ items });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Upload file with duplicate handling (replace | rename | skip)
  app.post('/api/upload', upload.single('file'), (req, res) => {
    try {
      const file = req.file;
      if (!file) return res.status(400).json({ error: 'No file received' });

      const targetRelDir = String(req.body.path || '');
      const conflictMode = String(req.body.conflict || 'rename'); // replace | rename | skip
      const destDir = safeResolve(filesRoot, targetRelDir);
      fs.mkdirSync(destDir, { recursive: true });

      let fileName = path.basename(req.body.relativePath || file.originalname);
      const subDir = path.dirname(req.body.relativePath || '');
      const finalDir = subDir && subDir !== '.' ? safeResolve(destDir, subDir) : destDir;
      fs.mkdirSync(finalDir, { recursive: true });

      let finalPath = path.join(finalDir, fileName);
      if (fs.existsSync(finalPath)) {
        if (conflictMode === 'skip') {
          fs.unlinkSync(file.path);
          return res.json({ ok: true, skipped: true });
        }
        if (conflictMode === 'rename') {
          const ext = path.extname(fileName);
          const base = path.basename(fileName, ext);
          let n = 1;
          while (fs.existsSync(path.join(finalDir, `${base} (${n})${ext}`))) n++;
          fileName = `${base} (${n})${ext}`;
          finalPath = path.join(finalDir, fileName);
        }
      }

      fs.renameSync(file.path, finalPath);
      const relPath = path.relative(filesRoot, finalPath).replace(/\\/g, '/');
      db.prepare(`INSERT OR REPLACE INTO file_meta (rel_path, last_opened) VALUES (?, ?)`).run(relPath, new Date().toISOString());
      res.json({ ok: true, relPath, name: fileName });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Create folder
  app.post('/api/folders', (req, res) => {
    try {
      const target = safeResolve(filesRoot, path.join(req.body.path || '', entryName(req.body.name)));
      if (fs.existsSync(target)) throw new Error('This name is already in use.');
      fs.mkdirSync(target);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Rename / Move
  app.post('/api/rename', (req, res) => {
    try {
      const src = safeResolve(filesRoot, req.body.oldPath);
      const dest = safeResolve(filesRoot, path.join(path.dirname(req.body.oldPath), entryName(req.body.newName)));
      if (src === filesRoot) throw new Error('Select a file or folder to rename.');
      if (fs.existsSync(dest) && path.relative(src, dest) !== '') throw new Error('This name is already in use.');
      fs.renameSync(src, dest);
      const newRel = path.relative(filesRoot, dest).replace(/\\/g, '/');
      db.prepare('UPDATE file_meta SET rel_path = ? WHERE rel_path = ?').run(newRel, req.body.oldPath);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Copy
  app.post('/api/copy', (req, res) => {
    try {
      const src = safeResolve(filesRoot, req.body.srcPath);
      const dir = safeResolve(filesRoot, req.body.destDir || '');
      if (src === filesRoot) throw new Error('Select a file or folder to copy.');
      const isFolder = fs.statSync(src).isDirectory();
      const relative = path.relative(src, dir);
      if (isFolder && !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..') {
        throw new Error('Cannot paste a folder inside itself.');
      }
      const ext = isFolder ? '' : path.extname(src);
      const stem = path.basename(src, ext);
      let dest = path.join(dir, path.basename(src));
      for (let n = 1; fs.existsSync(dest); n++) dest = path.join(dir, `${stem} (${n})${ext}`);
      fs.cpSync(src, dest, { recursive: true, force: false, errorOnExist: true });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Favorite toggle
  app.post('/api/favorite', (req, res) => {
    const { relPath, isFavorite } = req.body;
    db.prepare(`
      INSERT INTO file_meta (rel_path, is_favorite) VALUES (?, ?)
      ON CONFLICT(rel_path) DO UPDATE SET is_favorite = excluded.is_favorite
    `).run(relPath, isFavorite ? 1 : 0);
    res.json({ ok: true });
  });

  // Move to Trash
  app.post('/api/trash', (req, res) => {
    try {
      const src = safeResolve(filesRoot, req.body.relPath);
      if (src === filesRoot) throw new Error('Select a file or folder to move to Trash.');
      let timestamp = Date.now();
      let trashName = `${timestamp}__${path.basename(src)}`;
      while (fs.existsSync(path.join(trashRoot, trashName))) trashName = `${++timestamp}__${path.basename(src)}`;
      fs.renameSync(src, path.join(trashRoot, trashName));
      db.prepare(`
        INSERT INTO file_meta (rel_path, trashed_from, trashed_at) VALUES (?, ?, ?)
        ON CONFLICT(rel_path) DO UPDATE SET trashed_from = excluded.trashed_from, trashed_at = excluded.trashed_at
      `).run(trashName, req.body.relPath, new Date().toISOString());
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Restore from Trash
  app.post('/api/restore', (req, res) => {
    try {
      const trashName = req.body.relPath;
      const src = safeResolve(trashRoot, trashName);
      const meta = db.prepare('SELECT trashed_from FROM file_meta WHERE rel_path = ?').get(trashName) as any;
      const destRel = meta?.trashed_from || trashName.replace(/^\d+__/, '');
      const dest = safeResolve(filesRoot, destRel);
      if (fs.existsSync(dest)) throw new Error('The original location is occupied. Rename the existing item first.');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(src, dest);
      db.prepare('DELETE FROM file_meta WHERE rel_path = ?').run(trashName);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Permanent delete
  app.delete('/api/trash', (req, res) => {
    try {
      const target = safeResolve(trashRoot, String(req.query.path || ''));
      if (target === trashRoot) throw new Error('Select a specific item to delete.');
      fs.rmSync(target, { recursive: true, force: true });
      db.prepare('DELETE FROM file_meta WHERE rel_path = ?').run(req.query.path);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Thumbnail endpoint
  app.get('/api/thumbnail', async (req, res) => {
    try {
      const fullPath = safeResolve(filesRoot, String(req.query.path || ''));
      const thumb = await getOrCreateThumbnail(storagePath, fullPath);
      if (!thumb) return res.status(404).end();
      res.sendFile(thumb);
    } catch {
      res.status(404).end();
    }
  });

  // Only transcode when the native player fails. Never modify the stored file.
  let converter: ReturnType<typeof spawn> | undefined;
  app.get('/api/video', (req, res) => {
    const file = fs.realpathSync(safeResolve(filesRoot, String(req.query.path || '')));
    if (!file.startsWith(fs.realpathSync(filesRoot) + path.sep) ||
        getCategory(path.extname(file)) !== 'video' || !fs.statSync(file).isFile()) {
      res.sendStatus(400);
      return;
    }
    const binary = path.join(process.resourcesPath, 'video', 'ffmpeg.exe');
    converter?.kill();
    const child = spawn(process.defaultApp ? path.resolve(__dirname, '../../node_modules/ffmpeg-static/ffmpeg.exe') : binary, [
      '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file',
      '-format_whitelist', 'mov,matroska,webm,avi,asf,flv,mpeg,mpegts',
      '-i', file, '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'scale=min(1280\\,iw):-2',
      '-c:v', 'libvpx', '-pix_fmt', 'yuv420p', '-deadline', 'realtime', '-cpu-used', '6',
      '-threads', '4', '-b:v', '2M', '-c:a', 'libopus', '-f', 'webm', 'pipe:1'
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    converter = child;
    res.set({ 'Content-Type': 'video/webm', 'Cache-Control': 'no-store', 'Accept-Ranges': 'none' });
    child.on('error', () => res.destroy());
    child.on('close', () => { if (converter === child) converter = undefined; });
    res.on('close', () => child.kill());
    child.stdout.pipe(res);
  });

  // Stream / download raw file
  app.get('/api/raw', (req, res) => {
    try {
      const rel = String(req.query.path || '');
      const fullPath = safeResolve(filesRoot, rel);
      db.prepare(`
        INSERT INTO file_meta (rel_path, last_opened) VALUES (?, ?)
        ON CONFLICT(rel_path) DO UPDATE SET last_opened = excluded.last_opened
      `).run(rel, new Date().toISOString());

      if (req.query.download === '1') {
        return res.download(fullPath);
      }
      if (getCategory(path.extname(fullPath)) === 'video') {
        res.set('Cache-Control', 'no-store');
        if (/\.(mp4|m4v)$/i.test(fullPath)) res.type('video/mp4');
      }
      res.sendFile(fullPath, { acceptRanges: true });
    } catch (err: any) {
      res.status(404).json({ error: err.message });
    }
  });

  // Storage stats & cache clear
  app.get('/api/storage', async (_req, res) => {
    try {
      res.json(await getStorageSummary(storagePath));
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/storage/clear-cache', (_req, res) => {
    fs.rmSync(thumbsRoot, { recursive: true, force: true });
    fs.mkdirSync(thumbsRoot, { recursive: true });
    res.json({ ok: true });
  });

  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      serverInstance = server;
      const addr = server.address() as { port: number };
      resolve(addr.port);
    });
    server.once('close', () => db.close());
    server.once('error', (error) => {
      if (!server.listening && db.open) db.close();
      reject(error);
    });
  });
}

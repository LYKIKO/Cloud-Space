import Database from 'better-sqlite3';
import path from 'node:path';

export interface FileMeta {
  rel_path: string;
  is_favorite: number;
  last_opened: string | null;
  trashed_from: string | null;
  trashed_at: string | null;
}

export function initDatabase(storagePath: string) {
  const dbPath = path.join(storagePath, 'Database', 'cloudspace.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS file_meta (
      rel_path TEXT PRIMARY KEY,
      is_favorite INTEGER DEFAULT 0,
      last_opened TEXT,
      trashed_from TEXT,
      trashed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_favorite ON file_meta(is_favorite);
    CREATE INDEX IF NOT EXISTS idx_last_opened ON file_meta(last_opened);
  `);
  return db;
}
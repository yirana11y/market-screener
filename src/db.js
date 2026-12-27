import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DB_PATH = process.env.MS_DB || 'D:/WORKSPACE/Data/market-screener/screener.db';
let db;
export function open(path = DB_PATH) {
  if (db && path === DB_PATH) return db;
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const d = new DatabaseSync(path);
  d.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS kr_listing (
      source TEXT NOT NULL, symbol TEXT NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, baseline INTEGER NOT NULL DEFAULT 0, delisted_at INTEGER,
      PRIMARY KEY (source, symbol));
    CREATE TABLE IF NOT EXISTS kr_run (ts INTEGER NOT NULL, source TEXT NOT NULL, count INTEGER NOT NULL, is_baseline INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS signal (
      id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, symbol TEXT NOT NULL,
      price REAL NOT NULL, ratio REAL, chg_win REAL, vol_win REAL, params TEXT,
      fwd_4h REAL, fwd_12h REAL, fwd_24h REAL, UNIQUE(kind, symbol, ts));
    CREATE INDEX IF NOT EXISTS ix_signal_ts ON signal(ts);
    CREATE TABLE IF NOT EXISTS kr_vol (ts INTEGER NOT NULL, source TEXT NOT NULL, symbol TEXT NOT NULL, vol_krw REAL NOT NULL, price_krw REAL, chg24 REAL, PRIMARY KEY(ts, source, symbol));
    CREATE INDEX IF NOT EXISTS ix_krvol_sym ON kr_vol(source, symbol, ts);
  `);
  if (path === DB_PATH) db = d;
  return d;
}

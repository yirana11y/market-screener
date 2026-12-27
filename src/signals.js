import { klines, pool } from './binance.js';

const KINDS = ['flat', 'whipsaw', 'up', 'down'];
export function migrate(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(signal)').all().map(c => c.name));
  for (const h of ['4h', '12h', '24h']) if (!cols.has('ex_' + h)) db.exec('ALTER TABLE signal ADD COLUMN ex_' + h + ' REAL');
  db.exec("UPDATE signal SET kind='flat' WHERE kind='accum'");
}

export function record(db, scanResult) {
  migrate(db);
  const ins = db.prepare('INSERT OR IGNORE INTO signal(ts,kind,symbol,price,ratio,chg_win,vol_win,params) VALUES(?,?,?,?,?,?,?,?)');
  let n = 0;
  for (const kind of KINDS) for (const r of scanResult[kind] || []) {
    n += Number(ins.run(r.closeTime, kind, r.symbol, r.price, r.ratio, r.chg, r.volWin, JSON.stringify(scanResult.params)).changes);
  }
  return n;
}

/** Fill forward returns (close vs signal price) and excess vs BTC over the same horizon. */
export async function fillForward(db, now = Date.now()) {
  migrate(db);
  const rows = db.prepare('SELECT id,ts,symbol,price FROM signal WHERE (fwd_4h IS NULL AND ts<=?) OR (fwd_12h IS NULL AND ts<=?) OR (fwd_24h IS NULL AND ts<=?)')
    .all(now - 4 * 3600_000, now - 12 * 3600_000, now - 24 * 3600_000);
  const btcCache = new Map();
  const btcAt = ts => { if (!btcCache.has(ts)) btcCache.set(ts, klines('BTCUSDT', { limit: 25, startTime: ts }).catch(() => null)); return btcCache.get(ts); };
  let filled = 0;
  await pool(rows, 8, async r => {
    const [k, b] = await Promise.all([klines(r.symbol + 'USDT', { limit: 25, startTime: r.ts }), btcAt(r.ts)]);
    if (!Array.isArray(k)) return;
    const ret = (arr, h, base) => { const c = arr?.[h - 1]; return c && +c[6] + 1 <= now ? (+c[4] - base) / base * 100 : null; };
    const bBase = Array.isArray(b) && b[0] ? +b[0][1] : null;
    const upd = [];
    for (const h of [4, 12, 24]) {
      const f = ret(k, h, r.price), bf = bBase ? ret(b, h, bBase) : null;
      upd.push(f, f != null && bf != null ? f - bf : null);
    }
    db.prepare('UPDATE signal SET fwd_4h=COALESCE(fwd_4h,?), ex_4h=COALESCE(ex_4h,?), fwd_12h=COALESCE(fwd_12h,?), ex_12h=COALESCE(ex_12h,?), fwd_24h=COALESCE(fwd_24h,?), ex_24h=COALESCE(ex_24h,?) WHERE id=?').run(...upd, r.id);
    filled++;
  });
  return { checked: rows.length, filled };
}

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
/** Per kind & horizon: size of move (abs), direction (up share), and excess vs BTC. */
export function report(db) {
  migrate(db);
  const out = { kinds: {} };
  for (const kind of KINDS) {
    out.kinds[kind] = {};
    for (const h of ['4h', '12h', '24h']) {
      const rs = db.prepare('SELECT fwd_' + h + ' f, ex_' + h + ' e FROM signal WHERE kind=? AND fwd_' + h + ' IS NOT NULL').all(kind);
      const f = rs.map(r => r.f), e = rs.map(r => r.e).filter(x => x != null);
      out.kinds[kind][h] = { n: f.length, absMove: mean(f.map(Math.abs)), upShare: f.length ? f.filter(x => x > 0).length / f.length : null, mean: mean(f), excessBtc: mean(e) };
    }
  }
  out.total = db.prepare('SELECT COUNT(*) n FROM signal').get().n;
  return out;
}

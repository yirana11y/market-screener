import { getJson } from './net.js';
import { open } from './db.js';
import { tickers, tradfi } from './binance.js';

/** Fetch current Korean state: { upbit: Map<sym,{vol,price,chg}>, bithumb: ... }. A source that fails is omitted. */
export async function fetchKr() {
  const out = {}, errors = {};
  await Promise.all([
    getJson('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW').then(a => {
      if (!Array.isArray(a) || !a.length) throw new Error('empty');
      out.upbit = new Map(a.map(x => [x.market.replace(/^KRW-/, ''), { vol: +x.acc_trade_price_24h, price: +x.trade_price, chg: +x.signed_change_rate * 100 }]));
    }).catch(e => { errors.upbit = e.message; }),
    getJson('https://api.bithumb.com/public/ticker/ALL_KRW').then(j => {
      if (j?.status !== '0000' || !j.data) throw new Error('status ' + j?.status);
      out.bithumb = new Map(Object.entries(j.data).filter(([k, v]) => k !== 'date' && v && typeof v === 'object')
        .map(([s, v]) => [s, { vol: +v.acc_trade_value_24H, price: +v.closing_price, chg: +v.fluctate_rate_24H }]));
    }).catch(e => { errors.bithumb = e.message; }),
  ]);
  return { ...out, errors };
}

/** Binance multiplier prefixes (1000PEPE -> PEPE). */
export function krBase(sym) { const m = /^(1000000|1000|1M)(?=[A-Z])/.exec(sym || ''); return m ? sym.slice(m[0].length) : sym; }

/**
 * Record a snapshot and diff against stored state. Pure DB logic, testable with a fake `state`.
 * First ever run for a source is a BASELINE: nothing is reported as new.
 * A snapshot with < 50% of the previous active count is treated as an API fault and not applied.
 */
export function applySnapshot(db, state, now = Date.now()) {
  const result = { newListings: [], delisted: [], baseline: [], skipped: [], ts: now };
  for (const source of ['upbit', 'bithumb']) {
    const cur = state[source];
    if (!cur) { result.skipped.push({ source, reason: state.errors?.[source] || 'no data' }); continue; }
    const prev = db.prepare('SELECT symbol FROM kr_listing WHERE source=? AND active=1').all(source).map(r => r.symbol);
    const hasRun = db.prepare('SELECT 1 FROM kr_run WHERE source=? LIMIT 1').get(source);
    if (hasRun && prev.length >= 20 && cur.size < prev.length * 0.5) { result.skipped.push({ source, reason: `suspicious count ${cur.size} vs ${prev.length}` }); continue; }
    const isBaseline = !hasRun;
    db.exec('BEGIN');
    try {
      const known = new Set(db.prepare('SELECT symbol FROM kr_listing WHERE source=?').all(source).map(r => r.symbol));
      const ins = db.prepare('INSERT INTO kr_listing(source,symbol,first_seen,last_seen,active,baseline) VALUES(?,?,?,?,1,?)');
      const upd = db.prepare('UPDATE kr_listing SET last_seen=?, active=1, delisted_at=NULL WHERE source=? AND symbol=?');
      for (const sym of cur.keys()) {
        if (!known.has(sym)) { ins.run(source, sym, now, now, isBaseline ? 1 : 0); if (!isBaseline) result.newListings.push({ source, symbol: sym }); }
        else upd.run(now, source, sym);
      }
      if (isBaseline) result.baseline.push({ source, count: cur.size });
      for (const sym of prev) if (!cur.has(sym)) { db.prepare('UPDATE kr_listing SET active=0, delisted_at=? WHERE source=? AND symbol=?').run(now, source, sym); result.delisted.push({ source, symbol: sym }); }
      const iv = db.prepare('INSERT OR REPLACE INTO kr_vol(ts,source,symbol,vol_krw,price_krw,chg24) VALUES(?,?,?,?,?,?)');
      for (const [sym, v] of cur) if (v.vol > 0) iv.run(now, source, sym, v.vol, v.price, v.chg);
      db.prepare('INSERT INTO kr_run(ts,source,count,is_baseline) VALUES(?,?,?,?)').run(now, source, cur.size, isBaseline ? 1 : 0);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return result;
}

/** Volume surge: latest 24h KRW turnover vs median of earlier snapshots (needs >= minHist snapshots over the last 7d). */
export function volSurge(db, now = Date.now(), { minHist = 6, minVolKrw = 3e9, minRatio = 2 } = {}) {
  const since = now - 7 * 86400_000;
  const latest = db.prepare('SELECT MAX(ts) t FROM kr_vol').get().t;
  if (!latest) return { history: 0, rows: [] };
  const nSnap = db.prepare('SELECT COUNT(DISTINCT ts) n FROM kr_vol WHERE ts>=? AND ts<?').get(since, latest).n;
  if (nSnap < minHist) return { history: nSnap, need: minHist, rows: [] };
  const cur = db.prepare('SELECT source,symbol,vol_krw,price_krw,chg24 FROM kr_vol WHERE ts=?').all(latest);
  const hist = db.prepare('SELECT vol_krw FROM kr_vol WHERE source=? AND symbol=? AND ts>=? AND ts<? ORDER BY vol_krw').all;
  const rows = [];
  for (const c of cur) {
    if (c.vol_krw < minVolKrw) continue;
    const h = db.prepare('SELECT vol_krw FROM kr_vol WHERE source=? AND symbol=? AND ts>=? AND ts<? ORDER BY vol_krw').all(c.source, c.symbol, since, latest);
    if (h.length < minHist) continue;
    const med = h[Math.floor(h.length / 2)].vol_krw;
    const ratio = med > 0 ? c.vol_krw / med : null;
    if (ratio && ratio >= minRatio) rows.push({ ...c, median: med, ratio });
  }
  return { history: nSnap, rows: rows.sort((a, b) => b.ratio - a.ratio) };
}

/** Binance perps (crypto, >$1M) not listed on any Korean exchange. */
export async function pending(state, minVol = 1e6) {
  const [tick, tf] = await Promise.all([tickers(), tradfi()]);
  const kr = new Set([...(state.upbit?.keys() || []), ...(state.bithumb?.keys() || [])]);
  if (!kr.size) return [];
  return tick.filter(t => !tf.set.has(t.symbol) && +t.quoteVolume >= minVol)
    .map(t => ({ sym: t.symbol.replace(/USDT$/, ''), vol: +t.quoteVolume, chg: +t.priceChangePercent, price: +t.lastPrice }))
    .filter(x => !kr.has(x.sym) && !kr.has(krBase(x.sym))).sort((a, b) => b.vol - a.vol);
}

export function recentNew(db, hours = 72, now = Date.now()) {
  return db.prepare('SELECT source,symbol,first_seen FROM kr_listing WHERE baseline=0 AND first_seen>=? ORDER BY first_seen DESC').all(now - hours * 3600_000);
}

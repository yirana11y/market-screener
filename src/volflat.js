import { tickers, tradfi, klines, pool } from './binance.js';

export const DEFAULTS = { win: 4, base: 20, min: 1.6, flat: 2, range: 4, minRange: 0, top: 100 };
// kinds: flat=放量盤整, whipsaw=收盤持平但窗口內大幅擺盪, up/down=放量且已有方向。
// 放量只代表波動，不代表方向；flat 不等於「會漲」。

/** Pure: evaluate closed 1h klines for one symbol. k = raw Binance kline arrays, last element must be CLOSED. */
export function evaluate(k, p = DEFAULTS) {
  const need = p.win + p.base;
  if (!Array.isArray(k) || k.length < need) return null;
  const closed = k.slice(-need);
  const recent = closed.slice(-p.win), base = closed.slice(0, p.base);
  const rv = recent.reduce((s, x) => s + (+x[7] || 0), 0);
  const bv = base.reduce((s, x) => s + (+x[7] || 0), 0);
  const expected = (bv / base.length) * p.win;
  if (!(expected > 0) || !(rv > 0)) return null;
  const open = +recent[0][1], last = +recent[recent.length - 1][4];
  if (!(open > 0)) return null;
  const hi = Math.max(...recent.map(x => +x[2])), lo = Math.min(...recent.map(x => +x[3]));
  const chg = (last - open) / open * 100;
  const rangePct = (hi - lo) / open * 100;
  let signal;
  if (Math.abs(chg) > p.flat) signal = chg > 0 ? 'up' : 'down';
  else signal = rangePct <= p.range ? 'flat' : 'whipsaw';
  return { price: last, ratio: rv / expected, chg, rangePct, volWin: rv, signal, closeTime: +recent[recent.length - 1][6] + 1 };
}

export async function scan(opts = {}) {
  const p = { ...DEFAULTS, ...opts };
  const [tick, tf] = await Promise.all([tickers(), tradfi()]);
  const top = tick.filter(t => !tf.set.has(t.symbol)).sort((a, b) => +b.quoteVolume - +a.quoteVolume).slice(0, p.top);
  const need = p.win + p.base;
  const res = await pool(top, 12, async t => {
    const k = await klines(t.symbol, { limit: need + 1 });
    if (!Array.isArray(k) || k.length < need + 1) return null;
    const ev = evaluate(k.slice(0, -1), p); // drop the in-progress candle
    return ev && { symbol: t.symbol.replace(/USDT$/, ''), chg24h: +t.priceChangePercent, vol24h: +t.quoteVolume, ...ev };
  });
  const rows = res.filter(Boolean);
  const hit = rows.filter(r => r.ratio >= p.min && r.rangePct >= p.minRange).sort((a, b) => b.ratio - a.ratio);
  return {
    ts: Date.now(), params: p, scanned: rows.length, requested: top.length,
    flat: hit.filter(r => r.signal === 'flat'),
    whipsaw: hit.filter(r => r.signal === 'whipsaw'),
    up: hit.filter(r => r.signal === 'up'),
    down: hit.filter(r => r.signal === 'down'),
  };
}

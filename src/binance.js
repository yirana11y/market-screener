import { getJson, pool } from './net.js';
const FAPI = 'https://fapi.binance.com';

let _tf = { ts: 0, set: null, types: null };
/** Non-crypto perps: { set:Set<symbol>, types:Map<symbol,underlyingType> }. Falls back to last cache. */
export async function tradfi() {
  if (_tf.set && Date.now() - _tf.ts < 3600_000) return _tf;
  try {
    const d = await getJson(`${FAPI}/fapi/v1/exchangeInfo`, { timeout: 10000 });
    if (!Array.isArray(d?.symbols)) throw new Error('exchangeInfo malformed');
    const set = new Set(), types = new Map();
    for (const s of d.symbols) if (s.underlyingType && s.underlyingType !== 'COIN') { set.add(s.symbol); types.set(s.symbol, s.underlyingType); }
    _tf = { ts: Date.now(), set, types };
  } catch (e) { if (!_tf.set) throw e; }
  return _tf;
}
export async function tickers() {
  const t = await getJson(`${FAPI}/fapi/v1/ticker/24hr`, { timeout: 10000 });
  if (!Array.isArray(t)) throw new Error('ticker malformed');
  return t.filter(x => x.symbol?.endsWith('USDT') && !x.symbol.includes('_'));
}
export async function funding() {
  const t = await getJson(`${FAPI}/fapi/v1/premiumIndex`, { timeout: 10000 });
  return new Map((Array.isArray(t) ? t : []).map(x => [x.symbol, { rate: +x.lastFundingRate, mark: +x.markPrice }]));
}
/** 1h klines. Returns raw arrays. */
export function klines(symbol, { interval = '1h', limit = 50, startTime } = {}) {
  const q = new URLSearchParams({ symbol, interval, limit: String(limit) });
  if (startTime) q.set('startTime', String(startTime));
  return getJson(`${FAPI}/fapi/v1/klines?${q}`, { timeout: 8000 });
}
export { pool };

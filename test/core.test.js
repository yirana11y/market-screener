import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, DEFAULTS } from '../src/volflat.js';
import { open } from '../src/db.js';
import { applySnapshot, krBase, volSurge } from '../src/kr.js';

// kline: [openTime, open, high, low, close, vol, closeTime, quoteVol]
const k = (i, o, h, l, c, qv) => [i * 3600e3, o, h, l, c, 0, (i + 1) * 3600e3 - 1, qv];
const series = (recent) => [...Array.from({ length: 20 }, (_, i) => k(i, 100, 101, 99, 100, 1000)), ...recent.map((r, j) => k(20 + j, ...r))];

test('accumulation: 2x volume, flat price, tight range', () => {
  const r = evaluate(series([[100, 100.5, 99.8, 100.2, 2000], [100.2, 100.6, 99.9, 100.1, 2000], [100.1, 100.4, 99.8, 100, 2000], [100, 100.5, 99.7, 100.3, 2000]]));
  assert.equal(r.signal, 'flat'); assert.ok(Math.abs(r.ratio - 2) < 1e-9);
});
test('whipsaw: ends flat but swung wide is NOT accumulation', () => {
  const r = evaluate(series([[100, 110, 99, 105, 2000], [105, 108, 95, 96, 2000], [96, 101, 94, 99, 2000], [99, 103, 98, 100.5, 2000]]));
  assert.equal(r.signal, 'whipsaw');
});
test('directional move is up/down', () => {
  const r = evaluate(series([[100, 103, 100, 102, 2000], [102, 105, 102, 104, 2000], [104, 106, 103, 105, 2000], [105, 108, 105, 107, 2000]]));
  assert.equal(r.signal, 'up');
});
test('insufficient data / zero volume -> null', () => {
  assert.equal(evaluate([]), null);
  assert.equal(evaluate(series([[100, 100, 100, 100, 0], [100, 100, 100, 100, 0], [100, 100, 100, 100, 0], [100, 100, 100, 100, 0]])), null);
});
test('krBase strips multiplier prefixes', () => {
  assert.equal(krBase('1000PEPE'), 'PEPE'); assert.equal(krBase('1MBABYDOGE'), 'BABYDOGE'); assert.equal(krBase('1INCH'), '1INCH');
});

const mk = (syms) => new Map(syms.map(s => [s, { vol: 5e9, price: 1, chg: 0 }]));
const many = n => Array.from({ length: n }, (_, i) => 'C' + i);
test('kr: first run is baseline, later new listing detected, delisting detected', () => {
  const db = open(':memory:');
  let r = applySnapshot(db, { upbit: mk(many(50)), errors: {} }, 1000);
  assert.equal(r.newListings.length, 0); assert.equal(r.baseline.length, 1);
  r = applySnapshot(db, { upbit: mk([...many(50), 'NEWCOIN']), errors: {} }, 2000);
  assert.deepEqual(r.newListings, [{ source: 'upbit', symbol: 'NEWCOIN' }]);
  r = applySnapshot(db, { upbit: mk([...many(49), 'NEWCOIN']), errors: {} }, 3000);
  assert.deepEqual(r.delisted, [{ source: 'upbit', symbol: 'C49' }]);
});
test('kr: truncated API response is skipped, not treated as mass delisting', () => {
  const db = open(':memory:');
  applySnapshot(db, { upbit: mk(many(100)), errors: {} }, 1000);
  const r = applySnapshot(db, { upbit: mk(many(10)), errors: {} }, 2000);
  assert.ok(r.skipped.some(s => s.source === 'upbit' && /suspicious/.test(s.reason))); assert.equal(r.delisted.length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM kr_listing WHERE active=1').get().n, 100);
});
test('kr: failed source is skipped without touching state', () => {
  const db = open(':memory:');
  const r = applySnapshot(db, { bithumb: mk(many(30)), errors: { upbit: 'HTTP 500' } }, 1000);
  assert.equal(r.skipped[0].source, 'upbit');
});
test('volSurge needs history, then flags a 3x day', () => {
  const db = open(':memory:');
  const now = 10 * 86400e3;
  for (let i = 0; i < 8; i++) applySnapshot(db, { upbit: new Map([...many(30).map(s => [s, { vol: 5e9, price: 1, chg: 0 }]), ['HOT', { vol: i === 7 ? 3e10 : 1e10, price: 1, chg: 5 }]]), errors: {} }, now - (8 - i) * 3600e3);
  const s = volSurge(db, now);
  assert.equal(s.rows[0].symbol, 'HOT'); assert.ok(s.rows[0].ratio > 2.9);
  const db2 = open(':memory:'); applySnapshot(db2, { upbit: mk(many(30)), errors: {} }, now - 1000);
  assert.ok(volSurge(db2, now).need);
});

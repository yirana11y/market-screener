const C = { r: '\x1b[31m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', d: '\x1b[2m', b: '\x1b[1m', x: '\x1b[0m' };
export const col = (c, s) => process.env.NO_COLOR || !process.stdout.isTTY ? String(s) : C[c] + s + C.x;
export const pct = (v, d = 2) => v == null || !isFinite(v) ? '--' : (v > 0 ? '+' : '') + v.toFixed(d) + '%';
export const pctc = v => col(v > 0 ? 'g' : v < 0 ? 'r' : 'd', pct(v).padStart(8));
export const usd = v => v == null ? '--' : v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : v.toFixed(0);
export const krw = v => v >= 1e12 ? (v / 1e12).toFixed(2) + '兆' : v >= 1e8 ? (v / 1e8).toFixed(0) + '億' : String(Math.round(v));
export const t = ms => new Date(ms).toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' });
export const head = s => col('b', col('c', `\n■ ${s}`));
export const pad = (s, n) => String(s).padEnd(n);

import { col, pctc, pct, usd, krw, t, head, pad } from './fmt.js';

export function renderScan(r, n = 15) {
  const p = r.params;
  const L = [head(`放量盤整（近${p.win}h 量比≥${p.min}，漲跌±${p.flat}%，振幅≤${p.range}%${p.minRange ? '，且振幅≥' + p.minRange + '%' : ''}）  掃描 ${r.scanned}/${r.requested}`)];
  L.push(col('d', '  ※ 放量只代表波動變大，不代表方向；盤整不等於會漲'));
  const row = x => `  ${pad(x.symbol, 10)} 量比 ${col('y', x.ratio.toFixed(2).padStart(5))}  窗口 ${pctc(x.chg)}  振幅 ${pct(x.rangePct, 1).padStart(6)}  24h ${pctc(x.chg24h)}  成交 ${usd(x.vol24h).padStart(7)}`;
  if (!r.flat.length) L.push(col('d', '  （目前沒有符合條件的幣）')); else r.flat.slice(0, n).forEach(x => L.push(row(x)));
  if (r.whipsaw.length) L.push(col('d', `  — 收在平盤但窗口內大幅擺盪：${r.whipsaw.slice(0, 8).map(x => x.symbol + '(' + x.rangePct.toFixed(1) + '%)').join(' ')}`));
  const mv = [...r.up, ...r.down].sort((a, b) => b.ratio - a.ratio);
  if (mv.length) L.push(col('d', `  — 放量且已走出方向：${mv.slice(0, 8).map(x => x.symbol + (x.chg > 0 ? '↑' : '↓') + Math.abs(x.chg).toFixed(1) + '%').join(' ')}`));
  return L.join('\n');
}
export function renderTf(r) {
  const L = [head(`代幣化股票/商品永續 Top ${r.rows.length}（共 ${r.total} 檔，佔合約成交額 ${(r.tfShare * 100).toFixed(1)}%）`)];
  r.rows.forEach((x, i) => L.push(`  ${String(i + 1).padStart(2)} ${pad(x.symbol, 10)} ${pad(x.type || '', 4)} 24h ${pctc(x.chg24h)}  成交 ${usd(x.vol24h).padStart(7)}  資金費 ${x.funding == null ? '--' : pct(x.funding * 100, 4).padStart(9)}`));
  return L.join('\n');
}
export function renderKr(k) {
  const L = [head('韓所上幣 / 放量')];
  for (const b of k.snap.baseline) L.push(col('y', `  ${b.source} 首次快照（${b.count} 檔）已建立基準，之後的差異才算「新上」`));
  for (const s of k.snap.skipped) L.push(col('r', `  ⚠ ${s.source} 略過：${s.reason}`));
  for (const n of k.snap.newListings) L.push(col('g', `  🆕 本次偵測到新上：${n.source} ${n.symbol}`));
  for (const n of k.snap.delisted) L.push(col('r', `  ✖ 下架/消失：${n.source} ${n.symbol}`));
  if (k.recent.length) { L.push(col('b', '  近 72h 新上：')); k.recent.forEach(x => L.push(`    ${x.source} ${pad(x.symbol, 8)} ${t(x.first_seen)}`)); }
  else L.push(col('d', '  近 72h 無新上紀錄'));
  const s = k.surge;
  if (s.need) L.push(col('d', `  放量偵測需累積歷史快照：${s.history}/${s.need}（每次 collect 一筆）`));
  else { L.push(col('b', '  韓所 24h 成交額放量（對比 7 日中位數）：')); if (!s.rows.length) L.push(col('d', '    無')); s.rows.slice(0, 10).forEach(x => L.push(`    ${pad(x.source, 8)} ${pad(x.symbol, 8)} ×${x.ratio.toFixed(1)}  成交 ${krw(x.vol_krw)}  24h ${pctc(x.chg24)}`)); }
  if (k.pending?.length) L.push(col('d', `  Binance 有、韓所沒有（成交額前 8）：${k.pending.slice(0, 8).map(x => x.sym).join(' ')}`));
  return L.join('\n');
}
export function renderReport(r) {
  const N = { flat: '放量盤整', whipsaw: '擺盪', up: '放量上漲', down: '放量下跌' };
  const L = [head(`信號回測（累計 ${r.total} 筆）— 看三件事：波動幅度、方向偏向、是否贏過 BTC；樣本少時不具統計意義`)];
  for (const [kind, hs] of Object.entries(r.kinds)) for (const [h, v] of Object.entries(hs)) if (v.n) L.push(`  ${pad(N[kind], 6)} ${pad(h, 4)} n=${String(v.n).padStart(4)}  平均波動 ${pct(v.absMove).padStart(7)}  上漲占比 ${(v.upShare * 100).toFixed(0).padStart(3)}%  平均報酬 ${pct(v.mean)}  扣BTC ${pct(v.excessBtc)}`);
  if (L.length === 1) L.push(col('d', '  尚無已滿 4 小時的信號，等累積後再看'));
  return L.join('\n');
}

#!/usr/bin/env node
import { open } from './db.js';
import { scan } from './volflat.js';
import { tradfiTop } from './tradfi.js';
import { fetchKr, applySnapshot, volSurge, pending, recentNew } from './kr.js';
import { record, fillForward, report } from './signals.js';
import { renderScan, renderTf, renderKr, renderReport } from './render.js';
import { t, col } from './fmt.js';

const [cmd = 'help', ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.filter(a => a.startsWith('--')).map(a => { const [k, v = 'true'] = a.slice(2).split('='); return [k, v]; }));
const json = flags.json === 'true';
const num = k => flags[k] != null ? +flags[k] : undefined;
const scanOpts = Object.fromEntries(['win', 'base', 'min', 'flat', 'range', 'minRange', 'top'].map(k => [k, num(k)]).filter(([, v]) => v != null));

async function doScan(db) { const r = await scan(scanOpts); r.recorded = record(db, r); return r; }
async function doKr(db) {
  const state = await fetchKr();
  const snap = applySnapshot(db, state);
  const pend = await pending(state).catch(() => []);
  return { snap, recent: recentNew(db), surge: volSurge(db), pending: pend, errors: state.errors };
}
const out = (data, text) => console.log(json ? JSON.stringify(data, (k, v) => v instanceof Map ? [...v] : v, 2) : text);

const HELP = `market-screener (ms)
  scan        放量盤整掃描（--win --base --min --flat --range --minRange --top；會記錄信號）
  tf          代幣化股票/商品永續成交額排行
  kr          韓所快照：新上、下架、放量（每次執行即存一筆快照）
  status      一次輸出以上全部（給聊天即時查詢用）
  collect     排程用：scan + kr + 補算信號後續報酬，輸出一行摘要
  backtest    補算並顯示信號後續 4/12/24h 報酬
  watch       終端即時儀表板（--interval=60 秒；Ctrl+C 離開）
  加 --json 輸出 JSON。資料庫：${process.env.MS_DB || 'D:/WORKSPACE/Data/market-screener/screener.db'}`;

async function main() {
  const db = open();
  switch (cmd) {
    case 'scan': { const r = await doScan(db); return out(r, renderScan(r)); }
    case 'tf': { const r = await tradfiTop(num('n') || 15); return out(r, renderTf(r)); }
    case 'kr': { const r = await doKr(db); return out(r, renderKr(r)); }
    case 'status': {
      const [s, f, k] = await Promise.allSettled([doScan(db), tradfiTop(), doKr(db)]);
      const parts = [s, f, k].map((p, i) => p.status === 'fulfilled' ? [renderScan, renderTf, renderKr][i](p.value) : col('r', `\n⚠ ${['scan', 'tf', 'kr'][i]} 失敗：${p.reason?.message}`));
      if (json) return console.log(JSON.stringify({ scan: s.value, tf: f.value, kr: k.value, errors: [s, f, k].filter(p => p.status === 'rejected').map(p => p.reason.message) }, (k, v) => v instanceof Map ? [...v] : v, 2));
      return console.log(`市場快照 ${t(Date.now())}` + parts.join('\n'));
    }
    case 'collect': {
      const [s, k] = await Promise.allSettled([doScan(db), doKr(db)]);
      const bt = await fillForward(db).catch(e => ({ error: e.message }));
      const line = { ts: new Date().toISOString(), flat: s.value?.flat.length ?? null, newSignals: s.value?.recorded ?? null, krNew: k.value?.snap.newListings.length ?? null, krSkipped: k.value?.snap.skipped.length ?? null, backtest: bt, errors: [s, k].filter(p => p.status === 'rejected').map(p => p.reason.message) };
      console.log(JSON.stringify(line)); return;
    }
    case 'backtest': { const bt = await fillForward(db); const r = report(db); return out({ fill: bt, ...r }, `補算 ${bt.filled}/${bt.checked}` + renderReport(r)); }
    case 'watch': {
      const every = (num('interval') || 60) * 1000;
      for (;;) {
        let txt;
        try { const [s, f, k] = await Promise.all([doScan(db), tradfiTop(10), doKr(db)]); txt = `market-screener  ${t(Date.now())}  每 ${every / 1000}s 更新  Ctrl+C 離開` + renderScan(s, 10) + renderTf(f) + renderKr(k); }
        catch (e) { txt = col('r', '更新失敗：' + e.message); }
        process.stdout.write('\x1b[2J\x1b[H' + txt + '\n');
        await new Promise(r => setTimeout(r, every));
      }
    }
    default: console.log(HELP);
  }
}
main().catch(e => { console.error(col('r', 'error: ' + e.message)); process.exit(1); });

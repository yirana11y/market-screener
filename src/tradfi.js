import { tickers, tradfi, funding } from './binance.js';
const LABEL = { EQUITY: '美股', HK_EQUITY: '港股', KR_EQUITY: '韓股', CN_EQUITY: 'A股', COMMODITY: '商品', INDEX: '指數', PREMARKET: '盤前' };

export async function tradfiTop(n = 15) {
  const [tick, tf, fund] = await Promise.all([tickers(), tradfi(), funding().catch(() => new Map())]);
  const all = tick.filter(t => tf.set.has(t.symbol)).map(t => ({
    symbol: t.symbol.replace(/USDT$/, ''), type: LABEL[tf.types.get(t.symbol)] || tf.types.get(t.symbol),
    price: +t.lastPrice, chg24h: +t.priceChangePercent, vol24h: +t.quoteVolume, trades: +t.count,
    funding: fund.get(t.symbol)?.rate ?? null,
  })).filter(x => x.vol24h > 0).sort((a, b) => b.vol24h - a.vol24h);
  const cryptoVol = tick.filter(t => !tf.set.has(t.symbol)).reduce((s, t) => s + (+t.quoteVolume || 0), 0);
  const tfVol = all.reduce((s, x) => s + x.vol24h, 0);
  return { ts: Date.now(), total: all.length, tfShare: tfVol / (tfVol + cryptoVol), rows: all.slice(0, n) };
}

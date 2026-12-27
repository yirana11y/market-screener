export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) market-screener/0.1';
export async function getJson(url, { timeout = 8000, retries = 1 } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
      if (!r.ok) throw new Error(`HTTP ${r.status} ${url.split('?')[0]}`);
      return await r.json();
    } catch (e) { last = e; if (i < retries) await new Promise(r => setTimeout(r, 400 * (i + 1))); }
  }
  throw last;
}
export async function pool(items, size, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch { out[k] = null; } }
  }));
  return out;
}

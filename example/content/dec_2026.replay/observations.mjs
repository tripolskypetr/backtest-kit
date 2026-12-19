export const tickers = new Map([["BTCUSDT", "BTC-USD"], ["ETHUSDT", "ETH-USD"]]);
export const minute = 60_000;

export async function capture(symbol, key, request = fetch, now = Date.now) {
  if (!tickers.has(symbol) || !key) throw Error("Set ALPHAI_API_KEY and choose BTCUSDT or ETHUSDT");
  const url = new URL("https://api.alphai.io/api/news/");
  url.searchParams.set("symbol", tickers.get(symbol));
  url.searchParams.set("page_size", "20");
  const response = await request(url, {
    headers: { Authorization: "Bearer " + key },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw Error("News HTTP " + response.status);
  const { results } = await response.json();
  const received = new Date(now()).toISOString();
  return results.map(({ original, story_id }) => ({
    symbol, uid: original.uid, story: story_id ?? original.uid,
    published: original.time_published, received,
  }));
}

// One event per story per market. A later revision cannot rewrite the first observation.
export function firstBars(rows, symbol) {
  const events = new Map();
  const articles = new Set();
  const chronological = rows.filter(row => row.symbol === symbol)
    .sort((a, b) => Date.parse(a.received) - Date.parse(b.received));
  for (const { uid, story, published, received } of chronological) {
    const visible = Math.max(Date.parse(published), Date.parse(received));
    if (!uid || !story || !Number.isFinite(visible)) throw Error("Invalid observation");
    if (articles.has(uid)) continue;
    articles.add(uid);
    const bar = (Math.floor(visible / minute) + 1) * minute;
    events.set(story, Math.min(events.get(story) ?? Infinity, bar));
  }
  return new Set(events.values());
}

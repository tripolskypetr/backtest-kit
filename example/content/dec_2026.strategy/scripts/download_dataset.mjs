import { appendFile, mkdir } from "node:fs/promises";

const key = process.env.ALPHAI_API_KEY?.trim();
if (!key) throw Error("Set ALPHAI_API_KEY before downloading observations.");

const directory = new URL("../local/", import.meta.url);
await mkdir(directory, { recursive: true });
const file = new URL("observations.jsonl", directory);

let added = 0;
for (const [symbol, ticker] of [["BTCUSDT", "BTC-USD"], ["ETHUSDT", "ETH-USD"]]) {
  const url = new URL("https://api.alphai.io/api/news/");
  url.searchParams.set("symbol", ticker);
  url.searchParams.set("page_size", "20");
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + key },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw Error(symbol + " news HTTP " + response.status);
  const { results } = await response.json();
  const received = new Date().toISOString();
  const rows = results.map(({ original, story_id }) => {
    const { uid, time_published: published } = original;
    if (!uid || !Number.isFinite(Date.parse(published))) {
      throw Error("Invalid news item for " + symbol);
    }
    return JSON.stringify({ symbol, uid, story: story_id ?? uid, published, received });
  });
  if (rows.length) await appendFile(file, rows.join("\n") + "\n");
  added += rows.length;
  console.log(symbol, rows.length, "observations at", received);
}

if (added === 0) {
  console.warn("No new observations. The local dataset is unchanged.");
  process.exitCode = 1;
}

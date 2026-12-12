// Rebuilds assets/btc-crowd.2026-11.json from the AssetFeed API.
// Usage: ASSETFEED_API_KEY=... node scripts/fetch-crowd.mjs
// The free key comes from https://assetfeed.com/market-data/api
import { writeFile } from "node:fs/promises";

const BASE_URL = "https://api.assetfeed.com/api/v2/get_chart_data";
const FROM = "2026-10-01";
const TO = "2026-11-30";
// the API keeps 365 days of mention and sentiment history
const HISTORY_DAYS = 365;

const apiKey = process.env.ASSETFEED_API_KEY;
if (!apiKey) {
  throw new Error("Set ASSETFEED_API_KEY first");
}

const fetchSeries = async (kind) => {
  const query = new URLSearchParams({
    class: "crypto",
    identifier: "BTC",
    kind,
    days: String(HISTORY_DAYS),
  });
  const response = await fetch(`${BASE_URL}?${query}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) {
    throw new Error(`AssetFeed answered HTTP ${response.status} for ${kind}`);
  }
  const payload = await response.json();
  const series = payload?.data?.series;
  if (!payload.success || !Array.isArray(series)) {
    throw new Error(`AssetFeed returned no series for ${kind}`);
  }
  return series.filter(({ date }) => date >= FROM && date <= TO);
};

const [mentions, index] = await Promise.all([
  fetchSeries("mentions"),
  fetchSeries("index"),
]);

const asLines = (series) =>
  "[\n" + series.map((point) => "  " + JSON.stringify(point)).join(",\n") + "\n ]";

await writeFile(
  new URL("../assets/btc-crowd.2026-11.json", import.meta.url),
  [
    "{",
    ` "source": "https://assetfeed.com/market-data/api",`,
    ` "class": "crypto",`,
    ` "identifier": "BTC",`,
    ` "granularity": "daily (UTC days)",`,
    ` "mentions": ${asLines(mentions)},`,
    ` "index": ${asLines(index)}`,
    "}",
    "",
  ].join("\n"),
);
console.log(`saved ${mentions.length} mention days and ${index.length} index days`);

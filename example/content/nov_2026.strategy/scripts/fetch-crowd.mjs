// Fetches the BTC crowd data the strategy runs on and saves it to assets/btc-crowd.json (not committed).
// The committed November file is left as it is.
// Usage: ASSETFEED_API_KEY=... node scripts/fetch-crowd.mjs
// ASSETFEED_DAYS sets the window: 7 (default), 14, 30, 90, 180 or 365, if your key includes it.
// A key comes from https://assetfeed.com/market-data/api?utm_source=github&utm_medium=pr&utm_campaign=integrations&utm_content=backtest-kit
import { writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const BASE_URL = "https://api.assetfeed.com/api/v2/get_chart_data";
const WINDOWS = ["7", "14", "30", "90", "180", "365"];
const DATA_FILE = fileURLToPath(new URL("../assets/btc-crowd.json", import.meta.url));

/** What the API said and what to do about it. */
const explain = async (response, days) => {
  const error = (await response.json().catch(() => null))?.error;
  const status = response.status;
  if (status === 401) {
    return "the API key was not accepted, check ASSETFEED_API_KEY.";
  }
  if (status === 403) {
    if (error?.code !== "tier_restricted") {
      return "this account cannot use the data right now, check it at assetfeed.com.";
    }
    return days === "7"
      ? "this key does not include this data, check it at assetfeed.com."
      : "this key does not include that many days, set ASSETFEED_DAYS to 7 or leave it unset.";
  }
  if (status === 429 && ["rate_limited", "too_many_invalid_keys"].includes(error?.code)) {
    return "too many requests in a short time, try again later.";
  }
  if (status === 402 || status === 429) {
    const when = error?.resets_at ? `after ${String(error.resets_at).slice(0, 10)}` : "later";
    return `this key has no requests left for now. Try again ${when}.`;
  }
  if (status === 422) {
    return "the API did not accept this request (HTTP 422).";
  }
  return `the API answered HTTP ${status}, try again later.`;
};

class Refused extends Error {}

export const fetchCrowd = async ({ env = process.env, fetchImpl = fetch, now = new Date(), file = DATA_FILE } = {}) => {
  const fail = (message) => ({ ok: false, message: `AssetFeed: ${message}` });
  const apiKey = env.ASSETFEED_API_KEY;
  if (!apiKey) {
    return fail("set ASSETFEED_API_KEY first.");
  }
  const days = env.ASSETFEED_DAYS?.trim() || "7";
  if (!WINDOWS.includes(days)) {
    return fail("ASSETFEED_DAYS must be 7, 14, 30, 90, 180 or 365.");
  }
  const today = now.toISOString().slice(0, 10);

  const fetchSeries = async (kind) => {
    const query = new URLSearchParams({ class: "crypto", identifier: "BTC", kind, days });
    const response = await fetchImpl(`${BASE_URL}?${query}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!response.ok) {
      throw new Refused(await explain(response, days));
    }
    const payload = await response.json();
    const series = payload?.data?.series;
    if (!payload?.success || !Array.isArray(series)) {
      throw new Refused("the answer had no data in it, try again later.");
    }
    // today's UTC day is not over yet
    return series.filter(({ date }) => date < today);
  };

  let mentions, index;
  try {
    // one after the other: if the first is refused, the second is not sent
    mentions = await fetchSeries("mentions");
    index = await fetchSeries("index");
  } catch (error) {
    return fail(error instanceof Refused ? error.message : "could not reach the API, try again later.");
  }

  const indexDays = new Set(index.map(({ date }) => date));
  const shared = mentions.map(({ date }) => date).filter((date) => indexDays.has(date)).sort();
  // a forecast needs 3 earlier days to compare against
  if (shared.length < 4) {
    return fail("not enough days of data arrived, nothing was saved. Try again later.");
  }

  const asLines = (series) =>
    "[\n" + series.map((point) => "  " + JSON.stringify(point)).join(",\n") + "\n ]";
  await writeFile(
    file,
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
  return {
    ok: true,
    message: `AssetFeed: saved ${shared.length} days, ${shared[0]} to ${shared[shared.length - 1]}, to assets/btc-crowd.json`,
  };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ok, message } = await fetchCrowd();
  (ok ? console.log : console.error)(message);
  process.exitCode = ok ? 0 : 1;
}

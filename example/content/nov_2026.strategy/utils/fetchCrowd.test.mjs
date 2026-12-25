import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchCrowd } from "../scripts/fetch-crowd.mjs";

const NOW = new Date("2026-12-25T12:00:00Z");

// 7 days ending the day before yesterday
const WEEK = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${17 + i}`, value: 40 + i }));

const reply = (status, body) => new Response(JSON.stringify(body), { status });

const run = async ({ env = {}, answer = () => reply(200, { success: true, data: { series: WEEK } }) } = {}) => {
  const calls = [];
  const file = join(mkdtempSync(join(tmpdir(), "crowd-")), "btc-crowd.json");
  const result = await fetchCrowd({
    env: { ASSETFEED_API_KEY: "test-key", ...env },
    now: NOW,
    file,
    fetchImpl: async (url, options) => {
      calls.push({ url: new URL(url), options });
      return answer(new URL(url));
    },
  });
  return { ...result, calls, file };
};

test("asks for 7 days by default and saves what arrived", async () => {
  const { ok, message, calls, file } = await run();
  assert.equal(ok, true);
  assert.deepEqual(calls.map((call) => call.url.searchParams.get("kind")).sort(), ["index", "mentions"]);
  assert.ok(calls.every((call) => call.url.searchParams.get("days") === "7"));
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-key");
  const saved = JSON.parse(readFileSync(file, "utf-8"));
  assert.deepEqual(saved.mentions, WEEK);
  assert.deepEqual(saved.index, WEEK);
  assert.match(message, /2026-12-17 to 2026-12-23/);
});

test("ASSETFEED_DAYS raises the window", async () => {
  const { ok, calls } = await run({ env: { ASSETFEED_DAYS: "365" } });
  assert.equal(ok, true);
  assert.ok(calls.every((call) => call.url.searchParams.get("days") === "365"));
});

test("a window the API does not have is refused before any request", async () => {
  const { ok, message, calls } = await run({ env: { ASSETFEED_DAYS: "60" } });
  assert.equal(ok, false);
  assert.equal(calls.length, 0);
  assert.match(message, /ASSETFEED_DAYS must be 7, 14, 30, 90, 180 or 365/);
});

test("without a key nothing is requested", async () => {
  const { ok, message, calls } = await run({ env: { ASSETFEED_API_KEY: "" } });
  assert.equal(ok, false);
  assert.equal(calls.length, 0);
  assert.match(message, /set ASSETFEED_API_KEY/);
});

test("today's unfinished point is not saved", async () => {
  const series = [...WEEK, { date: "2026-12-25", value: 1 }];
  const { file } = await run({ answer: () => reply(200, { success: true, data: { series } }) });
  assert.deepEqual(JSON.parse(readFileSync(file, "utf-8")).mentions, WEEK);
});

const refusals = [
  [401, { error: { code: "invalid_api_key" } }, {}, /the API key was not accepted, check ASSETFEED_API_KEY/],
  [403, { error: { code: "tier_restricted" } }, { ASSETFEED_DAYS: "90" }, /does not include that many days, set ASSETFEED_DAYS to 7/],
  [403, { error: { code: "tier_restricted" } }, {}, /does not include this data/],
  [403, { error: "account_blocked" }, {}, /this account cannot use the data right now/],
  [402, { error: { code: "payment_required" } }, {}, /no requests left for now\. Try again later/],
  [429, { error: { code: "credits_exhausted", resets_at: "2027-01-01T00:00:00Z" } }, {}, /no requests left for now\. Try again after 2027-01-01/],
  [429, { error: { code: "rate_limited" } }, {}, /too many requests in a short time/],
  [422, { error: { code: "unavailable" } }, {}, /did not accept this request \(HTTP 422\)/],
  [503, {}, {}, /HTTP 503, try again later/],
];

for (const [status, body, env, expected] of refusals) {
  test(`HTTP ${status} ${JSON.stringify(body)} ${env.ASSETFEED_DAYS ?? ""} is explained`, async () => {
    const { ok, message, file } = await run({ env, answer: () => reply(status, body) });
    assert.equal(ok, false);
    assert.match(message, /^AssetFeed: /);
    assert.match(message, expected);
    assert.equal(existsSync(file), false);
  });
}

test("an empty answer does not overwrite saved data", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "crowd-")), "btc-crowd.json");
  writeFileSync(file, "old");
  const { ok, message } = await fetchCrowd({
    env: { ASSETFEED_API_KEY: "test-key" },
    now: NOW,
    file,
    fetchImpl: async () => reply(200, { success: true, data: { series: [] } }),
  });
  assert.equal(ok, false);
  assert.match(message, /not enough days/);
  assert.equal(readFileSync(file, "utf-8"), "old");
});

test("a network failure is a message, not a stack trace", async () => {
  const { ok, message } = await run({
    answer: () => {
      throw new TypeError("fetch failed");
    },
  });
  assert.equal(ok, false);
  assert.match(message, /could not reach the API, try again later/);
});

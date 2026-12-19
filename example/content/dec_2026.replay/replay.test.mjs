import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { capture, firstBars } from "./observations.mjs";

const btc = "BTCUSDT";
const row = { symbol: btc, uid: "a", story: "s1",
  published: "2026-12-18T19:47:00Z", received: "2026-12-18T20:55:52Z" };

test("a revision and a reprint cannot trigger another entry", () => {
  const later = { ...row, received: "2026-12-18T21:02:55Z" };
  const bars = firstBars([{ ...later, story: "revised" }, { ...later, uid: "b" }, row], btc);
  assert.equal(bars.has(Date.parse("2026-12-18T20:00:00Z")), false);
  assert.deepEqual([...bars], [Date.parse("2026-12-18T20:56:00Z")]);
});

test("both timestamps must strictly precede the bar", () => {
  const rows = [{ ...row, published: "2026-12-18T21:00:00Z" }];
  assert.deepEqual([...firstBars(rows, btc)], [Date.parse("2026-12-18T21:01:00Z")]);
  assert.equal(firstBars(rows, "ETHUSDT").size, 0);
});

test("stamp after reading the response and keep only replay fields", async () => {
  let read = false;
  const results = [{ original: { uid: "a", time_published: row.published, title: "omitted" }, story_id: "s1" }];
  const rows = await capture(btc, "dummy", async (url, options) => {
    assert.equal(url.searchParams.get("symbol"), "BTC-USD");
    assert.equal(options.headers.Authorization, "Bearer dummy");
    return { ok: true, json: async () => { read = true; return { results }; } };
  }, () => {
    assert.ok(read);
    return Date.parse(row.received);
  });
  assert.deepEqual(rows, [{ ...row, received: "2026-12-18T20:55:52.000Z" }]);
});

test("HTTP errors never look like an empty page", async () => {
  await assert.rejects(capture(btc, "dummy", async () => new Response(null, { status: 429 })), /429/);
});

for (const [market, bar] of [[btc, "20:56"], ["ETHUSDT", "20:58"]]) {
  test(market + " opens and closes exactly once", () => {
    const script = fileURLToPath(new URL("./replay.mjs", import.meta.url));
    const output = execFileSync(process.execPath, [script, market], { encoding: "utf8" });
    assert.deepEqual(output.trim().split(/\r?\n/), [
      market + " 2026-12-18T" + bar + ":00.000Z first eligible bar", "opened", "closed",
    ]);
  });
}

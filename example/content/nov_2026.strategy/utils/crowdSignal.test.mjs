import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// crowdSignal.ts is plain TypeScript with no imports: compile it in memory so the test needs no extra tooling
const { outputText } = ts.transpileModule(
  readFileSync(new URL("./crowdSignal.ts", import.meta.url), "utf-8"),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } },
);
const { getCrowdForecast, getLastFinishedDay } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);

const days = (from, values) =>
  values.map((value, i) => ({
    date: new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10),
    value,
  }));

// 14 days of 100 mentions (2026-11-01 .. 2026-11-14), then the day under test
const snapshot = (index, mentions) => ({
  mentions: [...days("2026-11-01", Array(14).fill(100)), { date: "2026-11-15", value: mentions }],
  index: [...days("2026-11-01", Array(14).fill(50)), { date: "2026-11-15", value: index }],
});

test("the last finished day is the previous UTC day", () => {
  assert.equal(getLastFinishedDay(new Date("2026-11-16T00:00:00Z")), "2026-11-15");
  assert.equal(getLastFinishedDay(new Date("2026-11-16T23:59:00Z")), "2026-11-15");
});

test("sentiment follows the index with a neutral band", () => {
  const when = new Date("2026-11-16T10:00:00Z");
  assert.equal(getCrowdForecast(snapshot(55, 150), when)?.sentiment, "bullish");
  assert.equal(getCrowdForecast(snapshot(54, 150), when)?.sentiment, "neutral");
  assert.equal(getCrowdForecast(snapshot(46, 150), when)?.sentiment, "neutral");
  assert.equal(getCrowdForecast(snapshot(45, 150), when)?.sentiment, "bearish");
});

test("a quiet day is not reliable, a busy day is", () => {
  const when = new Date("2026-11-16T10:00:00Z");
  assert.equal(getCrowdForecast(snapshot(30, 99), when)?.confidence, "not_reliable");
  assert.equal(getCrowdForecast(snapshot(30, 100), when)?.confidence, "reliable");
});

test("today's point is never used, even when the snapshot has it", () => {
  const data = snapshot(30, 150);
  data.index.push({ date: "2026-11-16", value: 90 });
  data.mentions.push({ date: "2026-11-16", value: 9999 });
  const forecast = getCrowdForecast(data, new Date("2026-11-16T10:00:00Z"));
  assert.equal(forecast?.date, "2026-11-15");
  assert.equal(forecast?.sentiment, "bearish");
});

test("returns null when the last finished day is missing", () => {
  assert.equal(getCrowdForecast(snapshot(30, 150), new Date("2026-11-18T10:00:00Z")), null);
});

test("too little history makes the day not reliable", () => {
  const short = {
    mentions: [...days("2026-11-10", Array(5).fill(100)), { date: "2026-11-15", value: 500 }],
    index: [{ date: "2026-11-15", value: 30 }],
  };
  const forecast = getCrowdForecast(short, new Date("2026-11-16T10:00:00Z"));
  assert.equal(forecast?.confidence, "not_reliable");
  assert.equal(forecast?.baselineMentions, null);
});

test("the baseline is the median of the 14 days before, not the mean", () => {
  const data = snapshot(30, 120);
  data.mentions[0].value = 100000; // one huge day must not lift the baseline
  assert.equal(getCrowdForecast(data, new Date("2026-11-16T10:00:00Z"))?.baselineMentions, 100);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// crowdSignal.ts is plain TypeScript with no imports: compile it in memory so the test needs no extra tooling
const { outputText } = ts.transpileModule(
  readFileSync(new URL("./crowdSignal.ts", import.meta.url), "utf-8"),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } },
);
const { getCrowdForecast, getLastFinishedDay, getFrameRange, pickDataFile } = await import(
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
    mentions: [...days("2026-11-13", Array(2).fill(100)), { date: "2026-11-15", value: 500 }],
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

// what a fetch of the last 7 days looks like: it ends the day before yesterday
const week = () => ({
  mentions: days("2026-12-17", [100, 110, 90, 120, 130, 80, 140]),
  index: days("2026-12-17", [50, 50, 50, 30, 60, 30, 70]),
});
const NOW = new Date("2026-12-25T12:00:00Z");

test("7 days of history are enough for a reliable forecast", () => {
  const forecast = getCrowdForecast(week(), new Date("2026-12-21T10:00:00Z"));
  assert.equal(forecast?.date, "2026-12-20");
  assert.equal(forecast?.baselineMentions, 100);
  assert.equal(forecast?.confidence, "reliable");
  assert.equal(forecast?.sentiment, "bearish");
});

const range = (data, now = NOW) => {
  const frame = getFrameRange(data, now);
  return frame && [frame.startDate.toISOString(), frame.endDate.toISOString()];
};

test("the frame follows freshly fetched data", () => {
  assert.deepEqual(range(week()), ["2026-12-21T00:00:00.000Z", "2026-12-24T23:59:59.000Z"]);
});

test("the frame never reaches into today", () => {
  const data = { mentions: days("2026-12-18", Array(7).fill(1)), index: days("2026-12-18", Array(7).fill(50)) };
  assert.deepEqual(range(data), ["2026-12-22T00:00:00.000Z", "2026-12-24T23:59:59.000Z"]);
});

test("November 2026 is used when the data reaches back far enough", () => {
  const data = { mentions: days("2026-10-01", Array(84).fill(1)), index: days("2026-10-01", Array(84).fill(50)) };
  assert.deepEqual(range(data), ["2026-11-01T00:00:00.000Z", "2026-11-30T23:59:59.000Z"]);
});

test("a day missing from one series does not count towards the frame", () => {
  const data = week();
  data.index.splice(1, 1);
  assert.equal(range(data)?.[0], "2026-12-22T00:00:00.000Z");
});

test("too few days give no frame", () => {
  const data = { mentions: days("2026-12-21", [1, 2, 3]), index: days("2026-12-21", [50, 50, 50]) };
  assert.equal(range(data), null);
});

test("without fetched data the committed November file is used", () => {
  assert.equal(pickDataFile(() => false), "./assets/btc-crowd.2026-11.json");
});

test("fetched data is used when it is there", () => {
  assert.equal(pickDataFile((file) => file === "./assets/btc-crowd.json"), "./assets/btc-crowd.json");
});

test("the committed file gives the November frame", () => {
  const data = JSON.parse(readFileSync(new URL("../assets/btc-crowd.2026-11.json", import.meta.url), "utf-8"));
  assert.deepEqual(range(data), ["2026-11-01T00:00:00.000Z", "2026-11-30T23:59:59.000Z"]);
});

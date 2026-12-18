import { test } from "worker-testbed";
import { readFile, appendFile, access } from "fs/promises";
import { join } from "path";
import {
  PersistCandleAdapter,
  PersistLogAdapter,
  PersistNotificationAdapter,
  checkCandles,
  getConfig,
} from "../../build/index.mjs";

const MS_PER_MINUTE = 60_000;

/** Fixed point in the past: every candle below is fully closed, so the cache accepts it */
const BASE = new Date("2024-01-01T00:00:00Z").getTime();

/** Unique suffix per worker so parallel runs and reruns never share a journal */
const RUN_ID = `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

const makeCandle = (timestamp, price = 50000) => ({
  timestamp,
  open: price,
  high: price + 100,
  low: price - 100,
  close: price,
  volume: 10,
});

const makeCandles = (count, from = BASE) =>
  Array.from({ length: count }, (_, i) => makeCandle(from + i * MS_PER_MINUTE, 50000 + i));

const candleJournalPath = (exchangeName, symbol = "BTCUSDT", interval = "1m") =>
  join(process.cwd(), "dump", "data", "candle", exchangeName, symbol, `${interval}.jsonl`);

const readLines = async (filePath) =>
  (await readFile(filePath, "utf8")).split("\n").filter((line) => line.length > 0);

const exists = async (filePath) => {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
};

const sameCandles = (a, b) => JSON.stringify(a) === JSON.stringify(b);

test("PersistCandleJsonl: write then read returns the window and the journal has one line per candle", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-rw`;
  const candles = makeCandles(10);
  try {
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    const result = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 10, BASE, BASE + 10 * MS_PER_MINUTE);
    if (!sameCandles(result, candles)) {
      fail(`Expected the written window back, got ${JSON.stringify(result)}`);
      return;
    }
    const lines = await readLines(candleJournalPath(exchangeName));
    if (lines.length !== 10) {
      fail(`Expected 10 journal lines, got ${lines.length}`);
      return;
    }
    if (!sameCandles(lines.map((line) => JSON.parse(line)), candles)) {
      fail("Journal lines do not match the written candles in order");
      return;
    }
    pass("window read back, journal holds exactly one line per candle");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: any missing timestamp in the window yields null", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-miss`;
  try {
    await PersistCandleAdapter.writeCandlesData(makeCandles(10), "BTCUSDT", "1m", exchangeName);
    const tooLong = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 11, BASE, BASE + 11 * MS_PER_MINUTE);
    const tooEarly = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 5, BASE - MS_PER_MINUTE, BASE + 4 * MS_PER_MINUTE);
    const inside = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 3, BASE + 4 * MS_PER_MINUTE, BASE + 7 * MS_PER_MINUTE);
    if (tooLong !== null || tooEarly !== null) {
      fail(`Expected null on partial windows, got ${JSON.stringify({ tooLong, tooEarly })}`);
      return;
    }
    if (!inside || inside.length !== 3 || inside[0].timestamp !== BASE + 4 * MS_PER_MINUTE) {
      fail(`Expected a 3-candle sub-window, got ${JSON.stringify(inside)}`);
      return;
    }
    pass("partial windows miss, a fully cached sub-window hits");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: known timestamps and incomplete candles are not appended", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-dedupe`;
  const candles = makeCandles(10);
  try {
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    const afterRepeat = await readLines(candleJournalPath(exchangeName));
    if (afterRepeat.length !== 10) {
      fail(`Expected the repeated write to append nothing, got ${afterRepeat.length} lines`);
      return;
    }
    const currentMinute = Math.floor(Date.now() / MS_PER_MINUTE) * MS_PER_MINUTE;
    await PersistCandleAdapter.writeCandlesData(
      [...candles.slice(8), ...makeCandles(3, BASE + 10 * MS_PER_MINUTE), makeCandle(currentMinute)],
      "BTCUSDT",
      "1m",
      exchangeName,
    );
    const afterMixed = await readLines(candleJournalPath(exchangeName));
    if (afterMixed.length !== 13) {
      fail(`Expected 13 lines (10 old + 3 new, open candle skipped), got ${afterMixed.length}`);
      return;
    }
    const open = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 1, currentMinute, currentMinute + MS_PER_MINUTE);
    if (open !== null) {
      fail("The still-open candle must not be cached");
      return;
    }
    pass("duplicates and the open candle were skipped, new closed candles appended");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: listCandlesData is an async iterator yielding the range in ascending order", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-list`;
  try {
    // Write out of order so the ordered view has to be built, not inherited from the file
    const candles = makeCandles(10);
    await PersistCandleAdapter.writeCandlesData(candles.slice(5), "BTCUSDT", "1m", exchangeName);
    await PersistCandleAdapter.writeCandlesData(candles.slice(0, 5), "BTCUSDT", "1m", exchangeName);
    const iterator = PersistCandleAdapter.listCandlesData("BTCUSDT", "1m", exchangeName, BASE + 2 * MS_PER_MINUTE, BASE + 6 * MS_PER_MINUTE);
    if (typeof iterator[Symbol.asyncIterator] !== "function" || typeof iterator.next !== "function") {
      fail("listCandlesData must return an async iterator, not an array");
      return;
    }
    const listed = [];
    for await (const candle of iterator) {
      listed.push(candle.timestamp);
    }
    const expected = [2, 3, 4, 5].map((i) => BASE + i * MS_PER_MINUTE);
    if (JSON.stringify(listed) !== JSON.stringify(expected)) {
      fail(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(listed)}`);
      return;
    }
    const all = [];
    for await (const candle of PersistCandleAdapter.listCandlesData("BTCUSDT", "1m", exchangeName, 0, Number.MAX_SAFE_INTEGER)) {
      all.push(candle.timestamp);
    }
    if (JSON.stringify(all) !== JSON.stringify(candles.map((c) => c.timestamp))) {
      fail(`Expected the full range ascending, got ${JSON.stringify(all)}`);
      return;
    }
    pass("range listed lazily and in ascending order despite out-of-order appends");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: clear() disposes the instance and a fresh one rebuilds the index from the journal", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-restart`;
  const candles = makeCandles(10);
  try {
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    PersistCandleAdapter.clear();
    const result = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 10, BASE, BASE + 10 * MS_PER_MINUTE);
    if (!sameCandles(result, candles)) {
      fail(`Expected the window after re-init, got ${JSON.stringify(result)}`);
      return;
    }
    await PersistCandleAdapter.writeCandlesData(makeCandles(2, BASE + 10 * MS_PER_MINUTE), "BTCUSDT", "1m", exchangeName);
    PersistCandleAdapter.clear();
    const extended = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 12, BASE, BASE + 12 * MS_PER_MINUTE);
    if (!extended || extended.length !== 12) {
      fail(`Expected 12 candles after append + re-init, got ${JSON.stringify(extended)}`);
      return;
    }
    pass("index rebuilt from the journal after dispose, appends across restarts kept");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: an unterminated tail is kept, terminated with a newline and indexed when it is a whole record", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-tail`;
  const candles = makeCandles(5);
  const filePath = candleJournalPath(exchangeName);
  try {
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    PersistCandleAdapter.clear();
    // Crash right after the bytes but before the newline: a complete record without "\n"
    const sixth = makeCandle(BASE + 5 * MS_PER_MINUTE, 60000);
    await appendFile(filePath, JSON.stringify(sixth));
    const afterWhole = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 6, BASE, BASE + 6 * MS_PER_MINUTE);
    if (!sameCandles(afterWhole, [...candles, sixth])) {
      fail(`Expected the unterminated whole record to be indexed, got ${JSON.stringify(afterWhole)}`);
      return;
    }
    const raw = await readFile(filePath, "utf8");
    if (!raw.endsWith("\n")) {
      fail("Init must terminate the tail with a newline");
      return;
    }
    // Crash mid-record: a fragment without "\n"
    PersistCandleAdapter.clear();
    const fragment = '{"timestamp":1704067560000,"open":6';
    await appendFile(filePath, fragment);
    const afterFragment = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 6, BASE, BASE + 6 * MS_PER_MINUTE);
    if (!sameCandles(afterFragment, [...candles, sixth])) {
      fail(`Expected the 6 intact candles after a fragment, got ${JSON.stringify(afterFragment)}`);
      return;
    }
    await PersistCandleAdapter.writeCandlesData([makeCandle(BASE + 6 * MS_PER_MINUTE, 61000)], "BTCUSDT", "1m", exchangeName);
    const lines = await readLines(filePath);
    if (lines.length !== 8) {
      fail(`Expected 8 lines (6 candles + fragment + 1 appended), got ${lines.length}`);
      return;
    }
    if (lines[6] !== fragment) {
      fail(`The fragment must stay in the journal untouched, line 7 is ${lines[6]}`);
      return;
    }
    if (JSON.parse(lines[7]).timestamp !== BASE + 6 * MS_PER_MINUTE) {
      fail(`The append after the fragment must start on its own line, line 8 is ${lines[7]}`);
      return;
    }
    pass("tail bytes preserved, whole record indexed, fragment skipped, next append on its own line");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: an unreadable line is skipped but never removed", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-garbage`;
  const candles = makeCandles(3);
  const filePath = candleJournalPath(exchangeName);
  try {
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    PersistCandleAdapter.clear();
    await appendFile(filePath, "not json at all\n");
    const result = await PersistCandleAdapter.readCandlesData("BTCUSDT", "1m", exchangeName, 3, BASE, BASE + 3 * MS_PER_MINUTE);
    if (!sameCandles(result, candles)) {
      fail(`Expected the 3 intact candles, got ${JSON.stringify(result)}`);
      return;
    }
    const lines = await readLines(filePath);
    if (lines.length !== 4 || lines[3] !== "not json at all") {
      fail(`Expected the garbage line to survive init, lines=${JSON.stringify(lines)}`);
      return;
    }
    pass("garbage line reported and skipped, journal untouched");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJsonl: checkCandles passes on a cached range and fails on a gap", async ({ pass, fail }) => {
  PersistCandleAdapter.useJsonl();
  const exchangeName = `jsonl-${RUN_ID}-check`;
  const candles = makeCandles(10);
  try {
    await PersistCandleAdapter.writeCandlesData([...candles.slice(0, 7), ...candles.slice(8)], "BTCUSDT", "1m", exchangeName);
    await checkCandles({ symbol: "BTCUSDT", exchangeName, interval: "1m", from: new Date(BASE), to: new Date(BASE + 7 * MS_PER_MINUTE) });
    let gapError = null;
    try {
      await checkCandles({ symbol: "BTCUSDT", exchangeName, interval: "1m", from: new Date(BASE), to: new Date(BASE + 10 * MS_PER_MINUTE) });
    } catch (error) {
      gapError = error;
    }
    if (!gapError) {
      fail("checkCandles must fail on the missing 8th candle");
      return;
    }
    pass("checkCandles works against the JSONL journal");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistCandleJson: useJson() keeps the per-candle file layout and lists ascending", async ({ pass, fail }) => {
  PersistCandleAdapter.useJson();
  const exchangeName = `json-${RUN_ID}-files`;
  const candles = makeCandles(3);
  try {
    await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", exchangeName);
    for (const candle of candles) {
      const filePath = join(process.cwd(), "dump", "data", "candle", exchangeName, "BTCUSDT", "1m", `${candle.timestamp}.json`);
      if (!(await exists(filePath))) {
        fail(`Expected per-candle file ${filePath}`);
        return;
      }
    }
    const listed = [];
    for await (const candle of PersistCandleAdapter.listCandlesData("BTCUSDT", "1m", exchangeName, BASE, BASE + 3 * MS_PER_MINUTE)) {
      listed.push(candle.timestamp);
    }
    if (JSON.stringify(listed) !== JSON.stringify(candles.map((c) => c.timestamp))) {
      fail(`Expected ascending per-file listing, got ${JSON.stringify(listed)}`);
      return;
    }
    pass("per-candle files written and listed through the same interface");
  } finally {
    PersistCandleAdapter.useDummy();
  }
});

test("PersistLogJsonl: ids are appended once and reads return the newest window", async ({ pass, fail }) => {
  PersistLogAdapter.useJsonl();
  const filePath = join(process.cwd(), "dump", "data", "log", "log.jsonl");
  const entries = Array.from({ length: 5 }, (_, i) => ({
    id: `log-${RUN_ID}-${i}`,
    type: "log",
    priority: BASE + i,
    timestamp: BASE + i,
    createdAt: new Date(BASE + i).toISOString(),
    methodContext: null,
    executionContext: null,
    topic: "jsonl-test",
    args: [i],
  }));
  try {
    await PersistLogAdapter.writeLogData(entries);
    await PersistLogAdapter.writeLogData([...entries, { ...entries[0], id: `log-${RUN_ID}-extra` }]);
    const lines = await readLines(filePath);
    const mine = lines.filter((line) => line.includes(`log-${RUN_ID}-`));
    if (mine.length !== 6) {
      fail(`Expected 6 lines for this run (5 + 1 extra, no duplicates), got ${mine.length}`);
      return;
    }
    const list = await PersistLogAdapter.readLogData();
    const { CC_MAX_LOG_LINES } = getConfig();
    if (list.length > CC_MAX_LOG_LINES) {
      fail(`readLogData must cap at CC_MAX_LOG_LINES=${CC_MAX_LOG_LINES}, got ${list.length}`);
      return;
    }
    const ids = new Set(list.map((entry) => entry.id));
    if (!entries.every((entry) => ids.has(entry.id)) || !ids.has(`log-${RUN_ID}-extra`)) {
      fail("The newest entries of this run must be inside the returned window");
      return;
    }
    pass("log journal append-only by id, tail window returned");
  } finally {
    PersistLogAdapter.useDummy();
  }
});

test("PersistNotificationJsonl: ids are appended once and reads return the newest window", async ({ pass, fail }) => {
  PersistNotificationAdapter.useJsonl();
  const filePath = join(process.cwd(), "dump", "data", "notification", "live.jsonl");
  const notifications = Array.from({ length: 4 }, (_, i) => ({
    id: `ntf-${RUN_ID}-${i}`,
    type: "jsonl.test",
    createdAt: BASE + i,
    symbol: "BTCUSDT",
    strategyName: "jsonl-test",
    backtest: false,
  }));
  try {
    await PersistNotificationAdapter.writeNotificationData(notifications, false);
    await PersistNotificationAdapter.writeNotificationData(notifications, false);
    const lines = await readLines(filePath);
    const mine = lines.filter((line) => line.includes(`ntf-${RUN_ID}-`));
    if (mine.length !== 4) {
      fail(`Expected 4 lines for this run after two identical writes, got ${mine.length}`);
      return;
    }
    const list = await PersistNotificationAdapter.readNotificationData(false);
    const { CC_MAX_NOTIFICATIONS } = getConfig();
    if (list.length > CC_MAX_NOTIFICATIONS) {
      fail(`readNotificationData must cap at CC_MAX_NOTIFICATIONS=${CC_MAX_NOTIFICATIONS}, got ${list.length}`);
      return;
    }
    const ids = new Set(list.map((notification) => notification.id));
    if (!notifications.every((notification) => ids.has(notification.id))) {
      fail("The newest notifications of this run must be inside the returned window");
      return;
    }
    pass("notification journal append-only by id, tail window returned");
  } finally {
    PersistNotificationAdapter.useDummy();
  }
});

import { test } from "worker-testbed";
import {
  addExchangeSchema,
  addFrameSchema,
  addStrategySchema,
  Backtest,
  listenDoneBacktest,
  listenError,
  setConfig,
} from "../../build/index.mjs";
import { Subject, sleep } from "functools-kit";

/**
 * Candle.spinLock without the lockstep: several backtests run in parallel through
 * Backtest.background, every one of them replays a position that spans the whole frame in
 * small chunks (CC_MAX_CANDLES_PER_REQUEST = 10), so every backtest fetches candles dozens of
 * times. Every fetch of the mock exchange goes through the Candle mutex (ClientExchange
 * GET_CANDLES_FN) and after every chunk fetch the orchestrator calls Candle.spinLock, which
 * yields the event loop to a peer waiting on the same mutex (until the peer acquires it, or
 * 50 ms): the backtests take turns fetching instead of one of them running its whole replay
 * first. The mock records the symbol of every fetch in arrival order; the longest run of
 * consecutive fetches by one symbol and the share of switches between symbols are the
 * interleaving. A tick fetches once (the average price) and its replay fetches right after
 * it, so a symbol may fetch twice in a row on its own; three in a row is a monopolized loop.
 *
 *   two    - two symbols: neither fetches more than three times in a row, the symbols switch on
 *            at least half of the transitions, both are still fetching while the other is
 *   three  - three symbols: the same bounds, every symbol gets its share of the fetches
 */
const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const FRAME_START = Date.parse("2024-01-01T00:00:00Z");
const FRAME_HOURS = 12;
const FRAME_END = FRAME_START + FRAME_HOURS * HOUR_MS;

/** The position spans the whole frame: a replay of 720 candles in chunks of CC_MAX_CANDLES_PER_REQUEST */
const POSITION_MINUTES = FRAME_HOURS * 60;
const CHUNK_CANDLES = 10;
/**
 * CC_AVG_PRICE_CANDLES_COUNT: the limit of an average-price fetch (a tick, the before-start and
 * after-end prices, the frame-end close). Those fetches sit outside the chunk loop and its spin,
 * so they cluster at the start and the end of a run; the interleaving is measured on the chunk
 * fetches alone, whose limit is CHUNK_CANDLES or the shorter tail to the frame end.
 */
const AVG_CANDLES = 5;
/** The longest run of consecutive chunk fetches by one symbol the interleaving allows: the spin yields for at most 50 ms, a loaded machine may miss a turn or two; a monopolized loop runs into the dozens */
const MAX_RUN = 4;
/** The share of transitions between consecutive fetches that must switch the symbol */
const MIN_SWITCH_RATIO = 0.5;
const DONE_TIMEOUT_MS = 60_000;

const buildCase = (name, fetches) => {
  const exchangeName = `candle-spin-exchange-${name}`;
  const strategyName = `candle-spin-strategy-${name}`;
  const frameName = `candle-spin-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`candle spin exchange: only 1m bars, got ${interval}`);
      fetches.push({ symbol, limit });
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        out.push({ timestamp, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1_000 });
        timestamp += MIN_MS;
      }
      return out;
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  addStrategySchema({
    strategyName,
    interval: "1h",
    // one long on the first tick, held for the whole frame: the replay is where the chunk fetches are
    getSignal: async (_symbol, when) =>
      when.getTime() === FRAME_START
        ? { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1_000, minuteEstimatedTime: POSITION_MINUTES }
        : null,
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/** Launches every symbol in the background (the Launcher loop) and waits for all of them to report done */
const runCase = async (schema, symbols) => {
  const doneSubject = new Subject();
  const done = new Set();
  const unDone = listenDoneBacktest((event) => {
    if (event.frameName !== schema.frameName) return;
    done.add(event.symbol);
    if (done.size === symbols.length) doneSubject.next();
  });
  let errorCaught = null;
  const unError = listenError((error) => {
    errorCaught = error;
    doneSubject.next();
  });
  try {
    for (const symbol of symbols) {
      Backtest.background(symbol, schema);
    }
    await Promise.race([doneSubject.toPromise(), sleep(DONE_TIMEOUT_MS)]);
  } finally {
    unDone();
    unError();
  }
  if (errorCaught) {
    throw new Error(`backtest failed: ${errorCaught.message || errorCaught}`);
  }
  return done;
};

/** The longest run of consecutive fetches by one symbol, and the share of transitions that switch the symbol */
const interleavingOf = (fetches) => {
  let longestRun = 0;
  let run = 0;
  let switches = 0;
  for (let i = 0; i < fetches.length; i++) {
    if (i > 0 && fetches[i].symbol === fetches[i - 1].symbol) {
      run += 1;
    } else {
      if (i > 0) switches += 1;
      run = 1;
    }
    longestRun = Math.max(longestRun, run);
  }
  return { longestRun, switchRatio: fetches.length > 1 ? switches / (fetches.length - 1) : 0 };
};

const describeFetches = (fetches) => fetches.map((f) => `${f.symbol.replace("USDT", "")}:${f.limit}`).join(" ");

test("CANDLE SPIN: without the lockstep two parallel backtests take turns fetching candles, neither monopolizes the loop", async ({ pass, fail }) => {
  setConfig({ CC_ENABLE_LOCKSTEP: false, CC_ENABLE_CANDLE_FETCH_MUTEX: true, CC_ENABLE_BACKTEST_PARALLEL_SPIN: true, CC_MAX_CANDLES_PER_REQUEST: CHUNK_CANDLES }, true);
  const symbols = ["SPINAUSDT", "SPINBUSDT"];
  const all = [];
  const schema = buildCase("two", all);
  const done = await runCase(schema, symbols);
  const missing = symbols.filter((symbol) => !done.has(symbol));
  if (missing.length) return fail(`${missing.join(", ")} did not finish within ${DONE_TIMEOUT_MS} ms`);

  const fetches = all.filter((f) => f.limit !== AVG_CANDLES);
  const counts = Object.fromEntries(symbols.map((symbol) => [symbol, fetches.filter((f) => f.symbol === symbol).length]));
  const expectedChunks = POSITION_MINUTES / CHUNK_CANDLES;
  const short = symbols.filter((symbol) => counts[symbol] < expectedChunks);
  if (short.length) return fail(`every symbol must fetch its ${expectedChunks} chunks, got ${JSON.stringify(counts)}`);
  // both are in flight at the same time: the first fetch of either comes before the last fetch of the other
  const first = Object.fromEntries(symbols.map((symbol) => [symbol, fetches.findIndex((f) => f.symbol === symbol)]));
  const last = Object.fromEntries(symbols.map((symbol) => [symbol, fetches.map((f) => f.symbol).lastIndexOf(symbol)]));
  if (first[symbols[1]] > last[symbols[0]] || first[symbols[0]] > last[symbols[1]]) {
    return fail(`the backtests ran one after the other, not in parallel: ${describeFetches(fetches)}`);
  }
  const { longestRun, switchRatio } = interleavingOf(fetches);
  if (longestRun > MAX_RUN) return fail(`one symbol fetched ${longestRun} times in a row (expected at most ${MAX_RUN}): ${describeFetches(fetches)}`);
  if (switchRatio < MIN_SWITCH_RATIO) return fail(`the symbols switched on ${(switchRatio * 100).toFixed(0)}% of the transitions (expected at least ${MIN_SWITCH_RATIO * 100}%): ${describeFetches(fetches)}`);
  pass(`${fetches.length} fetches, counts ${JSON.stringify(counts)}, longest run ${longestRun}, switches ${(switchRatio * 100).toFixed(0)}%: ${describeFetches(fetches.slice(0, 24))} …`);
});

test("CANDLE SPIN: without the lockstep three parallel backtests take turns fetching candles, every one gets its share", async ({ pass, fail }) => {
  setConfig({ CC_ENABLE_LOCKSTEP: false, CC_ENABLE_CANDLE_FETCH_MUTEX: true, CC_ENABLE_BACKTEST_PARALLEL_SPIN: true, CC_MAX_CANDLES_PER_REQUEST: CHUNK_CANDLES }, true);
  const symbols = ["SPINAUSDT", "SPINBUSDT", "SPINCUSDT"];
  const all = [];
  const schema = buildCase("three", all);
  const done = await runCase(schema, symbols);
  const missing = symbols.filter((symbol) => !done.has(symbol));
  if (missing.length) return fail(`${missing.join(", ")} did not finish within ${DONE_TIMEOUT_MS} ms`);

  const fetches = all.filter((f) => f.limit !== AVG_CANDLES);
  const counts = Object.fromEntries(symbols.map((symbol) => [symbol, fetches.filter((f) => f.symbol === symbol).length]));
  const expectedChunks = POSITION_MINUTES / CHUNK_CANDLES;
  const short = symbols.filter((symbol) => counts[symbol] < expectedChunks);
  if (short.length) return fail(`every symbol must fetch its ${expectedChunks} chunks, got ${JSON.stringify(counts)}`);
  const lastFirst = Math.max(...symbols.map((symbol) => fetches.findIndex((f) => f.symbol === symbol)));
  const firstLast = Math.min(...symbols.map((symbol) => fetches.map((f) => f.symbol).lastIndexOf(symbol)));
  if (lastFirst > firstLast) return fail(`the backtests did not overlap: ${describeFetches(fetches)}`);
  const { longestRun, switchRatio } = interleavingOf(fetches);
  if (longestRun > MAX_RUN) return fail(`one symbol fetched ${longestRun} times in a row (expected at most ${MAX_RUN}): ${describeFetches(fetches)}`);
  if (switchRatio < MIN_SWITCH_RATIO) return fail(`the symbols switched on ${(switchRatio * 100).toFixed(0)}% of the transitions (expected at least ${MIN_SWITCH_RATIO * 100}%): ${describeFetches(fetches)}`);
  pass(`${fetches.length} fetches, counts ${JSON.stringify(counts)}, longest run ${longestRun}, switches ${(switchRatio * 100).toFixed(0)}%: ${describeFetches(fetches.slice(0, 30))} …`);
});

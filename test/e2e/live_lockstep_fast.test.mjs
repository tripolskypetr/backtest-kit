import { test } from "worker-testbed";
import {
  addExchangeSchema,
  addStrategySchema,
  Live,
  listenSignalLive,
  listenSignal,
  listenIdlePing,
  listenActivePing,
  listenSchedulePing,
  listenPerformance,
  listenError,
  listenSync,
  listenCheck,
  listenOrderFill,
  listenOrderContinue,
  listenOrderStop,
  listenSignalEvent,
  listenStrategyCommit,
  listenHighestProfit,
  listenMaxDrawdown,
  listenBeforeStart,
  listenAfterEnd,
  listenDoneLive,
  setConfig,
  Budget,
} from "../../build/index.mjs";
import { Subject, sleep, getErrorMessage } from "functools-kit";

/**
 * CC_ENABLE_LOCKSTEP in LIVE: several live runs go through Live.background in one process, some
 * strategies block inside getSignal (a sleep longer than a candle), the others return at once.
 * Every tick emits a live signal event with its `when` (the minute the run woke up for) at the END
 * of the tick; the lag of the arrival order — a tick of an earlier minute arriving after a tick of
 * a later one — is the clock divergence (the spread of the latest `when` per symbol cannot tell a
 * minute the group skipped together from a lagging peer). The mirror of e2e/lockstep.test.mjs on
 * the live loop, on an ACCELERATED clock: e2e/live_lockstep.test.mjs copied as is, every test
 * replacing the global `Date` (`new Date()` and `Date.now()` run SCALE times faster than the wall
 * clock from the moment the test starts; a Date built from an explicit value passes through, so the
 * `when` the engine stamps and the candles the mock exchanges return stay consistent) and the global
 * `setTimeout` / `setInterval` (every delay divided by SCALE: the 5 s check of `waitForCandle`
 * still sees every logical minute once, the slow strategies sleep their logical 70 s in real 1.2 s,
 * the engine's own timers shrink with them) on its first lines and restoring them in its finally.
 * Every test runs in its own worker thread (worker-testbed), nothing is patched at module level.
 * The real-minute original runs through `node ./test/_run_live_lockstep.mjs`; this one is part of
 * test/index.mjs.
 *
 *   on       - two symbols: the fast one cannot run ahead, no tick arrives behind a later minute
 *   off      - two symbols: the fast one ticks the next minutes while the slow one sits in getSignal,
 *              whose tick then arrives a minute or more behind
 *   on x10   - ten symbols with different tick delays: still no tick behind a later minute
 *   ping     - no getSignal at all: the position is opened from listenIdlePing via
 *              Live.commitCreateSignal; a one-minute position closes by time_expired on the next tick
 *   budget   - the Budget is driven from the live signal events: _reserve on open (dated at
 *              pendingAt), _release on close. Capital fits one position; the slow symbol opens on
 *              its first minute but its row lands only after its 70 s getSignal, the fast symbol
 *              opens on its second minute. With lockstep the fast tick waits for the slow one, sees
 *              its reserve and is REFUSED; without lockstep the fast symbol has already reserved on
 *              a free balance and the slow row lands before it in logical time: an OVERDRAFT
 *   order    - the opening round of the journal is the same whatever order the symbols were launched in
 *   break    - a consumer breaking out of Live.run while its tick holds the lock (the yield happens
 *              under it) releases it: the peer run keeps ticking
 *   fatal    - a run whose tick fails on every candle (a throwing getCandles) releases the lock and
 *              retries on the next candle: the peer and a probe keep ticking
 *   listeners- every listen* fed by a live run gets a listener that throws on every other event:
 *              nothing hangs, both symbols keep ticking, a probe launched afterwards ticks too
 *   launch   - the Launcher loop: five Live.background in a row, every symbol opens on its first
 *              tick, capital for two: two reserves, three refusals, no overdraft, lockstep on and off
 *   join     - one symbol's before-start fetch takes seconds (a slow exchange): Lookup registers it
 *              synchronously while its lockstep cursor appears only after that fetch. The fast symbol
 *              waits for the cursor instead of ticking alone: the slow symbol's first tick arrives
 *              first (key order) and the fast one never ticks an earlier minute
 *   serial   - ten starts answered one after the other: no symbol ticks its second minute before
 *              every launched symbol ticked its first, first ticks of one minute in key order
 *   lone     - a lone Live.background waits for nobody: its first tick follows its own start fetch
 *   run      - Live.run is not part of the join and joins the lockstep once its run has started;
 *              next to a background it never hangs, keeps step once it is in, and a probe ticks after
 *   stop     - a run stopped mid-tick (the dispose of Live.background from inside its own getSignal)
 *              and another stopped idle (Live.stop) report done, leave the lock and never block the peer
 *   turns    - the re-tick of a close minute is a lock turn with the same clock: no "gave up" warning,
 *              the journal stays within one minute in arrival order, the opens of one minute arrive in
 *              key order; the control without lockstep falls a minute behind
 *
 * Not mirrored: the hand-off cases (jump, stride, steps, mixed, errors inside a replay) — a live tick
 * evaluates one candle, there is no replay and nothing to hand off inside a tick.
 */
const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;

/** One real second is one logical minute: the clock every test installs on its first lines and removes in its finally */
const SCALE = 60;

/** The slow strategy blocks this long inside getSignal: longer than a candle, so its tick crosses a minute boundary */
const SLOW_TICK_MS = 70_000;
/** Distinct minutes every symbol must have ticked before a case is read */
const CASE_MINUTES = 2;
/** Deadline of a case: two rounds of a slow tick plus the waits for the candle, with slack */
const CASE_TIMEOUT_MS = 6 * MIN_MS;
/** How long a stopped run may take to leave: a position of one minute closes on the next tick, the idle tick after it exits */
const EXIT_TIMEOUT_MS = 3 * MIN_MS;
/** A probe launched after a case must tick within this long: the lock is free */
const PROBE_TIMEOUT_MS = 90_000;

/** The slow symbol sorts BEFORE the fast one: the smaller lockstep key goes first on a tie */
const SLOW_SYMBOL = "ASLOWUSDT";
const FAST_SYMBOL = "BFASTUSDT";
const PEER_SYMBOL = "PEERUSDT";
const PROBE_SYMBOL = "PROBEUSDT";

/** Ten symbols: every other one blocks in getSignal, each with its own delay (under a minute together) */
const MANY_SYMBOLS = Array.from({ length: 10 }, (_, i) => `LS${i}USDT`);
const MANY_TICK_MS = Object.fromEntries(MANY_SYMBOLS.map((symbol, i) => [symbol, i % 2 ? 2_000 * i : 0]));

const GIVE_UP_MESSAGE = "liveLogicPrivateService lockstep gave up";

const flatCandles = (since, limit, price = 100) => {
  const out = [];
  let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
  while (out.length < limit) {
    out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
    timestamp += MIN_MS;
  }
  return out;
};

/** A one-minute market long: closes by time_expired on the next tick, flat candles never touch its levels */
const LONG_DTO = { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1_000, minuteEstimatedTime: 1 };

const buildCase = (name, tickDelayMs, { withGetSignal = true, getSignal = null, getCandles = null } = {}) => {
  const exchangeName = `live-lockstep-exchange-${name}`;
  const strategyName = `live-lockstep-strategy-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: getCandles ?? (async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`live lockstep exchange: only 1m bars, got ${interval}`);
      return flatCandles(since, limit);
    }),
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  addStrategySchema({
    strategyName,
    interval: "1m",
    ...(withGetSignal && {
      getSignal: getSignal ?? (async (symbol) => {
        const delay = tickDelayMs[symbol] ?? 0;
        if (delay > 0) {
          await sleep(delay);
        }
        return null;
      }),
    }),
  });
  return { exchangeName, strategyName };
};

const toTick = (event) => ({
  symbol: event.symbol,
  when: event.createdAt,
  action: event.action,
  closeReason: event.action === "closed" ? event.closeReason : null,
  signalId: event.signal?.id ?? null,
  ms: Date.now(),
});

/**
 * The largest step back in logical time along the arrival order (ms): a tick of minute X arriving
 * after a tick of minute Y > X of ANY symbol was written by a run lagging behind its peers. Under
 * the lockstep it is 0 — no tick of a minute starts before every peer has reached that minute —
 * whatever minutes the group skipped together.
 */
const lagOf = (events) => {
  let latest = -Infinity;
  let maxLag = 0;
  for (const { when } of events) {
    if (latest - when > maxLag) maxLag = latest - when;
    if (when > latest) latest = when;
  }
  return maxLag;
};

const minutesOf = (events, symbol) => new Set(events.filter((e) => e.symbol === symbol).map((e) => e.when)).size;
const untilMinutes = (symbols, minutes) => (events) => symbols.every((symbol) => minutesOf(events, symbol) >= minutes);
const describeTicks = (events) => events.map((e) => `${e.action}:${e.symbol.replace("USDT", "")}@${new Date(e.when).toISOString().slice(11, 16)}`).join(", ");

/** Waits until no run of the schema is still pending in Live.list(): a stopped run leaves on its next tick */
const waitForExit = async (schema, symbols) => {
  const deadline = Date.now() + EXIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const pending = (await Live.list()).filter((s) => s.strategyName === schema.strategyName && symbols.includes(s.symbol) && s.status === "pending");
    if (!pending.length) return true;
    await sleep(500);
  }
  return false;
};

/**
 * Runs every symbol in the background until `until(events)` holds (or the deadline passes), stops
 * them and waits for the runs to leave. Returns every tick in arrival order, the lag of that order,
 * the errors and the distinct minutes per symbol. Throws on an error unless `failOnError` is off.
 */
const runCase = async (schema, symbols, { until = untilMinutes(symbols, CASE_MINUTES), timeoutMs = CASE_TIMEOUT_MS, failOnError = true } = {}) => {
  const events = [];
  const errors = [];
  const complete = new Subject();
  const unTick = listenSignalLive((event) => {
    if (event.strategyName !== schema.strategyName) return;
    events.push(toTick(event));
    if (until(events)) complete.next();
  });
  const unError = listenError((error) => {
    errors.push(error);
    if (failOnError) complete.next();
  });
  // an outcome written by a listener lands after the tick event that caused it: re-check on a timer too
  const poll = setInterval(() => {
    if (until(events)) complete.next();
  }, 500);
  const disposers = symbols.map((symbol) => Live.background(symbol, schema));
  let inTime;
  try {
    inTime = await Promise.race([complete.toPromise().then(() => true), sleep(timeoutMs).then(() => false)]);
  } finally {
    clearInterval(poll);
    unTick();
    unError();
    disposers.forEach((dispose) => dispose());
  }
  const left = await waitForExit(schema, symbols);
  if (failOnError && errors.length) {
    throw new Error(`live run failed: ${getErrorMessage(errors[0])}`);
  }
  return {
    events,
    errors,
    inTime,
    left,
    maxLag: lagOf(events),
    minutes: Object.fromEntries(symbols.map((symbol) => [symbol, minutesOf(events, symbol)])),
  };
};

/** Launches a probe run next to whatever is left and reports whether it ticked within the timeout (the lock is free) */
const probeTicks = async (schema, symbol = PROBE_SYMBOL) => {
  const { events, left } = await runCase(schema, [symbol], { until: (events) => events.length >= 1, timeoutMs: PROBE_TIMEOUT_MS, failOnError: false });
  return events.length >= 1 && left;
};

const captureGiveUps = () => {
  const warnings = [];
  const realWarn = console.warn;
  console.warn = (message, payload) => {
    if (String(message).includes(GIVE_UP_MESSAGE)) warnings.push(payload);
  };
  return { warnings, restore: () => { console.warn = realWarn; } };
};

/** Fails when a symbol ticked fewer distinct minutes than the case asks; returns true on failure */
const failedMinutes = (minutes, fail, expected = CASE_MINUTES) => {
  const short = Object.entries(minutes).filter(([, count]) => count < expected);
  if (short.length) {
    fail(`expected at least ${expected} distinct minutes per symbol, got ${short.map(([s, c]) => `${s}=${c}`).join(", ")}`);
    return true;
  }
  return false;
};

// ── on / off / x10 ───────────────────────────────────────────────────────────

test("LIVE LOCKSTEP x60: with CC_ENABLE_LOCKSTEP no tick of the fast live run arrives behind a later minute of the one blocked in getSignal", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
    const schema = buildCase("on", { [SLOW_SYMBOL]: SLOW_TICK_MS });
    const { events, maxLag, minutes, left } = await runCase(schema, symbols);
    if (failedMinutes(minutes, fail)) return;
    if (maxLag > 0) return fail(`a tick arrived ${maxLag / MIN_MS} minute(s) behind a later one with lockstep on: ${describeTicks(events)}`);
    if (!left) return fail("the stopped runs did not leave");
    pass(`lockstep on: lag 0 over ${events.length} ticks: ${describeTicks(events)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60: without CC_ENABLE_LOCKSTEP the fast live run ticks the next minute while the blocked one is still on the previous (the harness detects divergence)", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: false }, true);
    const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
    const schema = buildCase("off", { [SLOW_SYMBOL]: SLOW_TICK_MS });
    const { events, maxLag, inTime } = await runCase(schema, symbols, { until: (events) => lagOf(events) >= MIN_MS });
    if (!inTime || maxLag < MIN_MS) return fail(`expected a tick to arrive at least a minute behind a later one with lockstep off, got ${maxLag / MIN_MS}: ${describeTicks(events)}`);
    pass(`lockstep off: lag ${maxLag / MIN_MS} minute(s) over ${events.length} ticks: ${describeTicks(events)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60: ten background live runs with different tick delays never arrive behind a later minute of each other", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const schema = buildCase("many", MANY_TICK_MS);
    const { events, maxLag, minutes } = await runCase(schema, MANY_SYMBOLS);
    if (failedMinutes(minutes, fail)) return;
    if (maxLag > 0) return fail(`a tick arrived ${maxLag / MIN_MS} minute(s) behind a later one across ${MANY_SYMBOLS.length} live runs: ${describeTicks(events)}`);
    pass(`lockstep on x${MANY_SYMBOLS.length}: lag 0 over ${events.length} ticks`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── A position opened from the idle ping ─────────────────────────────────────

test("LIVE LOCKSTEP x60: a strategy without getSignal that opens from listenIdlePing + Live.commitCreateSignal stays in lockstep", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
    const tickDelayMs = { [SLOW_SYMBOL]: SLOW_TICK_MS };
    const schema = buildCase("ping", tickDelayMs, { withGetSignal: false });

    // one position per symbol, queued from the first idle ping; the slow symbol blocks inside the ping handler
    const committed = new Set();
    const unPing = listenIdlePing(async (event) => {
      if (event.strategyName !== schema.strategyName) return;
      const delay = tickDelayMs[event.symbol] ?? 0;
      if (delay > 0) {
        await sleep(delay);
      }
      if (committed.has(event.symbol)) return;
      committed.add(event.symbol);
      await Live.commitCreateSignal(event.symbol, schema, {
        position: "long",
        priceStopLoss: event.currentPrice * 0.85,
        priceTakeProfit: event.currentPrice * 1.19,
        cost: 1_000,
        minuteEstimatedTime: 1,
      });
    });
    let result;
    try {
      result = await runCase(schema, symbols, { until: (events) => symbols.every((symbol) => events.some((e) => e.symbol === symbol && e.action === "closed")) });
    } finally {
      unPing();
    }
    const { events, maxLag, inTime } = result;
    if (!inTime) return fail(`every symbol must open from its idle ping and close within ${CASE_TIMEOUT_MS / MIN_MS} min: ${describeTicks(events)}`);
    for (const symbol of symbols) {
      const opened = events.filter((e) => e.symbol === symbol && e.action === "opened").length;
      const closed = events.filter((e) => e.symbol === symbol && e.action === "closed");
      if (opened < 1 || closed.length < 1) return fail(`${symbol}: expected a position opened from the idle ping and closed, got opened=${opened} closed=${closed.length}`);
      if (closed[0].closeReason !== "time_expired") return fail(`${symbol}: flat candles must close the position by time_expired, got ${closed[0].closeReason}`);
    }
    if (maxLag > 0) return fail(`a tick arrived ${maxLag / MIN_MS} minute(s) behind a later one: ${describeTicks(events)}`);
    pass(`lockstep on, idle ping: lag 0: ${describeTicks(events)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── Budget driven from the live signal events ────────────────────────────────

const BUDGET_NAME = "fund";
const BUDGET_CAPITAL = 1_500;
const BUDGET_COST = 1_000;

/**
 * FAST: idle on its first tick, a one-minute long on every tick after it (its first reserve is dated on
 * its SECOND tick minute). SLOW: a 70 s getSignal on its first tick, then a THREE-minute long on every
 * tick (its first reserve is dated on its FIRST minute but lands after the 70 s, and the position is
 * still open when the fast symbol opens — under the lockstep the group skips the minute the 70 s ran
 * into, so the fast symbol's second tick is two minutes after its first).
 */
const buildBudgetCase = (name) => {
  const calls = new Map();
  return buildCase(name, {}, {
    getSignal: async (symbol) => {
      const count = (calls.get(symbol) ?? 0) + 1;
      calls.set(symbol, count);
      if (symbol === FAST_SYMBOL && count === 1) return null;
      if (symbol === SLOW_SYMBOL && count === 1) await sleep(SLOW_TICK_MS);
      if (symbol === SLOW_SYMBOL) return { ...LONG_DTO, cost: BUDGET_COST, minuteEstimatedTime: 3 };
      return { ...LONG_DTO, cost: BUDGET_COST };
    },
  });
};

const budgetKey = (schema, initialCapital = BUDGET_CAPITAL) => ({ ...schema, frameName: "", backtest: false, name: BUDGET_NAME, initialCapital });

/** Reserves on every open (dated at pendingAt), releases on every close; returns the journal, the refusals and the arrival order */
const runBudgetCase = async (schema, symbols, { initialCapital = BUDGET_CAPITAL, until } = {}) => {
  Budget.enable();
  const key = budgetKey(schema, initialCapital);
  const contextOf = (symbol, when) => ({ ...key, symbol, when });
  const rejects = [];
  const outcomes = [];
  const unSignal = listenSignalLive(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.action === "opened") {
      const ok = await Budget._reserve({ id: event.signal.id, amount: BUDGET_COST, note: event.symbol }, contextOf(event.symbol, new Date(event.signal.pendingAt)));
      outcomes.push({ symbol: event.symbol, ok, when: event.signal.pendingAt });
      if (!ok) rejects.push({ symbol: event.symbol, when: event.signal.pendingAt });
    }
    if (event.action === "closed") {
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
    }
  });
  let result;
  try {
    result = await runCase(schema, symbols, { until: until ? (events) => until(events, outcomes) : undefined });
  } finally {
    unSignal();
  }
  const history = await Budget._getHistory({ ...key, when: new Date(Date.now() + HOUR_MS) });
  const arrival = [...history].sort((a, b) => a.seq - b.seq);
  return { ...result, rejects, outcomes, history, arrival };
};

const describeRows = (rows) => rows.map((r) => `${r.type}:${r.symbol?.replace("USDT", "")}@${new Date(r.timestamp).toISOString().slice(11, 16)}${r.overdraft !== undefined ? `(overdraft ${r.overdraft})` : ""}`).join(", ");

test("LIVE LOCKSTEP x60 + BUDGET: with lockstep the fast symbol's reserve waits for the slow symbol's row and is refused instead of overdrafting", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
    const { history, arrival, rejects, maxLag, events } = await runBudgetCase(buildBudgetCase("budget-on"), symbols, {
      until: (_events, outcomes) => symbols.every((symbol) => outcomes.some((o) => o.symbol === symbol)),
    });
    const slowReserve = arrival.find((r) => r.type === "reserve" && r.symbol === SLOW_SYMBOL);
    if (!slowReserve) return fail(`the slow symbol never reserved: ${describeRows(arrival)}`);
    const fastFirst = arrival.find((r) => r.symbol === FAST_SYMBOL);
    if (!fastFirst) return fail(`the fast symbol wrote nothing: ${describeRows(arrival)}`);
    if (fastFirst.seq < slowReserve.seq) return fail(`lockstep on: the fast symbol's row must arrive after the slow reserve, arrival: ${describeRows(arrival)}`);
    if (fastFirst.type !== "reject" || !rejects.some((r) => r.symbol === FAST_SYMBOL)) return fail(`lockstep on: the fast symbol's first reserve must be refused against the slow one, got ${fastFirst.type}; rejects=${JSON.stringify(rejects)}; journal: ${describeRows(history)}`);
    const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
    if (overdrafts.length) return fail(`lockstep on: expected no overdraft, got ${describeRows(overdrafts)}`);
    const negativeRow = history.find((r) => r.balance.free < 0);
    if (negativeRow) return fail(`lockstep on: free balance went negative at ${describeRows([negativeRow])}`);
    pass(`lockstep on + budget: ${rejects.length} refused, 0 overdraft, lag ${maxLag / MIN_MS} min, ${events.length} ticks, journal: ${describeRows(history)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60 + BUDGET: without lockstep the slow symbol's reserve lands behind the fast symbol's later row and leaves an overdraft on it", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: false }, true);
    const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
    const { history, maxLag } = await runBudgetCase(buildBudgetCase("budget-off"), symbols, {
      until: (_events, outcomes) => symbols.every((symbol) => outcomes.some((o) => o.symbol === symbol)),
    });
    const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
    if (!overdrafts.length) return fail(`lockstep off: expected an overdraft on a fast reserve, journal: ${describeRows(history)}`);
    if (overdrafts.some((r) => r.symbol !== FAST_SYMBOL)) return fail(`the overdraft must be on the fast symbol's rows, got ${describeRows(overdrafts)}`);
    pass(`lockstep off + budget: ${overdrafts.length} overdraft row(s), lag ${maxLag / MIN_MS} min, journal: ${describeRows(history)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

/** Rows of the opening round (the first minute and the two after it: the fast symbol's first row is two minutes in) without the run-specific ids and absolute minutes */
const openingShape = (rows) => {
  if (!rows.length) return [];
  const first = Math.min(...rows.map((r) => r.timestamp));
  return rows
    .filter((r) => r.timestamp <= first + 2 * MIN_MS)
    .map((r) => [r.type, r.symbol, (r.timestamp - first) / MIN_MS, "amount" in r ? r.amount : null, "requested" in r ? r.requested : null, r.balance.capital, r.balance.deployed, r.balance.free, r.overdraft ?? null].join("|"));
};

test("LIVE LOCKSTEP x60 + BUDGET: the opening round of the journal is the same whatever order the symbols were launched in", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const until = (symbols) => (_events, outcomes) => symbols.every((symbol) => outcomes.some((o) => o.symbol === symbol));
    const first = await runBudgetCase(buildBudgetCase("order-a"), [SLOW_SYMBOL, FAST_SYMBOL], { until: until([SLOW_SYMBOL, FAST_SYMBOL]) });
    const second = await runBudgetCase(buildBudgetCase("order-b"), [FAST_SYMBOL, SLOW_SYMBOL], { until: until([SLOW_SYMBOL, FAST_SYMBOL]) });
    const a = openingShape(first.history);
    const b = openingShape(second.history);
    if (!a.length) return fail(`the first run wrote nothing: ${describeRows(first.history)}`);
    if (a.length !== b.length) return fail(`opening rounds differ in length: ${a.length} vs ${b.length}\n${describeRows(first.history)}\n${describeRows(second.history)}`);
    const mismatch = a.findIndex((row, i) => row !== b[i]);
    if (mismatch !== -1) return fail(`opening rounds differ at row ${mismatch}: ${a[mismatch]} vs ${b[mismatch]}`);
    pass(`same opening round of ${a.length} rows from both launch orders: ${a.join(" ; ")}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── Lock hygiene ─────────────────────────────────────────────────────────────

/** Resolves true when the symbol ticks a minute later than `after` within the timeout */
const waitForLaterTick = async (schema, symbol, after, timeoutMs) => {
  const seen = new Subject();
  const unTick = listenSignalLive((event) => {
    if (event.strategyName !== schema.strategyName || event.symbol !== symbol) return;
    if (event.createdAt > after) seen.next();
  });
  try {
    return await Promise.race([seen.toPromise().then(() => true), sleep(timeoutMs).then(() => false)]);
  } finally {
    unTick();
  }
};

test("LIVE LOCKSTEP x60: a consumer breaking out of Live.run releases the lock, the peer run keeps ticking", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const schema = buildCase("break", {}, {
      // PEER ticks without signals; FAST opens on every tick and its consumer leaves on the first opened event,
      // i.e. in the middle of the locked tick (the yield happens with the lock held)
      getSignal: async (symbol) => (symbol === FAST_SYMBOL ? { ...LONG_DTO } : null),
    });
    const peerTicks = [];
    const unPeer = listenSignalLive((event) => {
      if (event.strategyName === schema.strategyName && event.symbol === PEER_SYMBOL) peerTicks.push(event.createdAt);
    });
    const disposePeer = Live.background(PEER_SYMBOL, schema);
    let left = null;
    try {
      for await (const result of Live.run(FAST_SYMBOL, schema)) {
        if (result.action === "opened") {
          left = result;
          break;
        }
      }
      if (!left) return fail("expected the fast run to yield an opened signal to break on");
      const peerWentOn = await waitForLaterTick(schema, PEER_SYMBOL, left.createdAt, PROBE_TIMEOUT_MS);
      if (!peerWentOn) return fail(`the peer did not tick the next minute within ${PROBE_TIMEOUT_MS} ms after the consumer broke out: the lock was not released (peer ticks: ${peerTicks.length})`);
    } finally {
      unPeer();
      disposePeer();
      await waitForExit(schema, [PEER_SYMBOL]);
    }
    pass(`peer ticked on after the consumer broke out of Live.run mid-tick at ${new Date(left.createdAt).toISOString().slice(11, 16)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60: a run whose tick fails on every candle releases the lock and retries, the peer and a probe keep ticking", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const DEAD_SYMBOL = "DEADUSDT";
    const schema = buildCase("fatal", {}, {
      getCandles: async (symbol, _interval, since, limit) => {
        if (symbol === DEAD_SYMBOL) throw new Error("live lockstep fatal: exchange exploded");
        return flatCandles(since, limit);
      },
    });
    const { events, errors, minutes } = await runCase(schema, [DEAD_SYMBOL, PEER_SYMBOL], {
      until: (events) => minutesOf(events, PEER_SYMBOL) >= CASE_MINUTES,
      failOnError: false,
    });
    if (minutes[PEER_SYMBOL] < CASE_MINUTES) return fail(`the peer must keep ticking next to the failing run, got ${minutes[PEER_SYMBOL]} minutes: ${describeTicks(events)}`);
    const deadErrors = errors.filter((error) => String(getErrorMessage(error)).includes("exchange exploded"));
    if (deadErrors.length < 2) return fail(`the failing run must retry on every candle and report each failure, got ${deadErrors.length} error(s)`);
    if (events.some((e) => e.symbol === DEAD_SYMBOL)) return fail(`a failed tick must emit nothing: ${describeTicks(events)}`);
    if (!(await probeTicks(schema))) return fail("the probe did not tick: the lock was left held");
    pass(`peer ticked ${minutes[PEER_SYMBOL]} minutes while the dead run failed ${deadErrors.length} ticks, probe ticked`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60: listeners throwing on every other live event never hang the lock: both symbols keep ticking and a probe ticks after", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
    const schema = buildCase("listeners", {}, { getSignal: async () => ({ ...LONG_DTO }) });
    let count = 0;
    const explode = (name) => (event) => {
      if (event?.strategyName && event.strategyName !== schema.strategyName) return;
      if (++count % 2 === 0) throw new Error(`live lockstep listeners: ${name} exploded on event ${count}`);
    };
    const unsubscribe = [
      listenIdlePing(explode("idle")),
      listenActivePing(explode("active")),
      listenSchedulePing(explode("schedule")),
      listenSignalLive(explode("signalLive")),
      listenSignal(explode("signal")),
      listenSignalEvent(explode("signalEvent")),
      listenStrategyCommit(explode("commit")),
      listenHighestProfit(explode("highest")),
      listenMaxDrawdown(explode("drawdown")),
      listenPerformance(explode("performance")),
      listenSync(explode("sync")),
      listenCheck(explode("check")),
      listenOrderFill(explode("fill")),
      listenOrderContinue(explode("continue")),
      listenOrderStop(explode("stop")),
      listenBeforeStart(explode("beforeStart")),
      listenAfterEnd(explode("afterEnd")),
      listenDoneLive(explode("done")),
    ];
    let result;
    try {
      result = await runCase(schema, symbols, { failOnError: false });
    } finally {
      unsubscribe.forEach((un) => un());
    }
    const { events, minutes, left, errors } = result;
    if (failedMinutes(minutes, fail)) return;
    if (!left) return fail("the stopped runs did not leave");
    if (!(await probeTicks(schema))) return fail("the probe did not tick: a throwing listener left the lock held");
    pass(`${events.length} ticks under ${errors.length} thrown listener events, both symbols ticked ${CASE_MINUTES}+ minutes, probe ticked`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── The Launcher loop: every symbol opens at once ────────────────────────────

const LAUNCH_SYMBOLS = Array.from({ length: 5 }, (_, i) => `LAUNCH${i}USDT`);
const LAUNCH_CAPITAL = 2_500;

const runLaunchCase = async (name, lockstep) => {
  setConfig({ CC_ENABLE_LOCKSTEP: lockstep }, true);
  const schema = buildCase(name, {}, { getSignal: async () => ({ ...LONG_DTO, cost: BUDGET_COST }) });
  return await runBudgetCase(schema, LAUNCH_SYMBOLS, {
    initialCapital: LAUNCH_CAPITAL,
    until: (_events, outcomes) => outcomes.length >= LAUNCH_SYMBOLS.length,
  });
};

const checkLaunch = ({ inTime, history, rejects, outcomes }, fail) => {
  if (!inTime) { fail(`every symbol must reserve or be refused on its first tick, got ${outcomes.length} outcomes`); return false; }
  const firstMinute = Math.min(...history.map((r) => r.timestamp));
  const firstReserves = history.filter((r) => r.type === "reserve" && r.timestamp === firstMinute);
  const firstRejects = history.filter((r) => r.type === "reject" && r.timestamp === firstMinute);
  if (firstReserves.length !== 2 || firstRejects.length !== 3 || rejects.length !== 3) {
    fail(`capital for two: expected 2 reserves and 3 refusals on the first tick, got ${firstReserves.length}/${firstRejects.length} (thrown ${rejects.length}); ${describeRows(history)}`);
    return false;
  }
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) { fail(`overdraft on a synchronized start: ${describeRows(overdrafts)}`); return false; }
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (negativeRow) { fail(`free went negative at ${describeRows([negativeRow])}`); return false; }
  return true;
};

test("LIVE LOCKSTEP x60: five symbols launched in a row all opening on the first tick: two reserves, three refusals, no overdraft (lockstep on)", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    const result = await runLaunchCase("launch-on", true);
    if (!checkLaunch(result, fail)) return;
    pass(`lockstep on: ${describeRows(result.history.slice(0, 5))}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60: the same synchronized launch without lockstep: still refusals, never an overdraft (equal timestamps are in the fold)", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    const result = await runLaunchCase("launch-off", false);
    if (!checkLaunch(result, fail)) return;
    pass(`lockstep off: ${describeRows(result.history.slice(0, 5))}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── A peer whose start fetch takes seconds ───────────────────────────────────

const JOIN_SLOW_SYMBOL = "AJOINSLOWUSDT";
const JOIN_FAST_SYMBOL = "BJOINFASTUSDT";
/** The first fetch of the slow symbol (its before-start price) waits this long: its cursor appears seconds after the launch */
const JOIN_FETCH_DELAY_MS = 3_000;

/** An exchange whose FIRST fetch of every symbol waits its own delay, serialized across the symbols; every later fetch answers at once */
const buildSerialCase = (name, symbols, firstFetchDelays) => {
  const fetched = new Set();
  let chain = Promise.resolve();
  return buildCase(name, {}, {
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`live lockstep serial exchange: only 1m bars, got ${interval}`);
      if (!fetched.has(symbol)) {
        fetched.add(symbol);
        const delay = firstFetchDelays[symbols.indexOf(symbol)] ?? 0;
        chain = chain.then(() => sleep(delay));
        await chain;
      }
      return flatCandles(since, limit);
    },
  });
};

/** The first tick of every symbol, in arrival order */
const firstTicks = (events, symbols) => symbols.map((symbol) => events.find((e) => e.symbol === symbol)).filter(Boolean).sort((a, b) => events.indexOf(a) - events.indexOf(b));

/**
 * Fails on the join contract: no symbol ticks past its first minute before every launched symbol has
 * ticked its first; the first ticks of one minute arrive in key order. Returns true on failure.
 */
const failedJoin = (events, symbols, fail) => {
  const firsts = firstTicks(events, symbols);
  if (firsts.length !== symbols.length) { fail(`a symbol never ticked: ${describeTicks(events)}`); return true; }
  const lastFirst = Math.max(...firsts.map((t) => events.indexOf(t)));
  const early = events.slice(0, lastFirst).filter((e) => e.when > Math.min(...firsts.map((t) => t.when)));
  if (early.length) { fail(`${early.length} tick(s) of a later minute ran before every launched symbol had ticked its first: ${describeTicks(events.slice(0, lastFirst + 1))}`); return true; }
  const byMinute = new Map();
  for (const tick of firsts) byMinute.set(tick.when, [...(byMinute.get(tick.when) ?? []), tick.symbol]);
  for (const [when, order] of byMinute) {
    if (order.join() !== [...order].sort().join()) { fail(`the first ticks of ${new Date(when).toISOString().slice(11, 16)} ran out of key order: ${order.join(",")}`); return true; }
  }
  return false;
};

test("LIVE LOCKSTEP x60 JOIN: a symbol whose start fetch takes 3 s is waited for: the fast peer's first tick comes after it (key order) and never on an earlier minute", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true, CC_ENABLE_CANDLE_FETCH_MUTEX: false }, true);
    try {
      const symbols = [JOIN_FAST_SYMBOL, JOIN_SLOW_SYMBOL];
      const schema = buildSerialCase("join", [JOIN_SLOW_SYMBOL, JOIN_FAST_SYMBOL], [JOIN_FETCH_DELAY_MS, 0]);
      // the Launcher loop: the fast symbol first, the slow one right after, no await in between
      const { events } = await runCase(schema, symbols, { until: untilMinutes(symbols, 1) });
      if (failedJoin(events, symbols, fail)) return;
      const [first, second] = firstTicks(events, symbols);
      if (first.symbol !== JOIN_SLOW_SYMBOL) return fail(`the slow symbol (smaller key) must tick first once joined, got ${describeTicks(events)}`);
      if (second.when < first.when) return fail(`the fast symbol ticked an earlier minute than the slow one it waited for: ${describeTicks(events)}`);
      pass(`slow peer joined in time: ${describeTicks(events)}`);
    } finally {
      setConfig({ CC_ENABLE_CANDLE_FETCH_MUTEX: true }, true);
    }
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

test("LIVE LOCKSTEP x60 JOIN: ten symbols launched in a row, the exchange answers their first fetch one after the other (400 ms each): no symbol ticks its second minute before all ten ticked their first, first ticks in key order", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true, CC_ENABLE_CANDLE_FETCH_MUTEX: false }, true);
    try {
      const symbols = Array.from({ length: 10 }, (_, i) => `SERIAL${i}USDT`);
      const schema = buildSerialCase("serial", symbols, Array(10).fill(400));
      const { events, minutes } = await runCase(schema, symbols);
      if (failedMinutes(minutes, fail)) return;
      if (failedJoin(events, symbols, fail)) return;
      pass(`ten serialized starts joined before the first tick: ${describeTicks(events.slice(0, 12))} …`);
    } finally {
      setConfig({ CC_ENABLE_CANDLE_FETCH_MUTEX: true }, true);
    }
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

/** The start fetch of the lone symbol, and how long after it the first tick may land: a join beat, the tick's own fetch, a loaded machine */
const LONE_FETCH_MS = 2_500;
const LONE_TICK_SLACK_MS = 1_500;

test("LIVE LOCKSTEP x60 JOIN: a lone Live.background outside the Launcher waits for nobody: its first tick follows its own 2.5 s start fetch within a beat", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const symbol = "LONEUSDT";
    const schema = buildSerialCase("lone", [symbol], [LONE_FETCH_MS]);
    const launchedAt = Date.now();
    const { events } = await runCase(schema, [symbol], { until: (events) => events.length >= 1 });
    const first = events.find((e) => e.symbol === symbol);
    if (!first) return fail("the lone run never ticked");
    const sinceLaunch = first.ms - launchedAt;
    if (sinceLaunch < LONE_FETCH_MS) return fail(`the first tick came ${sinceLaunch} ms after the launch, before its ${LONE_FETCH_MS} ms start fetch could have finished`);
    if (sinceLaunch > LONE_FETCH_MS + LONE_TICK_SLACK_MS) return fail(`the first tick came ${sinceLaunch - LONE_FETCH_MS} ms after the start fetch: the lone run waited on something`);
    pass(`lone background: first tick ${sinceLaunch} ms after launch (start fetch ${LONE_FETCH_MS} ms), no join wait`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── Live.run next to a background ────────────────────────────────────────────

const RUN_SYMBOL = "RUNUSDT";
const RUN_TICK_MS = 20_000;

test("LIVE LOCKSTEP x60: a Live.run consumer next to a Live.background never hangs, keeps step once it is in, and leaves the lock on Live.stop", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const schema = buildCase("run-mix", { [RUN_SYMBOL]: RUN_TICK_MS });
    const symbols = [RUN_SYMBOL, PEER_SYMBOL];
    const events = [];
    const both = new Subject();
    const unTick = listenSignalLive((event) => {
      if (event.strategyName !== schema.strategyName) return;
      events.push(toTick(event));
      if (untilMinutes(symbols, CASE_MINUTES)(events)) both.next();
    });
    const disposePeer = Live.background(PEER_SYMBOL, schema);
    let consumed = 0;
    // the consumer: a plain for-await, started in the same tick as the background
    const consumer = (async () => {
      for await (const _ of Live.run(RUN_SYMBOL, schema)) {
        consumed += 1;
      }
    })();
    let inTime;
    try {
      inTime = await Promise.race([both.toPromise().then(() => true), sleep(CASE_TIMEOUT_MS).then(() => false)]);
    } finally {
      unTick();
    }
    await Live.stop(RUN_SYMBOL, schema);
    disposePeer();
    const finished = await Promise.race([consumer.then(() => true), sleep(EXIT_TIMEOUT_MS).then(() => false)]);
    await waitForExit(schema, [PEER_SYMBOL]);
    if (!inTime) return fail(`both runs must tick ${CASE_MINUTES} minutes within ${CASE_TIMEOUT_MS / MIN_MS} min: ${describeTicks(events)}`);
    if (!finished) return fail(`the Live.run consumer did not finish within ${EXIT_TIMEOUT_MS} ms after Live.stop`);
    // from the run's first tick on, no tick of either arrives behind a later minute of the other
    const firstRun = events.findIndex((e) => e.symbol === RUN_SYMBOL);
    const maxLag = lagOf(events.slice(firstRun));
    if (maxLag > 0) return fail(`after the run joined a tick arrived ${maxLag / MIN_MS} minute(s) behind a later one: ${describeTicks(events)}`);
    if (!(await probeTicks(schema))) return fail("the probe did not tick: the lock was left held");
    pass(`Live.run consumed ${consumed} results, lag 0 after joining, peer and probe ticked: ${describeTicks(events)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── Stopping a run mid-tick ──────────────────────────────────────────────────

const STOP_A = "STOPAUSDT";
const STOP_B = "STOPBUSDT";
const STOP_C = "STOPCUSDT";

test("LIVE LOCKSTEP x60: a run disposed from inside its own getSignal and another stopped idle (Live.stop) report done, leave the lock and never block the peer", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    let disposeA = null;
    let disposedAt = null;
    const schema = buildCase("stop", {}, {
      getSignal: async (symbol) => {
        if (symbol === STOP_A) {
          // A is stopped in the middle of its own tick, which still has a long way to go
          if (disposedAt === null && disposeA) {
            disposedAt = Date.now();
            disposeA();
          }
          await sleep(SLOW_TICK_MS);
        }
        return null;
      },
    });
    const done = new Set();
    const unDone = listenDoneLive((event) => {
      if (event.strategyName !== schema.strategyName) return;
      done.add(event.symbol);
    });
    const events = [];
    const unTick = listenSignalLive((event) => {
      if (event.strategyName === schema.strategyName) events.push(toTick(event));
    });
    let stoppedBAt = null;
    const unB = listenSignalLive(async (event) => {
      if (event.strategyName !== schema.strategyName || event.symbol !== STOP_B || stoppedBAt !== null) return;
      // B is idle: stop it through the async API on its first tick
      stoppedBAt = Date.now();
      await Live.stop(STOP_B, schema);
    });
    disposeA = Live.background(STOP_A, schema);
    const disposeB = Live.background(STOP_B, schema);
    const disposeC = Live.background(STOP_C, schema);
    let leftAB;
    try {
      leftAB = await waitForExit(schema, [STOP_A, STOP_B]);
      // C goes on alone for a while
      const cTicks = new Subject();
      const unC = listenSignalLive((event) => {
        if (event.strategyName === schema.strategyName && event.symbol === STOP_C && minutesOf(events, STOP_C) >= CASE_MINUTES) cTicks.next();
      });
      try {
        if (minutesOf(events, STOP_C) < CASE_MINUTES) {
          await Promise.race([cTicks.toPromise(), sleep(CASE_TIMEOUT_MS)]);
        }
      } finally {
        unC();
      }
    } finally {
      unDone();
      unTick();
      unB();
      disposeB();
      disposeC();
      await waitForExit(schema, [STOP_A, STOP_B, STOP_C]);
    }
    if (disposedAt === null) return fail("A was never disposed mid-tick");
    if (stoppedBAt === null) return fail("B was never stopped");
    if (!leftAB) return fail(`A and B did not leave within ${EXIT_TIMEOUT_MS} ms after the stops: ${describeTicks(events)}`);
    const missing = [STOP_A, STOP_B].filter((symbol) => !done.has(symbol));
    if (missing.length) return fail(`${missing.join(", ")} did not report done`);
    if (minutesOf(events, STOP_C) < CASE_MINUTES) return fail(`the peer must keep ticking after the stops, got ${minutesOf(events, STOP_C)} minutes: ${describeTicks(events)}`);
    if (!(await probeTicks(schema))) return fail("the probe did not tick: a stopped run left the lock held");
    pass(`A disposed mid-tick and B stopped idle both left and reported done, C ticked ${minutesOf(events, STOP_C)} minutes, probe ticked: ${describeTicks(events)}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

// ── Re-ticked close minutes ──────────────────────────────────────────────────

const RETICK_A = "ARETICKUSDT";
const RETICK_B = "BRETICKUSDT";
const RETICK_CAPITAL = 2_500;

/** A opens a one-minute long on every getSignal call (every other minute: the re-tick of the close minute is throttled); B sleeps `slowMs` first */
const buildRetickCase = (name, slowMs) => buildCase(name, {}, {
  getSignal: async (symbol) => {
    if (symbol === RETICK_B) await sleep(slowMs);
    return { ...LONG_DTO, cost: BUDGET_COST };
  },
});

/** A "closed" tick followed by another tick of the same symbol on the same minute: the re-tick of the close minute */
const reticksOf = (events, symbol) => events.filter((e, i) => e.symbol === symbol && e.action === "closed" && events.slice(i + 1).some((n) => n.symbol === symbol && n.when === e.when)).length;

/**
 * Runs both symbols with their opens (reserve at pendingAt) and closes (release at closeTimestamp) in one
 * journal. The journal itself is ordered by (timestamp, symbol, seq) whatever the arrival order; what the
 * lockstep bounds is the ARRIVAL order (`seq`): a row that arrives after rows of a later clock was written
 * by a symbol lagging behind its peer. Returns the rows and the largest such lag of the journal.
 */
const runRetickCase = async (schema, symbols) => {
  const giveUps = captureGiveUps();
  let result;
  try {
    result = await runBudgetCase(schema, symbols, {
      initialCapital: RETICK_CAPITAL,
      until: (events) => reticksOf(events, RETICK_A) >= 1 && untilMinutes(symbols, 3)(events),
    });
  } finally {
    giveUps.restore();
  }
  let journalLag = 0;
  let worst = [];
  let latest = -Infinity;
  let latestRow = null;
  for (const row of result.arrival) {
    if (latest - row.timestamp > journalLag) {
      journalLag = latest - row.timestamp;
      worst = [latestRow, row];
    }
    if (row.timestamp > latest) {
      latest = row.timestamp;
      latestRow = row;
    }
  }
  return { ...result, journalLag, worst, giveUps: giveUps.warnings };
};

test("LIVE LOCKSTEP x60: the re-ticked close minutes of one symbol keep the shared journal within one minute of the other in arrival order, the opens of one minute arrive in key order and the waits never give up; the control without lockstep falls a minute behind", async ({ pass, fail }) => {
  const RealDate = Date;
  const realStart = RealDate.now();
  const fakeNow = () => realStart + (RealDate.now() - realStart) * SCALE;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fakeNow());
      } else {
        super(...args);
      }
    }
    static now() {
      return fakeNow();
    }
    static [Symbol.hasInstance](value) {
      return value instanceof RealDate;
    }
  };
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  globalThis.setTimeout = Object.assign((fn, ms = 0, ...args) => realSetTimeout(fn, ms / SCALE, ...args), realSetTimeout);
  globalThis.setInterval = Object.assign((fn, ms = 0, ...args) => realSetInterval(fn, ms / SCALE, ...args), realSetInterval);
  try {
    setConfig({ CC_ENABLE_LOCKSTEP: true }, true);
    const symbols = [RETICK_A, RETICK_B];
    const on = await runRetickCase(buildRetickCase("turns-on", 5_000), symbols);
    if (!on.inTime) return fail(`A must re-tick a close minute and both must tick 3 minutes within ${CASE_TIMEOUT_MS / MIN_MS} min: ${describeTicks(on.events)}`);
    if (on.giveUps.length) return fail(`the waits gave up ${on.giveUps.length} time(s) on a re-ticking peer: ${JSON.stringify(on.giveUps)}`);
    const overdrafts = on.history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
    if (overdrafts.length) return fail(`overdraft under lockstep: ${describeRows(overdrafts)}`);
    if (on.journalLag >= MIN_MS) return fail(`a row arrived ${on.journalLag / MIN_MS} minutes behind an earlier one (${describeRows(on.worst)}); arrival order: ${describeRows(on.arrival)}`);
    if (on.maxLag > 0) return fail(`a tick arrived ${on.maxLag / MIN_MS} minute(s) behind a later one: ${describeTicks(on.events)}`);
    // the tie of the two opens on one minute is broken by the lockstep key (the symbol first): A's reserve
    // arrives before B's on every minute both open on
    const aOpens = on.arrival.filter((r) => r.type === "reserve" && r.symbol === RETICK_A);
    const ties = aOpens.map((r) => r.timestamp).filter((t) => on.arrival.some((r) => r.type === "reserve" && r.symbol === RETICK_B && r.timestamp === t));
    const outOfOrder = ties.filter((t) => on.arrival.findIndex((r) => r.type === "reserve" && r.symbol === RETICK_A && r.timestamp === t) > on.arrival.findIndex((r) => r.type === "reserve" && r.symbol === RETICK_B && r.timestamp === t));
    if (!ties.length) return fail(`expected both symbols to open on a common minute: ${describeRows(on.arrival)}`);
    if (outOfOrder.length) return fail(`the opens of one minute must arrive in the order of the symbols (A before B), B came first on ${outOfOrder.map((t) => new Date(t).toISOString().slice(11, 16)).join(",")}; arrival order: ${describeRows(on.arrival)}`);

    // the control: with the lockstep off A runs ahead of the sleeping B and the journal falls out of step
    setConfig({ CC_ENABLE_LOCKSTEP: false }, true);
    const off = await runRetickCase(buildRetickCase("turns-off", SLOW_TICK_MS), symbols);
    if (off.journalLag < MIN_MS) return fail(`the control did not bite: with the lockstep off the rows still arrived within a minute (max lag ${off.journalLag / MIN_MS} min); arrival order: ${describeRows(off.arrival)}`);
    pass(`lockstep on: ${on.history.length} rows, ${reticksOf(on.events, RETICK_A)} re-tick(s) of A, journal lag ${on.journalLag / MIN_MS} min, tick lag 0, ${ties.length} tie(s) all A before B, no give-up; off: journal lag ${off.journalLag / MIN_MS} min`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.setTimeout = realSetTimeout;
    globalThis.setInterval = realSetInterval;
  }
});

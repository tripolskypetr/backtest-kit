import { test } from "worker-testbed";
import {
  addExchangeSchema,
  addFrameSchema,
  addStrategySchema,
  Backtest,
  listenBacktestProgress,
  listenDoneBacktest,
  listenError,
  listenIdlePing,
  listenSignalBacktest,
  listenActivePing,
  listenSchedulePing,
  listenActivePingInterval,
  listenSchedulePingInterval,
  listenIdlePingInterval,
  listenSignal,
  listenSignalEvent,
  listenOrderSchedule,
  listenStrategyCommit,
  listenHighestProfit,
  listenMaxDrawdown,
  listenPause,
  listenSync,
  listenCheck,
  listenOrderFill,
  listenOrderReject,
  listenOrderContinue,
  listenOrderStop,
  listenPartialProfitAvailable,
  listenPartialLossAvailable,
  listenBreakevenAvailable,
  listenRisk,
  addRiskSchema,
  addActionSchema,
  getCandlesSampled,
  ActionBase,
  listenBeforeStart,
  listenAfterEnd,
  listenPerformance,
  listenValidation,
  listenExit,
  setConfig,
  Budget,
  BudgetRejectedError,
} from "../../build/index.mjs";
import { Subject, sleep } from "functools-kit";

/**
 * CC_BACKTEST_LOCKSTEP: several backtests run in parallel through Backtest.background,
 * some strategies block inside getSignal on every tick (sleep), the others return at
 * once. Each timeframe iteration emits a backtest progress event with its `when`;
 * the spread between the latest `when` of the symbols is the clock divergence.
 *
 *   on       - two symbols: the fast one cannot run ahead, the spread never exceeds one timeframe
 *   off      - two symbols: the fast one finishes while the slow one sits on its first ticks
 *   on x10   - ten symbols with different tick delays: the spread still never exceeds one timeframe
 *   ping     - no getSignal at all: the position is opened from listenIdlePing via
 *              Backtest.commitCreateSignal; the replay of a 60-minute position moves that
 *              symbol's clock ahead by its lifetime, so the spread is bounded by lifetime + 1 timeframe
 *   budget   - the Budget is driven from the pings: _getFree on every schedule ping, _reserve on the
 *              first active ping of a signal, _release on close. Capital fits one position; the slow
 *              symbol's scheduled signal activates between two positions of the fast one. With lockstep
 *              the fast symbol's next reserve sees it and is REFUSED; without lockstep the fast symbol
 *              has already reserved on a free balance and the slow row lands before it: an OVERDRAFT.
 *   order    - the budget journal is the same whatever order the symbols were launched in
 *   break    - a consumer breaking out of Backtest.run while its iteration holds the lock
 *              releases it (finally): the peer backtest still finishes
 *   fatal    - a backtest dying on a fatal tick error releases the lock the same way
 *   order    - every progress / idle / schedule / active ping of both symbols is appended to one array
 *              in arrival order while every handler holds on a long sleep (a real timer, so the event loop
 *              is free to run the other symbol); under lockstep the symbols only ever switch at a lock
 *              boundary: a new iteration (progress) or the timeframe boundary inside a replay where the
 *              orchestrator hands the lock off (last candle before the boundary / first candle on it)
 *   jump     - BACKTEST_FN replays a whole ARRAY of candles inside one locked iteration, so without the
 *              ping hand-off the symbol's clock would jump by the position lifetime and a budget write from
 *              the middle of the replay (a DCA top-up on hour 3) would be checked against a journal the
 *              lagging peer has not written to yet. With the hand-off the peer's reserve on hour 2 is in
 *              the journal first and the top-up is REFUSED instead of ending in overdraft
 *   errors   - the hand-off must never hang: ping listeners that throw, a peer dying in getSignal while
 *              the replaying symbol is parked in spinLock, a candle fetch failing in the middle of a
 *              chunked replay, eight symbols with throwing listeners and a dying peer. Every survivor
 *              reports done within a timeout and a probe backtest launched afterwards finishes too,
 *              which it cannot do if the lock was left held
 *   listeners- every listen* that StrategyConnectionService feeds through a subject gets a listener
 *              that throws on every other event. The backtest scenario fires the pings, the signal /
 *              schedule / commit events, highest profit and max drawdown; pause, sync / check and the
 *              order fill / reject / continue / stop channels are live-only (CREATE_SYNC_FN returns
 *              "confirmed" without emitting when event.backtest is true) and stay subscribed but silent
 *   budget   - the same backtest channels drive the Budget with NO try/catch in the handlers
 *   callbacks  (CC_BUDGET_THROW_ON_REJECT on, so a refusal is a thrown BudgetRejectedError): a reserve
 *   callbacks  on the first active ping, the same id reserved AGAIN on the second one (an Error thrown
 *              out of the queued dispatch), a withdraw above the held amount from listenMaxDrawdown
 *              (a BudgetRejectedError thrown out of the handler), deposits from listenHighestProfit and
 *              listenOrderSchedule, reads from the rest. Nothing hangs, the journal stays consistent and
 *              the budget's write queue is still alive afterwards
 *   partial  - the Partial / Breakeven / Risk connection services: a partial exit AND a budget reserve
 *              from listenPartialProfitAvailable in the middle of a replay, a deposit from
 *              listenBreakevenAvailable, a read from listenRisk, every handler throwing on odd events,
 *              while the peer competes for the same money. The reserve from the partial callback is
 *              checked against the peer's rows (lockstep hand-off), ends as a reserve or a refusal,
 *              never as an overdraft; nothing hangs
 *   steps    - the peer runs on a 15m frame while the replaying symbol runs on a 1h frame: the hand-off
 *              follows the finest step among the running backtests and every iteration starts behind a
 *              time barrier, so the peer's 01:15 reserve (held for an hour) is in the journal before the
 *              1h symbol writes at 01:46, and the clocks stay within the coarser step
 *   actions  - the same budget writes and throws from an addActionSchema class (ActionConnectionService):
 *              pingScheduled / pingActive / signalBacktest / partialProfitAvailable / breakevenAvailable /
 *              riskRejection hooks reserve, deposit, withdraw, release and explode
 *   rest     - the emitters outside the connection layer that a backtest feeds: beforeStart / afterEnd
 *              (BacktestLogicPublicService), backtestProgress / performance (the orchestrator loop),
 *              validation (ClientRisk), done (Backtest), error and exit. Their listeners touch the budget
 *              and throw on every other event; a throwing listener must neither hang nor kill the run
 *   late     - a second Backtest.background joins when the first one is already on hour 6: the early
 *              one stalls until the late one has caught up, from then on they stay within a timeframe;
 *              the late one's rows land in the journal BEFORE the early one's already-written rows,
 *              so the early rows written before the join may end in overdraft (shown, never hidden),
 *              while no row written after the join does
 *   stride   - frame watchInterval = 1 day on an hourly entry interval (the backtest-kit-template setup:
 *              daily bars sampled to minutes): a replay evaluates one candle a day and crosses 24
 *              boundaries between two pings, so the hand-off must derive the boundary from the candle
 *              and run before the candle's listeners. A's DCA reserve on the day-3 ping (23:59) must see
 *              B's reserve of 22:59 the same day and be refused
 *   mixed    - two different strategies on different timeframes: a 15m strategy on a 15m frame from
 *              00:00 and a 4h strategy on a 1h frame whose frame starts six hours later. The early one
 *              runs alone until the late frame's start, then they advance within the coarser step;
 *              the strategy interval only throttles getSignal and never moves the iterations
 *   launch   - the Launcher loop: five Backtest.background in a row, every symbol opens on its first
 *              tick, capital for two. Every first reserve carries the same logical time, the fold
 *              includes equal timestamps, so the third symbol onwards is REFUSED and no row ever
 *              overdrafts, with lockstep on and off alike
 *   join     - the same Launcher loop, but one symbol's candles come back only after a macrotask
 *              (a slow exchange, a network fetch): Lookup registers it synchronously while its
 *              lockstep cursor appears only after that fetch. The fast symbol must not run ahead
 *              alone in the meantime: the first iteration starts after a macrotask and waits for
 *              every launched activity to have a cursor, so the slow symbol's scheduled reserve at
 *              01:46 is in before the fast symbol writes at 02:00
 *   serial   - the same loop against an exchange that answers the first fetch of every symbol (the
 *              before-start price, fetched before the cursor exists) one after the other: ten starts
 *              register over 4 s, or one straggler registers after 3 s. A launched peer still fetching
 *              is alive, so the join waits for its cursor however long that takes instead of a fixed
 *              budget (a start that dies drops its activity and is not waited for): no give-up warning,
 *              no symbol ticks 01:00 before every launched symbol ticked 00:00. A lone Backtest.background
 *              outside the Launcher waits for nobody: its first tick follows its own start fetch
 *   run      - contract: Backtest.run is not part of the join (Lookup does not list it) and joins the
 *              lockstep only once its run has started; next to backgrounds it must never hang or
 *              break anything, and from the moment it is in the clocks stay within a timeframe
 *   stop     - contract: a backtest stopped mid-replay (dispose of Backtest.background, Backtest.stop)
 *              finishes its position, reports done and leaves the lock; its peers and a probe finish.
 *              CC_BACKTEST_LOCKSTEP itself is read at launch and never changes while backtests run
 *   turns    - contract: a peer that takes a lock turn has made progress even when the turn leaves its
 *              clock and its parking as they were: the first iteration (run at the clock the cursor was
 *              created with), the re-tick of a stop_loss / time_expired close dated on an entry step.
 *              The waits never give up on such a peer: no "gave up" warning, the ticks on the next
 *              boundary keep the key order and the replayed candle on it lands after them
 */
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

const FRAME_START = Date.parse("2024-01-01T00:00:00Z");
const FRAME_HOURS = 12;
const FRAME_END = FRAME_START + FRAME_HOURS * HOUR_MS;
/** A position opened on the last timeframe closes one candle past the frame end: the journal is read after that */
const JOURNAL_END = FRAME_END + HOUR_MS;

const SLOW_SYMBOL = "SLOWUSDT";
const FAST_SYMBOL = "FASTUSDT";
const SLOW_TICK_MS = 25;

/** Ten symbols: every other one blocks in getSignal, each with its own delay */
const MANY_SYMBOLS = Array.from({ length: 10 }, (_, i) => `LS${i}USDT`);
const MANY_TICK_MS = Object.fromEntries(MANY_SYMBOLS.map((symbol, i) => [symbol, i % 2 ? 5 * i : 0]));

/** Lifetime of the position opened from the idle ping; flat candles close it by time_expired */
const PING_SIGNAL_MINUTES = 60;

const buildCase = (name, tickDelayMs, { withGetSignal = true } = {}) => {
  const exchangeName = `lockstep-exchange-${name}`;
  const strategyName = `lockstep-strategy-${name}`;
  const frameName = `lockstep-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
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
    // no signals: every timeframe is a plain tick; the delayed symbols block on each of them
    ...(withGetSignal && {
      getSignal: async (symbol) => {
        const delay = tickDelayMs[symbol] ?? 0;
        if (delay > 0) {
          await sleep(delay);
        }
        return null;
      },
    }),
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/**
 * Runs every symbol in the background, waits for all of them to finish and returns
 * the largest clock spread (ms) observed between the symbols' latest `when`, over
 * every progress event emitted once all symbols had started and before any finished.
 */
const runCase = async (schema, symbols) => {
  const events = [];
  const unProgress = listenBacktestProgress((event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.progress >= 1) return;
    events.push({ symbol: event.symbol, when: event.when.getTime() });
  });

  const doneSubject = new Subject();
  let doneCount = 0;
  const unDone = listenDoneBacktest((event) => {
    if (event.frameName !== schema.frameName) return;
    doneCount += 1;
    if (doneCount === symbols.length) doneSubject.next();
  });
  let errorCaught = null;
  const unError = listenError((error) => {
    errorCaught = error;
    doneSubject.next();
  });

  for (const symbol of symbols) {
    Backtest.background(symbol, schema);
  }

  await doneSubject.toPromise();
  unProgress();
  unDone();
  unError();

  if (errorCaught) {
    throw new Error(`backtest failed: ${errorCaught.message || errorCaught}`);
  }

  const latest = new Map();
  let maxSpread = 0;
  for (const { symbol, when } of events) {
    latest.set(symbol, when);
    if (latest.size === symbols.length) {
      const whens = Array.from(latest.values());
      maxSpread = Math.max(maxSpread, Math.max(...whens) - Math.min(...whens));
    }
  }
  const ticks = Object.fromEntries(symbols.map((symbol) => [symbol, events.filter((e) => e.symbol === symbol).length]));
  return { events, maxSpread, ticks };
};

/** Fails when a symbol ticked fewer times than the frame has timeframes; returns true on failure */
const failedTickCount = (ticks, fail) => {
  const short = Object.entries(ticks).filter(([, count]) => count < FRAME_HOURS);
  if (short.length) {
    fail(`expected at least ${FRAME_HOURS} ticks per symbol, got ${short.map(([s, c]) => `${s}=${c}`).join(", ")}`);
    return true;
  }
  return false;
};

test("LOCKSTEP: with CC_BACKTEST_LOCKSTEP the fast backtest never runs more than one timeframe ahead of the one blocked in getSignal", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const schema = buildCase("on", { [SLOW_SYMBOL]: SLOW_TICK_MS });
  const { events, maxSpread, ticks } = await runCase(schema, symbols);
  if (failedTickCount(ticks, fail)) return;
  if (maxSpread > HOUR_MS) {
    return fail(`clocks diverged by ${maxSpread / HOUR_MS} timeframes with lockstep on (expected at most 1)`);
  }
  pass(`lockstep on: max spread ${maxSpread / HOUR_MS} timeframe(s) over ${events.length} ticks`);
});

test("LOCKSTEP: without CC_BACKTEST_LOCKSTEP the fast backtest runs ahead of the blocked one (the harness detects divergence)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: false }, true);
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const schema = buildCase("off", { [SLOW_SYMBOL]: SLOW_TICK_MS });
  const { events, maxSpread } = await runCase(schema, symbols);
  if (maxSpread <= HOUR_MS) {
    return fail(`expected the clocks to diverge by more than one timeframe with lockstep off, got ${maxSpread / HOUR_MS}`);
  }
  pass(`lockstep off: max spread ${maxSpread / HOUR_MS} timeframes over ${events.length} ticks`);
});

test("LOCKSTEP: ten background backtests with different tick delays stay within one timeframe of each other", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildCase("many", MANY_TICK_MS);
  const { events, maxSpread, ticks } = await runCase(schema, MANY_SYMBOLS);
  if (failedTickCount(ticks, fail)) return;
  if (maxSpread > HOUR_MS) {
    return fail(`clocks diverged by ${maxSpread / HOUR_MS} timeframes across ${MANY_SYMBOLS.length} backtests (expected at most 1)`);
  }
  pass(`lockstep on x${MANY_SYMBOLS.length}: max spread ${maxSpread / HOUR_MS} timeframe(s) over ${events.length} ticks`);
});

test("LOCKSTEP: a strategy without getSignal that opens from listenIdlePing + commitCreateSignal stays in lockstep", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const tickDelayMs = { [SLOW_SYMBOL]: SLOW_TICK_MS };
  const schema = buildCase("ping", tickDelayMs, { withGetSignal: false });

  // One position per symbol, queued from the first idle ping; the slow symbol blocks inside the ping handler
  const committed = new Set();
  const unPing = listenIdlePing(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    const delay = tickDelayMs[event.symbol] ?? 0;
    if (delay > 0) {
      await sleep(delay);
    }
    if (committed.has(event.symbol)) return;
    committed.add(event.symbol);
    await Backtest.commitCreateSignal(event.symbol, schema, {
      position: "long",
      priceStopLoss: event.currentPrice * 0.85,
      priceTakeProfit: event.currentPrice * 1.19,
      cost: 1000,
      minuteEstimatedTime: PING_SIGNAL_MINUTES,
    });
  });
  const signals = [];
  const unSignal = listenSignalBacktest((event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.action === "opened" || event.action === "closed") {
      signals.push({ symbol: event.symbol, action: event.action, closeReason: event.action === "closed" ? event.closeReason : null });
    }
  });

  let result;
  try {
    result = await runCase(schema, symbols);
  } finally {
    unPing();
    unSignal();
  }
  const { events, maxSpread } = result;

  for (const symbol of symbols) {
    const opened = signals.filter((e) => e.symbol === symbol && e.action === "opened").length;
    const closed = signals.filter((e) => e.symbol === symbol && e.action === "closed");
    if (opened < 1 || closed.length < 1) {
      return fail(`${symbol}: expected a position opened from the idle ping and closed, got opened=${opened} closed=${closed.length}`);
    }
    if (closed[0].closeReason !== "time_expired") {
      return fail(`${symbol}: flat candles must close the position by time_expired, got ${closed[0].closeReason}`);
    }
  }
  const bound = PING_SIGNAL_MINUTES * MIN_MS + HOUR_MS;
  if (maxSpread > bound) {
    return fail(`clocks diverged by ${maxSpread / HOUR_MS} timeframes (expected at most lifetime + 1 = ${bound / HOUR_MS})`);
  }
  pass(`lockstep on, idle ping: max spread ${maxSpread / HOUR_MS} timeframe(s) over ${events.length} ticks, ${signals.length} signal events`);
});

// ── Budget driven from the pings ─────────────────────────────────────────────

const BUDGET_NAME = "fund";
const BUDGET_CAPITAL = 1_500;
const BUDGET_COST = 1_000;
const FAST_MINUTES = 30;
const SLOW_MINUTES = 90;
/** The slow symbol places its only (scheduled) signal on this timeframe */
const SLOW_SIGNAL_AT = FRAME_START + 1 * HOUR_MS;
/** The slow symbol's price dips below the scheduled priceOpen from this minute of the signal's hour until the hour ends */
const SLOW_DIP_MINUTE = 45;

const buildBudgetCase = (name) => {
  const exchangeName = `lockstep-budget-exchange-${name}`;
  const strategyName = `lockstep-budget-strategy-${name}`;
  const frameName = `lockstep-budget-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    // FAST: flat 100. SLOW: 100, dipping to 98 from minute 45 of the signal's hour so a long with priceOpen 99
    // is scheduled at the hour and activates mid-hour, between two positions of the fast symbol
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const inDip = timestamp >= SLOW_SIGNAL_AT + SLOW_DIP_MINUTE * MIN_MS && timestamp < SLOW_SIGNAL_AT + HOUR_MS;
        const price = symbol === SLOW_SYMBOL && inDip ? 98 : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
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
    getSignal: async (symbol, when) => {
      if (symbol === FAST_SYMBOL) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: BUDGET_COST, minuteEstimatedTime: FAST_MINUTES };
      }
      if (when.getTime() === SLOW_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: BUDGET_COST, minuteEstimatedTime: SLOW_MINUTES };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/**
 * Wires the budget to the ping listeners for one run and returns the journal as of the frame end
 * together with the free-balance reads taken on schedule pings and the refused reserves.
 */
const runBudgetCase = async (schema, symbols) => {
  Budget.enable();
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: BUDGET_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });

  const scheduleReads = [];
  const rejects = [];
  const reserved = new Set();

  const unSchedule = listenSchedulePing(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.symbol === SLOW_SYMBOL) {
      await sleep(2);
    }
    const free = await Budget._getFree(contextOf(event.symbol, event.when));
    scheduleReads.push({ symbol: event.symbol, when: event.when.getTime(), free });
  });
  const unActive = listenActivePing(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.symbol === SLOW_SYMBOL) {
      await sleep(2);
    }
    if (reserved.has(event.data.id)) return;
    reserved.add(event.data.id);
    if (!(await Budget._reserve({ id: event.data.id, amount: BUDGET_COST, note: event.symbol }, contextOf(event.symbol, event.when)))) {
      rejects.push({ symbol: event.symbol, when: event.when.getTime() });
    }
  });
  const unClosed = listenSignalBacktest(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.action !== "closed") return;
    await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
  });

  let result;
  try {
    result = await runCase(schema, symbols);
  } finally {
    unSchedule();
    unActive();
    unClosed();
  }
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  return { ...result, scheduleReads, rejects, history };
};

const describeRows = (rows) => rows.map((r) => `${r.type}:${r.symbol}@${new Date(r.timestamp).toISOString().slice(11, 16)}${r.overdraft !== undefined ? `(overdraft ${r.overdraft})` : ""}`).join(", ");

test("LOCKSTEP + BUDGET: with lockstep the budget driven from schedule/active pings refuses the colliding reserve instead of overdrafting", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const schema = buildBudgetCase("on");
  const { maxSpread, scheduleReads, rejects, history } = await runBudgetCase(schema, symbols);

  if (!scheduleReads.length) return fail("expected the slow symbol's scheduled signal to ping the budget before activating");
  const negativeRead = scheduleReads.find((r) => r.free < 0);
  if (negativeRead) return fail(`a schedule ping read a negative free balance: ${JSON.stringify(negativeRead)}`);

  const slowReserve = history.find((r) => r.type === "reserve" && r.symbol === SLOW_SYMBOL);
  if (!slowReserve) return fail(`the slow symbol never reserved from its active ping: ${describeRows(history)}`);
  if (slowReserve.timestamp <= SLOW_SIGNAL_AT || slowReserve.timestamp >= SLOW_SIGNAL_AT + HOUR_MS) {
    return fail(`the slow reserve must sit mid-hour after activation, got ${new Date(slowReserve.timestamp).toISOString()}`);
  }

  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`lockstep on: expected no overdraft, got ${describeRows(overdrafts)}`);
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (negativeRow) return fail(`lockstep on: free balance went negative at ${describeRows([negativeRow])}`);
  if (!rejects.length || rejects.some((r) => r.symbol !== FAST_SYMBOL)) {
    return fail(`lockstep on: expected the fast symbol's colliding reserve to be refused, got ${JSON.stringify(rejects)}`);
  }
  const rejectRows = history.filter((r) => r.type === "reject");
  if (rejectRows.length !== rejects.length) return fail(`every refused reserve must leave a reject row: rows=${rejectRows.length} thrown=${rejects.length}`);

  pass(`lockstep on + budget: ${rejects.length} refused, 0 overdraft, spread ${maxSpread / HOUR_MS} tf, journal: ${describeRows(history)}`);
});

test("LOCKSTEP + BUDGET: without lockstep the slow symbol's reserve lands before the fast symbol's and leaves an overdraft row", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: false }, true);
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const schema = buildBudgetCase("off");
  const { maxSpread, history } = await runBudgetCase(schema, symbols);

  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (!overdrafts.length) return fail(`lockstep off: expected an overdraft on a fast reserve, journal: ${describeRows(history)}`);
  if (overdrafts.some((r) => r.symbol !== FAST_SYMBOL)) return fail(`the overdraft must be on the fast symbol's rows, got ${describeRows(overdrafts)}`);

  pass(`lockstep off + budget: ${overdrafts.length} overdraft row(s), spread ${maxSpread / HOUR_MS} tf, journal: ${describeRows(history)}`);
});

// ── Lock hygiene ─────────────────────────────────────────────────────────────

/** Resolves true when the symbol's backtest reports done within the timeout, false otherwise */
const waitForDone = async (schema, symbol, timeoutMs) => {
  const doneSubject = new Subject();
  const unDone = listenDoneBacktest((event) => {
    if (event.frameName !== schema.frameName) return;
    if (event.symbol !== symbol) return;
    doneSubject.next();
  });
  try {
    return await Promise.race([
      doneSubject.toPromise().then(() => true),
      sleep(timeoutMs).then(() => false),
    ]);
  } finally {
    unDone();
  }
};

const PEER_SYMBOL = "PEERUSDT";
const PEER_TIMEOUT_MS = 10_000;

/** Rows of a journal without the run-specific signal ids: what two runs of the same scenario must share */
const journalShape = (rows) => rows.map((r) => [
  r.type,
  r.symbol,
  r.timestamp,
  "amount" in r ? r.amount : null,
  "requested" in r ? r.requested : null,
  r.balance.capital,
  r.balance.deployed,
  r.balance.free,
  r.overdraft ?? null,
].join("|"));

test("LOCKSTEP + BUDGET: the journal is the same whatever order the symbols were launched in", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const first = await runBudgetCase(buildBudgetCase("order-a"), [SLOW_SYMBOL, FAST_SYMBOL]);
  const second = await runBudgetCase(buildBudgetCase("order-b"), [FAST_SYMBOL, SLOW_SYMBOL]);
  const a = journalShape(first.history);
  const b = journalShape(second.history);
  if (a.length !== b.length) {
    return fail(`journals differ in length: ${a.length} vs ${b.length}\n${describeRows(first.history)}\n${describeRows(second.history)}`);
  }
  const mismatch = a.findIndex((row, i) => row !== b[i]);
  if (mismatch !== -1) {
    return fail(`journals differ at row ${mismatch}: ${a[mismatch]} vs ${b[mismatch]}`);
  }
  pass(`same journal of ${a.length} rows from both launch orders`);
});

test("LOCKSTEP: a consumer breaking out of Backtest.run releases the lock, the peer backtest still finishes", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildBudgetCase("break");
  const peerDone = waitForDone(schema, PEER_SYMBOL, PEER_TIMEOUT_MS);

  // PEER ticks without signals; FAST opens on every tick and its consumer leaves on the first opened event,
  // i.e. in the middle of the locked iteration (the yield happens with the lock held)
  Backtest.background(PEER_SYMBOL, schema);
  let left = null;
  for await (const result of Backtest.run(FAST_SYMBOL, schema)) {
    if (result.action === "opened") {
      left = result;
      break;
    }
  }
  if (!left) return fail("expected the fast backtest to yield an opened signal to break on");

  if (!(await peerDone)) {
    return fail(`the peer backtest did not finish within ${PEER_TIMEOUT_MS} ms after the consumer broke out: the lock was not released`);
  }
  pass("peer finished after the consumer broke out of Backtest.run mid-iteration");
});

test("LOCKSTEP: a backtest dying on a fatal tick error releases the lock, the peer backtest still finishes", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const DEAD_SYMBOL = "DEADUSDT";
  const exchangeName = "lockstep-fatal-exchange";
  const strategyName = "lockstep-fatal-strategy";
  const frameName = "lockstep-fatal-frame";
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, _interval, since, limit) => {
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
  let deadTicks = 0;
  addStrategySchema({
    strategyName,
    interval: "1h",
    // the dead symbol throws inside its third tick, while it holds the lockstep lock
    getSignal: async (symbol) => {
      if (symbol === DEAD_SYMBOL && ++deadTicks === 3) {
        throw new Error("lockstep fatal: strategy exploded");
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  const schema = { exchangeName, strategyName, frameName };

  // a fatal tick error ends in process.exit(-1); the stub turns it into a throw so the worker survives
  const realExit = process.exit;
  const realError = console.error;
  process.exit = (code) => { throw new Error(`process.exit(${code})`); };
  console.error = () => void 0;
  try {
    const peerDone = waitForDone(schema, PEER_SYMBOL, PEER_TIMEOUT_MS);
    Backtest.background(DEAD_SYMBOL, schema);
    Backtest.background(PEER_SYMBOL, schema);
    if (!(await peerDone)) {
      return fail(`the peer backtest did not finish within ${PEER_TIMEOUT_MS} ms after its peer died: the lock was not released`);
    }
  } finally {
    process.exit = realExit;
    console.error = realError;
  }
  if (deadTicks < 3) return fail(`the dead symbol never reached its fatal tick, ticks=${deadTicks}`);
  pass("peer finished after its peer died on a fatal tick error");
});

// ── Ping order without timers ────────────────────────────────────────────────

const PING_A = "PINGAUSDT";
const PING_B = "PINGBUSDT";
/** Both symbols place a scheduled long on this timeframe; the dip activates it mid-hour, then it lives 60 minutes */
const PING_SIGNAL_AT = FRAME_START + 1 * HOUR_MS;

const buildPingOrderCase = (name) => {
  const exchangeName = `lockstep-order-exchange-${name}`;
  const strategyName = `lockstep-order-strategy-${name}`;
  const frameName = `lockstep-order-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const inDip = timestamp >= PING_SIGNAL_AT + SLOW_DIP_MINUTE * MIN_MS && timestamp < PING_SIGNAL_AT + HOUR_MS;
        const price = inDip ? 98 : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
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
    // idle ticks everywhere except the signal hour: scheduled pings until the dip, then active pings for an hour
    getSignal: async (_symbol, when) => {
      if (when.getTime() === PING_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: 60 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/**
 * Every ping handler parks on a real timer this long before it records the ping: a microtask
 * could be flushed implicitly by the emitter's own queue, a timer cannot, so the other symbol
 * gets a full turn of the event loop to sneak its pings in if nothing holds it back.
 */
const PING_HANDLER_SLEEP_MS = 20;

/**
 * Runs both symbols and returns every progress marker and ping in arrival order,
 * plus the blocks between consecutive progress markers that mix symbols.
 */
const runPingOrderCase = async (schema) => {
  const symbols = [PING_A, PING_B];
  const order = [];
  const push = (kind) => async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (kind === "progress" && event.progress >= 1) return;
    await sleep(PING_HANDLER_SLEEP_MS);
    order.push({ symbol: event.symbol, kind, when: event.when.getTime() });
  };
  const unsubscribe = [
    listenBacktestProgress(push("progress")),
    listenIdlePing(push("idle")),
    listenSchedulePing(push("schedule")),
    listenActivePing(push("active")),
  ];
  try {
    await runCase(schema, symbols);
  } finally {
    unsubscribe.forEach((un) => un());
  }

  // A switch from one symbol's entry to another's is legal only at a lock boundary: the next entry
  // starts an iteration (progress: an entry step or the re-ticked minute of a close), or the
  // previous entry is the last candle before a timeframe boundary (the replay handed the lock off
  // there), or the next entry is the first candle on a boundary (the replay resumed there).
  // Anything else is an await that let the peer in.
  const describe = (e) => `${e.kind}:${e.symbol}@${new Date(e.when).toISOString().slice(11, 16)}`;
  const illegalSwitches = [];
  for (let i = 1; i < order.length; i++) {
    const prev = order[i - 1];
    const next = order[i];
    if (prev.symbol === next.symbol) continue;
    const legal =
      next.kind === "progress" ||
      (prev.when + MIN_MS) % HOUR_MS === 0 ||
      next.when % HOUR_MS === 0;
    if (!legal) illegalSwitches.push(`${describe(prev)} -> ${describe(next)}`);
  }

  const kinds = Object.fromEntries(symbols.map((symbol) => [symbol, Object.fromEntries(["idle", "schedule", "active"].map((kind) => [kind, order.filter((e) => e.symbol === symbol && e.kind === kind).length]))]));
  return { order, illegalSwitches, kinds };
};

/** Fails unless every symbol produced idle, schedule and active pings; returns true on failure */
const failedPingKinds = (kinds, fail) => {
  for (const [symbol, counts] of Object.entries(kinds)) {
    const missing = Object.entries(counts).filter(([, count]) => count === 0).map(([kind]) => kind);
    if (missing.length) {
      fail(`${symbol} produced no ${missing.join(" / ")} pings: ${JSON.stringify(counts)}`);
      return true;
    }
  }
  return false;
};

test("LOCKSTEP: a ping handler parked on a long sleep never lets another symbol's pings in except at a lock boundary (iteration start or timeframe hand-off)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const { order, illegalSwitches, kinds } = await runPingOrderCase(buildPingOrderCase("on"));
  if (failedPingKinds(kinds, fail)) return;
  if (illegalSwitches.length) {
    return fail(`${illegalSwitches.length} switch(es) between symbols away from a lock boundary; first: ${illegalSwitches.slice(0, 4).join("; ")}`);
  }
  pass(`${order.length} entries, symbols switch only at lock boundaries: ${JSON.stringify(kinds)}`);
});

test("LOCKSTEP: without lockstep the pings of the two symbols interleave inside an iteration (the harness detects it)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: false }, true);
  const { order, illegalSwitches, kinds } = await runPingOrderCase(buildPingOrderCase("off"));
  if (failedPingKinds(kinds, fail)) return;
  if (!illegalSwitches.length) {
    return fail(`expected interleaved pings with lockstep off, every one of the ${order.length} entries switched at a lock boundary`);
  }
  pass(`lockstep off: ${illegalSwitches.length} switch(es) away from a lock boundary over ${order.length} entries`);
});

// ── Array replay inside one locked iteration ─────────────────────────────────

const JUMP_SYMBOL = "JUMPUSDT";
const LAG_SYMBOL = "LAGUSDT";
const JUMP_CAPITAL = 2_500;
const JUMP_COST = 1_000;
/** The jumping symbol opens on hour 0 and holds for 5 hours: one BACKTEST_FN call replays 300 candles under the lock */
const JUMP_MINUTES = 300;
/** Mid-replay the jumping symbol tops the position up (a DCA entry) once its clock passes this hour */
const JUMP_DCA_AT = FRAME_START + 3 * HOUR_MS;
/** The lagging symbol opens on hour 2 for 90 minutes: still open on hour 3, inserted before the top-up */
const LAG_SIGNAL_AT = FRAME_START + 2 * HOUR_MS;
const LAG_MINUTES = 90;

const buildJumpCase = (name) => {
  const exchangeName = `lockstep-jump-exchange-${name}`;
  const strategyName = `lockstep-jump-strategy-${name}`;
  const frameName = `lockstep-jump-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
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
    getSignal: async (symbol, when) => {
      if (symbol === JUMP_SYMBOL && when.getTime() === FRAME_START) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: JUMP_COST, minuteEstimatedTime: JUMP_MINUTES };
      }
      if (symbol === LAG_SYMBOL && when.getTime() === LAG_SIGNAL_AT) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: JUMP_COST, minuteEstimatedTime: LAG_MINUTES };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/** Reserves on the first active ping of every signal, tops the jumping position up mid-replay, releases on close */
const runJumpCase = async (schema) => {
  Budget.enable();
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: JUMP_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });

  const reserved = new Set();
  const toppedUp = new Set();
  const rejects = [];
  const reserve = async (id, note, event) => {
    if (!(await Budget._reserve({ id, amount: JUMP_COST, note }, contextOf(event.symbol, event.when)))) {
      rejects.push({ symbol: event.symbol, id, when: event.when.getTime() });
    }
  };
  const unActive = listenActivePing(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (!reserved.has(event.data.id)) {
      reserved.add(event.data.id);
      await reserve(event.data.id, "entry", event);
      return;
    }
    if (event.symbol === JUMP_SYMBOL && event.when.getTime() >= JUMP_DCA_AT && !toppedUp.has(event.data.id)) {
      toppedUp.add(event.data.id);
      await reserve(`${event.data.id}-dca`, "dca", event);
    }
  });
  const unClosed = listenSignalBacktest(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.action !== "closed") return;
    const context = contextOf(event.symbol, new Date(event.closeTimestamp));
    await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, context);
    if (toppedUp.has(event.signal.id)) {
      await Budget._release({ id: `${event.signal.id}-dca`, pnl: 0 }, context);
    }
  });

  let result;
  try {
    result = await runCase(schema, [JUMP_SYMBOL, LAG_SYMBOL]);
  } finally {
    unActive();
    unClosed();
  }
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  return { ...result, rejects, history };
};

test("LOCKSTEP + BUDGET: a mid-replay budget write sees what the lagging peer wrote before it (the top-up is refused, no overdraft)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const { history, rejects } = await runJumpCase(buildJumpCase("on"));

  const lag = history.find((r) => r.type === "reserve" && r.symbol === LAG_SYMBOL);
  if (!lag) return fail(`expected the lagging reserve in the journal: ${describeRows(history)}`);
  const topUpReject = rejects.find((r) => r.symbol === JUMP_SYMBOL && r.id.endsWith("-dca"));
  if (!topUpReject) return fail(`the DCA top-up on hour 3 must be refused once the lagging reserve of hour 2 is in the journal; rejects=${JSON.stringify(rejects)}; journal: ${describeRows(history)}`);
  if (!(lag.timestamp < topUpReject.when)) return fail(`the lagging reserve must precede the top-up in logical time: ${new Date(lag.timestamp).toISOString()} vs ${new Date(topUpReject.when).toISOString()}`);
  const rejectRow = history.find((r) => r.type === "reject" && r.symbol === JUMP_SYMBOL && r.timestamp === topUpReject.when);
  if (!rejectRow) return fail(`the refused top-up must leave a reject row at ${new Date(topUpReject.when).toISOString()}: ${describeRows(history)}`);

  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (overdrafts.length || negativeRow) {
    return fail(`the replayed symbol wrote from the future: ${describeRows(overdrafts)}; journal: ${describeRows(history)}`);
  }
  pass(`lockstep on: the top-up on hour 3 was refused against the lagging reserve of hour 2, journal: ${describeRows(history)}`);
});

// ── Hand-off under errors ────────────────────────────────────────────────────

const ERROR_TIMEOUT_MS = 15_000;
const PROBE_SYMBOL = "PROBEUSDT";

/**
 * Exchange + strategy for the error cases: every symbol in `positions` opens a market
 * long at `at` for `minutes` (Infinity = chunked replay), `fatalTick` makes getSignal
 * throw on that tick number, `failFetch(symbol, since)` makes getCandles throw.
 */
const buildErrorCase = (name, { positions = {}, fatalTick = {}, failFetch = () => false, watchInterval = undefined } = {}) => {
  const exchangeName = `lockstep-error-exchange-${name}`;
  const strategyName = `lockstep-error-strategy-${name}`;
  const frameName = `lockstep-error-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      if (failFetch(symbol, since.getTime())) {
        throw new Error(`lockstep exchange: fetch failed on purpose for ${symbol} at ${since.toISOString()}`);
      }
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
  const ticks = {};
  addStrategySchema({
    strategyName,
    interval: "1h",
    getSignal: async (symbol, when) => {
      ticks[symbol] = (ticks[symbol] ?? 0) + 1;
      if (fatalTick[symbol] !== undefined && ticks[symbol] === fatalTick[symbol]) {
        throw new Error(`lockstep fatal: ${symbol} exploded on tick ${ticks[symbol]}`);
      }
      const position = positions[symbol];
      if (position && when.getTime() === position.at) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: position.minutes };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", ...(watchInterval && { watchInterval }), startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName, ticks };
};

/**
 * Launches every symbol in the background and resolves with the symbols that reported done
 * before the timeout; `waitFor` names the ones expected to finish (a dying peer is launched but not awaited)
 */
const runUntilDone = async (schema, symbols, timeoutMs, waitFor = symbols) => {
  const done = new Set();
  const allDone = new Subject();
  const unDone = listenDoneBacktest((event) => {
    if (event.frameName !== schema.frameName) return;
    done.add(event.symbol);
    if (waitFor.every((symbol) => done.has(symbol))) allDone.next();
  });
  try {
    for (const symbol of symbols) {
      Backtest.background(symbol, schema);
    }
    await Promise.race([allDone.toPromise(), sleep(timeoutMs)]);
  } finally {
    unDone();
  }
  return done;
};

/** A fatal tick error ends in process.exit(-1): the stub turns it into a throw so the worker survives; console noise is muted */
const withFatalStub = async (fn) => {
  const realExit = process.exit;
  const realError = console.error;
  const realWarn = console.warn;
  process.exit = (code) => { throw new Error(`process.exit(${code})`); };
  console.error = () => void 0;
  console.warn = () => void 0;
  try {
    return await fn();
  } finally {
    process.exit = realExit;
    console.error = realError;
    console.warn = realWarn;
  }
};

/** Fails unless the survivors are done and a probe backtest launched afterwards finishes (the lock is free); returns true on failure */
const failedSurvivorsOrLock = async (schema, done, survivors, fail) => {
  const missing = survivors.filter((symbol) => !done.has(symbol));
  if (missing.length) {
    fail(`${missing.join(", ")} did not finish within ${ERROR_TIMEOUT_MS} ms: the hand-off hung`);
    return true;
  }
  const probe = await runUntilDone(schema, [PROBE_SYMBOL], ERROR_TIMEOUT_MS);
  if (!probe.has(PROBE_SYMBOL)) {
    fail(`the probe backtest did not finish within ${ERROR_TIMEOUT_MS} ms after the scenario: the lock was left held`);
    return true;
  }
  return false;
};

test("LOCKSTEP ERRORS: active ping listeners that throw on the hand-off candle do not hang the replay or its peer", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildErrorCase("active-throw", { positions: { [JUMP_SYMBOL]: { at: FRAME_START, minutes: 300 } } });
  let thrown = 0;
  const unActive = listenActivePing((event) => {
    if (event.strategyName !== schema.strategyName) return;
    // the last candle before every hour: exactly where the orchestrator hands the lock off
    if ((event.timestamp + MIN_MS) % HOUR_MS === 0) {
      thrown += 1;
      throw new Error("lockstep error: active ping listener exploded");
    }
  });
  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, [JUMP_SYMBOL, LAG_SYMBOL], ERROR_TIMEOUT_MS));
  } finally {
    unActive();
  }
  if (!thrown) return fail("the listener never threw: the scenario did not exercise the hand-off candle");
  if (await failedSurvivorsOrLock(schema, done, [JUMP_SYMBOL, LAG_SYMBOL], fail)) return;
  pass(`active ping listener threw ${thrown} time(s) on hand-off candles, both backtests and the probe finished`);
});

test("LOCKSTEP ERRORS: schedule ping listeners that throw do not hang the scheduled replay or its peer", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildPingOrderCase("schedule-throw");
  let thrown = 0;
  const unSchedule = listenSchedulePing((event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (thrown < 50 && Math.floor(event.timestamp / MIN_MS) % 3 === 0) {
      thrown += 1;
      throw new Error("lockstep error: schedule ping listener exploded");
    }
  });
  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, [PING_A, PING_B], ERROR_TIMEOUT_MS));
  } finally {
    unSchedule();
  }
  if (!thrown) return fail("the listener never threw");
  if (await failedSurvivorsOrLock(schema, done, [PING_A, PING_B], fail)) return;
  pass(`schedule ping listener threw ${thrown} time(s), both backtests and the probe finished`);
});

test("LOCKSTEP ERRORS: a peer dying in getSignal while the replaying symbol is parked in spinLock does not hang it", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildErrorCase("peer-fatal", {
    positions: { [JUMP_SYMBOL]: { at: FRAME_START, minutes: 300 } },
    fatalTick: { [LAG_SYMBOL]: 2 },
  });
  const done = await withFatalStub(() => runUntilDone(schema, [JUMP_SYMBOL, LAG_SYMBOL], ERROR_TIMEOUT_MS, [JUMP_SYMBOL]));
  if ((schema.ticks[LAG_SYMBOL] ?? 0) < 2) return fail(`the peer never reached its fatal tick, ticks=${schema.ticks[LAG_SYMBOL]}`);
  if (await failedSurvivorsOrLock(schema, done, [JUMP_SYMBOL], fail)) return;
  pass("the replaying symbol took the lock back from a dead peer and finished, the probe finished");
});

test("LOCKSTEP ERRORS: a candle fetch failing in the middle of a chunked replay releases the lock for the peer", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_MAX_CANDLES_PER_REQUEST: 60 }, true);
  try {
    let failedFetches = 0;
    const schema = buildErrorCase("fetch-fatal", {
      positions: { [JUMP_SYMBOL]: { at: FRAME_START, minutes: Infinity } },
      // the third 60-candle chunk of the replay: fetched after two hand-offs already happened
      failFetch: (symbol, since) => {
        if (symbol !== JUMP_SYMBOL || since < FRAME_START + 2 * HOUR_MS) return false;
        failedFetches += 1;
        return true;
      },
    });
    const done = await withFatalStub(() => runUntilDone(schema, [JUMP_SYMBOL, LAG_SYMBOL], ERROR_TIMEOUT_MS, [LAG_SYMBOL]));
    if (!failedFetches) return fail("the replaying symbol never hit the failing chunk fetch");
    if (await failedSurvivorsOrLock(schema, done, [LAG_SYMBOL], fail)) return;
    pass("the peer finished after the replaying symbol died on a chunk fetch, the probe finished");
  } finally {
    setConfig({ CC_MAX_CANDLES_PER_REQUEST: 1000 }, true);
  }
});

test("LOCKSTEP ERRORS: eight backtests with throwing listeners and a dying peer all finish and leave the lock free", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const symbols = Array.from({ length: 8 }, (_, i) => `ERR${i}USDT`);
  const positions = Object.fromEntries(symbols.filter((_, i) => i % 2 === 0).map((symbol, i) => [symbol, { at: FRAME_START + (i % 2) * HOUR_MS, minutes: 180 }]));
  const dead = symbols[3];
  const schema = buildErrorCase("stress", { positions, fatalTick: { [dead]: 3 } });
  let thrown = 0;
  const unActive = listenActivePing((event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (Math.floor(event.timestamp / MIN_MS) % 7 === 0) {
      thrown += 1;
      throw new Error("lockstep error: stress listener exploded");
    }
  });
  const survivors = symbols.filter((symbol) => symbol !== dead);
  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS, survivors));
  } finally {
    unActive();
  }
  if (!thrown) return fail("the listener never threw");
  if ((schema.ticks[dead] ?? 0) < 3) return fail(`the dying peer never reached its fatal tick, ticks=${schema.ticks[dead]}`);
  if (await failedSurvivorsOrLock(schema, done, survivors, fail)) return;
  pass(`${survivors.length} survivors finished with ${thrown} listener throws and one dead peer, the probe finished`);
});

// ── Every listener fed by StrategyConnectionService throws ───────────────────

/** Every subject StrategyConnectionService emits on (errorEmitter aside: a listenError that throws would feed itself) */
const CONNECTION_LISTENERS = {
  listenIdlePing,
  listenSchedulePing,
  listenActivePing,
  listenSignal,
  listenSignalBacktest,
  listenSignalEvent,
  listenOrderSchedule,
  listenStrategyCommit,
  listenHighestProfit,
  listenMaxDrawdown,
  listenPause,
  listenSync,
  listenCheck,
  listenOrderFill,
  listenOrderReject,
  listenOrderContinue,
  listenOrderStop,
};

/** Channels a backtest feeds; pause, sync / check and the order channels are live-only and must stay silent */
const MUST_FIRE = [
  "listenIdlePing", "listenSchedulePing", "listenActivePing", "listenSignal", "listenSignalBacktest",
  "listenSignalEvent", "listenOrderSchedule", "listenStrategyCommit", "listenHighestProfit", "listenMaxDrawdown",
];
const LIVE_ONLY = Object.keys(CONNECTION_LISTENERS).filter((name) => !MUST_FIRE.includes(name));

const LISTENER_SIGNAL_AT = FRAME_START + 1 * HOUR_MS;

/**
 * FAST: a market long on every tick (30 minutes). SLOW: one scheduled long on hour 1 that
 * activates on the dip, then rides a bump (highest profit) and a slump (max drawdown).
 */
const buildListenerCase = (name, { riskName } = {}) => {
  const exchangeName = `lockstep-listener-exchange-${name}`;
  const strategyName = `lockstep-listener-strategy-${name}`;
  const frameName = `lockstep-listener-frame-${name}`;
  const slowPriceAt = (timestamp) => {
    const minute = (timestamp - LISTENER_SIGNAL_AT) / MIN_MS;
    if (minute >= 45 && minute < 60) return 98;   // dip: the scheduled long at 99 activates
    if (minute >= 60 && minute < 75) return 103;  // bump: highest profit
    if (minute >= 75 && minute < 90) return 97;   // slump: max drawdown
    return 100;
  };
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const price = symbol === SLOW_SYMBOL ? slowPriceAt(timestamp) : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
        timestamp += MIN_MS;
      }
      return out;
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  addStrategySchema({
    strategyName,
    ...(riskName && { riskName }),
    interval: "1h",
    getSignal: async (symbol, when) => {
      if (symbol === FAST_SYMBOL) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: 30 };
      }
      if (when.getTime() === LISTENER_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: 90 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

test("LOCKSTEP ERRORS: every listener fed by StrategyConnectionService throws on every other event and nothing hangs", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildListenerCase("all");
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];

  const own = (event) => event.strategyName === schema.strategyName || symbols.includes(event.symbol);
  const hits = Object.fromEntries(Object.keys(CONNECTION_LISTENERS).map((name) => [name, 0]));
  const throws = Object.fromEntries(Object.keys(CONNECTION_LISTENERS).map((name) => [name, 0]));
  const dividends = new Set();
  const unsubscribe = Object.entries(CONNECTION_LISTENERS).map(([name, listen]) => listen(async (event) => {
    if (!own(event)) return;
    hits[name] += 1;
    // the commit channel carries user commits only: a dividend on the first active ping of every position
    if (name === "listenActivePing" && !dividends.has(event.data.id)) {
      dividends.add(event.data.id);
      await Backtest.commitDividend(event.symbol, event.currentPrice, schema, { amount: 1, note: "lockstep listeners" });
    }
    if (hits[name] % 2 === 1) {
      throws[name] += 1;
      throw new Error(`lockstep listeners: ${name} exploded`);
    }
  }));

  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unsubscribe.forEach((un) => un());
  }

  const silent = MUST_FIRE.filter((name) => hits[name] === 0);
  if (silent.length) {
    return fail(`channels the scenario was built to fire stayed silent: ${silent.join(", ")}; hits=${JSON.stringify(hits)}`);
  }
  const leaked = LIVE_ONLY.filter((name) => hits[name] > 0);
  if (leaked.length) {
    return fail(`live-only channels fired in a backtest: ${leaked.join(", ")}`);
  }
  const neverThrew = Object.keys(CONNECTION_LISTENERS).filter((name) => hits[name] > 0 && throws[name] === 0);
  if (neverThrew.length) {
    return fail(`listeners fired but never threw: ${neverThrew.join(", ")}`);
  }
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;
  const summary = Object.entries(hits).map(([name, count]) => `${name.replace("listen", "")}=${count}/${throws[name]}`).join(" ");
  pass(`both backtests and the probe finished; hits/throws: ${summary}`);
});

// ── The three ping channels throw on every event, six backtests in parallel ──

/** How a ping listener fails: before its first await, as a rejection, or after parking on a timer inside the lock */
const PING_THROW_MODES = ["sync", "async", "sleep"];

const buildPingThrower = (mode, kind, hits, failures) => {
  const record = (event) => {
    hits[event.symbol][kind] += 1;
  };
  const error = (event) => new Error(`lockstep pings: ${kind} ping of ${event.symbol} exploded (${mode})`);
  if (mode === "sync") {
    return (event) => {
      record(event);
      failures[kind] += 1;
      throw error(event);
    };
  }
  if (mode === "async") {
    return async (event) => {
      record(event);
      failures[kind] += 1;
      return Promise.reject(error(event));
    };
  }
  return async (event) => {
    record(event);
    await sleep(5);
    failures[kind] += 1;
    throw error(event);
  };
};

test("LOCKSTEP ERRORS: idle, schedule and active ping listeners that throw on every event (sync, rejection, after a sleep) do not hang six parallel backtests", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  // idle pings until hour 1, schedule pings until the dip, active pings for an hour, idle pings to the end — on every symbol
  const schema = buildPingOrderCase("ping-throw");
  const symbols = Array.from({ length: 6 }, (_, i) => `PINGERR${i}USDT`);
  const hits = Object.fromEntries(symbols.map((symbol) => [symbol, { idle: 0, schedule: 0, active: 0 }]));
  const failures = { idle: 0, schedule: 0, active: 0 };
  const own = (event) => event.strategyName === schema.strategyName && symbols.includes(event.symbol);
  // every symbol gets its own failure mode; the listener is one per channel, so the mode is picked per event
  const modeOf = (symbol) => PING_THROW_MODES[symbols.indexOf(symbol) % PING_THROW_MODES.length];
  const throwers = Object.fromEntries(["idle", "schedule", "active"].map((kind) => [
    kind,
    Object.fromEntries(PING_THROW_MODES.map((mode) => [mode, buildPingThrower(mode, kind, hits, failures)])),
  ]));
  // Clock spread over the latest event (progress or ping) every symbol emitted. Peers parked at a
  // timeframe start emit nothing until they get the lock back, and a replay that starts on that
  // same timeframe legitimately runs its candles first (the start-wait tie), so one timeframe of
  // replay can sit on top of the one the peers are parked at: the bound is two timeframes, and
  // without the lock the sleeping listeners let the spread grow by hours.
  const latest = new Map();
  let maxSpread = 0;
  const track = (event) => {
    latest.set(event.symbol, event.when.getTime());
    if (latest.size === symbols.length) {
      const whens = Array.from(latest.values());
      maxSpread = Math.max(maxSpread, Math.max(...whens) - Math.min(...whens));
    }
  };
  const route = (kind) => (event) => {
    if (!own(event)) return;
    track(event);
    return throwers[kind][modeOf(event.symbol)](event);
  };
  const signals = [];
  const unsubscribe = [
    listenBacktestProgress((event) => {
      if (!own(event) || event.progress >= 1) return;
      track(event);
    }),
    listenIdlePing(route("idle")),
    listenSchedulePing(route("schedule")),
    listenActivePing(route("active")),
    listenSignalBacktest((event) => {
      if (!own(event)) return;
      if (event.action === "opened" || event.action === "closed") signals.push({ symbol: event.symbol, action: event.action });
    }),
  ];

  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unsubscribe.forEach((un) => un());
  }

  // every channel fired on every symbol, and every one of those events threw
  const silent = symbols.flatMap((symbol) => ["idle", "schedule", "active"].filter((kind) => hits[symbol][kind] === 0).map((kind) => `${symbol}.${kind}`));
  if (silent.length) return fail(`ping channels that stayed silent: ${silent.join(", ")}; hits=${JSON.stringify(hits)}`);
  for (const kind of ["idle", "schedule", "active"]) {
    const total = symbols.reduce((sum, symbol) => sum + hits[symbol][kind], 0);
    if (failures[kind] !== total) return fail(`${kind}: ${total} pings but only ${failures[kind]} throws — a listener was skipped or cut short`);
  }
  // the replays went through regardless: a position opened and closed on every symbol
  for (const symbol of symbols) {
    const opened = signals.filter((e) => e.symbol === symbol && e.action === "opened").length;
    const closed = signals.filter((e) => e.symbol === symbol && e.action === "closed").length;
    if (opened !== 1 || closed !== 1) return fail(`${symbol}: expected one opened and one closed signal, got opened=${opened} closed=${closed}`);
  }
  if (maxSpread >= 2 * HOUR_MS) return fail(`clocks diverged by ${maxSpread / MIN_MS} minutes while the ping listeners were throwing (expected under 120)`);
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;
  const summary = ["idle", "schedule", "active"].map((kind) => `${kind}=${failures[kind]}`).join(" ");
  pass(`six backtests and the probe finished, every ping threw (${summary}), spread ${maxSpread / MIN_MS} min`);
});

// ── The interval ping listeners throw on every delivery ─────────────────────

test("LOCKSTEP ERRORS: interval ping listeners that throw on every delivery keep their grid going and do not hang six parallel backtests", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  // idle ticks, a scheduled long on hour 1 that activates on the dip at minute 105 and lives an hour
  const schema = buildPingOrderCase("ping-interval-throw");
  const symbols = Array.from({ length: 6 }, (_, i) => `PINGINT${i}USDT`);
  const own = (event) => event.strategyName === schema.strategyName && symbols.includes(event.symbol);
  const modeOf = (symbol) => PING_THROW_MODES[symbols.indexOf(symbol) % PING_THROW_MODES.length];
  // every delivery is recorded and then thrown out of the callback: the queue behind the
  // listener and the grid behind the delivery must both survive it
  const delivered = { idle: [], schedule: [], active: [] };
  const failures = { idle: 0, schedule: 0, active: 0 };
  const explode = (kind) => (event) => {
    if (!own(event)) return;
    delivered[kind].push(event);
    const mode = modeOf(event.symbol);
    const error = new Error(`lockstep interval pings: ${kind} delivery of ${event.symbol} exploded (${mode})`);
    if (mode === "sync") {
      failures[kind] += 1;
      throw error;
    }
    if (mode === "async") {
      failures[kind] += 1;
      return Promise.reject(error);
    }
    return sleep(5).then(() => {
      failures[kind] += 1;
      throw error;
    });
  };
  const unsubscribe = [
    listenIdlePingInterval(explode("idle"), { interval: "2h" }),
    listenSchedulePingInterval(explode("schedule"), { interval: "15m" }),
    listenActivePingInterval(explode("active"), { interval: "15m" }),
  ];

  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unsubscribe.forEach((un) => un());
  }

  for (const kind of ["idle", "schedule", "active"]) {
    if (failures[kind] !== delivered[kind].length) return fail(`${kind}: ${delivered[kind].length} deliveries but ${failures[kind]} throws`);
  }
  for (const symbol of symbols) {
    // the grid kept advancing after every throw: 15 / 30 / 45 minutes from the open, from scheduledAt
    const active = delivered.active.filter((e) => e.symbol === symbol);
    const activeOffsets = active.map((e) => (e.timestamp - e.data.pendingAt) / MIN_MS);
    if (!activeOffsets.join(",").startsWith("15,30,45")) return fail(`${symbol}: active grid broken after the throws: ${activeOffsets.join(",")}`);
    const schedule = delivered.schedule.filter((e) => e.symbol === symbol);
    const scheduleOffsets = schedule.map((e) => (e.timestamp - e.data.scheduledAt) / MIN_MS);
    if (!scheduleOffsets.join(",").startsWith("15,30")) return fail(`${symbol}: schedule grid broken after the throws: ${scheduleOffsets.join(",")}`);
    const idle = delivered.idle.filter((e) => e.symbol === symbol);
    if (idle.length < 3) return fail(`${symbol}: idle grid stopped after a throw, ${idle.length} deliveries`);
  }
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;
  const summary = ["idle", "schedule", "active"].map((kind) => `${kind}=${delivered[kind].length}`).join(" ");
  pass(`six backtests and the probe finished, every interval delivery threw and the next one still came (${summary})`);
});

// ── A stride that is not a multiple of the timeframe ─────────────────────────

test("LOCKSTEP: a 2h watchInterval on a 1h entry interval hands off at the first evaluated candle past each boundary, the peer never runs ahead", async ({ pass, fail }) => {
  // the watch span is longer than the tick: every evaluated candle crosses two hour boundaries;
  // the 12h frame fits five spans of a 700-minute position
  const STEP = 120;
  const HOLD = 700;
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  try {
    // JUMP opens on hour 0 and replays HOLD minutes in 2h spans, LAG only ticks
    const schema = buildErrorCase("odd-stride", { positions: { [JUMP_SYMBOL]: { at: FRAME_START, minutes: HOLD } }, watchInterval: "2h" });
    let lagClock = null;
    const samples = [];
    const unsubscribe = [
      listenBacktestProgress((event) => {
        if (event.strategyName !== schema.strategyName || event.symbol !== LAG_SYMBOL || event.progress >= 1) return;
        lagClock = event.when.getTime();
      }),
      listenActivePing((event) => {
        if (event.strategyName !== schema.strategyName || event.symbol !== JUMP_SYMBOL) return;
        samples.push({ offset: (event.timestamp - event.data.pendingAt) / MIN_MS, lag: lagClock === null ? null : (lagClock - FRAME_START) / MIN_MS });
      }),
    ];
    let done;
    try {
      done = await runUntilDone(schema, [JUMP_SYMBOL, LAG_SYMBOL], ERROR_TIMEOUT_MS);
    } finally {
      unsubscribe.forEach((un) => un());
    }
    // the look of each span-end candle (step-1, 2·step-1, …) is dated at its close: +step, +2·step, …
    const expected = [];
    for (let offset = STEP; offset < HOLD; offset += STEP) expected.push(offset);
    if (samples.map((s) => s.offset).join(",") !== expected.join(",")) {
      return fail(`expected evaluations at +${expected.join("/+")}, got ${samples.map((s) => s.offset).join(",")}`);
    }
    for (const sample of samples) {
      // the peer stands on the last hour boundary the evaluated candle crossed: never ahead, never more than a span behind
      const boundary = Math.floor(sample.offset / 60) * 60;
      if (sample.lag !== boundary) {
        return fail(`at +${sample.offset} the peer must be at the boundary ${boundary}, got ${sample.lag}: ${JSON.stringify(samples)}`);
      }
    }
    if (await failedSurvivorsOrLock(schema, done, [JUMP_SYMBOL, LAG_SYMBOL], fail)) return;
    pass(`peer clock at each evaluation: ${samples.map((s) => `+${s.offset}→${s.lag}`).join(" ")} (lead = offset mod 60), both finished, probe ok`);
  } finally {
    // nothing to restore: the stride lives in the frame schema
  }
});

// ── Budget driven from every callback, errors thrown out of the handlers ─────

const CALLBACK_BUDGET_CAPITAL = 2_500;
const CALLBACK_BUDGET_COST = 1_000;

test("LOCKSTEP ERRORS: budget writes and their errors thrown out of every backtest callback neither hang nor corrupt the journal", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_BUDGET_THROW_ON_REJECT: true }, true);
  Budget.enable();
  const schema = buildListenerCase("budget");
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: CALLBACK_BUDGET_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });
  const whenOf = (event) => event.when ?? new Date(event.timestamp ?? event.closeTimestamp ?? event.createdAt);
  const own = (event) => event.strategyName === schema.strategyName || symbols.includes(event.symbol);

  const hits = {};
  const count = (name) => { hits[name] = (hits[name] ?? 0) + 1; };
  const activePings = new Map();
  let reReserveAttempts = 0;
  let overWithdrawAttempts = 0;
  const unsubscribe = [
    listenIdlePing(async (event) => {
      if (!own(event)) return;
      count("idle");
      await Budget._getFree(contextOf(event.symbol, event.when));
    }),
    listenSchedulePing(async (event) => {
      if (!own(event)) return;
      count("schedule");
      await Budget._getBalance(contextOf(event.symbol, event.when));
    }),
    listenActivePing(async (event) => {
      if (!own(event)) return;
      count("active");
      const ping = (activePings.get(event.data.id) ?? 0) + 1;
      activePings.set(event.data.id, ping);
      if (ping === 1) {
        // may throw BudgetRejectedError straight out of the handler
        await Budget._reserve({ id: event.data.id, amount: CALLBACK_BUDGET_COST, note: "entry" }, contextOf(event.symbol, event.when));
      }
      if (ping === 2) {
        // the same id again: an Error thrown from inside the queued setState dispatch
        reReserveAttempts += 1;
        await Budget._reserve({ id: event.data.id, amount: CALLBACK_BUDGET_COST, note: "duplicate" }, contextOf(event.symbol, event.when));
      }
    }),
    listenSignalBacktest(async (event) => {
      if (!own(event)) return;
      count("signalBacktest");
      if (event.action === "closed") {
        await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
      }
    }),
    listenSignal(async (event) => {
      if (!own(event)) return;
      count("signal");
      await Budget._getHistory(contextOf(event.symbol, whenOf(event)));
    }),
    listenSignalEvent(async (event) => {
      if (!own(event)) return;
      count("signalEvent");
      await Budget._getHistory(contextOf(event.symbol, event.when));
    }),
    listenOrderSchedule(async (event) => {
      if (!own(event)) return;
      count("orderSchedule");
      await Budget._deposit({ asset: "SCHED", amount: 1, note: event.action }, contextOf(event.symbol, event.when));
    }),
    listenStrategyCommit(async (event) => {
      if (!own(event)) return;
      count("strategyCommit");
      await Budget._getBalance(contextOf(event.symbol, event.when));
    }),
    listenHighestProfit(async (event) => {
      if (!own(event)) return;
      count("highestProfit");
      await Budget._deposit({ asset: "PEAK", amount: 1, note: "peak" }, contextOf(event.symbol, event.when));
    }),
    listenMaxDrawdown(async (event) => {
      if (!own(event)) return;
      count("maxDrawdown");
      // more than ever deposited: BudgetRejectedError thrown out of the handler
      overWithdrawAttempts += 1;
      await Budget._withdraw({ asset: "PEAK", amount: 1_000, note: "slump" }, contextOf(event.symbol, event.when));
    }),
  ];
  // the commit channel needs a user commit: a dividend on the first active ping of every position
  const dividends = new Set();
  unsubscribe.push(listenActivePing(async (event) => {
    if (!own(event) || dividends.has(event.data.id)) return;
    dividends.add(event.data.id);
    await Backtest.commitDividend(event.symbol, event.currentPrice, schema, { amount: 1, note: "lockstep budget" });
  }));
  const surfaced = { rejected: 0, duplicate: 0, other: [] };
  unsubscribe.push(listenError((error) => {
    if (BudgetRejectedError.isBudgetRejectedError(error)) surfaced.rejected += 1;
    else if (String(error?.message).includes("is already open in budget")) surfaced.duplicate += 1;
    else surfaced.other.push(String(error?.message).slice(0, 120));
  }));

  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unsubscribe.forEach((un) => un());
  }

  const silent = ["idle", "schedule", "active", "signalBacktest", "signal", "signalEvent", "orderSchedule", "strategyCommit", "highestProfit", "maxDrawdown"].filter((name) => !hits[name]);
  if (silent.length) return fail(`channels stayed silent: ${silent.join(", ")}; hits=${JSON.stringify(hits)}`);
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;

  // the errors left the handlers and reached the error channel, nothing else did
  if (!reReserveAttempts || surfaced.duplicate !== reReserveAttempts) {
    return fail(`expected every duplicate reserve to surface as an error: attempts=${reReserveAttempts} surfaced=${surfaced.duplicate}`);
  }
  if (!overWithdrawAttempts || surfaced.rejected < overWithdrawAttempts) {
    return fail(`expected every over-withdraw to surface as BudgetRejectedError: attempts=${overWithdrawAttempts} surfaced=${surfaced.rejected}`);
  }
  if (surfaced.other.length) return fail(`unexpected errors on the error channel: ${surfaced.other.slice(0, 3).join(" | ")}`);

  // the journal: consistent under lockstep, one release per reserve, every refusal recorded
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`overdraft under lockstep: ${describeRows(overdrafts)}`);
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (negativeRow) return fail(`free went negative at ${describeRows([negativeRow])}`);
  const reserves = history.filter((r) => r.type === "reserve").length;
  const releases = history.filter((r) => r.type === "release").length;
  if (reserves !== releases) return fail(`every reserve must be released: reserves=${reserves} releases=${releases}`);
  const rejectRows = history.filter((r) => r.type === "reject").length;
  if (rejectRows !== surfaced.rejected) return fail(`every BudgetRejectedError must leave a reject row: rows=${rejectRows} errors=${surfaced.rejected}`);
  const assets = history[history.length - 1].balance.assets;
  if (!(assets.PEAK > 0) || !(assets.SCHED > 0)) return fail(`deposits from highestProfit / orderSchedule missing: ${JSON.stringify(assets)}`);

  // the write queue survived the thrown dispatches: a fresh reserve / release still goes through
  const after = contextOf(FAST_SYMBOL, new Date(JOURNAL_END));
  await Budget._reserve({ id: "after-run", amount: 1 }, after);
  const released = await Budget._release({ id: "after-run", pnl: 0 }, after);
  if (released.deployed !== 0) return fail(`the budget queue is wedged after the thrown dispatches: ${JSON.stringify(released)}`);

  pass(`budget from every callback: ${history.length} rows, ${reserves} reserves/releases, ${rejectRows} refusals, ${surfaced.duplicate} duplicate reserves thrown, hits=${JSON.stringify(hits)}`);
});

// ── Partial / Breakeven / Risk connection services ───────────────────────────

const PARTIAL_BUDGET_CAPITAL = 2_500;
const PARTIAL_BUDGET_COST = 1_000;

test("LOCKSTEP ERRORS: a reserve from the partial-profit callback competes with the peer under the hand-off and never overdrafts", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_BUDGET_THROW_ON_REJECT: true }, true);
  Budget.enable();
  // a risk that refuses every fourth check: the risk channel fires and FAST skips some opens
  let riskChecks = 0;
  addRiskSchema({
    riskName: "lockstep-partial-risk",
    validations: [
      (payload) => {
        if (payload.symbol !== FAST_SYMBOL) return;
        riskChecks += 1;
        if (riskChecks % 4 === 0) throw new Error("lockstep partial: risk refused");
      },
    ],
  });
  const schema = buildListenerCase("partial", { riskName: "lockstep-partial-risk" });
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: PARTIAL_BUDGET_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });
  const own = (event) => event.strategyName === schema.strategyName;

  const hits = {};
  const count = (name) => { hits[name] = (hits[name] ?? 0) + 1; return hits[name]; };
  const reserved = new Set();
  const topUps = [];
  const partialExits = [];
  const unsubscribe = [
    listenActivePing(async (event) => {
      if (!own(event) || reserved.has(event.data.id)) return;
      reserved.add(event.data.id);
      await Budget._reserve({ id: event.data.id, amount: PARTIAL_BUDGET_COST, note: "entry" }, contextOf(event.symbol, event.when));
    }),
    listenPartialProfitAvailable(async (event) => {
      if (!own(event)) return;
      const n = count("partialProfit");
      // a partial exit on the level, then the profit re-deployed as a fresh reserve: both from inside the replay
      const exited = await Backtest.commitPartialProfit(event.symbol, { percent: 50, note: `level ${event.level}` }, event.currentPrice, schema);
      partialExits.push({ symbol: event.symbol, level: event.level, exited });
      const id = `${event.data.id}-pp${event.level}`;
      topUps.push({ id, when: event.when.getTime() });
      await Budget._reserve({ id, amount: PARTIAL_BUDGET_COST, note: `partial ${event.level}` }, contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep partial: partial-profit handler exploded");
    }),
    listenPartialLossAvailable(async (event) => {
      if (!own(event)) return;
      const n = count("partialLoss");
      await Budget._getFree(contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep partial: partial-loss handler exploded");
    }),
    listenBreakevenAvailable(async (event) => {
      if (!own(event)) return;
      const n = count("breakeven");
      await Budget._deposit({ asset: "BE", amount: 1, note: "breakeven" }, contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep partial: breakeven handler exploded");
    }),
    listenRisk(async (event) => {
      if (!own(event)) return;
      const n = count("risk");
      await Budget._getFree(contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep partial: risk handler exploded");
    }),
    listenSignalBacktest(async (event) => {
      if (!own(event) || event.action !== "closed") return;
      const context = contextOf(event.symbol, new Date(event.closeTimestamp));
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, context);
      for (const { id } of topUps) {
        if (id.startsWith(`${event.signal.id}-pp`)) await Budget._release({ id, pnl: 0 }, context);
      }
    }),
  ];
  const surfaced = { rejected: 0, handler: 0, other: [] };
  unsubscribe.push(listenError((error) => {
    if (BudgetRejectedError.isBudgetRejectedError(error)) surfaced.rejected += 1;
    else if (String(error?.message).includes("handler exploded")) surfaced.handler += 1;
    else if (String(error?.message).includes("risk refused")) return;
    else surfaced.other.push(String(error?.message).slice(0, 120));
  }));

  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unsubscribe.forEach((un) => un());
  }

  const silent = ["partialProfit", "breakeven", "risk"].filter((name) => !hits[name]);
  if (silent.length) return fail(`channels stayed silent: ${silent.join(", ")}; hits=${JSON.stringify(hits)} riskChecks=${riskChecks}`);
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;
  if (!partialExits.some((e) => e.exited)) return fail(`no partial exit went through: ${JSON.stringify(partialExits)}`);
  if (!surfaced.handler) return fail("the thrown handler errors never reached the error channel");
  if (surfaced.other.length) return fail(`unexpected errors on the error channel: ${surfaced.other.slice(0, 3).join(" | ")}`);

  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`overdraft under lockstep: ${describeRows(overdrafts)}`);
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (negativeRow) return fail(`free went negative at ${describeRows([negativeRow])}`);
  // every top-up attempted from the partial callback is either a reserve row or a reject row at its time
  for (const { id, when } of topUps) {
    const row = history.find((r) => (r.type === "reserve" && r.id === id) || (r.type === "reject" && r.symbol === SLOW_SYMBOL && r.timestamp === when));
    if (!row) return fail(`the partial-profit reserve ${id} left no reserve or reject row at ${new Date(when).toISOString()}: ${describeRows(history)}`);
  }
  const reserves = history.filter((r) => r.type === "reserve").length;
  const releases = history.filter((r) => r.type === "release").length;
  if (reserves !== releases) return fail(`every reserve must be released: reserves=${reserves} releases=${releases}; ${describeRows(history)}`);
  if (!(history[history.length - 1].balance.assets.BE > 0)) return fail("the breakeven deposit is missing");

  pass(`partial exits=${partialExits.filter((e) => e.exited).length}, top-ups=${topUps.length} (refused ${surfaced.rejected}), handler throws surfaced=${surfaced.handler}, hits=${JSON.stringify(hits)}, journal: ${describeRows(history)}`);
});

// ── Different frame steps ────────────────────────────────────────────────────

const STEP_SLOW_SYMBOL = "STEPSLOWUSDT";
const STEP_FAST_SYMBOL = "STEPFASTUSDT";
const STEP_CAPITAL = 1_500;
const STEP_COST = 1_000;
const STEP_SIGNAL_AT = FRAME_START + 1 * HOUR_MS;
/** The 15m peer opens a 60-minute position on this timeframe: still open when the 1h symbol's scheduled long activates at 01:46 */
const STEP_PEER_OPEN_AT = FRAME_START + 1 * HOUR_MS + 15 * MIN_MS;

const buildStepCase = (name) => {
  const exchangeName = `lockstep-step-exchange-${name}`;
  const strategyName = `lockstep-step-strategy-${name}`;
  const slowFrame = `lockstep-step-frame-1h-${name}`;
  const fastFrame = `lockstep-step-frame-15m-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const inDip = timestamp >= STEP_SIGNAL_AT + SLOW_DIP_MINUTE * MIN_MS && timestamp < STEP_SIGNAL_AT + HOUR_MS;
        const price = symbol === STEP_SLOW_SYMBOL && inDip ? 98 : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
        timestamp += MIN_MS;
      }
      return out;
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  addStrategySchema({
    strategyName,
    interval: "15m",
    getSignal: async (symbol, when) => {
      if (symbol === STEP_FAST_SYMBOL && when.getTime() === STEP_PEER_OPEN_AT) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: STEP_COST, minuteEstimatedTime: 60 };
      }
      if (symbol === STEP_SLOW_SYMBOL && when.getTime() === STEP_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: STEP_COST, minuteEstimatedTime: 90 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName: slowFrame, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  addFrameSchema({ frameName: fastFrame, interval: "15m", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, slowFrame, fastFrame };
};

test("LOCKSTEP: a 1h replay hands off on the 15m peer's grid, its 01:46 reserve sees the peer's 01:15 reserve, clocks stay within the coarser step", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  Budget.enable();
  const { exchangeName, strategyName, slowFrame, fastFrame } = buildStepCase("on");
  const slowSchema = { exchangeName, strategyName, frameName: slowFrame };
  const fastSchema = { exchangeName, strategyName, frameName: fastFrame };
  // one budget record: the key is the run, so the two frames share it through the same name only
  // when the key matches; here each frame is its own record, the journal of the 1h symbol is the
  // one under test and the peer writes into it explicitly through the 1h key
  const key = { ...slowSchema, backtest: true, name: BUDGET_NAME, initialCapital: STEP_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });

  const reserved = new Set();
  const rejects = [];
  const events = [];
  const unsubscribe = [
    listenActivePing(async (event) => {
      if (event.strategyName !== strategyName || reserved.has(event.data.id)) return;
      reserved.add(event.data.id);
      if (!(await Budget._reserve({ id: event.data.id, amount: STEP_COST, note: event.symbol }, contextOf(event.symbol, event.when)))) {
        rejects.push({ symbol: event.symbol, when: event.when.getTime() });
      }
    }),
    listenSignalBacktest(async (event) => {
      if (event.strategyName !== strategyName || event.action !== "closed") return;
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
    }),
    listenBacktestProgress((event) => {
      if (event.strategyName !== strategyName || event.progress >= 1) return;
      events.push({ symbol: event.symbol, when: event.when.getTime() });
    }),
    // inside a replay no progress is emitted: the pings carry the symbol's clock
    listenActivePing((event) => {
      if (event.strategyName !== strategyName) return;
      events.push({ symbol: event.symbol, when: event.timestamp });
    }),
    listenSchedulePing((event) => {
      if (event.strategyName !== strategyName) return;
      events.push({ symbol: event.symbol, when: event.timestamp });
    }),
  ];

  const doneSubject = new Subject();
  const done = new Set();
  unsubscribe.push(listenDoneBacktest((event) => {
    if (event.strategyName !== strategyName) return;
    done.add(event.symbol);
    if (done.size === 2) doneSubject.next();
  }));
  try {
    Backtest.background(STEP_SLOW_SYMBOL, slowSchema);
    Backtest.background(STEP_FAST_SYMBOL, fastSchema);
    await Promise.race([doneSubject.toPromise(), sleep(ERROR_TIMEOUT_MS)]);
  } finally {
    unsubscribe.forEach((un) => un());
  }
  if (done.size !== 2) return fail(`both backtests must finish within ${ERROR_TIMEOUT_MS} ms, done=${[...done].join(",")}`);

  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const peerReserve = history.find((r) => r.type === "reserve" && r.symbol === STEP_FAST_SYMBOL);
  // the peer reserves on its first look after the 01:15 open: the look of the 01:15 candle, dated 01:16
  if (!peerReserve || peerReserve.timestamp !== STEP_PEER_OPEN_AT + MIN_MS) return fail(`expected the peer's reserve at 01:16 (its first look after the 01:15 open): ${describeRows(history)}`);
  const slowRefused = rejects.find((r) => r.symbol === STEP_SLOW_SYMBOL);
  if (!slowRefused) return fail(`the 1h symbol's reserve at 01:47 must be refused against the peer's 01:16 reserve: rejects=${JSON.stringify(rejects)} journal=${describeRows(history)}`);
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`overdraft across frame steps: ${describeRows(overdrafts)}`);

  // clocks: at every event the two symbols' latest times never differ by more than the coarser step
  const latest = new Map();
  let maxSpread = 0;
  for (const { symbol, when } of events) {
    latest.set(symbol, Math.max(latest.get(symbol) ?? 0, when));
    if (latest.size === 2) maxSpread = Math.max(maxSpread, Math.abs(latest.get(STEP_SLOW_SYMBOL) - latest.get(STEP_FAST_SYMBOL)));
  }
  if (maxSpread > HOUR_MS) return fail(`clocks diverged by ${maxSpread / MIN_MS} minutes across a 1h and a 15m frame (expected at most 60)`);
  pass(`1h vs 15m: max spread ${maxSpread / MIN_MS} min, the 1h reserve at 01:47 refused, journal: ${describeRows(history)}`);
});

// ── addActionSchema hooks ────────────────────────────────────────────────────

const ACTION_CAPITAL = 2_500;
const ACTION_COST = 1_000;

test("LOCKSTEP ERRORS: addActionSchema hooks that write to the budget and throw neither hang nor corrupt the journal", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_BUDGET_THROW_ON_REJECT: true }, true);
  Budget.enable();
  let riskChecks = 0;
  addRiskSchema({
    riskName: "lockstep-action-risk",
    validations: [
      (payload) => {
        if (payload.symbol !== FAST_SYMBOL) return;
        riskChecks += 1;
        if (riskChecks % 4 === 0) throw new Error("lockstep action: risk refused");
      },
    ],
  });
  const hits = {};
  const count = (name) => { hits[name] = (hits[name] ?? 0) + 1; return hits[name]; };
  let keyRef = null;
  const contextOf = (symbol, when) => ({ ...keyRef, symbol, when });
  const reserved = new Set();
  const topUps = [];
  class BudgetAction extends ActionBase {
    async pingScheduled(event) {
      const n = count("pingScheduled");
      await Budget._getBalance(contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep action: pingScheduled exploded");
    }
    async pingActive(event) {
      const n = count("pingActive");
      if (!reserved.has(event.data.id)) {
        reserved.add(event.data.id);
        await Budget._reserve({ id: event.data.id, amount: ACTION_COST, note: "action entry" }, contextOf(event.symbol, event.when));
      }
      if (n % 2 === 1) throw new Error("lockstep action: pingActive exploded");
    }
    async signalBacktest(event) {
      const n = count("signalBacktest");
      if (event.action === "closed") {
        const context = contextOf(event.symbol, new Date(event.closeTimestamp));
        await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, context);
        for (const id of topUps) {
          if (id.startsWith(`${event.signal.id}-pp`)) await Budget._release({ id, pnl: 0 }, context);
        }
      }
      if (n % 2 === 1) throw new Error("lockstep action: signalBacktest exploded");
    }
    async partialProfitAvailable(event) {
      const n = count("partialProfitAvailable");
      const id = `${event.data.id}-pp${event.level}`;
      topUps.push(id);
      await Budget._reserve({ id, amount: ACTION_COST, note: `action partial ${event.level}` }, contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep action: partialProfitAvailable exploded");
    }
    async breakevenAvailable(event) {
      const n = count("breakevenAvailable");
      await Budget._deposit({ asset: "ABE", amount: 1, note: "action breakeven" }, contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep action: breakevenAvailable exploded");
    }
    async riskRejection(event) {
      const n = count("riskRejection");
      await Budget._withdraw({ asset: "ABE", amount: 1_000, note: "action risk" }, contextOf(event.symbol, event.when));
      if (n % 2 === 1) throw new Error("lockstep action: riskRejection exploded");
    }
  }
  addActionSchema({ actionName: "lockstep-budget-action", handler: BudgetAction });

  // the listener case with the action attached: its strategy is registered by the builder
  const exchangeName = "lockstep-action-exchange";
  const strategyName = "lockstep-action-strategy";
  const frameName = "lockstep-action-frame";
  const slowPriceAt = (timestamp) => {
    const minute = (timestamp - LISTENER_SIGNAL_AT) / MIN_MS;
    if (minute >= 45 && minute < 60) return 98;
    if (minute >= 60 && minute < 75) return 103;
    if (minute >= 75 && minute < 90) return 97;
    return 100;
  };
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const price = symbol === SLOW_SYMBOL ? slowPriceAt(timestamp) : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
        timestamp += MIN_MS;
      }
      return out;
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  addStrategySchema({
    strategyName,
    riskName: "lockstep-action-risk",
    actions: ["lockstep-budget-action"],
    interval: "1h",
    getSignal: async (symbol, when) => {
      if (symbol === FAST_SYMBOL) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: ACTION_COST, minuteEstimatedTime: 30 };
      }
      if (when.getTime() === LISTENER_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: ACTION_COST, minuteEstimatedTime: 90 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  const schema = { exchangeName, strategyName, frameName };
  keyRef = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: ACTION_CAPITAL };
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];

  const surfaced = { rejected: 0, handler: 0, other: [] };
  const unError = listenError((error) => {
    if (BudgetRejectedError.isBudgetRejectedError(error)) surfaced.rejected += 1;
    else if (String(error?.message).includes("exploded")) surfaced.handler += 1;
    else if (String(error?.message).includes("risk refused")) return;
    else surfaced.other.push(String(error?.message).slice(0, 120));
  });
  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unError();
  }

  const silent = ["pingScheduled", "pingActive", "signalBacktest", "partialProfitAvailable", "breakevenAvailable", "riskRejection"].filter((name) => !hits[name]);
  if (silent.length) return fail(`action hooks stayed silent: ${silent.join(", ")}; hits=${JSON.stringify(hits)} riskChecks=${riskChecks}`);
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;
  if (!surfaced.handler) return fail("the thrown hook errors never reached the error channel");
  if (!surfaced.rejected) return fail("the withdraw above the held amount from riskRejection never surfaced as BudgetRejectedError");
  if (surfaced.other.length) return fail(`unexpected errors on the error channel: ${surfaced.other.slice(0, 3).join(" | ")}`);

  const history = await Budget._getHistory({ ...keyRef, when: new Date(JOURNAL_END) });
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`overdraft under lockstep: ${describeRows(overdrafts)}`);
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (negativeRow) return fail(`free went negative at ${describeRows([negativeRow])}`);
  const reserves = history.filter((r) => r.type === "reserve").length;
  const releases = history.filter((r) => r.type === "release").length;
  if (reserves !== releases) return fail(`every reserve must be released: reserves=${reserves} releases=${releases}; ${describeRows(history)}`);
  pass(`action hooks: ${history.length} rows, ${reserves} reserves/releases, ${surfaced.rejected} refusals, ${surfaced.handler} hook throws surfaced, hits=${JSON.stringify(hits)}`);
});

// ── The emitters outside the connection layer ────────────────────────────────

test("LOCKSTEP ERRORS: throwing listeners on beforeStart / afterEnd / progress / performance / validation / done / error / exit neither hang nor kill the run", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  Budget.enable();
  let riskChecks = 0;
  addRiskSchema({
    riskName: "lockstep-rest-risk",
    validations: [
      (payload) => {
        if (payload.symbol !== FAST_SYMBOL) return;
        riskChecks += 1;
        if (riskChecks % 4 === 0) throw new Error("lockstep rest: risk refused");
      },
    ],
  });
  const schema = buildListenerCase("rest", { riskName: "lockstep-rest-risk" });
  const symbols = [SLOW_SYMBOL, FAST_SYMBOL];
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: CALLBACK_BUDGET_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });
  const own = (event) => event?.strategyName === schema.strategyName || symbols.includes(event?.symbol);

  const hits = {};
  const throws = {};
  const handler = (name, work) => async (event) => {
    if (!own(event)) return;
    hits[name] = (hits[name] ?? 0) + 1;
    await work(event);
    if (hits[name] % 2 === 1) {
      throws[name] = (throws[name] ?? 0) + 1;
      throw new Error(`lockstep rest: ${name} exploded`);
    }
  };
  const reserved = new Set();
  const unsubscribe = [
    listenBeforeStart(handler("beforeStart", async (event) => { await Budget._deposit({ asset: "START", amount: 1 }, contextOf(event.symbol, new Date(FRAME_START))); })),
    listenAfterEnd(handler("afterEnd", async (event) => { await Budget._getBalance(contextOf(event.symbol, new Date(JOURNAL_END))); })),
    listenBacktestProgress(handler("progress", async (event) => { await Budget._getFree(contextOf(event.symbol, event.when)); })),
    listenPerformance(handler("performance", async (event) => { await Budget._getFree(contextOf(event.symbol, event.when)); })),
    listenDoneBacktest(handler("done", async (event) => { await Budget._getHistory(contextOf(event.symbol, new Date(JOURNAL_END))); })),
    // the validation channel carries the thrown risk error itself (no symbol): every event is ours in this worker
    listenValidation(async () => {
      hits.validation = (hits.validation ?? 0) + 1;
      await Budget._getFree(contextOf(FAST_SYMBOL, new Date(FRAME_START)));
      if (hits.validation % 2 === 1) {
        throws.validation = (throws.validation ?? 0) + 1;
        throw new Error("lockstep rest: validation exploded");
      }
    }),
    listenActivePing(async (event) => {
      if (!own(event) || reserved.has(event.data.id)) return;
      reserved.add(event.data.id);
      await Budget._reserve({ id: event.data.id, amount: CALLBACK_BUDGET_COST, note: "entry" }, contextOf(event.symbol, event.when));
    }),
    listenSignalBacktest(async (event) => {
      if (!own(event) || event.action !== "closed") return;
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
    }),
  ];
  // the error channel: counts what surfaces and throws on every other error itself
  const surfaced = [];
  unsubscribe.push(listenError((error) => {
    const message = String(error?.message ?? error);
    surfaced.push(message.slice(0, 80));
    if (surfaced.length % 2 === 1) throw new Error("lockstep rest: error listener exploded");
  }));
  const exits = [];
  unsubscribe.push(listenExit((error) => {
    exits.push(String(error?.message ?? error).slice(0, 120));
    throw new Error("lockstep rest: exit listener exploded");
  }));

  let done;
  try {
    done = await withFatalStub(() => runUntilDone(schema, symbols, ERROR_TIMEOUT_MS));
  } finally {
    unsubscribe.forEach((un) => un());
  }

  const silent = ["beforeStart", "afterEnd", "progress", "performance", "done", "validation"].filter((name) => !hits[name]);
  if (silent.length) return fail(`channels stayed silent: ${silent.join(", ")}; hits=${JSON.stringify(hits)}`);
  const missing = symbols.filter((symbol) => !done.has(symbol));
  if (missing.length) {
    return fail(`${missing.join(", ")} did not finish: a throwing listener killed or hung the run; exits=${JSON.stringify(exits)}; throws=${JSON.stringify(throws)}; surfaced=${surfaced.length}`);
  }
  if (await failedSurvivorsOrLock(schema, done, symbols, fail)) return;
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const reserves = history.filter((r) => r.type === "reserve").length;
  const releases = history.filter((r) => r.type === "release").length;
  if (reserves !== releases) return fail(`every reserve must be released: reserves=${reserves} releases=${releases}`);
  if (!(history[history.length - 1].balance.assets.START > 0)) return fail("the beforeStart deposit is missing");
  pass(`rest of the emitters: hits=${JSON.stringify(hits)} throws=${JSON.stringify(throws)} surfaced=${surfaced.length} exits=${exits.length}, ${reserves} reserves/releases`);
});

// ── A late joiner ────────────────────────────────────────────────────────────

const EARLY_SYMBOL = "EARLYUSDT";
const LATE_SYMBOL = "LATEUSDT";
const LATE_CAPITAL = 1_500;
const LATE_COST = 1_000;
const LATE_SIGNAL_AT = FRAME_START + 1 * HOUR_MS;
const LATE_JOIN_AT = FRAME_START + 6 * HOUR_MS;

const buildLateCase = (name) => {
  const exchangeName = `lockstep-late-exchange-${name}`;
  const strategyName = `lockstep-late-strategy-${name}`;
  const frameName = `lockstep-late-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const inDip = timestamp >= LATE_SIGNAL_AT + SLOW_DIP_MINUTE * MIN_MS && timestamp < LATE_SIGNAL_AT + HOUR_MS;
        const price = symbol === LATE_SYMBOL && inDip ? 98 : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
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
    getSignal: async (symbol, when) => {
      if (symbol === EARLY_SYMBOL) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: LATE_COST, minuteEstimatedTime: 30 };
      }
      if (when.getTime() === LATE_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: LATE_COST, minuteEstimatedTime: 90 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

test("LOCKSTEP: a Backtest.background joining when its peer is on hour 6 catches up, then both stay in step; its rows overdraft only what the peer wrote before the join", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  Budget.enable();
  const schema = buildLateCase("join");
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: LATE_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });

  const reserved = new Set();
  const rejects = [];
  const events = [];
  let joinClock = null;
  const unsubscribe = [
    listenActivePing(async (event) => {
      if (event.strategyName !== schema.strategyName) return;
      events.push({ symbol: event.symbol, when: event.timestamp, kind: "ping" });
      if (reserved.has(event.data.id)) return;
      reserved.add(event.data.id);
      if (!(await Budget._reserve({ id: event.data.id, amount: LATE_COST, note: event.symbol }, contextOf(event.symbol, event.when)))) {
        rejects.push({ symbol: event.symbol, when: event.when.getTime() });
      }
    }),
    listenSchedulePing((event) => {
      if (event.strategyName !== schema.strategyName) return;
      events.push({ symbol: event.symbol, when: event.timestamp, kind: "ping" });
    }),
    listenSignalBacktest(async (event) => {
      if (event.strategyName !== schema.strategyName || event.action !== "closed") return;
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
    }),
    listenBacktestProgress((event) => {
      if (event.strategyName !== schema.strategyName || event.progress >= 1) return;
      events.push({ symbol: event.symbol, when: event.when.getTime(), kind: "progress" });
      // the late peer joins once the early one reports hour 6
      if (event.symbol === EARLY_SYMBOL && joinClock === null && event.when.getTime() >= LATE_JOIN_AT) {
        joinClock = event.when.getTime();
        Backtest.background(LATE_SYMBOL, schema);
      }
    }),
  ];

  const doneSubject = new Subject();
  const done = new Set();
  unsubscribe.push(listenDoneBacktest((event) => {
    if (event.strategyName !== schema.strategyName) return;
    done.add(event.symbol);
    if (done.size === 2) doneSubject.next();
  }));
  try {
    Backtest.background(EARLY_SYMBOL, schema);
    await Promise.race([doneSubject.toPromise(), sleep(ERROR_TIMEOUT_MS)]);
  } finally {
    unsubscribe.forEach((un) => un());
  }
  if (joinClock === null) return fail("the early backtest never reached hour 6, the late peer never joined");
  if (done.size !== 2) return fail(`both backtests must finish within ${ERROR_TIMEOUT_MS} ms after the join, done=${[...done].join(",")}`);

  // the catch-up moment and the drift after it are read from the iterations (progress) only: a
  // symbol parked on the barrier of the next timeframe emits nothing until its peer's iteration
  // there is over, and the pings of a replay that opened on a timeframe run ahead of the peer's
  // tick on that same timeframe (a tie the journal orders by symbol), so pings would overstate both
  const iterations = new Map();
  let caughtUpAt = -1;
  let maxSpreadAfter = 0;
  events.forEach(({ symbol, when, kind }, index) => {
    if (kind !== "progress") return;
    iterations.set(symbol, when);
    if (iterations.size < 2) return;
    if (caughtUpAt < 0 && iterations.get(LATE_SYMBOL) >= iterations.get(EARLY_SYMBOL)) caughtUpAt = index;
    if (caughtUpAt >= 0) {
      maxSpreadAfter = Math.max(maxSpreadAfter, Math.abs(iterations.get(LATE_SYMBOL) - iterations.get(EARLY_SYMBOL)));
    }
  });
  if (caughtUpAt < 0) return fail("the late peer never caught up with the early one");
  if (maxSpreadAfter > HOUR_MS) return fail(`after catching up the clocks drifted by ${maxSpreadAfter / HOUR_MS} timeframes`);

  // journal: the late peer's 01:46 reserve lands before the early peer's rows already written for 02:00 / 03:00
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const lateReserve = history.find((r) => r.type === "reserve" && r.symbol === LATE_SYMBOL);
  if (!lateReserve) return fail(`the late peer's reserve is missing: ${describeRows(history)}`);
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (!overdrafts.length) return fail(`expected the early rows written before the join to show the late insert as overdraft: ${describeRows(history)}`);
  const wrong = overdrafts.filter((r) => r.symbol !== EARLY_SYMBOL || r.timestamp >= joinClock);
  if (wrong.length) return fail(`overdraft outside the early peer's pre-join rows: ${describeRows(wrong)} (join at ${new Date(joinClock).toISOString()})`);
  const negativeAfterJoin = history.find((r) => r.timestamp >= joinClock && r.balance.free < 0);
  if (negativeAfterJoin) return fail(`free went negative after the join at ${describeRows([negativeAfterJoin])}`);
  const reserves = history.filter((r) => r.type === "reserve").length;
  const releases = history.filter((r) => r.type === "release").length;
  if (reserves !== releases) return fail(`every reserve must be released: reserves=${reserves} releases=${releases}`);

  pass(`late join at ${new Date(joinClock).toISOString().slice(11, 16)}: caught up, spread after ${maxSpreadAfter / HOUR_MS} tf, pre-join overdrafts ${describeRows(overdrafts)}, rejects=${rejects.length}`);
});

// ── Daily stride on an hourly frame ──────────────────────────────────────────

const STRIDE_A = "STRIDEAUSDT";
const STRIDE_B = "STRIDEBUSDT";
const STRIDE_CAPITAL = 2_500;
const STRIDE_COST = 1_000;
const STRIDE_DAYS = 20;
const STRIDE_FRAME_END = FRAME_START + STRIDE_DAYS * DAY_MS;
/**
 * B opens on the 23:00 tick of day 2: with a daily stride its first ping (and reserve) is the
 * look of the 22:59 candle of day 3, dated 23:00 of day 3, one hour before A's day-3 ping (the
 * look of its 23:59 candle, dated 00:00 of day 4) tops A's position up. A hand-off that lags by
 * up to 23 hourly iterations does not have B's reserve in by then; one that waits for the last
 * crossed boundary does. The top-up is asked from the first look dated after 01:00 of day 3.
 */
const STRIDE_B_OPEN_AT = FRAME_START + 2 * DAY_MS + 23 * HOUR_MS;
const STRIDE_A_DCA_AT = FRAME_START + 3 * DAY_MS + HOUR_MS;

const buildStrideCase = (name) => {
  const exchangeName = `lockstep-stride-exchange-${name}`;
  const strategyName = `lockstep-stride-strategy-${name}`;
  const frameName = `lockstep-stride-frame-${name}`;
  const seriesStart = FRAME_START - 30 * DAY_MS;
  // daily bars only, like the template's exchange: a gentle drift keeps every bar valid
  const getDailyCandles = async (_symbol, interval, since, limit) => {
    if (interval !== "1d") throw new Error(`stride exchange: only 1d bars, got ${interval}`);
    const out = [];
    let dayStart = Math.floor(since / DAY_MS) * DAY_MS;
    while (out.length < limit) {
      if (dayStart >= seriesStart) {
        const dayIndex = Math.round((dayStart - seriesStart) / DAY_MS);
        const close = 100 * Math.pow(1.001, dayIndex);
        const prev = dayIndex > 0 ? 100 * Math.pow(1.001, dayIndex - 1) : close;
        out.push([dayStart, prev, Math.max(prev, close), Math.min(prev, close), close, 1_000]);
      }
      dayStart += DAY_MS;
    }
    return out;
  };
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => await getCandlesSampled(getDailyCandles, { symbol, interval, since, limit }),
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  addStrategySchema({
    strategyName,
    interval: "1h",
    getSignal: async (symbol, when) => {
      if (symbol === STRIDE_A && when.getTime() === FRAME_START) {
        return { position: "long", priceStopLoss: 50, priceTakeProfit: 200, cost: STRIDE_COST, minuteEstimatedTime: 15 * 24 * 60 };
      }
      if (symbol === STRIDE_B && when.getTime() === STRIDE_B_OPEN_AT) {
        return { position: "long", priceStopLoss: 50, priceTakeProfit: 200, cost: STRIDE_COST, minuteEstimatedTime: 10 * 24 * 60 };
      }
      return null;
    },
  });
  // the template setup: hourly ticks, the position evaluated once per daily bar
  addFrameSchema({ frameName, interval: "1h", watchInterval: "1d", startDate: new Date(FRAME_START), endDate: new Date(STRIDE_FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

test("LOCKSTEP: with a daily watchInterval on an hourly entry interval the day-3 ping's reserve sees the peer's reserve of an hour earlier", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  try {
    Budget.enable();
    const schema = buildStrideCase("daily");
    const symbols = [STRIDE_A, STRIDE_B];
    const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: STRIDE_CAPITAL };
    const contextOf = (symbol, when) => ({ ...key, symbol, when });

    const reserved = new Set();
    const toppedUp = new Set();
    const rejects = [];
    const pings = [];
    const reserve = async (id, note, event) => {
      if (!(await Budget._reserve({ id, amount: STRIDE_COST, note }, contextOf(event.symbol, event.when)))) {
        rejects.push({ symbol: event.symbol, id, when: event.when.getTime() });
      }
    };
    const unsubscribe = [
      listenActivePing(async (event) => {
        if (event.strategyName !== schema.strategyName) return;
        pings.push({ symbol: event.symbol, when: event.timestamp });
        if (!reserved.has(event.data.id)) {
          reserved.add(event.data.id);
          await reserve(event.data.id, "entry", event);
          return;
        }
        if (event.symbol === STRIDE_A && event.when.getTime() >= STRIDE_A_DCA_AT && !toppedUp.has(event.data.id)) {
          toppedUp.add(event.data.id);
          await reserve(`${event.data.id}-dca`, "dca", event);
        }
      }),
      listenSignalBacktest(async (event) => {
        if (event.strategyName !== schema.strategyName || event.action !== "closed") return;
        const context = contextOf(event.symbol, new Date(event.closeTimestamp));
        await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, context);
        if (toppedUp.has(event.signal.id)) await Budget._release({ id: `${event.signal.id}-dca`, pnl: 0 }, context);
      }),
    ];
    let done;
    try {
      done = await runUntilDone(schema, symbols, ERROR_TIMEOUT_MS);
    } finally {
      unsubscribe.forEach((un) => un());
    }
    if (symbols.some((symbol) => !done.has(symbol))) return fail(`both backtests must finish, done=${[...done].join(",")}`);

    // the stride is real: A pings once a day, not once a minute
    const aPings = pings.filter((p) => p.symbol === STRIDE_A).map((p) => p.when);
    const gaps = aPings.slice(1).map((t, i) => t - aPings[i]);
    if (!gaps.length || gaps.some((gap) => gap < DAY_MS)) return fail(`expected daily pings for A, gaps(min)=${gaps.map((g) => g / MIN_MS).join(",")}`);

    const history = await Budget._getHistory({ ...key, when: new Date(STRIDE_FRAME_END + DAY_MS) });
    const bReserve = history.find((r) => r.type === "reserve" && r.symbol === STRIDE_B);
    if (!bReserve || bReserve.timestamp < STRIDE_B_OPEN_AT || bReserve.timestamp >= STRIDE_A_DCA_AT + DAY_MS - HOUR_MS) {
      return fail(`expected B's reserve between its 23:00 open and A's day-3 ping: ${describeRows(history)}`);
    }
    const dcaReject = rejects.find((r) => r.symbol === STRIDE_A && r.id.endsWith("-dca"));
    if (!dcaReject) return fail(`A's DCA reserve on the day-3 ping must be refused against B's day-3 reserve: rejects=${JSON.stringify(rejects)} journal=${describeRows(history)}`);
    if (dcaReject.when < STRIDE_A_DCA_AT) return fail(`the DCA attempt landed before day 3: ${new Date(dcaReject.when).toISOString()}`);
    if (!(bReserve.timestamp < dcaReject.when)) return fail(`B's reserve must precede A's DCA in logical time: ${new Date(bReserve.timestamp).toISOString()} vs ${new Date(dcaReject.when).toISOString()}`);
    const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
    if (overdrafts.length) return fail(`overdraft with a daily stride: ${describeRows(overdrafts)}`);
    const negativeRow = history.find((r) => r.balance.free < 0);
    if (negativeRow) return fail(`free went negative at ${describeRows([negativeRow])}`);
    const reserves = history.filter((r) => r.type === "reserve").length;
    const releases = history.filter((r) => r.type === "release").length;
    if (reserves !== releases) return fail(`every reserve must be released: reserves=${reserves} releases=${releases}; ${describeRows(history)}`);
    pass(`daily stride: A pings every ${Math.min(...gaps) / HOUR_MS}h, DCA on day 3 refused, journal: ${describeRows(history)}`);
  } finally {
    // nothing to restore: the stride lives in the frame schema
  }
});

// ── WAIT_FOR_PEERS_FN: the two waits of the orchestrator, observed as event order ──

/**
 * Flat 1m candles; one strategy / frame pair per name with its own tick interval.
 * `positions[symbol]` opens a market long at FRAME_START for that many minutes.
 */
const buildWaitCase = (name, { interval, positions = {} }) => {
  const exchangeName = `lockstep-wait-exchange-${name}`;
  const strategyName = `lockstep-wait-strategy-${name}`;
  const frameName = `lockstep-wait-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, candleInterval, since, limit) => {
      if (candleInterval !== "1m") throw new Error(`lockstep wait exchange: only 1m bars, got ${candleInterval}`);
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
    interval,
    getSignal: async (symbol, when) => {
      const minutes = positions[symbol];
      if (minutes && when.getTime() === FRAME_START) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: minutes };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval, startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/** Idle ticks and replayed candles of the named strategies, in arrival order, as minutes from FRAME_START */
const recordWaitOrder = async (runs) => {
  const order = [];
  const names = new Set(runs.map(({ schema }) => schema.strategyName));
  const unsubscribe = [
    listenIdlePing((event) => { if (names.has(event.strategyName)) order.push({ symbol: event.symbol, kind: "tick", at: (event.when.getTime() - FRAME_START) / MIN_MS }); }),
    listenActivePing((event) => { if (names.has(event.strategyName)) order.push({ symbol: event.symbol, kind: "candle", at: (event.timestamp - FRAME_START) / MIN_MS }); }),
  ];
  try {
    const done = new Set();
    const allDone = new Subject();
    const frames = new Set(runs.map(({ schema }) => schema.frameName));
    const unDone = listenDoneBacktest((event) => {
      if (!frames.has(event.frameName)) return;
      done.add(event.symbol);
      if (done.size === runs.length) allDone.next();
    });
    try {
      for (const { symbol, schema } of runs) Backtest.background(symbol, schema);
      await Promise.race([allDone.toPromise(), sleep(ERROR_TIMEOUT_MS)]);
      if (done.size !== runs.length) throw new Error(`only ${[...done].join(",")} finished within ${ERROR_TIMEOUT_MS} ms`);
    } finally {
      unDone();
    }
  } finally {
    unsubscribe.forEach((un) => un());
  }
  return order;
};

const describeOrder = (order) => order.map((e) => `${e.symbol.replace("USDT", "")}:${e.kind === "tick" ? "T" : "C"}${e.at}`).join(" ");

test("LOCKSTEP WAIT_FOR_PEERS: the start barrier makes a 1h tick wait for the 15m peer's 00:15 / 00:30 / 00:45 ticks (FIFO alone would run it right after 00:00)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const hourly = buildWaitCase("start-1h", { interval: "1h" });
  const quarter = buildWaitCase("start-15m", { interval: "15m" });
  const order = await recordWaitOrder([{ symbol: "HOURUSDT", schema: hourly }, { symbol: "QUARTUSDT", schema: quarter }]);
  const ticks = order.filter((e) => e.kind === "tick");
  if (ticks.filter((e) => e.symbol === "HOURUSDT").length < FRAME_HOURS || ticks.filter((e) => e.symbol === "QUARTUSDT").length < 4 * FRAME_HOURS) {
    return fail(`expected ${FRAME_HOURS} hourly and ${4 * FRAME_HOURS} quarter-hour ticks, got ${describeOrder(ticks)}`);
  }
  // every hourly tick at h must come after every quarter-hour tick before h: without the start
  // barrier the FIFO lock alternates the two and the 1h tick at 01:00 runs right after 00:00
  for (const tick of ticks) {
    if (tick.symbol !== "HOURUSDT" || tick.at === 0) continue;
    const index = ticks.indexOf(tick);
    const late = ticks.slice(index + 1).filter((e) => e.symbol === "QUARTUSDT" && e.at < tick.at);
    if (late.length) {
      return fail(`the 1h tick at ${tick.at} ran before the 15m ticks at ${late.map((e) => e.at).join(",")}: ${describeOrder(ticks.slice(0, index + late.length + 1))}`);
    }
  }
  pass(`${ticks.length} ticks in order: ${describeOrder(ticks.slice(0, 11))} …`);
});

test("LOCKSTEP WAIT_FOR_PEERS: the hand-off wait makes a replay stop at every hour boundary until the idle peer has ticked it (one spin alone lets only one tick in)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const HOLD = 4 * 60;
  const schema = buildWaitCase("handoff", { interval: "1h", positions: { REPLAYUSDT: HOLD } });
  const order = await recordWaitOrder([{ symbol: "REPLAYUSDT", schema }, { symbol: "IDLEUSDT", schema }]);
  const candles = order.filter((e) => e.kind === "candle" && e.symbol === "REPLAYUSDT");
  if (candles.length < HOLD - 1) return fail(`expected a candle ping per replayed minute, got ${candles.length}`);
  for (let hour = 1; hour < HOLD / 60; hour++) {
    const boundary = hour * 60;
    const tickIndex = order.findIndex((e) => e.symbol === "IDLEUSDT" && e.kind === "tick" && e.at === boundary);
    const candleIndex = order.findIndex((e) => e.symbol === "REPLAYUSDT" && e.kind === "candle" && e.at >= boundary);
    if (tickIndex === -1) return fail(`the idle peer never ticked at ${boundary}`);
    if (candleIndex === -1) return fail(`the replay never reached minute ${boundary}`);
    // the peer's tick at the boundary lands before the replay's first candle on or past it;
    // without the hand-off wait the whole position replays before the peer's second tick
    if (tickIndex > candleIndex) {
      return fail(`the replay crossed ${boundary} (candle at ${order[candleIndex].at}) before the peer's tick at ${boundary}: ${describeOrder(order.filter((e, i) => i <= tickIndex && (e.kind === "tick" || e.at % 60 === 0 || e.at % 60 === 59)))}`);
    }
    // and the peer did not get ahead either: no tick past the boundary before the replay reached it
    const early = order.slice(0, candleIndex).filter((e) => e.symbol === "IDLEUSDT" && e.kind === "tick" && e.at > boundary);
    if (early.length) return fail(`the idle peer ticked at ${early.map((e) => e.at).join(",")} before the replay reached ${boundary}`);
  }
  pass(`replay of ${HOLD} minutes handed off at ${Array.from({ length: HOLD / 60 - 1 }, (_, i) => (i + 1) * 60).join("/")}: ${describeOrder(order.filter((e) => e.kind === "tick" || e.at % 60 === 0 || e.at % 60 === 59))}`);
});

// ── Every lock turn is progress: the first iteration and the re-tick of a close dated on an entry step ──

/**
 * Flat 1m candles at 100, hourly ticks. GRID_STOP_SYMBOL opens a market long on 00:00 with the stop
 * at 85; the only candle below it is the one at `dipMinute`, so the stop fires on that candle and the
 * close is dated at its end (dipMinute + 1): 119 puts the close ON the 02:00 entry step, 120 one
 * minute past it. GRID_PEER_SYMBOL never opens anything; its key sorts AFTER the stopped symbol's,
 * so on a tie the stopped symbol ticks first. GRID_REPLAY_SYMBOL holds a long that nothing closes
 * early; its key sorts BEFORE both others and the hold expires on the 10:00 entry step.
 */
const GRID_STOP_SYMBOL = "STOPUSDT";
const GRID_PEER_SYMBOL = "ZPEERUSDT";
const GRID_REPLAY_SYMBOL = "AREPLAYUSDT";
const GRID_HOLD_MINUTES = 10 * 60;
const GIVE_UP_MESSAGE = "lockstep gave up waiting for peers that make no progress";

const buildGridCloseCase = (name, { dipMinute }) => {
  const exchangeName = `lockstep-grid-exchange-${name}`;
  const strategyName = `lockstep-grid-strategy-${name}`;
  const frameName = `lockstep-grid-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep grid exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const dip = symbol === GRID_STOP_SYMBOL && timestamp === FRAME_START + dipMinute * MIN_MS;
        out.push({ timestamp, open: 100, high: 100.5, low: dip ? 84 : 99.5, close: 100, volume: 1_000 });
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
    getSignal: async (symbol, when) => {
      if (when.getTime() !== FRAME_START) return null;
      if (symbol === GRID_STOP_SYMBOL) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: GRID_HOLD_MINUTES };
      }
      if (symbol === GRID_REPLAY_SYMBOL) {
        return { position: "long", priceStopLoss: 50, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: GRID_HOLD_MINUTES };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/** The event order of the case (recordWaitOrder), its closes as minutes from FRAME_START, and every "gave up" the lockstep printed */
const runGridCloseCase = async (schema, symbols) => {
  const warnings = [];
  const closes = [];
  const realWarn = console.warn;
  console.warn = (message, payload) => {
    if (String(message).includes(GIVE_UP_MESSAGE)) warnings.push(payload);
  };
  const unSignal = listenSignalBacktest((event) => {
    if (event.strategyName !== schema.strategyName || event.action !== "closed") return;
    closes.push({ symbol: event.symbol, closeReason: event.closeReason, at: (event.closeTimestamp - FRAME_START) / MIN_MS });
  });
  try {
    const order = await recordWaitOrder(symbols.map((symbol) => ({ symbol, schema })));
    return { order, closes, warnings };
  } finally {
    unSignal();
    console.warn = realWarn;
  }
};

const describeGiveUps = (warnings) =>
  warnings.map((w) => `${w.backtest.split(":")[0]} ${w.kind}@${w.at.slice(11, 16)} lagging ${w.lagging.map((l) => `${l.backtest.split(":")[0]}(${l.clock.slice(11, 16)}/${l.parked ? l.parked.replace(/@.*T(\d\d:\d\d).*/, "@$1") : "-"})`).join(",")}`).join("; ");

/**
 * Fails when, on an hour boundary, the ticks ran out of key order (the smaller lockstep key goes first
 * on a tie) or a replayed candle on the boundary landed before a tick on it (the hand-off wait lets
 * the peers' ticks on the boundary in first). The re-tick of a close minute is a second visit of the
 * boundary by that symbol and comes after both, so it is left out of the checks. Returns true on failure.
 */
const failedGridOrder = (order, closes, fail) => {
  const closedAt = (symbol, at) => closes.some((close) => close.symbol === symbol && close.at === at);
  for (let boundary = 60; boundary < FRAME_HOURS * 60; boundary += 60) {
    const ticks = order.filter((e) => e.kind === "tick" && e.at === boundary && !closedAt(e.symbol, boundary));
    for (let i = 1; i < ticks.length; i++) {
      if (ticks[i].symbol < ticks[i - 1].symbol) {
        fail(`ticks at minute ${boundary} ran out of key order: ${describeOrder(order.filter((e) => e.at === boundary))}`);
        return true;
      }
    }
    const candleIndex = order.findIndex((e) => e.kind === "candle" && e.at === boundary);
    if (candleIndex === -1) continue;
    const lateTick = ticks.find((tick) => order.indexOf(tick) > candleIndex);
    if (lateTick) {
      fail(`the replayed candle at minute ${boundary} landed before the tick of ${lateTick.symbol} on it: ${describeOrder(order.filter((e) => e.at === boundary))}`);
      return true;
    }
  }
  return false;
};

test("LOCKSTEP WAIT_FOR_PEERS: a stop_loss dated exactly on an entry step re-ticks that step without moving the cursor; the peer waiting on the next step must not give up on it", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  // Phase 1: the dip on minute 119 closes the position at minute 120, the 02:00 entry step
  const schema = buildGridCloseCase("stop-on-step", { dipMinute: 119 });
  const { order, closes, warnings } = await runGridCloseCase(schema, [GRID_STOP_SYMBOL, GRID_PEER_SYMBOL]);
  const stop = closes.find((close) => close.symbol === GRID_STOP_SYMBOL);
  if (!stop || stop.closeReason !== "stop_loss" || stop.at !== 120) {
    return fail(`expected ${GRID_STOP_SYMBOL} closed by stop_loss at minute 120, got ${JSON.stringify(closes)}`);
  }
  // Phase 2: the orchestrator re-ticks 02:00 for the closed symbol with its clock already on 02:00 and
  // nothing to park on; that turn is progress, the peer parked on 03:00 must keep waiting for it
  if (warnings.length) {
    return fail(`the lockstep gave up ${warnings.length} time(s): ${describeGiveUps(warnings)}`);
  }
  // Phase 3: on 03:00 the stopped symbol (smaller key) ticks before the peer
  if (failedGridOrder(order, closes, fail)) return;
  pass(`stop_loss on the 02:00 step, no give-up, ticks in order: ${describeOrder(order.filter((e) => e.kind === "tick" && e.at >= 120 && e.at <= 240))}`);
});

test("LOCKSTEP WAIT_FOR_PEERS: the same stop one minute past the entry step re-ticks the close minute with a new clock: no give-up, same order (control)", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  // Phase 1: the dip on minute 120 closes the position at minute 121, off the entry grid
  const schema = buildGridCloseCase("stop-off-step", { dipMinute: 120 });
  const { order, closes, warnings } = await runGridCloseCase(schema, [GRID_STOP_SYMBOL, GRID_PEER_SYMBOL]);
  const stop = closes.find((close) => close.symbol === GRID_STOP_SYMBOL);
  if (!stop || stop.closeReason !== "stop_loss" || stop.at !== 121) {
    return fail(`expected ${GRID_STOP_SYMBOL} closed by stop_loss at minute 121, got ${JSON.stringify(closes)}`);
  }
  // Phase 2: the re-tick of 02:01 moves the clock, so the waiting peer sees it as progress
  if (warnings.length) {
    return fail(`the lockstep gave up ${warnings.length} time(s): ${describeGiveUps(warnings)}`);
  }
  if (failedGridOrder(order, closes, fail)) return;
  pass(`stop_loss at 02:01, no give-up, ticks in order: ${describeOrder(order.filter((e) => e.kind === "tick" && e.at >= 120 && e.at <= 240))}`);
});

test("LOCKSTEP WAIT_FOR_PEERS: the first iteration, an on-step stop_loss and an on-step time_expired are lock turns that leave the cursor as it was; three symbols never give up on each other and every boundary keeps its order", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  // Phase 1: AREPLAY holds 10 hours (expires on the 10:00 step), STOP is stopped out on the 02:00 step, ZPEER only ticks
  const schema = buildGridCloseCase("three-on-step", { dipMinute: 119 });
  const symbols = [GRID_REPLAY_SYMBOL, GRID_STOP_SYMBOL, GRID_PEER_SYMBOL];
  const { order, closes, warnings } = await runGridCloseCase(schema, symbols);
  const stop = closes.find((close) => close.symbol === GRID_STOP_SYMBOL);
  const expired = closes.find((close) => close.symbol === GRID_REPLAY_SYMBOL);
  if (!stop || stop.closeReason !== "stop_loss" || stop.at !== 120) {
    return fail(`expected ${GRID_STOP_SYMBOL} closed by stop_loss at minute 120, got ${JSON.stringify(closes)}`);
  }
  if (!expired || expired.closeReason !== "time_expired" || expired.at !== GRID_HOLD_MINUTES) {
    return fail(`expected ${GRID_REPLAY_SYMBOL} closed by time_expired at minute ${GRID_HOLD_MINUTES}, got ${JSON.stringify(closes)}`);
  }
  // Phase 2: every symbol's first iteration runs at the clock its cursor was created with (00:00), the
  // stopped symbol re-ticks 02:00, the expired one re-ticks 10:00: none of them moves clock or parking
  if (warnings.length) {
    return fail(`the lockstep gave up ${warnings.length} time(s): ${describeGiveUps(warnings)}`);
  }
  // Phase 3: on every boundary the ticks keep the key order and the replayed candle lands after them
  if (failedGridOrder(order, closes, fail)) return;
  pass(`three symbols, no give-up; 01:00 / 03:00 / 11:00: ${describeOrder(order.filter((e) => [60, 180, 660].includes(e.at)))}`);
});

// ── A forced event inside a watch span hands off before it writes ────────────

/**
 * Hourly ticks, hourly watch. FORCED places a resting long at 95 on hour 0; the only
 * dip to 94 is on minute 100, in the middle of the 60..119 span, so the activation is
 * an exchange-forced event inside the span. PEER opens a market long on its hour-1
 * tick (minute 60). Both reserve the budget cost on "opened".
 */
const FORCED_SYMBOL = "FORCEDUSDT";
const FORCED_PEER = "PEERUSDT";
const FORCED_DIP_MINUTE = 100;

const buildForcedHandoffCase = (name) => {
  const exchangeName = `lockstep-forced-exchange-${name}`;
  const strategyName = `lockstep-forced-strategy-${name}`;
  const frameName = `lockstep-forced-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep forced exchange: only 1m bars, got ${interval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const dip = symbol === FORCED_SYMBOL && timestamp === FRAME_START + FORCED_DIP_MINUTE * MIN_MS;
        out.push({ timestamp, open: 100, high: 100, low: dip ? 94 : 100, close: 100, volume: 1_000 });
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
    getSignal: async (symbol, when) => {
      if (symbol === FORCED_SYMBOL && when.getTime() === FRAME_START) {
        return { position: "long", priceOpen: 95, priceStopLoss: 85, priceTakeProfit: 119, cost: BUDGET_COST, minuteEstimatedTime: 60 };
      }
      if (symbol === FORCED_PEER && when.getTime() === FRAME_START + HOUR_MS) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: BUDGET_COST, minuteEstimatedTime: 60 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, entryInterval: "1h", watchInterval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

test("LOCKSTEP WATCH: an activation forced on minute 100 of a 1h span hands off first, so the peer's reserve of minute 60 is on the journal and the late one is refused", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  Budget.enable();
  const schema = buildForcedHandoffCase("activation");
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: BUDGET_CAPITAL };
  const arrivals = [];
  const rejects = [];
  const unOpened = listenSignalBacktest(async (event) => {
    if (event.strategyName !== schema.strategyName || event.action !== "opened") return;
    const when = new Date(event.signal.pendingAt);
    arrivals.push(`${event.symbol.replace("USDT", "")}@${(when.getTime() - FRAME_START) / MIN_MS}`);
    if (!(await Budget._reserve({ id: event.signal.id, amount: BUDGET_COST, note: event.symbol }, { ...key, symbol: event.symbol, when }))) {
      rejects.push(event.symbol);
    }
  });
  const unClosed = listenSignalBacktest(async (event) => {
    if (event.strategyName !== schema.strategyName || event.action !== "closed") return;
    await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, { ...key, symbol: event.symbol, when: new Date(event.closeTimestamp) });
  });
  let done;
  try {
    done = await runUntilDone(schema, [FORCED_SYMBOL, FORCED_PEER], ERROR_TIMEOUT_MS);
  } finally {
    unOpened();
    unClosed();
  }
  const history = await Budget._getHistory({ ...key, symbol: null, when: new Date(JOURNAL_END) });
  // the peer's tick at minute 60 must have run before the forced activation wrote (candle 100, dated 101)
  if (arrivals.join(",") !== "PEER@60,FORCED@101") {
    return fail(`expected the peer's open at 60 to arrive before the forced activation at 101, got ${arrivals.join(",")}; journal: ${describeRows(history)}`);
  }
  if (rejects.join(",") !== FORCED_SYMBOL) return fail(`expected the late reserve of ${FORCED_SYMBOL} to be refused (capital ${BUDGET_CAPITAL}, two costs of ${BUDGET_COST}), got rejects ${rejects.join(",") || "none"}; journal: ${describeRows(history)}`);
  if (history.some((r) => r.type === "reserve" && r.overdraft !== undefined)) return fail(`overdraft in the journal: ${describeRows(history)}`);
  if (await failedSurvivorsOrLock(schema, done, [FORCED_SYMBOL, FORCED_PEER], fail)) return;
  pass(`arrivals ${arrivals.join(" → ")}, journal: ${describeRows(history)}`);
});

// ── Different strategies on different timeframes ─────────────────────────────

const MIXED_FINE_SYMBOL = "MIXEDFINEUSDT";
const MIXED_COARSE_SYMBOL = "MIXEDCOARSEUSDT";
const MIXED_COARSE_START = FRAME_START + 6 * HOUR_MS;

test("LOCKSTEP: a 15m strategy on a 15m frame and a 4h strategy on a 1h frame starting six hours later sync up at that start and stay within the coarser step", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const exchangeName = "lockstep-mixed-exchange";
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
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
  const signalCalls = { fine: [], coarse: [] };
  addStrategySchema({
    strategyName: "lockstep-mixed-fine",
    interval: "15m",
    getSignal: async (_symbol, when) => {
      signalCalls.fine.push(when.getTime());
      // a 30-minute position every other hour keeps replays and hand-offs in the mix
      return when.getTime() % (2 * HOUR_MS) === 0
        ? { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: 30 }
        : null;
    },
  });
  addStrategySchema({
    strategyName: "lockstep-mixed-coarse",
    interval: "4h",
    getSignal: async (_symbol, when) => {
      signalCalls.coarse.push(when.getTime());
      return null;
    },
  });
  addFrameSchema({ frameName: "lockstep-mixed-frame-15m", interval: "15m", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  addFrameSchema({ frameName: "lockstep-mixed-frame-1h", interval: "1h", startDate: new Date(MIXED_COARSE_START), endDate: new Date(FRAME_END) });
  const fineSchema = { exchangeName, strategyName: "lockstep-mixed-fine", frameName: "lockstep-mixed-frame-15m" };
  const coarseSchema = { exchangeName, strategyName: "lockstep-mixed-coarse", frameName: "lockstep-mixed-frame-1h" };

  const iterations = [];
  const unProgress = listenBacktestProgress((event) => {
    if (event.exchangeName !== exchangeName || event.progress >= 1) return;
    iterations.push({ symbol: event.symbol, when: event.when.getTime() });
  });
  const doneSubject = new Subject();
  const done = new Set();
  const unDone = listenDoneBacktest((event) => {
    if (event.exchangeName !== exchangeName) return;
    done.add(event.symbol);
    if (done.size === 2) doneSubject.next();
  });
  try {
    Backtest.background(MIXED_FINE_SYMBOL, fineSchema);
    Backtest.background(MIXED_COARSE_SYMBOL, coarseSchema);
    await Promise.race([doneSubject.toPromise(), sleep(ERROR_TIMEOUT_MS)]);
  } finally {
    unProgress();
    unDone();
  }
  if (done.size !== 2) return fail(`both backtests must finish within ${ERROR_TIMEOUT_MS} ms, done=${[...done].join(",")}`);

  // the strategy interval throttles getSignal only: the 4h strategy is asked every 4 hours while its frame iterates hourly
  const coarseIterations = iterations.filter((e) => e.symbol === MIXED_COARSE_SYMBOL).map((e) => e.when);
  const coarseGaps = coarseIterations.slice(1).map((t, i) => t - coarseIterations[i]);
  if (!coarseGaps.length || coarseGaps.some((gap) => gap !== HOUR_MS)) return fail(`the 1h frame must iterate hourly, gaps(min)=${coarseGaps.map((g) => g / MIN_MS).join(",")}`);
  // the throttle aligns to the interval grid: the first call on the frame start, the rest on 4h marks
  const coarseCalls = signalCalls.coarse;
  if (coarseCalls.length < 2 || coarseCalls.length >= coarseIterations.length) return fail(`the 4h strategy must be asked on fewer iterations than its frame has, calls=${coarseCalls.length} iterations=${coarseIterations.length}`);
  const offGrid = coarseCalls.slice(1).filter((t) => t % (4 * HOUR_MS) !== 0);
  if (offGrid.length) return fail(`the 4h strategy was asked off its grid: ${offGrid.map((t) => new Date(t).toISOString().slice(11, 16)).join(",")}`);

  // before the coarse frame starts the fine one runs alone and never beyond that start plus its own step
  const firstCoarse = iterations.findIndex((e) => e.symbol === MIXED_COARSE_SYMBOL);
  if (firstCoarse < 0) return fail("the coarse backtest never iterated");
  const fineBefore = iterations.slice(0, firstCoarse).filter((e) => e.symbol === MIXED_FINE_SYMBOL).map((e) => e.when);
  if (!fineBefore.length) return fail("the fine backtest did not run ahead until the coarse frame's start");
  const fineAhead = Math.max(...fineBefore);
  if (fineAhead > MIXED_COARSE_START + 15 * MIN_MS) return fail(`the fine backtest ran past the coarse frame's start before it joined: ${new Date(fineAhead).toISOString()}`);
  if (iterations[firstCoarse].when !== MIXED_COARSE_START) return fail(`the coarse backtest must start on its frame's startDate, got ${new Date(iterations[firstCoarse].when).toISOString()}`);

  // after the coarse frame started the two never drift apart by more than the coarser step
  const latest = new Map();
  let maxSpread = 0;
  for (const { symbol, when } of iterations.slice(firstCoarse)) {
    latest.set(symbol, when);
    if (latest.size === 2) maxSpread = Math.max(maxSpread, Math.abs(latest.get(MIXED_FINE_SYMBOL) - latest.get(MIXED_COARSE_SYMBOL)));
  }
  if (maxSpread > HOUR_MS) return fail(`clocks drifted by ${maxSpread / MIN_MS} minutes across a 15m and a 1h frame (expected at most 60)`);
  pass(`mixed timeframes: fine ran alone to ${new Date(fineAhead).toISOString().slice(11, 16)}, coarse joined at 06:00, spread after ${maxSpread / MIN_MS} min, coarse getSignal ${coarseCalls.length}x over ${coarseIterations.length} iterations`);
});

// ── The Launcher loop: every symbol opens at once ────────────────────────────

const LAUNCH_SYMBOLS = Array.from({ length: 5 }, (_, i) => `LAUNCH${i}USDT`);
const LAUNCH_CAPITAL = 2_500;
const LAUNCH_COST = 1_000;

const runLaunchCase = async (name, lockstep) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: lockstep }, true);
  Budget.enable();
  const schema = buildErrorCase(name, {
    positions: Object.fromEntries(LAUNCH_SYMBOLS.map((symbol) => [symbol, { at: FRAME_START, minutes: 180 }])),
  });
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: LAUNCH_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });
  const reserved = new Set();
  const rejects = [];
  const unsubscribe = [
    listenActivePing(async (event) => {
      if (event.strategyName !== schema.strategyName || reserved.has(event.data.id)) return;
      reserved.add(event.data.id);
      if (!(await Budget._reserve({ id: event.data.id, amount: LAUNCH_COST, note: event.symbol }, contextOf(event.symbol, event.when)))) {
        rejects.push({ symbol: event.symbol, when: event.when.getTime() });
      }
    }),
    listenSignalBacktest(async (event) => {
      if (event.strategyName !== schema.strategyName || event.action !== "closed") return;
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
    }),
  ];
  let done;
  try {
    // the Launcher loop: background after background, no await in between
    done = await runUntilDone(schema, LAUNCH_SYMBOLS, ERROR_TIMEOUT_MS);
  } finally {
    unsubscribe.forEach((un) => un());
  }
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  return { done, rejects, history };
};

const checkLaunch = ({ done, rejects, history }, fail) => {
  if (LAUNCH_SYMBOLS.some((symbol) => !done.has(symbol))) { fail(`every backtest must finish, done=${[...done].join(",")}`); return false; }
  const firstReserves = history.filter((r) => r.type === "reserve" && r.timestamp === history[0].timestamp);
  const firstRejects = history.filter((r) => r.type === "reject" && r.timestamp === history[0].timestamp);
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

test("LOCKSTEP: five symbols launched in a row all opening on the first tick: two reserves, three refusals, no overdraft (lockstep on)", async ({ pass, fail }) => {
  const result = await runLaunchCase("launch-on", true);
  if (!checkLaunch(result, fail)) return;
  pass(`lockstep on: ${describeRows(result.history.slice(0, 5))}`);
});

test("LOCKSTEP: the same synchronized launch without lockstep: still refusals, never an overdraft (equal timestamps are in the fold)", async ({ pass, fail }) => {
  const result = await runLaunchCase("launch-off", false);
  if (!checkLaunch(result, fail)) return;
  pass(`lockstep off: ${describeRows(result.history.slice(0, 5))}`);
});

// ── A peer whose candles arrive after a macrotask ────────────────────────────

const JOIN_FAST_SYMBOL = "JOINFASTUSDT";
const JOIN_SLOW_SYMBOL = "JOINSLOWUSDT";
const JOIN_CAPITAL = 1_500;
const JOIN_COST = 1_000;
const JOIN_SIGNAL_AT = FRAME_START + 1 * HOUR_MS;
/** Every candle fetch of the slow symbol waits this long on a timer: its first iteration lags by real macrotasks */
const JOIN_FETCH_DELAY_MS = 200;

test("LOCKSTEP: a symbol whose candle fetches wait on a macrotask joins before its fast peer runs ahead (no overdraft, the peer's 02:00 reserve is refused)", async ({ pass, fail }) => {
  // the candle-fetch mutex would queue the fast symbol's fetches behind the slow one's and hide the
  // window by accident; the join wait must hold without it (cached candles, mutex off)
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_ENABLE_CANDLE_FETCH_MUTEX: false }, true);
  try {
  Budget.enable();
  const exchangeName = "lockstep-join-exchange";
  const strategyName = "lockstep-join-strategy";
  const frameName = "lockstep-join-frame";
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
      if (symbol === JOIN_SLOW_SYMBOL) {
        await sleep(JOIN_FETCH_DELAY_MS);
      }
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const inDip = timestamp >= JOIN_SIGNAL_AT + SLOW_DIP_MINUTE * MIN_MS && timestamp < JOIN_SIGNAL_AT + HOUR_MS;
        const price = symbol === JOIN_SLOW_SYMBOL && inDip ? 98 : 100;
        out.push({ timestamp, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1_000 });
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
    getSignal: async (symbol, when) => {
      if (symbol === JOIN_FAST_SYMBOL) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: JOIN_COST, minuteEstimatedTime: 30 };
      }
      if (when.getTime() === JOIN_SIGNAL_AT) {
        return { position: "long", priceOpen: 99, priceStopLoss: 85, priceTakeProfit: 119, cost: JOIN_COST, minuteEstimatedTime: 90 };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  const schema = { exchangeName, strategyName, frameName };
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: JOIN_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });

  const reserved = new Set();
  const rejects = [];
  const unsubscribe = [
    listenActivePing(async (event) => {
      if (event.strategyName !== strategyName || reserved.has(event.data.id)) return;
      reserved.add(event.data.id);
      if (!(await Budget._reserve({ id: event.data.id, amount: JOIN_COST, note: event.symbol }, contextOf(event.symbol, event.when)))) {
        rejects.push({ symbol: event.symbol, when: event.when.getTime() });
      }
    }),
    listenSignalBacktest(async (event) => {
      if (event.strategyName !== strategyName || event.action !== "closed") return;
      await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
    }),
  ];
  let done;
  try {
    // the Launcher loop: the fast symbol first, the slow one right after, no await in between
    done = await runUntilDone(schema, [JOIN_FAST_SYMBOL, JOIN_SLOW_SYMBOL], ERROR_TIMEOUT_MS);
  } finally {
    unsubscribe.forEach((un) => un());
  }
  if (!done.has(JOIN_FAST_SYMBOL) || !done.has(JOIN_SLOW_SYMBOL)) return fail(`both backtests must finish, done=${[...done].join(",")}`);

  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const slowReserve = history.find((r) => r.type === "reserve" && r.symbol === JOIN_SLOW_SYMBOL);
  if (!slowReserve) return fail(`the slow symbol's scheduled reserve is missing: ${describeRows(history)}`);
  const overdrafts = history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`the fast symbol ran ahead before the slow one joined: ${describeRows(overdrafts)}`);
  // the fast symbol reserves on its first look after each hourly open: the look of the 02:00 candle, dated 02:01
  const fastRefused = rejects.find((r) => r.symbol === JOIN_FAST_SYMBOL && r.when === JOIN_SIGNAL_AT + HOUR_MS + MIN_MS);
  if (!fastRefused) return fail(`the fast symbol's 02:01 reserve must be refused against the slow one's 01:47 reserve: rejects=${JSON.stringify(rejects)} journal=${describeRows(history)}`);
  const negativeRow = history.find((r) => r.balance.free < 0);
  if (negativeRow) return fail(`free went negative at ${describeRows([negativeRow])}`);
  pass(`slow peer joined in time: ${rejects.length} refusals, no overdraft, journal: ${describeRows(history.slice(0, 8))}`);
  } finally {
    setConfig({ CC_ENABLE_CANDLE_FETCH_MUTEX: true }, true);
  }
});

// ── The Launcher loop against an exchange that answers the starts one after the other ──

/**
 * The before-start price of a symbol is fetched BEFORE its lockstep cursor exists. A real exchange
 * answers that first request in its own time, and with ten symbols launched in a row the requests
 * queue (the candle-fetch mutex, a rate-limited client): the last symbol registers seconds after the
 * launch. The mock serializes the first fetch of every symbol with its own delay and answers every
 * later fetch at once; the candle-fetch mutex is off so a tick's fetch never queues behind a peer's
 * start by accident (the existing join test does the same).
 */
const JOIN_GIVE_UP_MESSAGE = "lockstep join: launched peers still have no cursor";
/**
 * Deadline of a serial case: ten starts answered one after the other take seconds before the first
 * tick, and under the load of the whole suite (one worker per test, all at once) ten 12-hour runs
 * take far longer than alone. The contract of these tests is the order of events, not their speed.
 */
const SERIAL_TIMEOUT_MS = 60_000;

const buildSerialCase = (name, firstFetchDelays) => {
  const exchangeName = `lockstep-serial-exchange-${name}`;
  const strategyName = `lockstep-serial-strategy-${name}`;
  const frameName = `lockstep-serial-frame-${name}`;
  const symbols = firstFetchDelays.map((_, i) => `SERIAL${i}USDT`);
  const fetched = new Set();
  let chain = Promise.resolve();
  addExchangeSchema({
    exchangeName,
    getCandles: async (symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep serial exchange: only 1m bars, got ${interval}`);
      if (!fetched.has(symbol)) {
        fetched.add(symbol);
        chain = chain.then(() => sleep(firstFetchDelays[symbols.indexOf(symbol)]));
        await chain;
      }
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
  addStrategySchema({ strategyName, interval: "1h", getSignal: async () => null });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { schema: { exchangeName, strategyName, frameName }, symbols };
};

/**
 * Launches the symbols in a row (the Launcher loop) and returns the idle ticks in arrival order (with the
 * wall-clock `ms` of each), the wall-clock `launchedAt`, the join give-ups and the finished symbols
 */
const runSerialCase = async ({ schema, symbols }) => {
  const warnings = [];
  const ticks = [];
  const realWarn = console.warn;
  console.warn = (message, payload) => {
    if (String(message).includes(JOIN_GIVE_UP_MESSAGE)) warnings.push(payload);
  };
  const unPing = listenIdlePing((event) => {
    if (event.strategyName !== schema.strategyName) return;
    ticks.push({ symbol: event.symbol, kind: "tick", at: (event.when.getTime() - FRAME_START) / MIN_MS, ms: Date.now() });
  });
  try {
    const launchedAt = Date.now();
    const done = await runUntilDone(schema, symbols, SERIAL_TIMEOUT_MS);
    return { ticks, warnings, done, launchedAt, elapsedMs: Date.now() - launchedAt };
  } finally {
    unPing();
    console.warn = realWarn;
  }
};

/**
 * Fails on a join give-up, on a symbol that did not finish, or on the join contract: no symbol ticks
 * past 00:00 before every launched symbol has ticked 00:00. Returns true on failure.
 */
const failedSerialJoin = ({ ticks, warnings, done }, symbols, fail) => {
  const missing = symbols.filter((symbol) => !done.has(symbol));
  if (missing.length) {
    fail(`${missing.join(", ")} did not finish within ${SERIAL_TIMEOUT_MS} ms`);
    return true;
  }
  if (warnings.length) {
    fail(`the join gave up on launched peers ${warnings.length} time(s): ${warnings.map((w) => `${w.symbol} after ${w.waitedMs} ms without ${w.peers.map((p) => p.replace("USDT", "")).join("/")}`).join("; ")}`);
    return true;
  }
  const lastFirstTick = Math.max(...symbols.map((symbol) => ticks.findIndex((tick) => tick.symbol === symbol && tick.at === 0)));
  if (lastFirstTick === -1) {
    fail(`a symbol never ticked 00:00: ${describeOrder(ticks.slice(0, 20))}`);
    return true;
  }
  const early = ticks.slice(0, lastFirstTick).filter((tick) => tick.at > 0);
  if (early.length) {
    fail(`${early.length} tick(s) past 00:00 ran before every launched symbol had ticked 00:00, the first ${early[0].symbol} at minute ${early[0].at}: ${describeOrder(ticks.slice(0, Math.min(lastFirstTick + 1, 14)))} …`);
    return true;
  }
  // the first ticks are a tie on 00:00 like any other: the smaller key first, whatever order the joins
  // left the symbols in (a slow start registers late and its join timer fires out of launch order)
  const firstTicks = ticks.filter((tick) => tick.at === 0).map((tick) => tick.symbol);
  const byKey = [...firstTicks].sort();
  if (firstTicks.join() !== byKey.join()) {
    fail(`the 00:00 ticks ran out of key order: ${describeOrder(ticks.filter((tick) => tick.at === 0))}`);
    return true;
  }
  return false;
};

test("LOCKSTEP JOIN: ten symbols launched in a row, the exchange answers their first fetch one after the other (400 ms each): the join waits the 4 s for the last cursor instead of a fixed budget, no symbol ticks 01:00 before all ten ticked 00:00", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_ENABLE_CANDLE_FETCH_MUTEX: false }, true);
  try {
    // Phase 1: the Launcher loop; the k-th symbol registers its cursor about 400 * (k + 1) ms after the launch
    const serial = buildSerialCase("ten", Array(10).fill(400));
    const result = await runSerialCase(serial);
    // Phase 2: a launched peer still fetching is alive: the join must wait for it, not start without it
    if (failedSerialJoin(result, serial.symbols, fail)) return;
    pass(`ten serialized starts joined before the first iteration in ${result.elapsedMs} ms: ${describeOrder(result.ticks.slice(0, 12))} …`);
  } finally {
    setConfig({ CC_ENABLE_CANDLE_FETCH_MUTEX: true }, true);
  }
});

test("LOCKSTEP JOIN: one straggler whose first fetch takes 2.5 s: the two others wait for it; with a fixed budget they would replay the whole frame before its first tick", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true, CC_ENABLE_CANDLE_FETCH_MUTEX: false }, true);
  try {
    // Phase 1: SERIAL0 and SERIAL1 register within a second, SERIAL2 only after 3.3 s
    const serial = buildSerialCase("straggler", [400, 400, 2500]);
    const result = await runSerialCase(serial);
    // Phase 2: nothing of SERIAL0 / SERIAL1 past 00:00 may land before SERIAL2's 00:00 tick
    if (failedSerialJoin(result, serial.symbols, fail)) return;
    pass(`the straggler joined first, ${result.elapsedMs} ms: ${describeOrder(result.ticks.slice(0, 6))} …`);
  } finally {
    setConfig({ CC_ENABLE_CANDLE_FETCH_MUTEX: true }, true);
  }
});

/** The start fetch of the lone symbol, and how long after it the first tick may land: a join beat, the tick's own fetch, a loaded machine */
const LONE_FETCH_MS = 2_500;
const LONE_TICK_SLACK_MS = 1_000;

test("LOCKSTEP JOIN: a lone Backtest.background outside the Launcher waits for nobody: its first tick follows its own 2.5 s start fetch within a beat, every timeframe ticks, no warning", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  // Phase 1: one symbol, its before-start price takes 2.5 s, no peer is ever launched (candle mutex at its default)
  const serial = buildSerialCase("lone", [LONE_FETCH_MS]);
  const [symbol] = serial.symbols;
  const result = await runSerialCase(serial);
  if (failedSerialJoin(result, serial.symbols, fail)) return;
  // Phase 2: the join has nothing to wait for (the only activity owns the only cursor), so the first tick
  // lands right after the start fetch and not after any budget
  const first = result.ticks.find((tick) => tick.symbol === symbol);
  const sinceLaunch = first.ms - result.launchedAt;
  if (sinceLaunch < LONE_FETCH_MS) {
    return fail(`the first tick came ${sinceLaunch} ms after the launch, before its ${LONE_FETCH_MS} ms start fetch could have finished`);
  }
  if (sinceLaunch > LONE_FETCH_MS + LONE_TICK_SLACK_MS) {
    return fail(`the first tick came ${sinceLaunch - LONE_FETCH_MS} ms after the start fetch: the lone backtest waited on something`);
  }
  // Phase 3: the whole frame ticks
  const ticks = result.ticks.filter((tick) => tick.symbol === symbol);
  if (ticks.length < FRAME_HOURS) {
    return fail(`expected ${FRAME_HOURS} ticks of ${symbol}, got ${ticks.length}: ${describeOrder(ticks)}`);
  }
  pass(`lone background: first tick ${sinceLaunch} ms after launch (start fetch ${LONE_FETCH_MS} ms), ${ticks.length} ticks, no join wait`);
});

// ── Backtest.run next to backgrounds ─────────────────────────────────────────

const RUN_SYMBOL = "RUNUSDT";
const RUN_PEER_SYMBOL = "RUNPEERUSDT";

test("LOCKSTEP: a Backtest.run consumer next to a Backtest.background never hangs and keeps step once it is in", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildCase("run-mix", { [RUN_SYMBOL]: SLOW_TICK_MS });
  const iterations = [];
  const unProgress = listenBacktestProgress((event) => {
    if (event.strategyName !== schema.strategyName || event.progress >= 1) return;
    iterations.push({ symbol: event.symbol, when: event.when.getTime() });
  });
  const peerDone = waitForDone(schema, RUN_PEER_SYMBOL, ERROR_TIMEOUT_MS);
  let consumed = 0;
  try {
    Backtest.background(RUN_PEER_SYMBOL, schema);
    // the consumer: a plain for-await, started in the same tick as the background
    const consumer = (async () => {
      for await (const _ of Backtest.run(RUN_SYMBOL, schema)) {
        consumed += 1;
      }
    })();
    const finished = await Promise.race([consumer.then(() => true), sleep(ERROR_TIMEOUT_MS).then(() => false)]);
    if (!finished) return fail(`the Backtest.run consumer did not finish within ${ERROR_TIMEOUT_MS} ms next to a background peer`);
    if (!(await peerDone)) return fail(`the background peer did not finish within ${ERROR_TIMEOUT_MS} ms next to a Backtest.run`);
  } finally {
    unProgress();
  }
  const runIterations = iterations.filter((e) => e.symbol === RUN_SYMBOL).length;
  if (runIterations < FRAME_HOURS) return fail(`the Backtest.run symbol must iterate the whole frame, got ${runIterations}`);
  // from the run's first iteration on, the two never drift apart by more than a timeframe
  const firstRun = iterations.findIndex((e) => e.symbol === RUN_SYMBOL);
  const latest = new Map();
  let maxSpread = 0;
  for (const { symbol, when } of iterations.slice(firstRun)) {
    latest.set(symbol, when);
    if (latest.size === 2) maxSpread = Math.max(maxSpread, Math.abs(latest.get(RUN_SYMBOL) - latest.get(RUN_PEER_SYMBOL)));
  }
  if (maxSpread > HOUR_MS) return fail(`after the run joined the clocks drifted by ${maxSpread / HOUR_MS} timeframes`);
  const probe = await runUntilDone(schema, [PROBE_SYMBOL], ERROR_TIMEOUT_MS);
  if (!probe.has(PROBE_SYMBOL)) return fail("the probe did not finish: the lock was left held");
  pass(`Backtest.run consumed ${consumed} results, spread after joining ${maxSpread / HOUR_MS} tf, peer and probe finished`);
});

// ── Stopping a backtest mid-replay ───────────────────────────────────────────

const STOP_A = "STOPAUSDT";
const STOP_B = "STOPBUSDT";
const STOP_C = "STOPCUSDT";
const STOP_B_AT = FRAME_START + 2 * HOUR_MS;
const STOP_C_AT = FRAME_START + 5 * HOUR_MS;

test("LOCKSTEP: a backtest stopped mid-replay (dispose) and another stopped idle (Backtest.stop) report done, release the lock and never block their peers", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  const schema = buildErrorCase("stop", {
    positions: {
      [STOP_A]: { at: FRAME_START, minutes: 30 },
      [STOP_B]: { at: FRAME_START + 1 * HOUR_MS, minutes: 300 },
    },
  });
  const closed = [];
  const unClosed = listenSignalBacktest((event) => {
    if (event.strategyName !== schema.strategyName || event.action !== "closed") return;
    closed.push({ symbol: event.symbol, reason: event.closeReason, at: event.closeTimestamp });
  });
  let disposeB = null;
  let disposedAt = null;
  let stoppedCAt = null;
  const unPing = listenActivePing(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    // B is five hours into a replay: stop it from inside its own ping
    if (event.symbol === STOP_B && disposedAt === null && event.timestamp >= STOP_B_AT && disposeB) {
      disposedAt = event.timestamp;
      disposeB();
    }
  });
  const unProgress = listenBacktestProgress(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    // C is idle: stop it through the async API once A reports hour 5
    if (event.symbol === STOP_A && stoppedCAt === null && event.when.getTime() >= STOP_C_AT) {
      stoppedCAt = event.when.getTime();
      await Backtest.stop(STOP_C, schema);
    }
  });

  const done = new Set();
  const allDone = new Subject();
  const unDone = listenDoneBacktest((event) => {
    if (event.strategyName !== schema.strategyName) return;
    done.add(event.symbol);
    if (done.size === 3) allDone.next();
  });
  try {
    Backtest.background(STOP_A, schema);
    disposeB = Backtest.background(STOP_B, schema);
    Backtest.background(STOP_C, schema);
    await Promise.race([allDone.toPromise(), sleep(ERROR_TIMEOUT_MS)]);
  } finally {
    unClosed();
    unPing();
    unProgress();
    unDone();
  }
  if (disposedAt === null) return fail("B was never disposed mid-replay");
  if (stoppedCAt === null) return fail("C was never stopped");
  const missing = [STOP_A, STOP_B, STOP_C].filter((symbol) => !done.has(symbol));
  if (missing.length) return fail(`${missing.join(", ")} did not report done within ${ERROR_TIMEOUT_MS} ms after the stops`);
  const bClosed = closed.find((e) => e.symbol === STOP_B);
  if (!bClosed) return fail(`B's open position must be closed on the way out: closed=${JSON.stringify(closed)}`);
  const probe = await runUntilDone(schema, [PROBE_SYMBOL], ERROR_TIMEOUT_MS);
  if (!probe.has(PROBE_SYMBOL)) return fail("the probe did not finish: a stopped backtest left the lock held");
  pass(`B disposed at ${new Date(disposedAt).toISOString().slice(11, 16)} and closed by ${bClosed.reason} at ${new Date(bClosed.at).toISOString().slice(11, 16)}, C stopped at ${new Date(stoppedCAt).toISOString().slice(11, 16)}, all three done, probe finished`);
});

// ── Re-ticked close minutes ──────────────────────────────────────────────────

const RETICK_A = "RETICKAUSDT";
const RETICK_B = "RETICKBUSDT";
const RETICK_CAPITAL = 2_500;
const RETICK_COST = 1_000;

/**
 * A opens a 30-minute long on every tick of a 30m strategy interval: on the hour from the entry
 * step, on the half hour from the re-tick of its close minute (off the 1h grid). B opens a
 * 60-minute long on every hour and sleeps in getSignal. Both symbols run on one 1h frame.
 */
const buildRetickCase = (name, slowMs) => {
  const exchangeName = `lockstep-retick-exchange-${name}`;
  const strategyName = `lockstep-retick-strategy-${name}`;
  const frameName = `lockstep-retick-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`lockstep exchange: only 1m bars, got ${interval}`);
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
    interval: "30m",
    getSignal: async (symbol, when) => {
      if (symbol === RETICK_B) {
        await sleep(slowMs);
        if (when.getTime() % HOUR_MS !== 0) return null;
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: RETICK_COST, minuteEstimatedTime: 60 };
      }
      return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: RETICK_COST, minuteEstimatedTime: 30 };
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/**
 * Runs the case with both symbols writing their opens (reserve at pendingAt) and closes (release
 * at closeTimestamp) into one journal. The journal itself is ordered by (timestamp, symbol, seq)
 * whatever the arrival order; what the lockstep bounds is the ARRIVAL order (`seq`): a row that
 * arrives after rows of a later clock was written by a symbol lagging behind its peer. Returns
 * the rows and the largest such lag — the biggest step back in clock from a row to any row that
 * arrived after it.
 */
const runRetickCase = async (schema) => {
  const key = { ...schema, backtest: true, name: BUDGET_NAME, initialCapital: RETICK_CAPITAL };
  const contextOf = (symbol, when) => ({ ...key, symbol, when });
  const unsubscribe = listenSignalBacktest(async (event) => {
    if (event.strategyName !== schema.strategyName) return;
    if (event.action === "opened") await Budget._reserve({ id: event.signal.id, amount: RETICK_COST, note: event.symbol }, contextOf(event.symbol, new Date(event.signal.pendingAt)));
    if (event.action === "closed") await Budget._release({ id: event.signal.id, pnl: event.pnl.pnlCost }, contextOf(event.symbol, new Date(event.closeTimestamp)));
  });
  let run;
  try {
    run = await runCase(schema, [RETICK_A, RETICK_B]);
  } finally {
    unsubscribe();
  }
  const history = await Budget._getHistory({ ...key, when: new Date(JOURNAL_END) });
  const arrival = [...history].sort((a, b) => a.seq - b.seq);
  let maxLag = 0;
  let worst = [];
  let latest = -Infinity;
  let latestRow = null;
  for (const row of arrival) {
    if (latest - row.timestamp > maxLag) {
      maxLag = latest - row.timestamp;
      worst = [latestRow, row];
    }
    if (row.timestamp > latest) {
      latest = row.timestamp;
      latestRow = row;
    }
  }
  return { ...run, history, arrival, maxLag, worst };
};

test("LOCKSTEP: the re-ticked close minutes of one symbol keep the shared journal within one step of the other — no row arrives a whole timeframe behind the rows already written, and the ticks of one minute arrive in the order of the symbols", async ({ pass, fail }) => {
  setConfig({ CC_BACKTEST_LOCKSTEP: true }, true);
  Budget.enable();
  const on = await runRetickCase(buildRetickCase("on", 5));
  const halfHourOpens = on.history.filter((r) => r.type === "reserve" && r.symbol === RETICK_A && r.timestamp % HOUR_MS === 30 * MIN_MS);
  if (halfHourOpens.length < 10) return fail(`A must open on the re-ticked half hours, got ${halfHourOpens.length} such reserves: ${describeRows(on.history)}`);
  const hourOpens = on.history.filter((r) => r.type === "reserve" && r.symbol === RETICK_B);
  if (hourOpens.length < 10) return fail(`B must open on every hour, got ${hourOpens.length}: ${describeRows(on.history)}`);
  const overdrafts = on.history.filter((r) => r.type === "reserve" && r.overdraft !== undefined);
  if (overdrafts.length) return fail(`overdraft under lockstep: ${describeRows(overdrafts)}`);
  if (on.maxLag >= HOUR_MS) return fail(`a row arrived ${on.maxLag / MIN_MS} minutes behind an earlier one (${describeRows(on.worst)}); arrival order: ${describeRows(on.arrival)}`);
  if (on.maxSpread > HOUR_MS) return fail(`the clocks drifted by ${on.maxSpread / HOUR_MS} timeframes`);
  // the tie of the two ticks on every hour is broken by the lockstep key (the symbol first):
  // A's open arrives before B's on every hour both open on, on every run
  const ties = [...new Set(hourOpens.map((r) => r.timestamp))].filter((t) => on.arrival.some((r) => r.type === "reserve" && r.symbol === RETICK_A && r.timestamp === t));
  const outOfOrder = ties.filter((t) => {
    const a = on.arrival.findIndex((r) => r.type === "reserve" && r.symbol === RETICK_A && r.timestamp === t);
    const b = on.arrival.findIndex((r) => r.type === "reserve" && r.symbol === RETICK_B && r.timestamp === t);
    return a > b;
  });
  if (ties.length < 10) return fail(`expected both symbols to open on at least 10 common hours, got ${ties.length}`);
  if (outOfOrder.length) return fail(`the ticks of one minute must arrive in the order of the symbols (A before B), B came first on ${outOfOrder.map((t) => new Date(t).toISOString().slice(11, 16)).join(",")}; arrival order: ${describeRows(on.arrival)}`);

  // the control: with the lockstep off A runs ahead of the sleeping B and the journal falls out of step
  setConfig({ CC_BACKTEST_LOCKSTEP: false }, true);
  const off = await runRetickCase(buildRetickCase("off", 300));
  if (off.maxLag < HOUR_MS) return fail(`the control did not bite: with the lockstep off the rows still arrived within a step (max lag ${off.maxLag / MIN_MS} min); arrival order: ${describeRows(off.arrival)}`);
  pass(`lockstep on: ${on.history.length} rows, ${halfHourOpens.length} re-ticked opens of A, max lag ${on.maxLag / MIN_MS} min, spread ${on.maxSpread / MIN_MS} min, ${ties.length} hourly ties all A before B; off: max lag ${off.maxLag / MIN_MS} min`);
});

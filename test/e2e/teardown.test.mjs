import { test } from "worker-testbed";
import {
  addExchangeSchema,
  addFrameSchema,
  addStrategySchema,
  addWalkerSchema,
  Backtest,
  Live,
  Walker,
  listenDoneBacktest,
  listenDoneLive,
  listenDoneWalker,
  listenError,
  listenIdlePing,
  listenSignalBacktestOnce,
  listenShutdown,
  listenShutdownOnce,
  holdShutdown,
  shutdown,
  waitForDone,
} from "../../build/index.mjs";
import { Subject, sleep } from "functools-kit";

/**
 * shutdown() / shutdownEmitter: the end of the process's runs. Components that hold something
 * (file streams in the core, database connections in the satellite packages) close it on the
 * emit so the event loop can drain and Node exits on its own.
 *
 *   before   - shutdown() called BEFORE the launch (the CLI calls it at startup): nothing has been
 *              started yet, so it must wait; three Backtest.background later, it fires exactly once,
 *              after the last done event, never before a run was launched
 *   after    - shutdown() called when every run has already settled fires at once
 *   stopped  - Backtest.stop() after the first close: the done event comes early from the stop
 *              closure while the task is still running (no second done ever comes); shutdown waits
 *              for the task to settle and fires then
 *   walker   - a Walker.background counts as a run: shutdown() right after the launch fires only
 *              after the walker's done, not immediately because Backtest.list() is empty
 *   live     - a Live.background stopped during idle settles and shutdown fires once. The stop is
 *              issued from the idle ping of the first tick: the live loop checks the stop flag right
 *              after an idle tick and sleeps until the next minute otherwise, so a stop from outside
 *              a tick is noticed up to 60 s later
 *   listener - listenShutdownOnce fires once; a listenShutdown listener that throws does not stop
 *              the others
 *   hold     - a component that still needs the process after the runs (a UI server reading candles
 *              from the database, a notifier) holds the shutdown: the runs settle, waitForDone()
 *              resolves, but shutdown does not fire until every hold is released; a release called
 *              twice counts once
 */
const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const FRAME_START = Date.parse("2024-01-01T00:00:00Z");
const FRAME_HOURS = 6;
const FRAME_END = FRAME_START + FRAME_HOURS * HOUR_MS;
const TIMEOUT_MS = 15_000;

/** Flat 1m candles at 100, hourly ticks; `positions[symbol]` opens a market long on 00:00 for that many minutes (flat candles close it by time_expired) */
const buildCase = (name, { positions = {} } = {}) => {
  const exchangeName = `teardown-exchange-${name}`;
  const strategyName = `teardown-strategy-${name}`;
  const frameName = `teardown-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, interval, since, limit) => {
      if (interval !== "1m") throw new Error(`teardown exchange: only 1m bars, got ${interval}`);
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
      const minutes = positions[symbol];
      if (minutes && when.getTime() === FRAME_START) {
        return { position: "long", priceStopLoss: 85, priceTakeProfit: 119, cost: 1000, minuteEstimatedTime: minutes };
      }
      return null;
    },
  });
  addFrameSchema({ frameName, interval: "1h", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

/**
 * Records, in arrival order, the done events of every kind and every shutdown emit; `firedAt(count)`
 * resolves when the shutdown has fired `count` times (rejects on timeout), `errors` collects listenError
 */
const recordTeardown = () => {
  const order = [];
  const errors = [];
  const fired = new Subject();
  const unsubscribe = [
    listenDoneBacktest((event) => { order.push(`done:${event.symbol}`); }),
    listenDoneLive((event) => { order.push(`done-live:${event.symbol}`); }),
    listenDoneWalker((event) => { order.push(`done-walker:${event.symbol}`); }),
    listenShutdown(() => { order.push("shutdown"); fired.next(); }),
    listenError((error) => { errors.push(error); }),
  ];
  const shutdowns = () => order.filter((entry) => entry === "shutdown").length;
  const firedAt = async (count) => {
    while (shutdowns() < count) {
      const result = await Promise.race([fired.toPromise().then(() => true), sleep(TIMEOUT_MS).then(() => false)]);
      if (!result) throw new Error(`shutdown fired ${shutdowns()} time(s) within ${TIMEOUT_MS} ms, expected ${count}: ${order.join(" ")}`);
    }
  };
  return { order, errors, shutdowns, firedAt, dispose: () => unsubscribe.forEach((un) => un()) };
};

test("TEARDOWN: shutdown() called before the launch waits for every Backtest.background to settle and fires exactly once, after the last done", async ({ pass, fail }) => {
  const schema = buildCase("before");
  const symbols = ["AAAUSDT", "BBBUSDT", "CCCUSDT"];
  const record = recordTeardown();
  try {
    // Phase 1: the CLI order of events: shutdown() first, the launch after it
    shutdown();
    await sleep(100);
    if (record.shutdowns()) return fail(`shutdown fired before any run was launched: ${record.order.join(" ")}`);
    // Phase 2: the Launcher loop
    for (const symbol of symbols) Backtest.background(symbol, schema);
    await record.firedAt(1);
    // Phase 3: once, after the last done, and never again
    await sleep(200);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    if (record.shutdowns() !== 1) return fail(`shutdown fired ${record.shutdowns()} times: ${record.order.join(" ")}`);
    const dones = record.order.filter((entry) => entry.startsWith("done:"));
    if (dones.length !== symbols.length) return fail(`expected ${symbols.length} done events, got ${dones.length}: ${record.order.join(" ")}`);
    if (record.order[record.order.length - 1] !== "shutdown") return fail(`shutdown must be the last event: ${record.order.join(" ")}`);
    pass(`shutdown once after ${symbols.length} runs: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
  }
});

test("TEARDOWN: shutdown() called when every run has already settled fires at once", async ({ pass, fail }) => {
  const schema = buildCase("after");
  const symbols = ["AAAUSDT", "BBBUSDT"];
  const record = recordTeardown();
  try {
    // Phase 1: run to completion with no shutdown() in sight
    const done = new Subject();
    const unDone = listenDoneBacktest(() => { if (record.order.filter((e) => e.startsWith("done:")).length === symbols.length) done.next(); });
    for (const symbol of symbols) Backtest.background(symbol, schema);
    const finished = await Promise.race([done.toPromise().then(() => true), sleep(TIMEOUT_MS).then(() => false)]);
    unDone();
    if (!finished) return fail(`the runs did not finish within ${TIMEOUT_MS} ms`);
    // let the tasks settle after their done events
    await sleep(50);
    for (const run of await Backtest.list()) {
      if (run.status === "pending") return fail(`${run.symbol} still pending after its done event`);
    }
    // Phase 2: the late call fires without waiting for anything
    shutdown();
    const result = await Promise.race([record.firedAt(1).then(() => true), sleep(1_000).then(() => false)]);
    if (!result) return fail(`shutdown did not fire within a second after every run had settled: ${record.order.join(" ")}`);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    pass(`late shutdown fired at once: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
  }
});

test("TEARDOWN: a run stopped after its first close (done fires early, the task still runs) is waited for until it settles", async ({ pass, fail }) => {
  const schema = buildCase("stopped", { positions: { STOPUSDT: 30 } });
  const record = recordTeardown();
  try {
    // Phase 1: stop the backtest the moment its position closes (30 minutes of flat candles, time_expired)
    listenSignalBacktestOnce(
      (event) => event.action === "closed" && event.strategyName === schema.strategyName,
      async () => { await Backtest.stop("STOPUSDT", schema); },
    );
    shutdown();
    Backtest.background("STOPUSDT", schema);
    // Phase 2: the stop closure emits done while the task is still inside its loop; shutdown must
    // wait for the task, not for a second done that never comes
    await record.firedAt(1);
    await sleep(200);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    if (record.shutdowns() !== 1) return fail(`shutdown fired ${record.shutdowns()} times: ${record.order.join(" ")}`);
    const [run] = await Backtest.list();
    if (!run || run.status === "pending") return fail(`the stopped run is still pending after shutdown fired: ${JSON.stringify(run)}`);
    if (record.order.indexOf("done:STOPUSDT") > record.order.indexOf("shutdown")) return fail(`shutdown fired before the done event: ${record.order.join(" ")}`);
    pass(`stopped run settled, then shutdown: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
  }
});

test("TEARDOWN: a Walker.background counts as a run: shutdown() right after the launch fires only after the walker is done", async ({ pass, fail }) => {
  const first = buildCase("walker-1");
  const second = buildCase("walker-2");
  const walkerName = "teardown-walker";
  addWalkerSchema({
    walkerName,
    exchangeName: first.exchangeName,
    frameName: first.frameName,
    strategies: [first.strategyName, second.strategyName],
  });
  const record = recordTeardown();
  try {
    Walker.background("WLKUSDT", { walkerName });
    // Backtest.list() and Live.list() are empty here: only Walker.list() knows about the run (two
    // idle strategies on a short frame finish within milliseconds, so the contract is the order)
    shutdown();
    await record.firedAt(1);
    await sleep(200);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    if (record.shutdowns() !== 1) return fail(`shutdown fired ${record.shutdowns()} times: ${record.order.join(" ")}`);
    if (record.order.indexOf("done-walker:WLKUSDT") > record.order.indexOf("shutdown")) return fail(`shutdown fired before the walker's done: ${record.order.join(" ")}`);
    pass(`walker done, then shutdown: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
  }
});

test("TEARDOWN: a Live.background stopped during idle settles and shutdown fires once", async ({ pass, fail }) => {
  const schema = buildCase("live");
  const context = { strategyName: schema.strategyName, exchangeName: schema.exchangeName };
  const record = recordTeardown();
  // Phase 1: the graceful stop of the CLI's SIGINT path, issued inside the first idle tick so the
  // loop sees it right after that tick instead of after its sleep to the next minute
  let stopped = false;
  const unPing = listenIdlePing(async (event) => {
    if (event.strategyName !== schema.strategyName || stopped) return;
    stopped = true;
    await Live.stop("LIVUSDT", context);
  });
  try {
    Live.background("LIVUSDT", context);
    shutdown();
    // Phase 2: the stopped run settles, then shutdown
    await record.firedAt(1);
    if (!stopped) return fail(`the live run never ticked idle: ${record.order.join(" ")}`);
    await sleep(200);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    if (record.shutdowns() !== 1) return fail(`shutdown fired ${record.shutdowns()} times: ${record.order.join(" ")}`);
    const [run] = await Live.list();
    if (!run || run.status === "pending") return fail(`the live run is still pending after shutdown fired: ${JSON.stringify(run)}`);
    pass(`live run stopped and settled, then shutdown: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    unPing();
    record.dispose();
  }
});

test("TEARDOWN: listenShutdownOnce fires once and a listenShutdown listener that throws does not stop the others", async ({ pass, fail }) => {
  const schema = buildCase("listener");
  const calls = [];
  const unsubscribe = [
    listenShutdown(() => { calls.push("thrower"); throw new Error("teardown listener exploded on purpose"); }),
    listenShutdownOnce(() => { calls.push("once"); }),
    listenShutdown(async () => { await sleep(10); calls.push("async"); }),
  ];
  const record = recordTeardown();
  try {
    Backtest.background("LSTUSDT", schema);
    shutdown();
    await record.firedAt(1);
    await sleep(200);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    for (const name of ["thrower", "once", "async"]) {
      if (calls.filter((c) => c === name).length !== 1) return fail(`listener ${name} called ${calls.filter((c) => c === name).length} time(s): ${calls.join(" ")}`);
    }
    pass(`every shutdown listener ran once despite the throwing one: ${calls.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
    unsubscribe.forEach((un) => un());
  }
});

test("TEARDOWN: a hold keeps shutdown from firing after the runs settle; waitForDone() resolves anyway; the release fires it", async ({ pass, fail }) => {
  const schema = buildCase("hold");
  const symbols = ["AAAUSDT", "BBBUSDT"];
  const record = recordTeardown();
  try {
    // Phase 1: a server-like component holds the shutdown before anything runs
    const release = holdShutdown("teardown test server");
    shutdown();
    let doneAt = null;
    const done = waitForDone().then(() => { doneAt = record.order.length; });
    for (const symbol of symbols) Backtest.background(symbol, schema);
    // Phase 2: the runs are over, waitForDone() says so, shutdown stays silent
    const settled = await Promise.race([done.then(() => true), sleep(TIMEOUT_MS).then(() => false)]);
    if (!settled) return fail(`waitForDone() did not resolve within ${TIMEOUT_MS} ms: ${record.order.join(" ")}`);
    if (record.order.filter((e) => e.startsWith("done:")).length !== symbols.length) return fail(`waitForDone() resolved before every done event: ${record.order.join(" ")}`);
    await sleep(300);
    if (record.shutdowns()) return fail(`shutdown fired while the hold was active: ${record.order.join(" ")}`);
    // Phase 3: the holder lets go (twice: the second release is a no-op), shutdown fires once
    release();
    release();
    await record.firedAt(1);
    await sleep(200);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    if (record.shutdowns() !== 1) return fail(`shutdown fired ${record.shutdowns()} times: ${record.order.join(" ")}`);
    pass(`runs done at event ${doneAt}, shutdown only after the release: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
  }
});

test("TEARDOWN: a hold taken after the runs settled still has to be released before shutdown fires", async ({ pass, fail }) => {
  const schema = buildCase("hold-late");
  const record = recordTeardown();
  try {
    Backtest.background("AAAUSDT", schema);
    const settled = await Promise.race([waitForDone().then(() => true), sleep(TIMEOUT_MS).then(() => false)]);
    if (!settled) return fail(`waitForDone() did not resolve within ${TIMEOUT_MS} ms: ${record.order.join(" ")}`);
    // the component comes up after the runs: shutdown() called now must still wait for it
    const release = holdShutdown("late server");
    shutdown();
    await sleep(300);
    if (record.shutdowns()) return fail(`shutdown fired despite the hold: ${record.order.join(" ")}`);
    release();
    await record.firedAt(1);
    if (record.errors.length) return fail(`errors during the run: ${record.errors.map((e) => e.message || e).join("; ")}`);
    pass(`late hold respected: ${record.order.join(" ")}`);
  } catch (error) {
    fail(error.message || String(error));
  } finally {
    record.dispose();
  }
});

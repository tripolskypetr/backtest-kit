import { test } from "worker-testbed";

import {
  addExchangeSchema,
  addStrategySchema,
  addFrameSchema,
  Backtest,
  listenActivePing,
  listenCheck,
  commitClosePending,
  commitCreateTakeProfit,
  commitCreateStopLoss,
  OrderDeletedError,
  lib,
  MethodContextService,
} from "../../build/index.mjs";

// Финальная точка экскурсии (RECORD_CLOSE_EXCURSION_FN) для закрытий, которые
// мониторинг того же тика / свечи уже не видит:
//   - deferred-закрытие пользователя (commitClosePending) дренится по VWAP
//     СЛЕДУЮЩЕГО тика (live) / свечи дренажа (backtest, в цикле и в голове окна);
//   - брокерский филл (commitCreateTakeProfit / commitCreateStopLoss) закрывает
//     по уровню TP / SL, который VWAP-история не достигала по построению;
//   - провал order-check (OrderDeletedError) закрывает "closed" по VWAP тика
//     проверки, минуя мониторинг.
// Инвариант сделки: цена закрытия — тоже точка кривой, поэтому maxDrawdown обязан
// дойти до закрытого убытка, а peakProfit — до закрытого профита. До фикса эти
// пять путей точку закрытия не дописывали: closed-результат нёс maxDrawdown МЕЛЬЧЕ
// собственного pnl (просевшее deferred-закрытие, SL-филл, check-закрытие) или
// peakProfit НИЖЕ собственного pnl (TP-филл).

const MIN = 60_000;
const EPS = 1e-6;
const approxEqual = (a, b) => Math.abs(a - b) < EPS;

const alignTimestamp = (timestampMs, intervalMinutes) => {
  const intervalMs = intervalMinutes * 60 * 1000;
  return Math.floor(timestampMs / intervalMs) * intervalMs;
};

/** Flat 1m candles at the current `getPrice()`: VWAP = market, touches = market */
const makeExchange = (exchangeName, getPrice) => {
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, _interval, since, limit) => {
      const alignedSince = alignTimestamp(since.getTime(), 1);
      const candles = [];
      for (let i = 0; i < limit; i++) {
        const price = getPrice();
        candles.push({
          timestamp: alignedSince + i * MIN,
          open: price, high: price, low: price, close: price, volume: 100,
        });
      }
      return candles;
    },
    formatPrice: async (_symbol, price) => price.toFixed(8),
    formatQuantity: async (_symbol, quantity) => quantity.toFixed(8),
  });
};

const makeRunTick = (context) => (when) =>
  MethodContextService.runInContext(
    async () => await lib.strategyCoreService.tick("BTCUSDT", when, false, context),
    context,
  );

/** One LONG market signal with wide TP/SL: only a user / broker / check close can end it */
const makeStrategy = (context, basePrice, note) => {
  let issued = false;
  addStrategySchema({
    strategyName: context.strategyName,
    interval: "1m",
    getSignal: async () => {
      if (issued) return null;
      issued = true;
      return {
        position: "long",
        note,
        priceTakeProfit: basePrice * 1.1,
        priceStopLoss: basePrice * 0.9,
        minuteEstimatedTime: 60,
      };
    },
  });
};

/**
 * LIVE: deferred user close (commitClosePending from the active ping) drains on the
 * NEXT tick at that tick's VWAP. The price falls further between the ping and the
 * drain, so the drain price is a new low the monitoring never looked at.
 */
test("CLOSE EXCURSION: live deferred user close records the drain price — maxDrawdown reaches the closed pnl", async ({ pass, fail }) => {
  const basePrice = 50000;
  const t0 = new Date("2024-05-01T00:00:00Z").getTime();
  const context = {
    strategyName: "close-excursion-user-live",
    exchangeName: "binance-close-excursion-user-live",
    frameName: "",
  };

  let market = basePrice;
  let closeIssued = false;

  makeExchange(context.exchangeName, () => market);
  makeStrategy(context, basePrice, "close excursion: user close");

  const unsubscribe = listenActivePing(async (event) => {
    if (event.strategyName !== context.strategyName || closeIssued) return;
    closeIssued = true;
    await commitClosePending(event.symbol, { id: "close-excursion-user" });
  });

  try {
    const runTick = makeRunTick(context);

    const tick1 = await runTick(new Date(t0));
    if (tick1.action !== "opened") {
      fail(`tick #1 expected "opened", got "${tick1.action}"`);
      return;
    }

    // -0.4%: the trough is recorded at this VWAP, the ping queues the close
    market = basePrice * 0.996;
    const tick2 = await runTick(new Date(t0 + 1 * MIN));
    if (tick2.action !== "active") {
      fail(`tick #2 expected "active" (close is deferred to the next tick), got "${tick2.action}"`);
      return;
    }
    if (!closeIssued) {
      fail("the active ping must have queued the user close on tick #2");
      return;
    }
    const troughBefore = tick2.signal.maxDrawdown.pnlPercentage;

    // -2%: the drain closes at this VWAP — a NEW low no look has seen
    market = basePrice * 0.98;
    const tick3 = await runTick(new Date(t0 + 2 * MIN));
    if (tick3.action !== "closed" || tick3.closeReason !== "closed") {
      fail(`tick #3 expected closed/"closed" (user close drained), got "${tick3.action}"/"${tick3.closeReason}"`);
      return;
    }
    if (tick3.closeId !== "close-excursion-user") {
      fail(`closed result must carry the user closeId, got "${tick3.closeId}"`);
      return;
    }
    if (!(tick3.pnl.pnlPercentage < troughBefore)) {
      fail(`sanity: the drain must close below the trough seen on tick #2 (${troughBefore}), got ${tick3.pnl.pnlPercentage}`);
      return;
    }
    if (!approxEqual(tick3.signal.maxDrawdown.pnlPercentage, tick3.pnl.pnlPercentage)) {
      fail(`maxDrawdown must reach the closed pnl ${tick3.pnl.pnlPercentage}, got ${tick3.signal.maxDrawdown.pnlPercentage} (frozen at the last look)`);
      return;
    }
    if (!approxEqual(tick3.signal.maxDrawdown.price, tick3.currentPrice)) {
      fail(`maxDrawdown.price must be the drain price ${tick3.currentPrice}, got ${tick3.signal.maxDrawdown.price}`);
      return;
    }

    pass(`user close drained at ${tick3.currentPrice}: maxDrawdown ${tick3.signal.maxDrawdown.pnlPercentage.toFixed(4)}% == closed pnl ${tick3.pnl.pnlPercentage.toFixed(4)}%`);
  } finally {
    unsubscribe();
  }
});

/**
 * LIVE: broker-confirmed take-profit fill (commitCreateTakeProfit) closes at the TP
 * level on the next tick. The VWAP never reached TP (otherwise the framework would
 * have closed itself), so the TP pnl is ABOVE every recorded peak by construction.
 */
test("CLOSE EXCURSION: live take-profit fill records the TP level — peakProfit reaches the closed pnl", async ({ pass, fail }) => {
  const basePrice = 50000;
  const t0 = new Date("2024-05-02T00:00:00Z").getTime();
  const context = {
    strategyName: "close-excursion-tp-fill-live",
    exchangeName: "binance-close-excursion-tp-fill-live",
    frameName: "",
  };

  let market = basePrice;
  let fillIssued = false;

  makeExchange(context.exchangeName, () => market);
  makeStrategy(context, basePrice, "close excursion: tp fill");

  const unsubscribe = listenActivePing(async (event) => {
    if (event.strategyName !== context.strategyName || fillIssued) return;
    fillIssued = true;
    await commitCreateTakeProfit(event.symbol, { id: "close-excursion-tp-fill" });
  });

  try {
    const runTick = makeRunTick(context);

    const tick1 = await runTick(new Date(t0));
    if (tick1.action !== "opened") {
      fail(`tick #1 expected "opened", got "${tick1.action}"`);
      return;
    }

    // +2%: a real peak is recorded (costs covered), the ping reports the TP fill
    market = basePrice * 1.02;
    const tick2 = await runTick(new Date(t0 + 1 * MIN));
    if (tick2.action !== "active") {
      fail(`tick #2 expected "active" (fill is deferred to the next tick), got "${tick2.action}"`);
      return;
    }
    if (!fillIssued) {
      fail("the active ping must have reported the TP fill on tick #2");
      return;
    }
    const peakBefore = tick2.signal.peakProfit.pnlPercentage;
    if (!(peakBefore > 0)) {
      fail(`sanity: tick #2 must record a positive peak, got ${peakBefore}`);
      return;
    }

    const tick3 = await runTick(new Date(t0 + 2 * MIN));
    if (tick3.action !== "closed" || tick3.closeReason !== "take_profit") {
      fail(`tick #3 expected closed/"take_profit" (fill drained), got "${tick3.action}"/"${tick3.closeReason}"`);
      return;
    }
    if (!approxEqual(tick3.currentPrice, basePrice * 1.1)) {
      fail(`sanity: the fill must close at the TP level ${basePrice * 1.1}, got ${tick3.currentPrice}`);
      return;
    }
    if (!(tick3.pnl.pnlPercentage > peakBefore)) {
      fail(`sanity: the TP pnl must exceed the VWAP peak seen on tick #2 (${peakBefore}), got ${tick3.pnl.pnlPercentage}`);
      return;
    }
    if (!approxEqual(tick3.signal.peakProfit.pnlPercentage, tick3.pnl.pnlPercentage)) {
      fail(`peakProfit must reach the closed pnl ${tick3.pnl.pnlPercentage}, got ${tick3.signal.peakProfit.pnlPercentage} (frozen at the VWAP peak)`);
      return;
    }
    if (!approxEqual(tick3.signal.peakProfit.price, tick3.currentPrice)) {
      fail(`peakProfit.price must be the TP level ${tick3.currentPrice}, got ${tick3.signal.peakProfit.price}`);
      return;
    }

    pass(`TP fill closed at ${tick3.currentPrice}: peakProfit ${tick3.signal.peakProfit.pnlPercentage.toFixed(4)}% == closed pnl ${tick3.pnl.pnlPercentage.toFixed(4)}%`);
  } finally {
    unsubscribe();
  }
});

/**
 * LIVE: broker-confirmed stop-loss fill (commitCreateStopLoss) closes at the SL level
 * on the next tick. No closed candle touched SL (otherwise the framework would have
 * closed itself), so the SL pnl is BELOW every recorded trough by construction.
 */
test("CLOSE EXCURSION: live stop-loss fill records the SL level — maxDrawdown reaches the closed pnl", async ({ pass, fail }) => {
  const basePrice = 50000;
  const t0 = new Date("2024-05-03T00:00:00Z").getTime();
  const context = {
    strategyName: "close-excursion-sl-fill-live",
    exchangeName: "binance-close-excursion-sl-fill-live",
    frameName: "",
  };

  let market = basePrice;
  let fillIssued = false;

  makeExchange(context.exchangeName, () => market);
  makeStrategy(context, basePrice, "close excursion: sl fill");

  const unsubscribe = listenActivePing(async (event) => {
    if (event.strategyName !== context.strategyName || fillIssued) return;
    fillIssued = true;
    await commitCreateStopLoss(event.symbol, { id: "close-excursion-sl-fill" });
  });

  try {
    const runTick = makeRunTick(context);

    const tick1 = await runTick(new Date(t0));
    if (tick1.action !== "opened") {
      fail(`tick #1 expected "opened", got "${tick1.action}"`);
      return;
    }

    // -1%: the trough is recorded at this VWAP, the ping reports the SL fill
    market = basePrice * 0.99;
    const tick2 = await runTick(new Date(t0 + 1 * MIN));
    if (tick2.action !== "active") {
      fail(`tick #2 expected "active" (fill is deferred to the next tick), got "${tick2.action}"`);
      return;
    }
    if (!fillIssued) {
      fail("the active ping must have reported the SL fill on tick #2");
      return;
    }
    const troughBefore = tick2.signal.maxDrawdown.pnlPercentage;

    const tick3 = await runTick(new Date(t0 + 2 * MIN));
    if (tick3.action !== "closed" || tick3.closeReason !== "stop_loss") {
      fail(`tick #3 expected closed/"stop_loss" (fill drained), got "${tick3.action}"/"${tick3.closeReason}"`);
      return;
    }
    if (!approxEqual(tick3.currentPrice, basePrice * 0.9)) {
      fail(`sanity: the fill must close at the SL level ${basePrice * 0.9}, got ${tick3.currentPrice}`);
      return;
    }
    if (!(tick3.pnl.pnlPercentage < troughBefore)) {
      fail(`sanity: the SL pnl must be below the VWAP trough seen on tick #2 (${troughBefore}), got ${tick3.pnl.pnlPercentage}`);
      return;
    }
    if (!approxEqual(tick3.signal.maxDrawdown.pnlPercentage, tick3.pnl.pnlPercentage)) {
      fail(`maxDrawdown must reach the closed pnl ${tick3.pnl.pnlPercentage}, got ${tick3.signal.maxDrawdown.pnlPercentage} (frozen at the VWAP trough)`);
      return;
    }
    if (!approxEqual(tick3.signal.maxDrawdown.price, tick3.currentPrice)) {
      fail(`maxDrawdown.price must be the SL level ${tick3.currentPrice}, got ${tick3.signal.maxDrawdown.price}`);
      return;
    }

    pass(`SL fill closed at ${tick3.currentPrice}: maxDrawdown ${tick3.signal.maxDrawdown.pnlPercentage.toFixed(4)}% == closed pnl ${tick3.pnl.pnlPercentage.toFixed(4)}%`);
  } finally {
    unsubscribe();
  }
});

/**
 * LIVE: the order check confirms "not found" (OrderDeletedError) on a tick whose VWAP is a
 * new low — the position closes "closed" at that VWAP before the monitoring of the tick.
 */
test("CLOSE EXCURSION: live order-check close records the check-tick price — maxDrawdown reaches the closed pnl", async ({ pass, fail }) => {
  const basePrice = 50000;
  const t0 = new Date("2024-05-04T00:00:00Z").getTime();
  const context = {
    strategyName: "close-excursion-check-live",
    exchangeName: "binance-close-excursion-check-live",
    frameName: "",
  };

  let market = basePrice;
  let checkCalls = 0;

  makeExchange(context.exchangeName, () => market);
  makeStrategy(context, basePrice, "close excursion: check deleted");

  // the first check (tick #2) confirms the order, the second one (tick #3) reports it gone
  const unsubscribe = listenCheck((event) => {
    if (event.strategyName !== context.strategyName) return;
    checkCalls += 1;
    if (checkCalls >= 2) {
      throw new OrderDeletedError("close excursion: the order is gone");
    }
  });

  try {
    const runTick = makeRunTick(context);

    const tick1 = await runTick(new Date(t0));
    if (tick1.action !== "opened") {
      fail(`tick #1 expected "opened", got "${tick1.action}"`);
      return;
    }

    // -0.4%: the check passes, the trough is recorded at this VWAP
    market = basePrice * 0.996;
    const tick2 = await runTick(new Date(t0 + 1 * MIN));
    if (tick2.action !== "active") {
      fail(`tick #2 expected "active", got "${tick2.action}"`);
      return;
    }
    if (checkCalls !== 1) {
      fail(`sanity: expected one order check by tick #2, got ${checkCalls}`);
      return;
    }
    const troughBefore = tick2.signal.maxDrawdown.pnlPercentage;

    // -2%: the check reports the order gone — closed "closed" at this VWAP, a NEW low
    market = basePrice * 0.98;
    const tick3 = await runTick(new Date(t0 + 2 * MIN));
    if (tick3.action !== "closed" || tick3.closeReason !== "closed") {
      fail(`tick #3 expected closed/"closed" (order-check terminal), got "${tick3.action}"/"${tick3.closeReason}"`);
      return;
    }
    if (!(tick3.pnl.pnlPercentage < troughBefore)) {
      fail(`sanity: the check-tick close must be below the trough seen on tick #2 (${troughBefore}), got ${tick3.pnl.pnlPercentage}`);
      return;
    }
    if (!approxEqual(tick3.signal.maxDrawdown.pnlPercentage, tick3.pnl.pnlPercentage)) {
      fail(`maxDrawdown must reach the closed pnl ${tick3.pnl.pnlPercentage}, got ${tick3.signal.maxDrawdown.pnlPercentage} (frozen at the last look)`);
      return;
    }
    if (!approxEqual(tick3.signal.maxDrawdown.price, tick3.currentPrice)) {
      fail(`maxDrawdown.price must be the check-tick price ${tick3.currentPrice}, got ${tick3.signal.maxDrawdown.price}`);
      return;
    }

    pass(`order-check close at ${tick3.currentPrice}: maxDrawdown ${tick3.signal.maxDrawdown.pnlPercentage.toFixed(4)}% == closed pnl ${tick3.pnl.pnlPercentage.toFixed(4)}%`);
  } finally {
    unsubscribe();
  }
});

// ---------------------------------------------------------------------------
// BACKTEST: a monotonically FALLING 1m feed — every later VWAP is lower than any
// earlier one, so the candle a deferred close drains on is always a new low.
// ---------------------------------------------------------------------------

const FRAME_START = Date.parse("2024-06-01T00:00:00Z");
const HOUR_MS = 60 * MIN;
const BASE = 100;
const STEP = 0.05;

/** Price of the candle `minute` minutes after FRAME_START (higher before, lower after) */
const fallingPrice = (minute) => BASE - STEP * minute;

const buildBacktestCase = (name, { callbacks = undefined } = {}) => {
  const exchangeName = `close-excursion-exchange-${name}`;
  const strategyName = `close-excursion-strategy-${name}`;
  const frameName = `close-excursion-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, candleInterval, since, limit) => {
      if (candleInterval !== "1m") throw new Error(`close excursion exchange: only 1m bars, got ${candleInterval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN) * MIN;
      while (out.length < limit) {
        const price = fallingPrice(Math.round((timestamp - FRAME_START) / MIN));
        out.push({ timestamp, open: price, high: price, low: price, close: price, volume: 1_000 });
        timestamp += MIN;
      }
      return out;
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  let issued = false;
  addStrategySchema({
    strategyName,
    interval: "1h",
    getSignal: async () => {
      if (issued) return null;
      issued = true;
      // wide TP / SL: only the user close ends the position
      return { position: "long", priceTakeProfit: BASE * 1.5, priceStopLoss: BASE * 0.5, cost: 1000, minuteEstimatedTime: 300 };
    },
    ...(callbacks && { callbacks }),
  });
  addFrameSchema({
    frameName,
    entryInterval: "1h",
    watchInterval: "1m",
    startDate: new Date(FRAME_START),
    endDate: new Date(FRAME_START + 2 * HOUR_MS),
  });
  return { exchangeName, strategyName, frameName };
};

/** Runs the case and returns its closed results */
const runBacktestCase = async (schema) => {
  const closed = [];
  for await (const result of Backtest.run("BTCUSDT", schema)) {
    if (result.action === "closed") closed.push(result);
  }
  return closed;
};

/**
 * BACKTEST, candle loop: the user close queued at a look drains on the NEXT candle at
 * that candle's VWAP (CLOSE_USER_PENDING_SIGNAL_IN_BACKTEST_FN) — lower than the look's.
 */
test("CLOSE EXCURSION: backtest user close drained in the candle loop records the drain candle — maxDrawdown reaches the closed pnl", async ({ pass, fail }) => {
  const schema = buildBacktestCase("loop-drain");
  let pingPrice = null;
  const unsubscribe = listenActivePing(async (event) => {
    if (event.strategyName !== schema.strategyName || pingPrice !== null) return;
    pingPrice = event.currentPrice;
    await commitClosePending(event.symbol, { id: "close-excursion-loop" });
  });
  let closed;
  try {
    closed = await runBacktestCase(schema);
  } finally {
    unsubscribe();
  }
  if (pingPrice === null) return fail("the active ping never fired, the user close was not queued");
  if (closed.length !== 1) return fail(`expected one close, got ${closed.length}`);
  const [result] = closed;
  if (result.closeReason !== "closed" || result.closeId !== "close-excursion-loop") {
    return fail(`expected the user close ("closed", closeId close-excursion-loop), got "${result.closeReason}"/"${result.closeId}"`);
  }
  if (!(result.currentPrice < pingPrice)) {
    return fail(`sanity: the drain candle must be below the look that queued the close (${pingPrice}), got ${result.currentPrice}`);
  }
  if (!approxEqual(result.signal.maxDrawdown.pnlPercentage, result.pnl.pnlPercentage)) {
    return fail(`maxDrawdown must reach the closed pnl ${result.pnl.pnlPercentage}, got ${result.signal.maxDrawdown.pnlPercentage} (frozen at the look)`);
  }
  if (!approxEqual(result.signal.maxDrawdown.price, result.currentPrice)) {
    return fail(`maxDrawdown.price must be the drain candle's VWAP ${result.currentPrice}, got ${result.signal.maxDrawdown.price}`);
  }
  pass(`loop drain at ${result.currentPrice.toFixed(4)} (look at ${pingPrice.toFixed(4)}): maxDrawdown ${result.signal.maxDrawdown.pnlPercentage.toFixed(4)}% == closed pnl ${result.pnl.pnlPercentage.toFixed(4)}%`);
});

/**
 * BACKTEST, head of the replay: the user close queued at the entry tick (onOpen) drains on
 * the first evaluable candle of the window at its VWAP (backtest() head) — lower than the
 * open price, while the only recorded trough is the open point itself.
 */
test("CLOSE EXCURSION: backtest user close drained at the head of the replay records the first candle — maxDrawdown reaches the closed pnl", async ({ pass, fail }) => {
  let priceOpen = null;
  const schema = buildBacktestCase("head-drain", {
    callbacks: {
      onOpen: async (symbol, _signal, openPrice) => {
        if (priceOpen !== null) return;
        priceOpen = openPrice;
        await commitClosePending(symbol, { id: "close-excursion-head" });
      },
    },
  });
  const closed = await runBacktestCase(schema);
  if (priceOpen === null) return fail("onOpen never fired, the user close was not queued");
  if (closed.length !== 1) return fail(`expected one close, got ${closed.length}`);
  const [result] = closed;
  if (result.closeReason !== "closed" || result.closeId !== "close-excursion-head") {
    return fail(`expected the user close ("closed", closeId close-excursion-head), got "${result.closeReason}"/"${result.closeId}"`);
  }
  if (!(result.currentPrice < priceOpen)) {
    return fail(`sanity: the first candle must be below the open price (${priceOpen}), got ${result.currentPrice}`);
  }
  if (!approxEqual(result.signal.maxDrawdown.pnlPercentage, result.pnl.pnlPercentage)) {
    return fail(`maxDrawdown must reach the closed pnl ${result.pnl.pnlPercentage}, got ${result.signal.maxDrawdown.pnlPercentage} (frozen at the open point)`);
  }
  if (!approxEqual(result.signal.maxDrawdown.price, result.currentPrice)) {
    return fail(`maxDrawdown.price must be the first candle's VWAP ${result.currentPrice}, got ${result.signal.maxDrawdown.price}`);
  }
  pass(`head drain at ${result.currentPrice.toFixed(4)} (open at ${priceOpen.toFixed(4)}): maxDrawdown ${result.signal.maxDrawdown.pnlPercentage.toFixed(4)}% == closed pnl ${result.pnl.pnlPercentage.toFixed(4)}%`);
});

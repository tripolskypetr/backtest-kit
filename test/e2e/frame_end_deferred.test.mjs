import { test } from "worker-testbed";

import {
  addExchangeSchema,
  addStrategySchema,
  addFrameSchema,
  Backtest,
  commitClosePending,
  listenActivePing,
  listenError,
  lib,
  MethodContextService,
} from "../../build/index.mjs";

// Реплей конца фрейма: оркестратор зовёт backtest() с ПУСТЫМ массивом свечей для всего, что
// ещё открыто после цикла таймфреймов. До фикса ветка знала только _pendingSignal (закрыть по
// time_expired), _scheduledSignal (отменить по timeout) и _activatedSignal, а на любое другое
// deferred-состояние — пользовательское закрытие или отмена, брокерский филл TP / SL,
// заказанные на ПОСЛЕДНЕМ тике фрейма — бросала «no candles and no signal to expire at the
// frame end», хотя hasPendingSignal / hasScheduledSignal считают их сигналом и оркестратор
// приходит сюда именно за ними. Первые три теста заходят напрямую через StrategyCoreService
// (тик → deferred-команда → backtest([]) — ровно то, что делает реплей конца фрейма),
// четвёртый проходит стандартный Backtest.run с подменённой выборкой окон реплея.

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const FRAME_START = Date.parse("2024-04-01T00:00:00Z");
const FRAME_END = FRAME_START + 3 * HOUR_MS;
const BASE = 100;
const TP = 119;
const SL = 85;
const SYMBOL = "BTCUSDT";

const minute = (timestamp) => (timestamp - FRAME_START) / MIN_MS;

const flatCandles = (since, limit) => {
  const out = [];
  let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
  while (out.length < limit) {
    out.push({ timestamp, open: BASE, high: BASE, low: BASE, close: BASE, volume: 1_000 });
    timestamp += MIN_MS;
  }
  return out;
};

/** Flat feed; the strategy issues one signal on its first tick */
const buildCase = (name, { getSignal }) => {
  const exchangeName = `frame-end-deferred-exchange-${name}`;
  const strategyName = `frame-end-deferred-strategy-${name}`;
  const frameName = `frame-end-deferred-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, _interval, since, limit) => flatCandles(since, limit),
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
      return getSignal();
    },
  });
  addFrameSchema({ frameName, entryInterval: "1h", watchInterval: "1m", startDate: new Date(FRAME_START), endDate: new Date(FRAME_END) });
  return { exchangeName, strategyName, frameName };
};

const marketLong = () => ({ position: "long", priceTakeProfit: TP, priceStopLoss: SL, cost: 1000, minuteEstimatedTime: 300 });
const limitLong = () => ({ position: "long", priceOpen: 90, priceTakeProfit: TP, priceStopLoss: SL, cost: 1000, minuteEstimatedTime: 300 });

/** The frame-end replay of the orchestrator: backtest() with no candles, dated at the frame end */
const replayFrameEnd = (context) => MethodContextService.runInContext(
  async () => await lib.strategyCoreService.backtest(SYMBOL, [], FRAME_END, new Date(FRAME_END), true, context),
  context,
);

const tickAt = (context, when) => MethodContextService.runInContext(
  async () => await lib.strategyCoreService.tick(SYMBOL, new Date(when), true, context),
  context,
);

const statusOf = (context) => MethodContextService.runInContext(
  async () => await lib.strategyCoreService.getStatus(true, SYMBOL, context),
  context,
);

test("FRAME END DEFERRED: a user close still queued when the frame ends drains at frameEndTime as \"closed\" instead of breaking the replay", async ({ pass, fail }) => {
  const context = buildCase("user-close", { getSignal: marketLong });
  const opened = await tickAt(context, FRAME_START);
  if (opened.action !== "opened") return fail(`the entry tick must open the position, got ${opened.action}`);
  await MethodContextService.runInContext(
    async () => await lib.strategyCoreService.closePending(true, SYMBOL, context, { id: "frame-end-user-close" }),
    context,
  );
  let result;
  try {
    result = await replayFrameEnd(context);
  } catch (error) {
    return fail(`the frame-end replay threw on a queued user close: ${error?.message ?? error}`);
  }
  if (result.action !== "closed" || result.closeReason !== "closed" || result.closeId !== "frame-end-user-close") {
    return fail(`expected the user close (closed, closeId frame-end-user-close), got ${JSON.stringify({ action: result.action, reason: result.closeReason, closeId: result.closeId })}`);
  }
  if (result.closeTimestamp !== FRAME_END) return fail(`the close must be dated at the frame end (${minute(FRAME_END)}), got ${minute(result.closeTimestamp)}`);
  const status = await statusOf(context);
  if (status.closedSignal !== null || status.pendingSignalId !== null) return fail(`nothing may stay queued after the frame-end drain, got ${JSON.stringify({ closedSignal: status.closedSignal?.id ?? null, pendingSignalId: status.pendingSignalId })}`);
  pass(`queued user close drained at the frame end: closed/closed@${minute(result.closeTimestamp)} closeId ${result.closeId}`);
});

test("FRAME END DEFERRED: broker-confirmed take-profit and stop-loss fills still queued when the frame ends drain at frameEndTime at their levels", async ({ pass, fail }) => {
  const cases = [
    { name: "tp-fill", command: "createTakeProfit", reason: "take_profit", price: TP },
    { name: "sl-fill", command: "createStopLoss", reason: "stop_loss", price: SL },
  ];
  const report = [];
  for (const spec of cases) {
    const context = buildCase(spec.name, { getSignal: marketLong });
    const opened = await tickAt(context, FRAME_START);
    if (opened.action !== "opened") return fail(`${spec.name}: the entry tick must open the position, got ${opened.action}`);
    await MethodContextService.runInContext(
      async () => await lib.strategyCoreService[spec.command](true, SYMBOL, context, { id: `frame-end-${spec.name}` }),
      context,
    );
    let result;
    try {
      result = await replayFrameEnd(context);
    } catch (error) {
      return fail(`${spec.name}: the frame-end replay threw on a queued fill: ${error?.message ?? error}`);
    }
    if (result.action !== "closed" || result.closeReason !== spec.reason || result.closeId !== `frame-end-${spec.name}` || result.currentPrice !== spec.price) {
      return fail(`${spec.name}: expected closed/${spec.reason} at ${spec.price} with closeId frame-end-${spec.name}, got ${JSON.stringify({ action: result.action, reason: result.closeReason, closeId: result.closeId, price: result.currentPrice })}`);
    }
    if (result.closeTimestamp !== FRAME_END) return fail(`${spec.name}: the close must be dated at the frame end, got ${minute(result.closeTimestamp)}`);
    const status = await statusOf(context);
    if (status.takeProfitSignal !== null || status.stopLossSignal !== null || status.pendingSignalId !== null) return fail(`${spec.name}: nothing may stay queued after the frame-end drain`);
    report.push(`${spec.name}: ${result.closeReason}@${minute(result.closeTimestamp)} at ${result.currentPrice}`);
  }
  pass(report.join(" | "));
});

test("FRAME END DEFERRED: a user cancel of a resting entry still queued when the frame ends drains at frameEndTime as a \"user\" cancellation", async ({ pass, fail }) => {
  const context = buildCase("user-cancel", { getSignal: limitLong });
  const scheduled = await tickAt(context, FRAME_START);
  if (scheduled.action !== "scheduled") return fail(`the entry tick must place the resting entry, got ${scheduled.action}`);
  await MethodContextService.runInContext(
    async () => await lib.strategyCoreService.cancelScheduled(true, SYMBOL, context, { id: "frame-end-user-cancel" }),
    context,
  );
  let result;
  try {
    result = await replayFrameEnd(context);
  } catch (error) {
    return fail(`the frame-end replay threw on a queued cancel: ${error?.message ?? error}`);
  }
  if (result.action !== "cancelled" || result.reason !== "user" || result.cancelId !== "frame-end-user-cancel") {
    return fail(`expected the user cancellation (cancelled, reason user, cancelId frame-end-user-cancel), got ${JSON.stringify({ action: result.action, reason: result.reason, cancelId: result.cancelId })}`);
  }
  if (result.closeTimestamp !== FRAME_END) return fail(`the cancellation must be dated at the frame end, got ${minute(result.closeTimestamp)}`);
  const status = await statusOf(context);
  if (status.cancelledSignal !== null) return fail(`nothing may stay queued after the frame-end drain, got cancelledSignal ${status.cancelledSignal?.id}`);
  pass(`queued user cancel drained at the frame end: cancelled/user@${minute(result.closeTimestamp)} cancelId ${result.cancelId}`);
});

test("FRAME END DEFERRED (Backtest.run): a user close asked at the last tick of a frame whose replay windows come back empty closes the position at the frame end instead of killing the run", async ({ pass, fail }) => {
  // The orchestrator skips the replay of an opened position when its first replay window comes
  // back empty (ClientExchange answers so for a window past the present) and keeps ticking the
  // position hourly until the frame end, then replays the frame end with no candles. The empty
  // window is forced here by patching the replay fetch of the exchange core service; the ticks'
  // own VWAP fetches go through getCandles and stay untouched. The strategy asks to close from
  // the ping of the LAST tick — live would drain it on the next tick, the frame has none. A
  // fatal engine error ends in process.exit(-1) inside the worker: patched into a thrown Error.
  const realGetNextCandles = lib.exchangeCoreService.getNextCandles;
  const realExit = process.exit;
  lib.exchangeCoreService.getNextCandles = async () => [];
  process.exit = (code) => { throw new Error(`process.exit(${code})`); };
  try {
    const runCase = async (schema, onPing = null) => {
      const results = [];
      const errors = [];
      const pings = [];
      const unsubscribe = [
        listenActivePing(async (event) => {
          if (event.strategyName !== schema.strategyName) return;
          pings.push(event.timestamp);
          if (onPing) await onPing(event);
        }),
        listenError((error) => { errors.push(error?.message ?? String(error)); }),
      ];
      try {
        for await (const result of Backtest.run(SYMBOL, schema)) {
          results.push(result);
        }
      } catch (error) {
        errors.push(error?.message ?? String(error));
      } finally {
        unsubscribe.forEach((un) => un());
      }
      return { results, errors, pings };
    };

    // dry run: the clock of the last tick; the skipped replay must end in the frame-end expiry
    const dry = await runCase(buildCase("skip-dry", { getSignal: marketLong }));
    if (dry.errors.length) return fail(`dry run failed: ${dry.errors.join(" | ")}`);
    if (!dry.pings.length) return fail("dry run: the open position was never pinged by the ticks after the skipped replay");
    const lastTick = Math.max(...dry.pings);
    const dryClosed = dry.results.filter((r) => r.action === "closed");
    if (dryClosed.length !== 1 || dryClosed[0].closeReason !== "time_expired" || dryClosed[0].closeTimestamp !== lastTick) {
      return fail(`dry run: the skipped replay must end with the frame-end expiry at the last tick (${minute(lastTick)}), got ${JSON.stringify(dryClosed.map((r) => ({ reason: r.closeReason, at: minute(r.closeTimestamp) })))}`);
    }

    // the case: the close is asked from the ping of the last tick
    let asked = false;
    const schema = buildCase("skip-close", { getSignal: marketLong });
    const { results, errors } = await runCase(schema, async (event) => {
      if (asked || event.timestamp !== lastTick) return;
      asked = true;
      await commitClosePending(event.symbol, { id: "frame-end-skip-close" });
    });
    if (!asked) return fail(`the close was never asked: no ping at the last tick ${minute(lastTick)}`);
    if (errors.length) return fail(`the run died instead of closing the position at the frame end: ${errors.join(" | ")}`);
    const closed = results.filter((r) => r.action === "closed");
    if (closed.length !== 1) return fail(`expected exactly one close, got ${closed.length}: ${results.map((r) => `${r.action}@${minute(r.createdAt)}`).join(", ")}`);
    const [result] = closed;
    if (result.closeReason !== "closed" || result.closeId !== "frame-end-skip-close" || result.closeTimestamp !== lastTick) {
      return fail(`expected the user close (closed, closeId frame-end-skip-close) at the frame end ${minute(lastTick)}, got ${JSON.stringify({ reason: result.closeReason, closeId: result.closeId, at: minute(result.closeTimestamp) })}`);
    }
    pass(`empty replay windows, close asked at the last tick (${minute(lastTick)}): closed/closed@${minute(result.closeTimestamp)} closeId ${result.closeId}, no error`);
  } finally {
    lib.exchangeCoreService.getNextCandles = realGetNextCandles;
    process.exit = realExit;
  }
});

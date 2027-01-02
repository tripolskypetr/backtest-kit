import { test } from "worker-testbed";

import {
  addExchangeSchema,
  addStrategySchema,
  listenActivePing,
  listenStrategyCommit,
  commitTrailingStop,
  commitBreakeven,
  lib,
  MethodContextService,
} from "../../build/index.mjs";

// Безубыток поверх трейлинг-стопа, который уже стоит В ПРИБЫЛИ (выше cost-aware уровня
// безубытка). До фикса BREAKEVEN_FN / validateBreakeven отвечали здесь true («безубыток
// достигнут»), и commitBreakeven: сообщал брокеру «двигай стоп на уровень безубытка» —
// ОСЛАБЛЯЯ более тесный трейлинг-стоп на бирже, — а затем breakeven() персистил строку и ставил
// в очередь коммит "breakeven" без какого-либо изменения состояния. Команде нечего двигать:
// она обязана вернуть false и не эмитить ничего; getBreakeven (запрос) по-прежнему отвечает true.

const MIN = 60_000;
const EPS = 1e-6;
const approxEqual = (a, b) => Math.abs(a - b) < EPS;

const alignTimestamp = (timestampMs, intervalMinutes) => {
  const intervalMs = intervalMinutes * 60 * 1000;
  return Math.floor(timestampMs / intervalMs) * intervalMs;
};

/** Flat 1m candles at the current `getPrice()`: VWAP = market */
const makeExchange = (exchangeName, getPrice) => {
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, _interval, since, limit) => {
      const alignedSince = alignTimestamp(since.getTime(), 1);
      const candles = [];
      for (let i = 0; i < limit; i++) {
        const price = getPrice();
        candles.push({ timestamp: alignedSince + i * MIN, open: price, high: price, low: price, close: price, volume: 100 });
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

test("BREAKEVEN COMMIT: with a trailing stop already in profit, commitBreakeven returns false and emits no breakeven commit — the tighter stop stays", async ({ pass, fail }) => {
  const basePrice = 50000;
  // original SL distance 10%; shift -11 → distance -1% → trailing SL = 50500: above the
  // cost-aware breakeven (~50200) and below the price (51000) — a stop already in profit
  const trailingShift = -11;
  const trailingStopLoss = basePrice * 1.01;
  const t0 = new Date("2024-10-01T00:00:00Z").getTime();
  const context = {
    strategyName: "breakeven-commit-strategy",
    exchangeName: "binance-breakeven-commit",
    frameName: "",
  };

  let market = basePrice;
  let issued = false;
  let pings = 0;
  let trailingResult = null;
  let breakevenResult = null;
  const commits = [];

  makeExchange(context.exchangeName, () => market);
  addStrategySchema({
    strategyName: context.strategyName,
    interval: "1m",
    getSignal: async () => {
      if (issued) return null;
      issued = true;
      return { position: "long", note: "breakeven over trailing", priceTakeProfit: basePrice * 1.1, priceStopLoss: basePrice * 0.9, minuteEstimatedTime: 60 };
    },
  });

  const unsubscribe = [
    listenStrategyCommit((event) => {
      if (event.strategyName === context.strategyName) commits.push(event.action);
    }),
    listenActivePing(async (event) => {
      if (event.strategyName !== context.strategyName) return;
      pings += 1;
      // first ping (tick #2): tighten the stop into the profit zone
      if (pings === 1) trailingResult = await commitTrailingStop(event.symbol, trailingShift, event.currentPrice);
      // second ping (tick #3): ask for breakeven on top of it
      if (pings === 2) breakevenResult = await commitBreakeven(event.symbol);
    }),
  ];

  try {
    const runTick = makeRunTick(context);

    const tick1 = await runTick(new Date(t0));
    if (tick1.action !== "opened") return fail(`tick #1 expected "opened", got "${tick1.action}"`);

    // +2%: the trailing stop moves to 50500 from the ping
    market = basePrice * 1.02;
    const tick2 = await runTick(new Date(t0 + 1 * MIN));
    if (tick2.action !== "active") return fail(`tick #2 expected "active", got "${tick2.action}"`);
    if (trailingResult !== true) return fail(`sanity: the trailing stop must be accepted on tick #2, got ${trailingResult}`);
    if (!approxEqual(tick2.signal.priceStopLoss, trailingStopLoss)) return fail(`sanity: the effective stop after the trailing must be ${trailingStopLoss}, got ${tick2.signal.priceStopLoss}`);

    const tick3 = await runTick(new Date(t0 + 2 * MIN));
    if (tick3.action !== "active") return fail(`tick #3 expected "active", got "${tick3.action}"`);
    if (breakevenResult !== false) return fail(`commitBreakeven over a trailing stop already in profit must return false (nothing to move), got ${breakevenResult}`);
    if (!approxEqual(tick3.signal.priceStopLoss, trailingStopLoss)) return fail(`the trailing stop must stay at ${trailingStopLoss} after the breakeven request, got ${tick3.signal.priceStopLoss}`);

    // the commit queue drains at the end of each tick: one trailing-stop, no breakeven
    const tick4 = await runTick(new Date(t0 + 3 * MIN));
    if (tick4.action !== "active") return fail(`tick #4 expected "active", got "${tick4.action}"`);
    const trailingCommits = commits.filter((a) => a === "trailing-stop").length;
    const breakevenCommits = commits.filter((a) => a === "breakeven").length;
    if (trailingCommits !== 1) return fail(`sanity: expected exactly one trailing-stop commit, got ${trailingCommits} (${commits.join(",")})`);
    if (breakevenCommits !== 0) return fail(`no breakeven commit may be emitted when the trailing stop already protects more than breakeven, got ${breakevenCommits} (${commits.join(",")})`);

    pass(`trailing stop ${trailingStopLoss} kept; commitBreakeven returned false; commits: ${commits.join(",")}`);
  } finally {
    unsubscribe.forEach((un) => un());
  }
});

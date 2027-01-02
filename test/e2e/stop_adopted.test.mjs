import { test } from "worker-testbed";

import {
  addExchangeSchema,
  addStrategySchema,
  Live,
  lib,
  MethodContextService,
} from "../../build/index.mjs";

// stopStrategy и очередь adoption (публичный setPendingSignal). Стоп обнуляет поставленный в
// очередь createSignal DTO как «явное намерение открыть новую позицию» и блокирует саму команду
// adoptPendingSignal, но до фикса очередь adoption не трогал, а дренаж в голове tick() не
// проверял _isStopped — остановленная стратегия открывала adoption следующим тиком.

const MIN_MS = 60_000;
const LIVE_PRICE = 50000;

const makeExchange = (exchangeName) => {
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, _interval, since, limit) => {
      const aligned = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      return Array.from({ length: limit }, (_, i) => ({ timestamp: aligned + i * MIN_MS, open: LIVE_PRICE, high: LIVE_PRICE, low: LIVE_PRICE, close: LIVE_PRICE, volume: 100 }));
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
};

const makeRunTick = (context) => (when) =>
  MethodContextService.runInContext(
    async () => await lib.strategyCoreService.tick("BTCUSDT", when, false, context),
    context,
  );

const ADOPTED = { position: "long", priceOpen: 49000, priceTakeProfit: 60000, priceStopLoss: 40000, minuteEstimatedTime: 120 };

test("STOP ADOPTED (control): an adoption queued between ticks opens on the next tick while the strategy runs", async ({ pass, fail }) => {
  const t0 = Date.parse("2024-09-01T00:00:00Z");
  const context = { strategyName: "stop-adopted-control-strategy", exchangeName: "stop-adopted-control-exchange", frameName: "" };
  makeExchange(context.exchangeName);
  addStrategySchema({ strategyName: context.strategyName, interval: "1m", getSignal: async () => null });
  const runTick = makeRunTick(context);

  const tick1 = await runTick(new Date(t0));
  if (tick1.action !== "idle") return fail(`tick #1 expected idle, got ${tick1.action}`);
  await Live.setPendingSignal("BTCUSDT", context, { id: "adopted-control", ...ADOPTED });
  const tick2 = await runTick(new Date(t0 + MIN_MS));
  if (tick2.action !== "opened" || tick2.signal.id !== "adopted-control") return fail(`tick #2 expected the adoption to open, got ${tick2.action} ${tick2.signal?.id ?? ""}`);
  pass(`idle → Live.setPendingSignal → opened on the next tick (no stop)`);
});

test("STOP ADOPTED: stopStrategy voids an adoption queued before it — the next ticks stay idle instead of opening the position under a stop", async ({ pass, fail }) => {
  const t0 = Date.parse("2024-09-02T00:00:00Z");
  const context = { strategyName: "stop-adopted-strategy", exchangeName: "stop-adopted-exchange", frameName: "" };
  makeExchange(context.exchangeName);
  addStrategySchema({ strategyName: context.strategyName, interval: "1m", getSignal: async () => null });
  const runTick = makeRunTick(context);

  const tick1 = await runTick(new Date(t0));
  if (tick1.action !== "idle") return fail(`tick #1 expected idle, got ${tick1.action}`);

  // between ticks: the adoption is queued, then the strategy is stopped
  await Live.setPendingSignal("BTCUSDT", context, { id: "adopted-stopped", ...ADOPTED });
  await lib.strategyCoreService.stopStrategy(false, "BTCUSDT", context);

  const tick2 = await runTick(new Date(t0 + MIN_MS));
  if (tick2.action !== "idle") return fail(`tick #2 expected idle (the stop voided the queued adoption), got ${tick2.action} ${tick2.signal?.id ?? ""}`);
  const tick3 = await runTick(new Date(t0 + 2 * MIN_MS));
  if (tick3.action !== "idle") return fail(`tick #3 expected idle, got ${tick3.action} ${tick3.signal?.id ?? ""}`);

  // the command itself is refused under a stop, as before
  let refused = null;
  try {
    await Live.setPendingSignal("BTCUSDT", context, { id: "adopted-after-stop", ...ADOPTED });
  } catch (error) {
    refused = error?.message ?? String(error);
  }
  if (!refused || !refused.includes("stopped")) return fail(`setPendingSignal under a stop must be refused, got ${refused ?? "no error"}`);

  pass(`queued adoption voided by stopStrategy: ticks idle, idle; a new adoption under the stop is refused (${refused})`);
});

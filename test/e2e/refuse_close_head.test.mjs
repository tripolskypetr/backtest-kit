import { test } from "worker-testbed";

import {
  addExchangeSchema,
  addStrategySchema,
  addFrameSchema,
  Backtest,
  commitClosePending,
  lib,
} from "../../build/index.mjs";

// Пользовательское закрытие, заказанное ДО начала реплея (из onOpen на тике входа), дренится в
// голове backtest(). Если гейт его отверг, backtest() возвращает строку в _pendingSignal и отдаёт
// позицию свечному циклу на повторы. До фикса:
//   - принятый повтор (CLOSE_USER_PENDING_SIGNAL_IN_BACKTEST_FN) обнулял только _closedSignal —
//     _pendingSignal оставался заполненным, оркестратор продолжал тикать закрытую позицию и
//     закрывал тот же id второй раз на конце фрейма (closed, затем time_expired);
//   - повтор ложился на ТУ ЖЕ свечу, что и отвергнутая попытка (голова окна и первая свеча цикла
//     смотрят на один candles[4]), хотя контракт отказа — повтор на СЛЕДУЮЩЕЙ свече.

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const FRAME_START = Date.parse("2024-03-01T00:00:00Z");
const BASE = 100;
const TP = 119;
const SL = 85;

const minute = (timestamp) => (timestamp - FRAME_START) / MIN_MS;

/** Flat 1m candles at BASE; the frame ticks hourly, the strategy opens one LONG on its first tick and asks to close from onOpen */
const buildCase = (name, { frameHours = 3 } = {}) => {
  const exchangeName = `refuse-close-head-exchange-${name}`;
  const strategyName = `refuse-close-head-strategy-${name}`;
  const frameName = `refuse-close-head-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, candleInterval, since, limit) => {
      if (candleInterval !== "1m") throw new Error(`refuse close head exchange: only 1m bars, got ${candleInterval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        out.push({ timestamp, open: BASE, high: BASE, low: BASE, close: BASE, volume: 1_000 });
        timestamp += MIN_MS;
      }
      return out;
    },
    formatPrice: async (_s, p) => p.toFixed(8),
    formatQuantity: async (_s, q) => q.toFixed(8),
  });
  let issued = false;
  let requested = false;
  addStrategySchema({
    strategyName,
    interval: "1h",
    getSignal: async () => {
      if (issued) return null;
      issued = true;
      // wide TP / SL, long hold: only the user close (or the frame end) can end the position
      return { position: "long", priceTakeProfit: TP, priceStopLoss: SL, cost: 1000, minuteEstimatedTime: 300 };
    },
    callbacks: {
      onOpen: async (symbol) => {
        if (requested) return;
        requested = true;
        await commitClosePending(symbol, { id: `head-close-${name}` });
      },
    },
  });
  addFrameSchema({ frameName, entryInterval: "1h", watchInterval: "1m", startDate: new Date(FRAME_START), endDate: new Date(FRAME_START + frameHours * HOUR_MS) });
  return { exchangeName, strategyName, frameName };
};

/**
 * Rejects the close attempts of the named strategies at the order gate while
 * `rejectWhile[strategyName](attempt)` holds. Backtest gates short-circuit to "confirmed",
 * so the refusal is fed through params.onOrderSync of the strategy instance (the same hook
 * the retry-close tests use).
 */
const rejectClosesOf = (rejectWhile, attempts) => {
  const realService = Object.getPrototypeOf(lib.strategyConnectionService);
  const originalGetStrategy = realService.getStrategy;
  const wrapped = (...args) => {
    const strategy = originalGetStrategy(...args);
    const predicate = rejectWhile[strategy.params.strategyName];
    if (!strategy.__headPatched && predicate) {
      strategy.__headPatched = true;
      const original = strategy.params.onOrderSync;
      strategy.params.onOrderSync = async (event) => {
        if (event.action === "signal-close") {
          attempts.push({ strategyName: strategy.params.strategyName, attempt: event.attempt, at: minute(event.timestamp) });
          if (predicate(event.attempt)) throw new Error("refuse close head: close attempt rejected");
        }
        return await original(event);
      };
    }
    return strategy;
  };
  wrapped.clear = originalGetStrategy.clear;
  wrapped.has = originalGetStrategy.has;
  wrapped.values = originalGetStrategy.values;
  realService.getStrategy = wrapped;
};

/** Runs the case; returns every yielded result as "action[:id][/reason]@minute" */
const runCase = async (schema) => {
  const seen = [];
  for await (const result of Backtest.run("BTCUSDT", schema)) {
    seen.push({
      action: result.action,
      id: result.signal?.id ?? null,
      reason: result.action === "closed" ? result.closeReason : null,
      closeId: result.action === "closed" ? result.closeId : null,
      at: minute(result.createdAt),
    });
  }
  return seen;
};

const describe = (seen) => seen.map((r) => `${r.action}${r.reason ? "/" + r.reason : ""}@${r.at}`).join(", ");

test("REFUSED CLOSE HEAD: a user close refused at the head of the replay is retried on the NEXT candle and the accepted retry closes the position exactly once", async ({ pass, fail }) => {
  // refused attempts: 1 — retry accepted on the next candle; 2 — two refusals, accepted on the third candle
  const cases = [
    { name: "one", refused: 1, attempts: "0@1,1@2", closedAt: 2 },
    { name: "two", refused: 2, attempts: "0@1,1@2,2@3", closedAt: 3 },
  ];
  const schemas = Object.fromEntries(cases.map((spec) => [spec.name, buildCase(spec.name)]));
  const attempts = [];
  rejectClosesOf(
    Object.fromEntries(cases.map((spec) => [schemas[spec.name].strategyName, (attempt) => attempt < spec.refused])),
    attempts,
  );
  const report = [];
  for (const spec of cases) {
    const schema = schemas[spec.name];
    const seen = await runCase(schema);
    const own = attempts.filter((a) => a.strategyName === schema.strategyName).map(({ attempt, at }) => `${attempt}@${at}`).join(",");
    if (own !== spec.attempts) {
      return fail(`${spec.name}: expected the refused attempt(s) on the head candle and the retry on the NEXT candle (${spec.attempts}), got ${own}`);
    }
    const closed = seen.filter((r) => r.action === "closed");
    if (closed.length !== 1) {
      return fail(`${spec.name}: expected exactly one close, got ${closed.length} — the same position was closed again after the accepted retry: ${describe(seen)}`);
    }
    const [result] = closed;
    if (result.reason !== "closed" || result.closeId !== `head-close-${spec.name}` || result.at !== spec.closedAt) {
      return fail(`${spec.name}: expected the user close (closed, closeId head-close-${spec.name}) dated ${spec.closedAt}, got ${JSON.stringify(result)}`);
    }
    // Backtest.run yields signal results only (the idle ticks that follow are not yielded):
    // nothing may come after the close — a second close of the same id is the regression
    const after = seen.slice(seen.indexOf(result) + 1);
    if (after.some((r) => r.action !== "idle")) {
      return fail(`${spec.name}: nothing but idle may follow the close (the position is gone), got ${describe(after)}`);
    }
    report.push(`${spec.name}: attempts ${own}, closed@${result.at}, nothing after it`);
  }
  pass(report.join(" | "));
});

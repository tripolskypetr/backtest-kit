import { test } from "worker-testbed";

import {
  addExchangeSchema,
  addStrategySchema,
  addFrameSchema,
  Backtest,
  commitClosePending,
  lib,
  listenHighestProfit,
  listenMaxDrawdown,
} from "../../build/index.mjs";

// Экстремумы позиции (peakProfit / maxDrawdown) на coarse watchInterval. Значения
// `_peak` / `_fall` собираются по КАЖДОЙ свече (TRACK_PENDING_EXTREMES_FN над
// пропущенными), а события onHighestProfit / onMaxDrawdown репортятся один раз на
// look. До фикса флаги «есть что репортить» жили только в локалке цикла и терялись,
// когда цикл выходил ДО look того же спана: форсированное закрытие по стопу / TP,
// дренаж deferred-закрытия после лёгкого look. На watch 1m каждая такая свеча имела
// свой look и событие выходило — 1h обязан отрепортить тот же экстремум до закрытия.
// Вторая дыра — значение: отвергнутое гейтом клоковое time_expired ВНУТРИ спана не
// получало look, и VWAP этой свечи в экстремумы не попадал (на 1m свеча — конец
// спана и имеет look).

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const FRAME_START = Date.parse("2024-03-01T00:00:00Z");
const BASE = 100;
const TP = 119;
const SL = 85;

const minute = (timestamp) => (timestamp - FRAME_START) / MIN_MS;

/**
 * Flat candles at BASE with per-minute overrides (minute counted from FRAME_START);
 * the frame ticks hourly, the strategy opens whatever `getSignal` returns on the first tick.
 */
const buildCase = (name, { watch, candleByMinute = {}, getSignal, callbacks = undefined, frameHours = 6 }) => {
  const exchangeName = `excursion-watch-exchange-${name}`;
  const strategyName = `excursion-watch-strategy-${name}`;
  const frameName = `excursion-watch-frame-${name}`;
  addExchangeSchema({
    exchangeName,
    getCandles: async (_symbol, candleInterval, since, limit) => {
      if (candleInterval !== "1m") throw new Error(`excursion watch exchange: only 1m bars, got ${candleInterval}`);
      const out = [];
      let timestamp = Math.floor(since.getTime() / MIN_MS) * MIN_MS;
      while (out.length < limit) {
        const custom = candleByMinute[Math.round((timestamp - FRAME_START) / MIN_MS)];
        out.push(custom
          ? { timestamp, open: BASE, high: BASE, low: BASE, close: BASE, volume: 1_000, ...custom }
          : { timestamp, open: BASE, high: BASE, low: BASE, close: BASE, volume: 1_000 });
        timestamp += MIN_MS;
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
      return getSignal();
    },
    ...(callbacks && { callbacks }),
  });
  addFrameSchema({ frameName, entryInterval: "1h", watchInterval: watch, startDate: new Date(FRAME_START), endDate: new Date(FRAME_START + frameHours * HOUR_MS) });
  return { exchangeName, strategyName, frameName };
};

/** Runs the case; returns the closed results and the highest-profit / max-drawdown events seen */
const runCase = async (schema) => {
  const events = { closed: [], peaks: [], falls: [] };
  const own = (event) => event.strategyName === schema.strategyName;
  const unsubscribe = [
    listenHighestProfit((event) => { if (own(event)) events.peaks.push({ at: minute(event.timestamp), price: event.currentPrice }); }),
    listenMaxDrawdown((event) => { if (own(event)) events.falls.push({ at: minute(event.timestamp), price: event.currentPrice }); }),
  ];
  try {
    for await (const result of Backtest.run("BTCUSDT", schema)) {
      if (result.action === "closed") events.closed.push(result);
    }
  } finally {
    unsubscribe.forEach((un) => un());
  }
  return events;
};

/** Five consecutive candles at `price` from `from`: the 5-candle VWAP reaches `price` on the last one */
const plateau = (from, price) => Object.fromEntries(Array.from({ length: 5 }, (_, i) => [from + i, { open: price, high: price, low: price, close: price }]));

const marketLong = (hold) => ({ position: "long", priceTakeProfit: TP, priceStopLoss: SL, cost: 1000, minuteEstimatedTime: hold });

/**
 * Rejects the close attempts of the named strategies at the order gate while
 * `rejectWhile(attempt)` holds (default: the first attempt only). Backtest gates
 * short-circuit to "confirmed", so the refusal is fed through params.onOrderSync of the
 * strategy instance (the same hook the retry-close tests use).
 */
const rejectFirstCloseOf = (strategyNames, attempts, rejectWhile = (attempt) => attempt === 0) => {
  const realService = Object.getPrototypeOf(lib.strategyConnectionService);
  const originalGetStrategy = realService.getStrategy;
  const wrapped = (...args) => {
    const strategy = originalGetStrategy(...args);
    if (!strategy.__excursionPatched && strategyNames.includes(strategy.params.strategyName)) {
      strategy.__excursionPatched = true;
      const original = strategy.params.onOrderSync;
      strategy.params.onOrderSync = async (event) => {
        if (event.action === "signal-close") {
          attempts.push({ strategyName: strategy.params.strategyName, attempt: event.attempt, at: minute(event.timestamp) });
          if (rejectWhile(event.attempt)) throw new Error("excursion watch: close attempt rejected");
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

test("EXCURSION WATCH: a peak on the skipped candles before a stop in the same span is reported on a 1h watch as on a 1m watch", async ({ pass, fail }) => {
  // +10% on minutes 70..74 (VWAP 110 on candle 74, dated 75), flat again, then a stop wick on
  // minute 100: on a 1h watch the whole story happens inside the span 60..119, whose look never
  // comes — the forced close pre-empts it
  const candleByMinute = { ...plateau(70, 110), 100: { low: SL - 5 } };
  const seen = {};
  for (const watch of ["1m", "1h"]) {
    const schema = buildCase(`peak-before-stop-${watch}`, { watch, candleByMinute, getSignal: () => marketLong(300) });
    const { closed, peaks } = await runCase(schema);
    if (closed.length !== 1) return fail(`${watch}: expected one close, got ${closed.length}`);
    const [result] = closed;
    if (result.closeReason !== "stop_loss" || minute(result.closeTimestamp) !== 101 || result.currentPrice !== SL) {
      return fail(`${watch}: expected stop_loss on candle 100 (dated 101) at ${SL}, got ${JSON.stringify({ reason: result.closeReason, at: minute(result.closeTimestamp), price: result.currentPrice })}`);
    }
    seen[watch] = { peakPnl: result.signal.peakProfit.pnlPercentage, peakPrice: result.signal.peakProfit.price, events: peaks.length, lastEvent: peaks[peaks.length - 1] ?? null };
  }
  if (!(seen["1m"].peakPnl > 0) || seen["1m"].lastEvent === null) return fail(`1m watch must record and report a positive peak: ${JSON.stringify(seen["1m"])}`);
  if (seen["1h"].peakPnl !== seen["1m"].peakPnl || seen["1h"].peakPrice !== seen["1m"].peakPrice) {
    return fail(`peak value differs: 1h ${JSON.stringify(seen["1h"])} vs 1m ${JSON.stringify(seen["1m"])}`);
  }
  if (seen["1h"].events !== 1) {
    return fail(`1h watch must report the peak once, before the forced close, got ${seen["1h"].events} events (the recorded extreme was dropped with the loop)`);
  }
  if (seen["1h"].lastEvent.at !== seen["1m"].lastEvent.at || seen["1h"].lastEvent.price !== seen["1m"].lastEvent.price) {
    return fail(`the highest-profit event must carry the peak candle on both watches: 1h ${JSON.stringify(seen["1h"].lastEvent)} vs 1m ${JSON.stringify(seen["1m"].lastEvent)}`);
  }
  pass(`peak ${seen["1m"].peakPrice} on minute ${seen["1m"].lastEvent.at} reported on both watches before the stop on candle 100; 1h reported it ${seen["1h"].events} time`);
});

test("EXCURSION WATCH: a trough on the skipped candles before a take-profit in the same span is reported on a 1h watch as on a 1m watch", async ({ pass, fail }) => {
  // -10% on minutes 70..74 (VWAP 90 on candle 74, dated 75; the lows stay above the stop), then
  // +25% on 90..94: the VWAP crosses 119 on candle 93 (dated 94) — a take-profit inside the
  // same 1h span, before its look
  const candleByMinute = { ...plateau(70, 90), ...plateau(90, 125) };
  const seen = {};
  for (const watch of ["1m", "1h"]) {
    const schema = buildCase(`trough-before-tp-${watch}`, { watch, candleByMinute, getSignal: () => marketLong(300) });
    const { closed, falls } = await runCase(schema);
    if (closed.length !== 1) return fail(`${watch}: expected one close, got ${closed.length}`);
    const [result] = closed;
    if (result.closeReason !== "take_profit" || minute(result.closeTimestamp) !== 94 || result.currentPrice !== TP) {
      return fail(`${watch}: expected take_profit on candle 93 (dated 94) at ${TP}, got ${JSON.stringify({ reason: result.closeReason, at: minute(result.closeTimestamp), price: result.currentPrice })}`);
    }
    seen[watch] = { fallPnl: result.signal.maxDrawdown.pnlPercentage, fallPrice: result.signal.maxDrawdown.price, events: falls.length, lastEvent: falls[falls.length - 1] ?? null };
  }
  if (seen["1m"].lastEvent === null || seen["1m"].fallPrice !== 90) return fail(`1m watch must record and report the trough at 90: ${JSON.stringify(seen["1m"])}`);
  if (seen["1h"].fallPnl !== seen["1m"].fallPnl || seen["1h"].fallPrice !== seen["1m"].fallPrice) {
    return fail(`trough value differs: 1h ${JSON.stringify(seen["1h"])} vs 1m ${JSON.stringify(seen["1m"])}`);
  }
  if (seen["1h"].events !== 1) {
    return fail(`1h watch must report the trough once, before the forced close, got ${seen["1h"].events} events (the recorded extreme was dropped with the loop)`);
  }
  if (seen["1h"].lastEvent.at !== seen["1m"].lastEvent.at || seen["1h"].lastEvent.price !== seen["1m"].lastEvent.price) {
    return fail(`the max-drawdown event must carry the trough candle on both watches: 1h ${JSON.stringify(seen["1h"].lastEvent)} vs 1m ${JSON.stringify(seen["1m"].lastEvent)}`);
  }
  pass(`trough ${seen["1m"].fallPrice} on minute ${seen["1m"].lastEvent.at} reported on both watches before the take-profit on candle 93; 1h reported it ${seen["1h"].events} time`);
});

test("EXCURSION WATCH: a peak recorded by a light look is reported when a deferred close drains on the next candle", async ({ pass, fail }) => {
  // +10% on minutes 70..74: the partial-profit levels give the candles light looks on a 1h watch;
  // on candle 74 (52% of the way to TP) the strategy asks to close from onPartialProfit — the
  // close drains on candle 75 (dated 76) at its VWAP 108, before the span-end look at 119
  const candleByMinute = plateau(70, 110);
  const seen = {};
  for (const watch of ["1m", "1h"]) {
    let requested = false;
    const schema = buildCase(`light-look-close-${watch}`, {
      watch,
      candleByMinute,
      getSignal: () => marketLong(300),
      callbacks: {
        onPartialProfit: async (symbol, _signal, percentTp) => {
          if (requested || percentTp < 50) return;
          requested = true;
          await commitClosePending(symbol, { id: `excursion-light-${watch}` });
        },
      },
    });
    const { closed, peaks } = await runCase(schema);
    if (!requested) return fail(`${watch}: onPartialProfit never reached 50% of the way to TP, the close was not requested`);
    if (closed.length !== 1) return fail(`${watch}: expected one close, got ${closed.length}`);
    const [result] = closed;
    if (result.closeReason !== "closed" || result.closeId !== `excursion-light-${watch}` || minute(result.closeTimestamp) !== 76 || result.currentPrice !== 108) {
      return fail(`${watch}: expected the user close on candle 75 (dated 76) at 108, got ${JSON.stringify({ reason: result.closeReason, closeId: result.closeId, at: minute(result.closeTimestamp), price: result.currentPrice })}`);
    }
    seen[watch] = { peakPnl: result.signal.peakProfit.pnlPercentage, peakPrice: result.signal.peakProfit.price, events: peaks.length, lastEvent: peaks[peaks.length - 1] ?? null };
  }
  if (!(seen["1m"].peakPnl > 0) || seen["1m"].lastEvent === null) return fail(`1m watch must record and report a positive peak: ${JSON.stringify(seen["1m"])}`);
  if (seen["1h"].peakPnl !== seen["1m"].peakPnl || seen["1h"].peakPrice !== seen["1m"].peakPrice) {
    return fail(`peak value differs: 1h ${JSON.stringify(seen["1h"])} vs 1m ${JSON.stringify(seen["1m"])}`);
  }
  if (seen["1h"].events !== 1) {
    return fail(`1h watch must report the peak once, before the deferred close drains, got ${seen["1h"].events} events (the light look recorded it, the drain dropped it)`);
  }
  if (seen["1h"].lastEvent.at !== seen["1m"].lastEvent.at || seen["1h"].lastEvent.price !== seen["1m"].lastEvent.price) {
    return fail(`the highest-profit event must carry the peak candle on both watches: 1h ${JSON.stringify(seen["1h"].lastEvent)} vs 1m ${JSON.stringify(seen["1m"].lastEvent)}`);
  }
  pass(`peak ${seen["1m"].peakPrice} on minute ${seen["1m"].lastEvent.at} reported on both watches before the user close drained on candle 75; 1h reported it ${seen["1h"].events} time`);
});

test("EXCURSION WATCH: the candle of a refused time-expiry close inside a span counts towards maxDrawdown on a 1h watch as on a 1m watch", async ({ pass, fail }) => {
  // hold 90 minutes: the expiry lands on candle 89 (dated 90), inside the 1h span 60..119, where a
  // clock event gets no look. The price sits at 95 on minutes 85..89 (VWAP 95 on candle 89, the
  // trough of the position) and is back at 100 from 90 on. The gate refuses the first close: the
  // retry on candle 90 (dated 91) closes at VWAP 96. The trough 95 of the refused candle must be
  // recorded on both watches — on a 1h watch the refused candle had neither a look nor the close
  // point that RECORD_CLOSE_EXCURSION_FN adds to an accepted close
  const names = ["1m", "1h"].map((watch) => `excursion-watch-strategy-refused-expiry-${watch}`);
  const attempts = [];
  rejectFirstCloseOf(names, attempts);
  const candleByMinute = plateau(85, 95);
  const seen = {};
  for (const watch of ["1m", "1h"]) {
    const schema = buildCase(`refused-expiry-${watch}`, { watch, candleByMinute, getSignal: () => marketLong(90) });
    const { closed } = await runCase(schema);
    if (closed.length !== 1) return fail(`${watch}: expected one close, got ${closed.length}`);
    const [result] = closed;
    if (result.closeReason !== "time_expired" || minute(result.closeTimestamp) !== 91 || result.currentPrice !== 96) {
      return fail(`${watch}: expected time_expired retried on candle 90 (dated 91) at VWAP 96, got ${JSON.stringify({ reason: result.closeReason, at: minute(result.closeTimestamp), price: result.currentPrice })}`);
    }
    const own = attempts.filter((a) => a.strategyName === schema.strategyName).map(({ attempt, at }) => `${attempt}@${at}`);
    if (own.join(",") !== "0@90,1@91") return fail(`${watch}: expected the refused attempt on minute 90 and the accepted retry on 91, got ${own.join(",")}`);
    seen[watch] = { fallPnl: result.signal.maxDrawdown.pnlPercentage, fallPrice: result.signal.maxDrawdown.price, fallAt: minute(result.signal.maxDrawdown.timestamp) };
  }
  if (seen["1m"].fallPrice !== 95 || seen["1m"].fallAt !== 90) return fail(`1m watch must record the trough 95 on the refused candle (dated 90): ${JSON.stringify(seen["1m"])}`);
  if (seen["1h"].fallPrice !== seen["1m"].fallPrice || seen["1h"].fallPnl !== seen["1m"].fallPnl || seen["1h"].fallAt !== seen["1m"].fallAt) {
    return fail(`maxDrawdown differs: 1h ${JSON.stringify(seen["1h"])} vs 1m ${JSON.stringify(seen["1m"])} (the refused candle's VWAP was skipped on the 1h watch)`);
  }
  pass(`trough ${seen["1m"].fallPrice} on the refused expiry candle (dated ${seen["1m"].fallAt}) recorded on both watches; retry closed at 96 dated 91`);
});

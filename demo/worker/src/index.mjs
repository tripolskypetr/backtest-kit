import {
  addExchangeSchema,
  addStrategySchema,
  addFrameSchema,
  addWorkerSchema,
  listenDoneBacktest,
  listenError,
  listenExit,
  setConfig,
  getConfig,
  Worker,
} from "backtest-kit";

import {
  sleep,
} from "functools-kit";

const MIN = 60_000;

// The forked child re-runs this very file; fork() opens an IPC channel, so process.send exists only there
const isChild = typeof process.send === "function";

// Intervals the PARENT warms before forking. Default: ["1m"]. CACHE_LIST=1m,15m widens it.
if (process.env.CACHE_LIST) {
  setConfig({
    CC_CANDLE_CACHE_INTERVAL_LIST: process.env.CACHE_LIST.split(",").map((interval) => interval.trim()),
  });
}

// A synthetic exchange: flat candles spaced by the requested interval, no network.
addExchangeSchema({
  exchangeName: "demo-exchange",
  getCandles: async (_symbol, interval, since, limit) => {
    const unit = { m: 1, h: 60, d: 1440 }[interval.slice(-1)] ?? 1;
    const step = parseInt(interval, 10) * unit * MIN;
    const candles = [];
    let timestamp = Math.floor(since.getTime() / step) * step;
    while (candles.length < limit) {
      candles.push({ timestamp, open: 100, high: 100, low: 100, close: 100, volume: 1_000 });
      timestamp += step;
    }
    return candles;
  },
  formatPrice: async (_symbol, price) => price.toFixed(2),
  formatQuantity: async (_symbol, quantity) => quantity.toFixed(8),
});

addStrategySchema({
  strategyName: "demo-strategy",
  interval: "1m",
  getSignal: async () => {
    await sleep(100);
    return null;
  },
});

addFrameSchema({
  frameName: "demo-frame",
  entryInterval: "1h",
  watchInterval: "1m",
  startDate: new Date("2024-06-01T00:00:00Z"),
  endDate: new Date("2024-06-31T00:00:00Z"),
});

// cache: true opts in per schema; the global default CC_WORKER_CANDLE_CACHE_DEFAULT is off
addWorkerSchema({
  workerName: "demo-worker",
  backtest: true,
  cache: true,
});

listenError((error) => console.error("worker demo error:", error.message));
listenExit((error) => console.error("worker demo exit:", error.message));

if (!isChild) {
  console.log(`[${isChild ? "child" : "parent"}]cache interval list:`, getConfig().CC_CANDLE_CACHE_INTERVAL_LIST.join(", "));
}

// The backtest runs inside the child; its IPC channel keeps both processes alive, so leave explicitly
listenDoneBacktest(({ symbol }) => {
  console.log(`worker child finished ${symbol}`);
  process.exit(0);
});

// Parent: warms the cache for every configured interval, then forks ONE child for the list.
// Child: the same call starts BTCUSDT inline.
Worker.run(["BTCUSDT", "ETHUSDT"]);

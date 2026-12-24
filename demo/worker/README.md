---
title: other/worker/readme
group: other/worker
---

# Worker Candle Cache Demo

> Link to [the source code](https://github.com/tripolskypetr/backtest-kit/tree/master/demo/worker)

`Worker.run` outside the CLI: the parent process warms the candle cache for every interval of `CC_CANDLE_CACHE_INTERVAL_LIST`, then forks one child that runs the backtest. A synthetic exchange returns flat candles, so it runs offline and finishes in seconds.

## What it shows

- **Cache warm-up in the parent** — `cache: true` on the worker schema (the global `CC_WORKER_CANDLE_CACHE_DEFAULT` is off) makes the parent download the frame window before forking. Downloads of all `Worker.run` calls are serialized by a global mutex and no child starts until every queued download completes.
- **Interval list from the global config** — the default is `["1m"]`; `setConfig({ CC_CANDLE_CACHE_INTERVAL_LIST: ["1m", "15m"] })` widens it. The Launcher and the CLI `--backtest` / `--walker` pre-cache read the same key.
- **One file for parent and child** — the fork re-runs `src/index.mjs`; every `Worker.run` call forks one child, and in the child the call whose ordinal matches starts its symbol inline in `./job/<symbol>`.
- **The worker ends by itself** — once the child's runs have settled it releases the IPC channel `fork()` opened, so the child exits on its own with code 0 and the parent follows when its last child is gone. No `process.exit`, nothing to call from the script.

## Run it

```bash
cd demo/worker
npm install
npm start                 # default list: 1m
npm run start:intervals   # CACHE_LIST=1m,15m → setConfig widens the list
```

Output of `npm run start:intervals`:

```
[parent]cache interval list: 1m, 15m
Checking candles cache for BTCUSDT 1m from Sat Jun 01 2024 ... to Mon Jul 01 2024 ...
Caching candles for BTCUSDT 1m from Sat Jun 01 2024 ... to Mon Jul 01 2024 ...
checkCandles: OK 43200 candles BTCUSDT 1m
Checking candles cache for BTCUSDT 15m from Sat Jun 01 2024 ... to Mon Jul 01 2024 ...
Caching candles for BTCUSDT 15m from Sat Jun 01 2024 ... to Mon Jul 01 2024 ...
checkCandles: OK 2880 candles BTCUSDT 15m
Checking candles cache for ETHUSDT 1m ...
checkCandles: OK 43200 candles ETHUSDT 1m
Checking candles cache for ETHUSDT 15m ...
checkCandles: OK 2880 candles ETHUSDT 15m
[child]cache interval list: 1m, 15m
[child]cache interval list: 1m, 15m
worker child finished BTCUSDT
worker child finished ETHUSDT
```

The parent's store ends up in `./dump/data/candle/demo-exchange/<symbol>/{1m,15m}.jsonl`; each child works in `./job/<symbol>`. The process exits by itself once both children are done.

## Where the cache lands

The candle store is cwd-relative. The parent writes to `./dump/...`, the child runs in `./job/BTCUSDT` and reads its own store, so with a file-based candle adapter the warm-up is not visible to the child. That is why `CC_WORKER_CANDLE_CACHE_DEFAULT` is off: enable `cache: true` when the exchange adapter reads candles from a cwd-independent source (a database, an absolute path). Here the synthetic exchange makes the child's own fetch free.

<details>
<summary>The script (src/index.mjs)</summary>

```javascript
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
    await sleep(10);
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

console.log(`[${isChild ? "child" : "parent"}]cache interval list:`, getConfig().CC_CANDLE_CACHE_INTERVAL_LIST.join(", "));

// The backtest runs inside the child; its IPC channel keeps both processes alive, so leave explicitly
listenDoneBacktest(({ symbol }) => {
  console.log(`worker child finished ${symbol}`);
});

// Parent: warms the cache for every configured interval, then forks ONE child for the list.
// Child: the same call starts BTCUSDT inline.
Worker.run(["BTCUSDT"]);
Worker.run(["ETHUSDT"]);
```

</details>

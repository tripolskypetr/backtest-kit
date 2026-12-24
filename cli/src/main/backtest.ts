import { Backtest } from "backtest-kit";
import { getArgs, getPositionals } from "../helpers/getArgs";
import { singleshot } from "functools-kit";
import notifyShutdown from "../utils/notifyShutdown";
import getEntry from "../helpers/getEntry";
import cli from "../lib";
import { flush } from "./flush";
import notifyKill, { kill } from "../utils/notifyKill";
import path from "path";
import dotenv from "dotenv";

/** Marker Launcher.run stamps onto globalThis: a launcher schema starts the symbols, the run goes the --entry way */
const LAUNCHER_SYMBOL = Symbol.for("backtest-kit-launcher");

/** Run mode flag for Launcher.run: without an explicit launcherName it picks a backtest launcher */
const BACKTEST_MODE_SYMBOL = Symbol.for("backtest-kit-mode-backtest");

/** --symbol for Launcher.run: one custom symbol replaces the schema's symbolList */
const TICKER_SYMBOL = Symbol.for("backtest-kit-ticker");

/** --cacheInterval for Launcher.run: the intervals it warms instead of CC_CANDLE_CACHE_INTERVAL_LIST */
const CACHE_INTERVAL_SYMBOL = Symbol.for("backtest-kit-cache-interval");

/** --noCache for Launcher.run: skips its candle warm-up over the schema's `cache` and the global default */
const NO_CACHE_SYMBOL = Symbol.for("backtest-kit-no-cache");

const BEFORE_EXIT_FN = singleshot(async () => {
  process.off("SIGINT", BEFORE_EXIT_FN);

  const [running = null] = await Backtest.list();

  if (!running) {
    return;
  }

  notifyShutdown();
  notifyKill();

  const { exchangeName, frameName, strategyName, symbol, status } = running;

  if (status === "fulfilled") {
    return;
  }

  Backtest.stop(symbol, {
    exchangeName,
    strategyName,
    frameName,
  });
});

export const listenGracefulShutdown = singleshot(() => {
  process.on("SIGINT", BEFORE_EXIT_FN);
})

export const main = async () => {
  if (!getEntry(import.meta.url)) {
    return;
  }
  const { values } = getArgs();
  if (!values.backtest) {
    return;
  }

  // --main takes precedence over the trading modes
  if (values.main) {
    return;
  }

  Object.assign(globalThis, { [BACKTEST_MODE_SYMBOL]: 1 });

  if (values.symbol) {
    Object.assign(globalThis, { [TICKER_SYMBOL]: values.symbol });
  }

  if (values.cacheInterval) {
    const intervalList = String(values.cacheInterval)
      .split(",")
      .map((timeframe) => timeframe.trim());
    Object.assign(globalThis, { [CACHE_INTERVAL_SYMBOL]: intervalList });
  }

  if (values.noCache) {
    Object.assign(globalThis, { [NO_CACHE_SYMBOL]: 1 });
  }

  if (values.entry) {
    return;
  }

  // load the project before choosing the flow: a Launcher.run in the loader config sets the marker
  {
    const cwd = process.cwd();
    dotenv.config({ path: path.join(cwd, '.env'), override: true, quiet: true });
  }

  await cli.configConnectionService.loadConfig("setup.config");

  {
    const loader = await cli.configConnectionService.loadConfig("loader.config");
    try {
      if (typeof loader === "function") {
        await loader();
      }
      if (typeof loader?.loader === "function") {
        await loader.loader();
      }
    } catch (error) {
      console.error("Module loader failed", error);
      kill(-1);
      return;
    }
  }

  // a launcher present: entry.ts takes the run
  if (globalThis[LAUNCHER_SYMBOL]) {
    return;
  }
  if (!values.noFlush) {
    const [entryPoint = null] = getPositionals();
    entryPoint && await flush(entryPoint);
  }
  await cli.backtestMainService.connect();
  listenGracefulShutdown();
};

main();

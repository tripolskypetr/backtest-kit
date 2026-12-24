import {
  Live,
} from "backtest-kit";
import { getArgs } from "../helpers/getArgs";
import { singleshot } from "functools-kit";
import notifyShutdown from "../utils/notifyShutdown";
import getEntry from "../helpers/getEntry";
import cli from "../lib";
import notifyKill, { kill } from "../utils/notifyKill";
import path from "path";
import dotenv from "dotenv";

/** Marker Launcher.run stamps onto globalThis: a launcher schema starts the symbols, the run goes the --entry way */
const LAUNCHER_SYMBOL = Symbol.for("backtest-kit-launcher");

/** Run mode flag for Launcher.run: without an explicit launcherName it picks a paper launcher */
const PAPER_MODE_SYMBOL = Symbol.for("backtest-kit-mode-paper");

/** --symbol for Launcher.run: one custom symbol replaces the schema's symbolList */
const TICKER_SYMBOL = Symbol.for("backtest-kit-ticker");

const BEFORE_EXIT_FN = singleshot(async () => {
  process.off("SIGINT", BEFORE_EXIT_FN);

  const [running = null] = await Live.list();

  if (!running) {
    return;
  }

  notifyShutdown();
  notifyKill();

  const { exchangeName, strategyName, symbol, status } = running;

  if (status === "fulfilled") {
    return;
  }


  Live.stop(symbol, {
    exchangeName,
    strategyName,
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
  if (!values.paper) {
    return;
  }

  // --main takes precedence over the trading modes
  if (values.main) {
    return;
  }

  Object.assign(globalThis, { [PAPER_MODE_SYMBOL]: 1 });

  if (values.symbol) {
    Object.assign(globalThis, { [TICKER_SYMBOL]: values.symbol });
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
  await cli.paperMainService.connect();
  listenGracefulShutdown();
};

main();

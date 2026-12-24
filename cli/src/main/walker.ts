import { Walker } from "backtest-kit";
import { getArgs, getPositionals } from "../helpers/getArgs";
import { singleshot } from "functools-kit";
import notifyShutdown from "../utils/notifyShutdown";
import getEntry from "../helpers/getEntry";
import cli from "../lib";
import { flush } from "./flush";
import notifyKill, { kill } from "../utils/notifyKill";
import path from "path";
import dotenv from "dotenv";

/** Marker Launcher.run stamps onto globalThis: a launcher schema starts the symbols itself, the walker cannot run next to it */
const LAUNCHER_SYMBOL = Symbol.for("backtest-kit-launcher");

const BEFORE_EXIT_FN = singleshot(async () => {
  process.off("SIGINT", BEFORE_EXIT_FN);

  const [running = null] = await Walker.list();

  if (!running) {
    return;
  }

  notifyShutdown();
  notifyKill();

  const { walkerName, symbol, status } = running;

  if (status === "fulfilled") {
    return;
  }

  Walker.stop(symbol, { walkerName });
});

export const listenGracefulShutdown = singleshot(() => {
  process.on("SIGINT", BEFORE_EXIT_FN);
});

export const main = async () => {
  if (!getEntry(import.meta.url)) {
    return;
  }
  const { values } = getArgs();
  if (!values.walker) {
    return;
  }
  if (values.entry) {
    return;
  }

  // load the project before the run: a Launcher.run in the loader config sets the marker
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

  // the walker starts the strategies itself: a launcher would start them a second time
  if (globalThis[LAUNCHER_SYMBOL]) {
    console.error(
      "Launcher.run is not supported with --walker: the walker starts the strategies itself",
    );
    kill(1);
    return;
  }
  if (!values.noFlush) {
    for (const entryPoint of getPositionals()) {
      await flush(entryPoint);
    }
  }
  listenGracefulShutdown();
  await cli.walkerMainService.connect();
};

main();

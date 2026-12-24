import cli from "../lib";

import * as backtest from "../main/backtest";
import * as paper from "../main/paper";
import * as live from "../main/live";
import { kill } from "../utils/notifyKill";
import path from "path";
import dotenv from "dotenv";

/** Marker for Launcher.run in the loader config: run() starts its own single symbol, the launcher returns without starting anything */
const TOOLING_SYMBOL = Symbol.for("backtest-kit-tooling");

type PayloadBacktest = Parameters<typeof cli.backtestMainService.run>[0];
type PayloadPaper = Parameters<typeof cli.paperMainService.run>[0];
type PayloadLive = Parameters<typeof cli.liveMainService.run>[0];

type Mode = "backtest" | "live" | "paper";

type Args =
  | Partial<PayloadBacktest>
  | Partial<PayloadPaper>
  | Partial<PayloadLive>;

let _is_started = false;

export async function run(mode: Mode, args: Args) {
  if (cli.resolveService.getIsLaunched()) {
    throw new Error("Entry point is already attached. Multiple entry points are not allowed.");
  }
  {
    if (_is_started) {
        throw new Error("Should be called only once");
    }
    _is_started = true;
  }

  Object.assign(globalThis, { [TOOLING_SYMBOL]: 1 });

  // the services do not load the project themselves: .env, setup.config, then loader.config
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

  if (mode === "backtest") {
    await cli.backtestMainService.run(<PayloadBacktest>args);
    backtest.listenGracefulShutdown();
    return;
  }
  if (mode === "paper") {
    await cli.paperMainService.run(<PayloadPaper>args);
    paper.listenGracefulShutdown();
    return;
  }
  if (mode === "live") {
    await cli.liveMainService.run(<PayloadLive>args);
    live.listenGracefulShutdown();
    return;
  }
  throw new Error(`Invalid mode: ${mode}`);
}

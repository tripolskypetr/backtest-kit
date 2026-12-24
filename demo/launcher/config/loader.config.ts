import { Launcher, setConfig } from "backtest-kit";

// Candle intervals warmed before a backtest launcher starts (also read by --backtest / --walker without
// a launcher). ["1m"] is the framework default; list more here, or pass --cacheInterval for one run.
setConfig({
  CC_CANDLE_CACHE_INTERVAL_LIST: ["1m"],
});

// One call for every mode. The CLI loads this file, sees the launcher and takes the --entry way by itself:
// --backtest picks the backtest launcher of main_strategy.ts, --paper the paper one.
Launcher.run();

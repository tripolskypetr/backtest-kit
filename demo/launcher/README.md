---
title: other/launcher/readme
group: other/launcher
---

# Launcher Demo

> Link to [the source code](https://github.com/tripolskypetr/backtest-kit/tree/master/demo/launcher)

A CLI project driven by `Launcher.run()` from `config/loader.config.ts`. One strategy file registers two launcher schemas — a backtest one over five symbols and a paper one over two — and the CLI mode flag picks which schema runs. There is no `--entry` in the scripts: the CLI loads the loader config, sees the launcher and takes the entry flow by itself.

## Purpose

This project exists for the concrete checks below.

### 1. One command for a portfolio

`npm run start:backtest` replays five symbols over the frame window, one `Backtest.background` per symbol, with the candle cache warmed first. No `--symbol`, no `--entry`: the launcher schema owns the symbol list, the CLI only names the mode.

### 2. The mode flag picks the schema

`--backtest` resolves `backtest_launcher`, `--paper` resolves `paper_launcher`. Without a mode flag the first registered launcher wins, as it always did. With a flag and no schema of that mode the run fails fast instead of starting the wrong pipeline:

```
Launcher Error: no launcherName given and no launcher is registered for mode=live source=LauncherUtils.run
```

### 3. One symbol out of the list

`--symbol ETHUSDT` runs that one symbol through the launcher instead of the schema's list. The symbol is not checked against the list, so a coin outside the schema can be tried without editing it.

### 4. The cache under control

The warm-up intervals come from `CC_CANDLE_CACHE_INTERVAL_LIST` (`["1m"]` by default, set in `config/loader.config.ts` via `setConfig`). `--cacheInterval "1m, 15m"` overrides the list for one run; `--noCache` skips the warm-up altogether, over both the schema's `cache: true` and the config default.

## Project Structure

```
demo/launcher/
├── config/
│   └── loader.config.ts        # setConfig + Launcher.run()
├── content/
│   └── main_strategy.ts        # Bracket strategy + backtest and paper launcher schemas
├── modules/
│   ├── backtest.module.ts      # CCXT Binance exchange + frame (first three days of January 2026)
│   └── paper.module.ts         # CCXT Binance exchange with the live order book
├── package.json                # Scripts and @backtest-kit/cli dependency
└── README.md                   # This file
```

The exchange schema (CCXT Binance spot) is the same in both modules; the backtest module adds the frame.

## Installation

```bash
cd demo/launcher
npm install
```

## Running

The strategy file is passed as a positional argument; the mode flag selects both the `./modules/<mode>.module.ts` the CLI loads and the launcher schema the run resolves.

```bash
# Backtest — five symbols, 1m cache warmed, no --entry needed
npm run start:backtest

# Backtest — --symbol ETHUSDT: one symbol through the launcher
npm run start:backtest:symbol

# Backtest — --cacheInterval "1m, 15m": warm two intervals instead of the configured list
npm run start:backtest:intervals

# Backtest — --noCache: skip the warm-up over cache: true
npm run start:backtest:nocache

# Paper — paper_launcher on BTCUSDT and ETHUSDT, dashboard at http://localhost:60050
npm run start:paper
```

Candles come from Binance spot via CCXT. The first backtest downloads and caches them under `content/dump/data/candle`; later runs read the cache and print `checkCandles: OK` per symbol.

Output of `npm run start:backtest` (first run, cache cold):

```
Running /…/demo/launcher/content/main_strategy.ts
Checking candles cache for BTCUSDT 1m from Thu Jan 01 2026 … to Sun Jan 04 2026 …
Caching candles for BTCUSDT 1m from Thu Jan 01 2026 … to Sun Jan 04 2026 …
checkCandles: OK 4319 candles BTCUSDT 1m
Checking candles cache for ETHUSDT 1m …
checkCandles: OK 4319 candles ETHUSDT 1m
… SOLUSDT, BNBUSDT, XRPUSDT the same way …
Position opened { symbol: 'BTCUSDT', position: 'long', priceOpen: …, priceTakeProfit: …, priceStopLoss: …, currentPrice: … }
Position closed { symbol: 'BTCUSDT', … }
…
Backtest trading finished
```

What the other scripts change against it, measured on the same cache:

| Script                      | Cache lines                         | Symbols traded | Time |
|-----------------------------|-------------------------------------|----------------|------|
| `start:backtest`            | 1m per symbol (5 downloads)         | 5              | 20 s |
| `start:backtest:symbol`     | 1m for ETHUSDT only                 | ETHUSDT        | 2 s  |
| `start:backtest:nocache`    | none                                | 5              | 3 s  |
| `start:backtest:intervals`  | 1m and 15m per symbol               | 5              | 12 s |
| `start:paper`               | none (live pipeline, runs until stopped) | BTCUSDT, ETHUSDT | — |

## How the Run Is Wired

1. The `--backtest` handler loads `.env`, `config/setup.config` (absent here) and `config/loader.config.ts`. `Launcher.run()` marks the process as launcher-driven.
2. The handler sees the mark and steps aside; the entry flow takes over exactly as if `--entry` had been passed: `modules/backtest.module.ts` is loaded, then `content/main_strategy.ts`, which registers the strategy and the two launchers.
3. The launcher wakes up once the entry is attached, picks the schema by the mode flag, resolves the single registered strategy, exchange and frame, warms the cache and starts `Backtest.background` for every symbol of the list (or for the one `--symbol`).
4. `Backtest trading finished` is printed when every symbol is done.

The CLI and the core talk through `Symbol.for` markers on `globalThis` (`backtest-kit-launcher`, `backtest-kit-mode-*`, `backtest-kit-ticker`, `backtest-kit-cache-interval`, `backtest-kit-no-cache`), so a project needs no glue code: a `Launcher.run()` in the loader config is the whole contract.

## Flags with a Launcher

| Flag                          | Effect                                                              |
|-------------------------------|---------------------------------------------------------------------|
| `--backtest` / `--paper` / `--live` | Picks the launcher schema of that mode                        |
| `--symbol <X>`                | Runs `X` alone through the launcher, list ignored                   |
| `--cacheInterval "1m, 15m"`   | Warm-up intervals for this run, over `CC_CANDLE_CACHE_INTERVAL_LIST` |
| `--noCache`                   | No warm-up, over the schema's `cache` and the config default        |
| `--entry`                     | Optional: the launcher switches the CLI to the entry flow by itself |
| `--walker`                    | Refused: the walker starts the strategies itself                    |

## License

MIT © [tripolskypetr](https://github.com/tripolskypetr)

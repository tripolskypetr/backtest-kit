<img src="https://github.com/tripolskypetr/backtest-kit/raw/refs/heads/master/assets/square_compasses.svg" height="45px" align="right">

# 📊 BTCUSDT and ETHUSDT December 2026 · Late news backtest

The BTC article in this sample was published at 19:47 UTC. The recorder first saw it at 20:55:52.
A backtest using publication time alone could have opened at 19:48, 68 minutes early.

**Strategy** `dec_2026_strategy` | **Exchange** `dec_2026_synthetic` | **Frame** `dec_2026_frame`

## 🚀 Quick Start

From `example/`, run `npm ci` once. Both commands below run offline without an API key.

```bash
npm start -- --backtest --symbol BTCUSDT --noCache ./content/dec_2026.strategy/dec_2026.strategy.ts
npm start -- --backtest --symbol ETHUSDT --noCache ./content/dec_2026.strategy/dec_2026.strategy.ts
```

The CLI prints a report for each run. Both read the same three synthetic records in
`assets/observations.jsonl`. No exchange connection or news request is needed.

## 🧭 How it works

1. Keep the first snapshot of each article per symbol. A later revision cannot change its original receipt time.
2. Both publication and local receipt must precede the bar. A receipt at exactly 20:57:00 becomes eligible at 20:58.
3. Group articles by story ID per symbol. A second publisher covering the BTC story at 21:03 produces no new entry. ETH can still react to the same story on its own clock.
4. Open one long position on the first eligible minute. Stories arriving together share one entry. A signal missed while a position is open expires. Each trade has a five-minute timeout and a 2% stop and target.

## 📉 Price Context

The exchange module generates flat synthetic candles with open and close at 100, a high of 100.1 and a low of 99.9. The frame starts 90 minutes before the first eligible bar and ends ten minutes after the last observation becomes eligible.

## ✨ Performance Summary

| Metric | BTCUSDT | ETHUSDT |
|---|---:|---:|
| Closed trades | 1 | 1 |
| Net PNL | **−0.40%** | **−0.40%** |
| Win rate | 0% | 0% |
| Sharpe ratio | N/A | N/A |

## 📋 Trade Log

| December 18, UTC | Received | Entry | Exit | Direction | Open | Close | Net PNL | Reason |
|---|---|---|---|---|---:|---:|---:|---|
| BTCUSDT | 20:55:52 | 20:56 | 21:01 | Long | 100 | 100 | −0.40% | Time expired |
| ETHUSDT | 20:57:00 | 20:58 | 21:03 | Long | 100 | 100 | −0.40% | Time expired |

## ⚠️ Reading the result

Each run allocates 100 units to one trade. With flat candles, fees and slippage account for the entire loss.
The useful checks here are the entry times and the absence of a second BTC trade. These fixtures say nothing about returns on real markets.

## 🌍 Environment

To collect your own observations, set `ALPHAI_API_KEY` in your shell using your own [AlphAI key](https://alphai.io/developers).
Run the following from `example/` in a POSIX shell.

```bash
node ./content/dec_2026.strategy/scripts/download_dataset.mjs
LOCAL_NEWS=1 npm start -- --backtest --symbol BTCUSDT --noCache ./content/dec_2026.strategy/dec_2026.strategy.ts
```

Each invocation requests one page of up to 20 articles per symbol, BTC-USD and ETH-USD.
The script timestamps each response after reading it, then appends article and story IDs, symbol and timestamps to the ignored `local/observations.jsonl`. If the second request fails, the first page stays on disk. A symbol with no observations has no entries. If both pages are empty, the script exits with status 1 and leaves any prior capture alone.

Repeat the download over time to build a sample. The initial page may contain old articles that all become visible together. A single page can miss stories between polls. The frame follows the file, so a new capture works beyond December. Leave `LOCAL_NEWS` unset to replay the committed sample again.

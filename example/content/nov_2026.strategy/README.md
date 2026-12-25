<img src="https://github.com/tripolskypetr/backtest-kit/raw/refs/heads/master/assets/square_compasses.svg" height="45px" align="right">

# 📊 BTCUSDT November 2026 — Crowd Sentiment Backtest

> The February news example with a different signal source: instead of an LLM reading headlines, the signal is the daily crowd sentiment index for BTC from the [AssetFeed API](https://assetfeed.com/market-data/api?utm_source=github&utm_medium=pr&utm_campaign=integrations&utm_content=backtest-kit). Entries, exits and risk settings are the same as in `feb_2026.strategy`.

**Strategy:** `nov_2026_strategy` | **Exchange:** `ccxt-exchange` | **Frame:** `nov_2026_frame`

## 🚀 Quick Start

```bash
npm start -- --backtest --symbol BTCUSDT ./content/nov_2026.strategy/nov_2026.strategy.ts
```

No API key and no LLM are needed to run the backtest: the November data is committed in `assets/btc-crowd.2026-11.json`.

To run it on newer data, fetch it with your AssetFeed key. From the `example` folder:

```bash
ASSETFEED_API_KEY=your_key_here node content/nov_2026.strategy/scripts/fetch-crowd.mjs
```

The script asks for the last 7 days and saves them to `assets/btc-crowd.json`, which git ignores. The latest day can be the day before yesterday. If your key includes a longer history, set `ASSETFEED_DAYS` to 14, 30, 90, 180 or 365. When a request is refused, the script says why and leaves the saved file as it was.

While `assets/btc-crowd.json` exists, the backtest reads it instead of the November file, and the dates follow it. With 7 days that is only a few days of trading, and it may open no trade at all. Delete the file to go back to November.

## 🧭 How it works

1. AssetFeed publishes two daily series for BTC: how many posts mention it (`mentions`) and a sentiment index from 0 (very bearish) to 100 (very bullish).
2. A UTC day is complete only after it ends, so on day D the strategy uses day D-1 and never today's point (`utils/crowdSignal.ts`).
3. Index ≥ 55 is `bullish` (LONG), index ≤ 45 is `bearish` (SHORT), anything between is `neutral` (wait). The thresholds are the symmetric band around 50 and were run once, not tuned.
4. The day counts as `reliable` only if its mentions are at or above the median of the previous 14 days, the same role as `not_reliable` in the February example. Fewer than 3 previous days is never reliable.
5. A new signal needs 24 hours since the previous one. Positions use `Position.moonbag` with a 3% hard stop and exit on a 2.5% trailing take, as in February. A reliable forecast that differs from the open position closes it.

## 📉 Price Context (November 2026)

| Metric | Value |
|---|---|
| Month open | $77,582 |
| Month close | $59,613 |
| Monthly high | ~$81,196 |
| Monthly low | ~$55,130 |
| Net move | **−23.2%** |

## ✨ Performance Summary

| Metric | Value |
|---|---|
| Total trades | 13 |
| Net PNL | **+13.83%** |
| Win rate | **61.5%** (8 / 13) |
| Avg win | +3.51% |
| Avg loss | −2.86% |
| Profit factor | **1.97** |
| Best trade | **+9.84%** (SHORT Nov 19, $63,813 → $57,299) |
| Worst trade | −3.41% (stop-loss) |
| Direction | 13 × SHORT / 0 × LONG |
| Closed by trailing take | 7 |
| Closed by stop-loss | 4 |
| Closed by sentiment change | 1 |
| Still open at month end | 1 |

Each trade allocates $100, PNL is additive (no compounding), same as the February example.

## 📋 Trade Log

| # | Date | Dir | Open | Close | PNL% | Exit | Peak% | Cumulative |
|---|------|-----|-----:|------:|-----:|------|------:|-----------:|
| 1 | Nov 6 | SHORT | $76,026 | $74,744 | **+1.29%** | take | 3.82% | +1.29% |
| 2 | Nov 11 | SHORT | $74,744 | $69,963 | **+6.01%** | take | 8.59% | +7.31% |
| 3 | Nov 13 | SHORT | $69,963 | $64,090 | **+8.02%** | take | 10.73% | +15.33% |
| 4 | Nov 15 | SHORT | $64,090 | $66,013 | **−3.41%** | SL | 0.00% | +11.92% |
| 5 | Nov 16 | SHORT | $64,956 | $63,813 | **+1.36%** | take | 3.88% | +13.28% |
| 6 | Nov 19 | SHORT | $63,813 | $57,299 | **+9.84%** | take | 12.63% | +23.12% |
| 7 | Nov 21 | SHORT | $57,299 | $59,018 | **−3.41%** | SL | 0.00% | +19.71% |
| 8 | Nov 22 | SHORT | $59,169 | $60,944 | **−3.41%** | SL | 0.00% | +16.30% |
| 9 | Nov 23 | SHORT | $61,503 | $63,349 | **−3.41%** | SL | 0.21% | +12.89% |
| 10 | Nov 24 | SHORT | $60,465 | $59,795 | **+0.71%** | flip | 1.41% | +13.60% |
| 11 | Nov 26 | SHORT | $60,507 | $59,890 | **+0.62%** | take | 3.15% | +14.22% |
| 12 | Nov 29 | SHORT | $59,890 | $59,497 | **+0.26%** | take | 2.84% | +14.48% |
| 13 | Nov 30 | SHORT | $59,497 | $59,648 | **−0.65%** | end | 0.00% | +13.83% |

**Exit legend:** `take` — trailing take-profit · `SL` — stop-loss · `flip` — closed because the forecast changed · `end` — still open when the frame ended

## ⚠️ Reading the result

- Every trade is a SHORT, in a month when BTC fell 23%. The crowd index stayed below 45 on almost every day, so the strategy was short most of the month. This shows that the pipeline works end to end, not that crowd sentiment beats the market.
- One month is a single sample. The thresholds were not tuned, but nothing here was tested out of sample either.
- The February example was not rerun on November, so there is no like-for-like comparison with the news version.

## 🌍 Environment

The backtest itself needs nothing. The fetch script reads:

| Variable | Meaning |
|---|---|
| `ASSETFEED_API_KEY` | your key from [assetfeed.com/market-data/api](https://assetfeed.com/market-data/api?utm_source=github&utm_medium=pr&utm_campaign=integrations&utm_content=backtest-kit) |
| `ASSETFEED_DAYS` | days to fetch: 7 (default), 14, 30, 90, 180 or 365, if your key includes them |

## 🧪 Tests

The signal logic and the fetch script have their own unit tests (no network, no key, no engine needed):

```bash
node --test content/nov_2026.strategy/utils/crowdSignal.test.mjs content/nov_2026.strategy/utils/fetchCrowd.test.mjs
```

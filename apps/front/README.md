<img src="https://github.com/tripolskypetr/backtest-kit/raw/refs/heads/master/assets/decart.svg" height="45px" align="right">

# 📊 @backtest-kit/ui2

> The web cockpit for [backtest-kit](https://www.npmjs.com/package/backtest-kit). Point it at a running backtest or live session and get a dashboard you can actually read: where the money is, which signals are open, what the strategy did today, and what it is about to do.

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/backtest-kit-ui-collage.png)

[![Ask DeepWiki](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/deepwiki-badge.svg)](https://deepwiki.com/tripolskypetr/backtest-kit)
[![npm](https://img.shields.io/npm/v/@backtest-kit/ui2.svg?style=flat-square)](https://npmjs.org/package/@backtest-kit/ui2)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue)]()

One screen for the whole life of a strategy — from the first backtest to a live position you need to close by hand at 3 a.m. Dark, dense, keyboard-fast on a desktop; the same screens fit on a phone.

📚 **[Backtest Kit Docs](https://backtest-kit.github.io/documents/article_07_ai_news_trading_signals.html)** | 🌟 **[GitHub](https://github.com/tripolskypetr/backtest-kit)**

> **New here?** The fastest real setup is to clone the [reference implementation](https://github.com/tripolskypetr/backtest-kit/tree/master/example) — a working news-sentiment AI trading system with LLM forecasting, multi-timeframe data, and a documented February 2026 backtest. Start there, not from scratch.

## Run it

```bash
npm install @backtest-kit/ui2 backtest-kit
```

```typescript
import { serve } from "@backtest-kit/ui2";
serve("0.0.0.0", 60050); // → http://localhost:60050
```

That is the whole setup. The dashboard reads everything from the engine you already run; there is nothing to configure and no database to add. It is a drop-in replacement for `@backtest-kit/ui` — same call, same port, new screens.

## Backtest or live — one switch

Every screen works on both datasets. The **Backtest | Live** switch in the header flips the whole dashboard at once, so you compare what the strategy did on history with what it is doing on the exchange right now without hunting for the right tab on every page.

## What you see

### Home

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-home.png)

The engine at a glance: which strategy, exchange and data frame are running, the headline numbers — total PNL, Sharpe, expected yearly returns, max drawdown, average trade duration — and a per-symbol breakdown. Every section of the dashboard is one click away from here.

### Portfolio Overview and Daily PNL

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-daily-pnl.png)

Every closed signal, grouped by symbol: direction, entry, take profit, stop loss, how long it was held and what it made. Filter by symbol, export to JSON, click a row to open the full story of that signal.

The **Daily PNL** view turns the same trades into a calendar: green and red bars for each trading day and a line for the running total. Drawdowns and the recovery back to a new high are visible without reading a single number — and the best day, trading days and won / lost counts sit right above the chart.

### PNL Performance

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-pnl-performance.png)

The KPI board: profit for today, yesterday, the last 7 and 31 days; the won / lost ring; trades per day; success rate per symbol; and the signal table underneath. Download the raw signals or refresh in one click.

### Pending Status and Manual Control

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-pending-status.png)

The live positions. Pick a strategy on the left and see the open signal in full: PNL in percent and dollars, the invested amount, the candle chart with entry, take-profit and stop-loss lines, the dollar-cost-averaging ladder with the effective average price, partial exits, peak profit, max drawdown, and any dividends or staking rewards the position collected.

When the strategy needs a human, **Manual Control** is one button away: open a position, average in, move the stop to breakeven, or close — each through a short guided wizard that shows the symbol and the current price, asks for the amount and a note, warns you once that it fires immediately, and confirms the result. Trading can be paused and resumed from the same panel.

### Notifications

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-notifications.png)

The event feed of every signal: opened, closed, scheduled, partial profit, risk rejections, dividends. Filter by type, scroll as far back as you like, click an event to see its details and the price chart around that moment on 1m, 15m, 1h and 1d candles. The bell in the header shows the latest events wherever you are.

### Price Charts

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-price-charts.png)

Candlesticks for any symbol on 1m, 15m or 1h, with the pending signal drawn on top — entry, take profit, stop loss — and the signal's details one click away. Export the chart as an image.

### Heatmap and Balance

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-heatmap.png)

All your symbols in one table, colored by how each one ranks against the others: total PNL, win rate, profit factor, Sharpe, Sortino, Calmar, max drawdown, expectancy, recovery factor, streaks and trade counts. Spot the symbol that carries the portfolio and the one that drags it down in a second. The **Balance** tab shows the fund itself — capital, deployed and free money, held assets, the balance history and every reserve, release, deposit and withdrawal.

The heatmap exports as markdown, PDF or JSON.

### Markdown Reports

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-markdown-reports.png)

The engine's written analytics, rendered for reading: the backtest or live report plus strategy, breakeven, risk, partial, highest profit, max drawdown, schedule, performance, sync, heat and budget reports — twelve tabs in one window, all loaded at once. Print to PDF, copy the markdown, or take the raw JSON.

### Signal details

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-signal-details.png)

Click any signal anywhere — in the overview, the dashboard, a notification, a chart — and get the same window: the result and the chart with the max drawdown marked, every field of the signal record, its dividends, its notifications, and the price on four timeframes around the entry. Windows stack, so you can jump from a notification to its signal and back.

### System Logs

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-system-logs.png)

The engine's runtime log, newest first, with keyword or regex search, level filters, and a separate **Agent** level for the directives a strategy sends to its AI agent. Export as JSON.

### Dump Explorer

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-dump-explorer.png)

Everything the engine wrote to disk, as a file tree with search. Markdown files render as pages, everything else shows as raw text; any file can be downloaded.

### About & Setup

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-about-setup.png)

Package versions and links, the engine's performance per event type, and the full resolved configuration of the running instance.

## On a phone

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screens/screen-mobile.png)

Every screen above has a phone layout: a drawer menu, a bottom bar for Home, Overview, Status and Alerts, cards instead of wide tables, and full-screen sheets instead of dialogs. Checking a live position or closing it by hand works from a pocket.

---

Built with React 18, Mantine and TradingView Lightweight Charts. Issues and ideas — [GitHub](https://github.com/tripolskypetr/backtest-kit).

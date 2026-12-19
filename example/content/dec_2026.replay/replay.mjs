import { readFile } from "node:fs/promises";
import { addExchangeSchema, addFrameSchema, addStrategySchema, Backtest, Position } from "backtest-kit";
import { firstBars, minute, tickers } from "./observations.mjs";

const [, , market = "BTCUSDT", file = new URL("./sample.jsonl", import.meta.url)] = process.argv;
const rows = (await readFile(file, "utf8")).trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const bars = firstBars(rows, market);
if (!tickers.has(market) || !bars.size) throw Error("No observations for " + market);

const exchangeName = "synthetic";
const strategyName = "dec_2026_strategy";
const frameName = "dec_2026_frame";
addExchangeSchema({
  exchangeName,
  getCandles: async (_symbol, _interval, since, limit) =>
    Array.from({ length: limit }, (_, i) => ({
      timestamp: since.getTime() + i * minute,
      open: 100, close: 100, high: 100.1, low: 99.9, volume: 1,
    })),
  formatPrice: async (_, p) => p.toFixed(2),
  formatQuantity: async (_, q) => q.toFixed(8),
});
addFrameSchema({
  frameName, interval: "1m",
  startDate: new Date(Math.min(...bars) - 60 * minute),
  endDate: new Date(Math.max(...bars) + 10 * minute),
});
addStrategySchema({
  strategyName, interval: "1m",
  getSignal: async (symbol, when, currentPrice) => {
    if (!bars.has(when.getTime())) return null;
    console.log(symbol, when.toISOString(), "first eligible bar");
    return {
      position: "long",
      ...Position.bracket({ position: "long", currentPrice, percentTakeProfit: 2, percentStopLoss: 2 }),
      minuteEstimatedTime: 5, cost: 100,
    };
  },
});

for await (const event of Backtest.run(market, { strategyName, exchangeName, frameName })) {
  console.log(event.action);
}

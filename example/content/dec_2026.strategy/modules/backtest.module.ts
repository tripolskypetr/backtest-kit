import {
  addExchangeSchema,
  addFrameSchema,
  Backtest,
  intervalStepMs,
  listenDoneBacktest,
} from "backtest-kit";
import { firstBar, lastBar, minute } from "../utils/observations";

// Flat synthetic candles isolate the timing of the news signal and round-trip costs.
addExchangeSchema({
  exchangeName: "dec_2026_synthetic",
  getCandles: async (_symbol, interval, since, limit) => {
    const step = intervalStepMs(interval);
    return Array.from({ length: limit }, (_, i) => ({
      timestamp: since.getTime() + i * step,
      open: 100,
      close: 100,
      high: 100.1,
      low: 99.9,
      volume: 1,
    }));
  },
  formatPrice: async (_, price) => price.toFixed(2),
  formatQuantity: async (_, quantity) => quantity.toFixed(8),
});

addFrameSchema({
  frameName: "dec_2026_frame",
  interval: "1m",
  startDate: new Date(firstBar - 90 * minute),
  endDate: new Date(lastBar + 10 * minute),
});

listenDoneBacktest(async (event) => {
  console.log(await Backtest.getReport(event.symbol, event));
});

import { addStrategySchema, Position } from "backtest-kit";
import { hasNewStory } from "./utils/observations";

addStrategySchema({
  strategyName: "dec_2026_strategy",
  interval: "1m",
  getSignal: async (symbol, when, currentPrice) => {
    if (!hasNewStory(symbol, when)) return null;
    return {
      ...Position.bracket({
        position: "long",
        currentPrice,
        percentTakeProfit: 2,
        percentStopLoss: 2,
      }),
      minuteEstimatedTime: 5,
      cost: 100,
      note: "First eligible minute for a new story at " + when.toISOString(),
    };
  },
});

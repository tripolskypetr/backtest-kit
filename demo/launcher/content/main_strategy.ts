import { addLauncherSchema, addStrategySchema, Position } from "backtest-kit";

let idx = 0;

addStrategySchema({
  strategyName: "main_strategy",
  getSignal: async (symbol, when, currentPrice) => {
    idx += 1;
    return {
      ...Position.bracket({
        currentPrice,
        percentTakeProfit: 1,
        percentStopLoss: 1,
        position: idx % 2 === 0 ? "short" : "long",
      }),
      minuteEstimatedTime: 60,
    };
  },
  callbacks: {
    onOpen(symbol, { priceOpen, priceStopLoss, priceTakeProfit, position }, currentPrice) {
      console.log("Position opened", { symbol, position, priceOpen, priceTakeProfit, priceStopLoss, currentPrice });
    },
    onClose(symbol, { priceOpen, priceStopLoss, priceTakeProfit, position }, currentPrice) {
      console.log("Position closed", { symbol, position, priceOpen, priceTakeProfit, priceStopLoss, currentPrice });
    },
  },
});

// The CLI mode flag picks the launcher of that mode: --backtest → backtest_launcher, --paper → paper_launcher.
// strategyName / exchangeName / frameName are omitted: the single registered schema of each kind is used.

addLauncherSchema({
  launcherName: "backtest_launcher",
  backtest: true,
  symbolList: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"],
  // warm the candle cache over the frame window before the instances start; --noCache skips it
  cache: true,
});

addLauncherSchema({
  launcherName: "paper_launcher",
  paper: true,
  symbolList: ["BTCUSDT", "ETHUSDT"],
});

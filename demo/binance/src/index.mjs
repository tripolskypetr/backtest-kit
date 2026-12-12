import { addExchangeSchema, Exchange, roundTicks } from "backtest-kit";
import { singleshot } from "functools-kit";
import { MainClient } from "binance";

// Public spot endpoints only, so no API keys are needed.
const client = new MainClient({ beautifyResponses: true });

// Load spot exchange info once and keep tick and step sizes per symbol.
const getFilters = singleshot(async () => {
  const info = await client.getExchangeInfo();
  const filters = new Map();
  for (const s of info.symbols) {
    const price = s.filters.find((f) => f.filterType === "PRICE_FILTER");
    const lot = s.filters.find((f) => f.filterType === "LOT_SIZE");
    filters.set(s.symbol, {
      tickSize: Number(price?.tickSize),
      stepSize: Number(lot?.stepSize),
    });
  }
  return filters;
});

const getSymbolFilters = async (symbol) => {
  const filters = (await getFilters()).get(symbol);
  if (!filters) {
    throw new Error(`Unknown Binance spot symbol: ${symbol}`);
  }
  return filters;
};

addExchangeSchema({
  exchangeName: "binance-exchange",
  getCandles: async (symbol, interval, since, limit) => {
    const klines = await client.getKlines({
      symbol,
      interval,
      startTime: since.getTime(),
      limit,
    });
    return klines.map(([timestamp, open, high, low, close, volume]) => ({
      timestamp,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    }));
  },
  formatPrice: async (symbol, price) => {
    const { tickSize } = await getSymbolFilters(symbol);
    return roundTicks(price, tickSize);
  },
  formatQuantity: async (symbol, quantity) => {
    const { stepSize } = await getSymbolFilters(symbol);
    return roundTicks(quantity, stepSize);
  },
  getOrderBook: async (symbol, depth, from, to, backtest) => {
    if (backtest) {
      throw new Error("Order book not supported in backtest for this schema, implement snapshot replay");
    }
    const book = await client.getOrderBook({ symbol, limit: depth });
    const toLevels = (levels) =>
      levels.map(([price, quantity]) => ({ price: String(price), quantity: String(quantity) }));
    return { symbol, asks: toLevels(book.asks), bids: toLevels(book.bids) };
  },
  getAggregatedTrades: async (symbol, from, to) => {
    const trades = await client.getAggregateTrades({
      symbol,
      startTime: from.getTime(),
      endTime: to.getTime(),
      limit: 1000,
    });
    return trades.map((t) => ({
      id: String(t.a),
      price: Number(t.p),
      qty: Number(t.q),
      timestamp: t.T,
      isBuyerMaker: t.m,
    }));
  },
});

const context = { exchangeName: "binance-exchange" };

const candles = await Exchange.getCandles("BTCUSDT", "15m", 4, context);
console.log("last 15m close:", candles.at(-1).close);

console.log("price 46123.456789 ->", await Exchange.formatPrice("BTCUSDT", 46123.456789, context));
console.log("qty 0.123456789 ->", await Exchange.formatQuantity("BTCUSDT", 0.123456789, context));

const book = await Exchange.getOrderBook("BTCUSDT", context, 5);
console.log("best bid / ask:", book.bids[0].price, "/", book.asks[0].price);

const trades = await Exchange.getAggregatedTrades("BTCUSDT", context, 50);
console.log("aggregated trades:", trades.length);

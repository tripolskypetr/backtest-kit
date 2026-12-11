import { memoize, ttl } from "functools-kit";
import { MainClient, SymbolPrice } from "binance";
import { getPriceMap } from "../utils/getPriceMap";
import { roundTicks } from "../utils/roundTicks";
import { get } from "lodash-es";

const PRICE_UPDATE_MS = 30_000;

const getExchangeInfo = memoize(
  ([symbol, filterType]) => `${symbol}-${filterType}`,
  async (symbol: string, filterType = "LOT_SIZE", binance: MainClient) => {
    const exchangeInfo = await binance.getExchangeInfo();
    const lotSizes = Object.values(exchangeInfo.symbols)
      .map(({ symbol, filters }): [string, any] => [
        symbol,
        filters.find((f: any) => f.filterType === filterType),
      ])
      .reduce<any>((acm, [k, v]) => ({ ...acm, [k]: v }), {});
    const { stepSize, tickSize, minQty } = lotSizes[symbol];
    return {
      stepSize,
      tickSize,
      minQty,
    };
  }
);

const getTickerInfo = ttl(
  async (binance: MainClient) => {
    const ticker = await getPriceMap(binance);
    return ticker;
  },
  {
    timeout: PRICE_UPDATE_MS,
  }
);

const formatPrice = async (symbol: string, price: number, binance: MainClient) => {
  const { tickSize } = await getExchangeInfo(symbol, "PRICE_FILTER", binance);
  return roundTicks(price, tickSize);
};

const getBinancePrice = async (symbol: string, binance: MainClient) => {
  const { price } = (await binance.getSymbolPriceTicker({ symbol })) as SymbolPrice;
  return price;
};

const getTickerPrice = async (symbol: string, binance: MainClient) => {
    const ticker = await getTickerInfo(binance);
    const price = get(ticker, symbol);
    return parseFloat(price);
};

const getPrice = async (symbol: string, binance: MainClient) => {
  const { price } = await binance.getAvgPrice({ symbol });
  return Number(price);
};

interface IParams {
  symbol: string;
}

export const FETCH_PRICE_FN = async ({ symbol }: IParams, binance: MainClient) => {
  const averagePrice = await getPrice(symbol, binance);
  const tickPrice = await formatPrice(symbol, averagePrice, binance);
  return Number(tickPrice);
};

export default FETCH_PRICE_FN;

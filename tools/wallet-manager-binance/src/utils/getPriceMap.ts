import { MainClient, SymbolPrice } from "binance";

export const getPriceMap = async (
  binance: MainClient
): Promise<Record<string, string>> => {
  const prices = (await binance.getSymbolPriceTicker()) as SymbolPrice[];
  return Object.fromEntries(prices.map(({ symbol, price }) => [symbol, String(price)]));
};

export default getPriceMap;

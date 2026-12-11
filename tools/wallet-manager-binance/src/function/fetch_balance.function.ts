import { MainClient } from "binance";
import { getPriceMap } from "../utils/getPriceMap";

const SYMBOL_LIST = [
  "BTCUSDT",
  "POLUSDT",
  "ZECUSDT",
  "HYPEUSDT",
  "DOGEUSDT",
  "SOLUSDT",
  "PENGUUSDT",
  "TRXUSDT",
  "HBARUSDT",
  "NEARUSDT",
  "FARTCOINUSDT",
  "ETHUSDT",
  "PUMPUSDT",
];

const balance = async (coinList: string[], binance: MainClient) => {
  const { balances } = await binance.getAccountInformation();
  const result = {};
  for (const coinName of coinList) {
    const item = balances.find(({ asset }) => asset === coinName);
    result[coinName] = 0;
    result[coinName] += Number(item?.free) || 0;
    result[coinName] += Number(item?.locked) || 0;
  }
  return result;
};

export const FETCH_BALANCE_FN = async (binance: MainClient) => {
  const coinList = SYMBOL_LIST.map((symbol) => symbol.split("USDT").join(""));
  const registry = await balance(coinList, binance);
  const prices = await getPriceMap(binance);
  const result: Record<
    string,
    {
      usdt: number;
      quantity: number;
    }
  > = {};
  for (const coinName of coinList) {
    const symbol = `${coinName}USDT`;
    const quantity = registry[coinName] || 0;
    const price = Number(prices[symbol]) || 0;
    result[coinName] = {
      quantity,
      usdt: quantity * price,
    };
  }
  return result;
};

export default FETCH_BALANCE_FN;

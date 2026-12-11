import { MainClient } from "binance";

export const FETCH_FIAT_FN = async (binance: MainClient): Promise<number> => {
  const account = await binance.getAccountInformation();
  const usdtBalance = account.balances.find((balance) => balance.asset === "USDT");

  if (!usdtBalance) {
    return 0;
  }

  return Number(usdtBalance.free) + Number(usdtBalance.locked);
};

export default FETCH_FIAT_FN;
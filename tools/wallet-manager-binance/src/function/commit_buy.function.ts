import { memoize, sleep } from "functools-kit";
import { MainClient, OrderResponseFull, SpotOrder } from "binance";
import { roundTicks } from "../utils/roundTicks";
import { usdToCoins } from "../utils/usdToCoins";

const TRADE_BUY_LOWER_PERCENT = 1.001;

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

const getBalance = async (binance: MainClient) => {
  const account = await binance.getAccountInformation();
  const usdtBalance = account.balances.find(
    (balance) => balance.asset === "USDT"
  );
  if (!usdtBalance) {
    return 0;
  }
  return Number(usdtBalance.free);
};

const formatQuantity = async (
  symbol: string,
  quantity: number,
  binance: MainClient
) => {
  const { stepSize } = await getExchangeInfo(symbol, "LOT_SIZE", binance);
  return roundTicks(quantity, stepSize);
};

const formatPrice = async (symbol: string, price: number, binance: MainClient) => {
  const { tickSize } = await getExchangeInfo(symbol, "PRICE_FILTER", binance);
  return roundTicks(price, tickSize);
};

const getAveragePrice = (order: SpotOrder | OrderResponseFull, fallbackPrice: number) => {
  const fallback = { price: fallbackPrice };
  const { fills = [fallback] } = order as Partial<OrderResponseFull>;
  const price = fills.reduce((acm, { price }) => acm + Number(price), 0);
  return price / fills.length;
};

interface IParams {
  amountUSDT: number;
  averagePrice: number;
  symbol: string;
}

export const COMMIT_BUY_FN = async (
  { amountUSDT, averagePrice, symbol }: IParams,
  binance: MainClient
) => {
  const { length: hasOrders } = await binance.getOpenOrders({ symbol });
  if (hasOrders) {
    return 0;
  }

  const balance = await getBalance(binance);

  if (balance < amountUSDT) {
    return 0;
  }

  const orderPrice = await formatPrice(
    symbol,
    averagePrice * TRADE_BUY_LOWER_PERCENT,
    binance
  );

  const quantity = await formatQuantity(
    symbol,
    usdToCoins(amountUSDT, averagePrice),
    binance
  );

  const order = await binance.submitNewOrder({
    symbol,
    side: "BUY",
    type: "LIMIT",
    timeInForce: "GTC",
    quantity: Number(quantity),
    price: Number(orderPrice),
    newOrderRespType: "FULL",
  });

  const { orderId, status } = order;

  if (status === "FILLED") {
    return getAveragePrice(order, Number(orderPrice));
  } else {
    let isNotClosed = true;
    let lastStatus: SpotOrder | OrderResponseFull = null;
    for (let i = 0; i !== 10; i++) {
      await sleep(10_000);
      lastStatus = await binance.getOrder({ symbol, orderId });
      if (lastStatus.status === "FILLED") {
        isNotClosed = false;
        break;
      }
    }
    if (isNotClosed) {
      await binance.cancelOrder({ symbol, orderId });
      const orderQty = await formatQuantity(
        symbol,
        Number(quantity) - Number(lastStatus?.executedQty || 0),
        binance
      );
      lastStatus = await binance.submitNewOrder({
        symbol,
        side: "BUY",
        type: "MARKET",
        quantity: Number(orderQty),
        newOrderRespType: "FULL",
      });
      return getAveragePrice(lastStatus, Number(orderPrice));
    } else {
      return getAveragePrice(lastStatus, Number(orderPrice));
    }
  }
};

export default COMMIT_BUY_FN;

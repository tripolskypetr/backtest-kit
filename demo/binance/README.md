---
title: other/binance/readme
group: other/binance
---

# Binance Exchange Schema Demo

> Link to [the source code](https://github.com/tripolskypetr/backtest-kit/tree/master/demo/binance)

An `addExchangeSchema` for Binance spot built on the [`binance`](https://www.npmjs.com/package/binance) package (`MainClient`). It covers candles, tick and step aware price and quantity formatting, the live order book and aggregated trades. It only uses public endpoints, so it runs without API keys.

## What it shows

- **Candles** from `getKlines`, mapped to the `ICandleData` shape.
- **Price and quantity formatting** from the `PRICE_FILTER` and `LOT_SIZE` filters in `getExchangeInfo`, loaded once with `singleshot` and rounded with `roundTicks`.
- **Order book** from `getOrderBook` in live mode. In backtest it throws, the same as the default schema (implement snapshot replay if you need it).
- **Aggregated trades** from `getAggregateTrades`.

## Run it

```bash
cd demo/binance
npm install
npm start
```

Registers the schema, then runs a smoke test on BTCUSDT: last 15m close, formatted price and quantity, best bid and ask, and the number of aggregated trades returned.

```
last 15m close: 47553.36
price 46123.456789 -> 46123.46
qty 0.123456789 -> 0.12346
best bid / ask: 47618.75 / 47618.76
aggregated trades: 50
```

## Using it in a strategy

Point any strategy at the schema by name:

```javascript
Backtest.background("BTCUSDT", {
  strategyName: "test_strategy",
  exchangeName: "binance-exchange",
  frameName: "test_frame",
});
```

For live trading with private endpoints, create the client with an API key and secret. Lock the key to your server's IP addresses and give it only the permissions the strategy needs (no withdrawal permission).

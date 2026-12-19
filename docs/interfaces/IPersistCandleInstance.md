---
title: docs/interface/IPersistCandleInstance
group: docs
---

# IPersistCandleInstance

Per-context candle cache persistence instance interface.
Scoped to a specific (symbol, interval, exchangeName) triple.

Each candle is keyed by its timestamp inside the context-scoped storage.
`readCandlesData` returns `null` when ANY of the expected timestamps is
missing (cache miss), so the caller can refetch from the exchange.

Custom adapters should implement this interface to override the default
file-based candle cache behavior.

## Methods

### waitForInit

```ts
waitForInit: (initial: boolean) => Promise<void>
```

Initialize storage for this candle context.

### readCandlesData

```ts
readCandlesData: (limit: number, sinceTimestamp: number, untilTimestamp: number) => Promise<ICandleData[]>
```

Read cached candles for the requested time window.
Returns null if any candle in the window is missing (cache miss).

### writeCandlesData

```ts
writeCandlesData: (candles: ICandleData[]) => Promise<void>
```

Write candles to cache.
Implementations may skip incomplete candles (closeTime &gt; now) and
existing keys to avoid overwriting fully closed candles.

### listCandlesData

```ts
listCandlesData: (sinceTimestamp: number, untilTimestamp: number) => AsyncGenerator<ICandleData, any, any>
```

Stream every cached candle whose open timestamp lies in
`[sinceTimestamp, untilTimestamp)`, in ascending timestamp order.
MUST be an async iterator: the range can span years of 1m candles and
is never materialized as a whole. Gaps are simply not yielded — the
caller (`_checkFsCandles`) detects them from consecutive timestamps.

### dispose

```ts
dispose: () => void
```

Release any resources held by this instance (open file handles,
connections). Called by PersistCandleUtils on `clear()`, on adapter
switch and on shutdown. Default implementations may treat this as a no-op.

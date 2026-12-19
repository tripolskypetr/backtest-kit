---
title: docs/class/PersistCandleUtils
group: docs
---

# PersistCandleUtils

Utility class for managing candles cache persistence.

Features:
- Default backend is the JSONL journal (PersistCandleJsonlInstance): one
  append-only file per (exchange, symbol, interval) with an in-memory
  `timestamp -&gt; byte range` index. `useJson()` switches to the per-candle
  file layout (PersistCandleInstance), `useJsonl()` switches back
- Memoized instance per (symbol, interval, exchange) triple; instances hold
  open handles, so `clear()` and adapter switches dispose them first
- Cache validation: a window is served only when every expected timestamp
  is present, otherwise null so the caller refetches
- `listCandlesData` streams a cached range in ascending order as an async
  iterator (used by `_checkFsCandles` for alignment and gap checks)

Used by ClientExchange for candle data caching.

## Constructor

```ts
constructor();
```

## Properties

### PersistCandleInstanceCtor

```ts
PersistCandleInstanceCtor: any
```

Constructor used to create per-context candle cache instances.
Replaceable via usePersistCandleAdapter() / useJsonl() / useJson() / useDummy().

### getCandlesStorage

```ts
getCandlesStorage: any
```

Memoized factory creating one IPersistCandleInstance per (symbol, interval, exchange) triple.

### disposeInstances

```ts
disposeInstances: any
```

Disposes every memoized instance (closes journal handles). Runs before the
memo cache is dropped so no file handle outlives its instance.

### readCandlesData

```ts
readCandlesData: (symbol: string, interval: CandleInterval, exchangeName: string, limit: number, sinceTimestamp: number, untilTimestamp: number) => Promise<ICandleData[]>
```

Reads cached candles for the given context and time window.
Lazily initializes the instance on first access.

### writeCandlesData

```ts
writeCandlesData: (candles: ICandleData[], symbol: string, interval: CandleInterval, exchangeName: string) => Promise<void>
```

Writes candles to cache for the given context.
Lazily initializes the instance on first access.

## Methods

### usePersistCandleAdapter

```ts
usePersistCandleAdapter(Ctor: TPersistCandleInstanceCtor): void;
```

Registers a custom IPersistCandleInstance constructor.
Disposes the current instances and clears the memoization cache so
subsequent calls use the new adapter.

### listCandlesData

```ts
listCandlesData(symbol: string, interval: CandleInterval, exchangeName: ExchangeName, sinceTimestamp: number, untilTimestamp: number): AsyncGenerator<CandleData>;
```

Streams cached candles in `[sinceTimestamp, untilTimestamp)` for the given
context, in ascending order, one candle at a time. The range is never
materialized: a multi-year check walks the cache batch by batch.
Lazily initializes the instance on first access.

### clear

```ts
clear(): void;
```

Disposes the memoized instances and clears the cache.
Call when process.cwd() changes between strategy iterations.

### useJson

```ts
useJson(): void;
```

Switches to the per-candle file layout (PersistCandleInstance).

### useJsonl

```ts
useJsonl(): void;
```

Switches to the default JSONL journal (PersistCandleJsonlInstance).

### useDummy

```ts
useDummy(): void;
```

Switches to PersistCandleDummyInstance (always returns null on read, discards writes).

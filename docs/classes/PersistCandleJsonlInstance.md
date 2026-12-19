---
title: docs/class/PersistCandleJsonlInstance
group: docs
---

# PersistCandleJsonlInstance

Implements `IPersistCandleInstance`

Default (JSONL) implementation of IPersistCandleInstance.

One journal per (exchangeName, symbol, interval) at
`./dump/data/candle/&lt;exchangeName&gt;/&lt;symbol&gt;/&lt;interval&gt;.jsonl`, one candle per
line. Candles are immutable and keyed by open timestamp, which makes them the
ideal append-only payload: a timestamp is written once, never rewritten.

Features:
- `waitForInit` streams the journal once; RAM holds `timestamp -> byte range`
  plus an ascending timestamp array for ordered range listings — never the
  candles themselves
- The append stream opened at init stays open for the instance lifetime;
  `writeCandlesData` skips incomplete candles (closeTime > now) and known
  timestamps, then appends the rest as one chunk
- `readCandlesData` resolves the whole window from the index first (null on
  ANY missing timestamp, so the caller refetches) and then reads the records
  with coalesced offset reads — a contiguous 1000-candle window is one syscall
- `listCandlesData` yields candles in ascending order, batch by batch, so a
  multi-year range never sits in memory at once
- Nothing is deleted from the journal; an unreadable line is reported and
  treated as a cache miss for its timestamp

## Constructor

```ts
constructor(symbol: string, interval: CandleInterval, exchangeName: string);
```

## Properties

### symbol

```ts
symbol: string
```

### interval

```ts
interval: CandleInterval
```

### exchangeName

```ts
exchangeName: string
```

### _storage

```ts
_storage: any
```

Underlying journal scoped to this context

### _timestamps

```ts
_timestamps: any
```

Cached open timestamps in ascending order: the ordered view of the journal index

### _waitForInit

```ts
_waitForInit: any
```

Singleshot initialization: builds the journal index, then derives the
ascending timestamp array from it with one sort.

## Methods

### waitForInit

```ts
waitForInit(_initial: boolean): Promise<void>;
```

Initializes the journal and the ordered timestamp index.

### readCandlesData

```ts
readCandlesData(limit: number, sinceTimestamp: number, _untilTimestamp: number): Promise<CandleData[] | null>;
```

Reads cached candles for the requested window. Every expected timestamp
(`sinceTimestamp + i * stepMs`) must be indexed, otherwise null (cache
miss → refetch). The records are then fetched with coalesced offset reads.
An unreadable line emits a warning via errorEmitter and counts as a miss.

### writeCandlesData

```ts
writeCandlesData(candles: CandleData[]): Promise<void>;
```

Appends candles to the journal. Skips incomplete candles (closeTime &gt; now),
timestamps already indexed and duplicates inside the batch, so a fully
closed candle is written exactly once.

### listCandlesData

```ts
listCandlesData(sinceTimestamp: number, untilTimestamp: number): AsyncGenerator<CandleData>;
```

Streams cached candles in `[sinceTimestamp, untilTimestamp)` in ascending
order. Walks the sorted timestamp array from the lower bound of `since`,
reads JSONL_BASE_LIST_BATCH_SIZE records per coalesced read and yields them
one by one, so only the current batch is ever in memory.

### dispose

```ts
dispose(): void;
```

Closes the journal handles. The file stays on disk.

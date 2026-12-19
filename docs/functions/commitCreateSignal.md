---
title: docs/function/commitCreateSignal
group: docs
---

# commitCreateSignal

```ts
declare function commitCreateSignal(symbol: string, dto: ISignalDto): Promise<void>;
```

Queues a user-supplied signal DTO to be consumed instead of params.getSignal by the first
tick that runs after the call: the same tick when the call was made during it (an idle
callback, a listener awaited inside the idle ping), the next one otherwise — so the position
exists from the tick that learned of it, on the same step in a backtest and the same minute
in live.

priceOpen decides the outcome via the existing pipeline: omitted → opens immediately at the
current price; provided → opens immediately if already reached, otherwise registers a
scheduled (priceOpen-awaiting) signal. The DTO is validated (reusing validateSignal) and the
call is rejected if a signal or deferred action is already in flight.

Automatically detects backtest/live mode from execution context.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `symbol` | Trading pair symbol |
| `dto` | Signal DTO to open (priceOpen optional) |

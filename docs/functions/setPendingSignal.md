---
title: docs/function/setPendingSignal
group: docs
---

# setPendingSignal

```ts
declare function setPendingSignal(symbol: string, dto: IPendingSignalDto): Promise<void>;
```

Registers a position that is ALREADY open on the exchange as the strategy's pending signal.

For the fill the engine did not make: the application took the position at an exclusive
price (its own resting order, a fill reported by the broker, a position adopted after a
migration) and hands the engine the result to monitor — stop, take-profit, expiry,
partials, breakeven, the close gate — from now on. Hence the one mandatory field of
IPendingSignalDto: `priceOpen`, the price the position was REALLY opened at. Pass `id` when
the broker adapter already knows the position by an identity (clientOrderId), so the later
close and check gates reconcile the right order; left out, it is generated like for any
signal.

Like every external command of the strategy (createSignal, closePending, activateScheduled)
the call only QUEUES: the DTO goes into a persisted deferred slot and the first tick that
runs after the command drains it — the same tick when the command was issued during it
(getSignal, an idle callback, a listener awaited inside the ping), the next one otherwise —
builds the row, re-validates it against the tick's price and opens the position, returning
the "opened" tick result (in a backtest the orchestrator replays it from that tick like any
open). So the position exists from the tick that learned of it: the same step in a backtest,
the same minute in live. Never scheduled: the row is pending at `priceOpen` whatever the
market price is. No open gate: `onOrderOpenCommit` is NOT called, the order already
exists. The system defaults (cost, minuteEstimatedTime, multiplier, isolated) are applied
by the engine when it builds the row, not by the caller. Validated BEFORE the slot is
written: the call throws when a signal or a deferred action is already in flight, and
when the current price already sits beyond the stop or the take-profit — a position that
would be closed on its first look is never queued; a price that moves beyond a level
between the command and the tick drops the queued DTO with a warning, as for createSignal.

Automatically detects backtest/live mode from execution context.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `symbol` | Trading pair symbol |
| `dto` | The open position: priceOpen mandatory, id optional (generated if absent), the rest as ISignalDto |

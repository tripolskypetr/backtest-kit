---
title: docs/class/BacktestUtils
group: docs
---

# BacktestUtils

Utility class for backtest operations.

Provides simplified access to backtestCommandService.run() with logging.
Exported as singleton instance for convenient usage.

## Constructor

```ts
constructor();
```

## Properties

### _getInstance

```ts
_getInstance: any
```

Memoized function to get or create BacktestInstance for a symbol-strategy pair.
Each symbol-strategy combination gets its own isolated instance.

### run

```ts
run: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => AsyncGenerator<IStrategyTickResultScheduled | IStrategyTickResultOpened | IStrategyTickResultClosed | IStrategyTickResultCancelled, void, any>
```

Runs backtest for a symbol with context propagation.

### background

```ts
background: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => () => void
```

Runs backtest in background without yielding results.

Consumes all backtest results internally without exposing them.
Useful for running backtests for side effects only (callbacks, logging).

### getPendingSignal

```ts
getPendingSignal: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<IPublicSignalRow>
```

Retrieves the currently active pending signal for the strategy.
If no active signal exists, returns null.

### getTotalPercentHeld

```ts
getTotalPercentHeld: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the still-held share of the position as a percentage.
100 = nothing has been closed (full position), 0 = fully closed.
Correctly accounts for DCA entries between partial closes.

### getRemainingCostBasis

```ts
getRemainingCostBasis: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the remaining cost basis in dollars after partial closes.
Correctly accounts for DCA entries between partial closes.

### getScheduledSignal

```ts
getScheduledSignal: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<IScheduledSignalRow>
```

Retrieves the currently active scheduled signal for the strategy.
If no scheduled signal exists, returns null.

### hasNoPendingSignal

```ts
hasNoPendingSignal: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Returns true if there is NO active pending signal for the given symbol.

Inverse of strategyCoreService.hasPendingSignal. Use to guard signal generation logic.

### hasNoScheduledSignal

```ts
hasNoScheduledSignal: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Returns true if there is NO active scheduled signal for the given symbol.

Inverse of strategyCoreService.hasScheduledSignal. Use to guard signal generation logic.

### getBreakeven

```ts
getBreakeven: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks if breakeven threshold has been reached for the current pending signal.

Uses the same formula as BREAKEVEN_FN to determine if price has moved far enough
to cover transaction costs (slippage + fees) and allow breakeven to be set.

### getPositionEffectivePrice

```ts
getPositionEffectivePrice: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the effective (weighted average) entry price for the current pending signal.

Accounts for all DCA entries via commitAverageBuy.
Throws if no pending signal exists.

### getPositionInvestedCount

```ts
getPositionInvestedCount: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the total number of base-asset units currently held in the position.

Includes units from all DCA entries. Throws if no pending signal exists.

### getPositionInvestedCost

```ts
getPositionInvestedCost: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the total dollar cost invested in the current position.

Sum of all entry costs across DCA entries. Throws if no pending signal exists.

### getPositionPnlPercent

```ts
getPositionPnlPercent: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the current unrealized PnL as a percentage of the invested cost.

Calculated relative to the effective (weighted average) entry price.
Positive for profit, negative for loss. Throws if no pending signal exists.

### getPositionPnlCost

```ts
getPositionPnlCost: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the current unrealized PnL in quote currency (dollar amount).

Calculated as (currentPrice - effectiveEntry) * units for LONG,
reversed for SHORT. Throws if no pending signal exists.

### getPositionLevels

```ts
getPositionLevels: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number[]>
```

Returns the list of DCA entry prices for the current pending signal.

The first element is always the original priceOpen (initial entry).
Each subsequent element is a price added by commitAverageBuy().
Throws if no pending signal exists.
Returns a single-element array [priceOpen] if no DCA entries were made.

### getPositionPartials

```ts
getPositionPartials: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<ISignalPartial[]>
```

Returns the list of partial close events for the current pending signal.

Each element represents a partial profit or loss close executed via
commitPartialProfit / commitPartialLoss (or their Cost variants).
Throws if no pending signal exists.
Returns an empty array if no partials were executed yet.

Each entry contains:
- `type` — "profit" or "loss"
- `percent` — percentage of position closed at this partial
- `currentPrice` — execution price of the partial close
- `costBasisAtClose` — accounting cost basis at the moment of this partial
- `entryCountAtClose` — number of DCA entries accumulated at this partial

### getPositionEntries

```ts
getPositionEntries: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<ISignalEntry[]>
```

Returns the list of DCA entry prices and costs for the current pending signal.

Each element represents a single position entry — the initial open or a subsequent
DCA entry added via commitAverageBuy.

Throws if no pending signal exists.
Returns a single-element array if no DCA entries were made.

Each entry contains:
- `price` — execution price of this entry
- `cost` — dollar cost allocated to this entry (e.g. 100 for $100)

### getPositionEstimateMinutes

```ts
getPositionEstimateMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the original estimated duration for the current pending signal.

Reflects `minuteEstimatedTime` as set in the signal DTO — the maximum
number of minutes the position is expected to be active before `time_expired`.

Throws if no pending signal exists.

### getPositionCountdownMinutes

```ts
getPositionCountdownMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the remaining time before the position expires, clamped to zero.

Computes elapsed minutes since `pendingAt` and subtracts from `minuteEstimatedTime`.
Returns 0 once the estimate is exceeded (never negative).

Throws if no pending signal exists.

### getPositionActiveMinutes

```ts
getPositionActiveMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes the position has been active since it opened.

Throws if no pending signal exists.

### getPositionWaitingMinutes

```ts
getPositionWaitingMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes the scheduled signal has been waiting for activation.

Returns null if no scheduled signal exists.

### getPositionHighestProfitPrice

```ts
getPositionHighestProfitPrice: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the best price reached in the profit direction during this position's life.

Throws if no pending signal exists.

### getPositionHighestProfitTimestamp

```ts
getPositionHighestProfitTimestamp: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the timestamp when the best profit price was recorded during this position's life.

Throws if no pending signal exists.

### getPositionHighestPnlPercentage

```ts
getPositionHighestPnlPercentage: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL percentage at the moment the best profit price was recorded during this position's life.

Throws if no pending signal exists.

### getPositionHighestPnlCost

```ts
getPositionHighestPnlCost: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL cost (in quote currency) at the moment the best profit price was recorded during this position's life.

Throws if no pending signal exists.

### getPositionHighestProfitBreakeven

```ts
getPositionHighestProfitBreakeven: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Returns whether breakeven was mathematically reachable at the highest profit price.

### getPositionDrawdownMinutes

```ts
getPositionDrawdownMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes elapsed since the highest profit price was recorded.

Measures how long the position has been pulling back from its peak profit level.
Zero when called at the exact moment the peak was set.
Grows continuously as price moves away from the peak without setting a new record.

Throws if no pending signal exists.

### getPositionHighestProfitMinutes

```ts
getPositionHighestProfitMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes elapsed since the highest profit price was recorded.

Alias for getPositionDrawdownMinutes — measures how long the position has been
pulling back from its peak profit level.
Zero when called at the exact moment the peak was set.

Throws if no pending signal exists.

### getPositionMaxDrawdownMinutes

```ts
getPositionMaxDrawdownMinutes: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes elapsed since the worst loss price was recorded.

Measures how long ago the deepest drawdown point occurred.
Zero when called at the exact moment the trough was set.

Throws if no pending signal exists.

### getPositionMaxDrawdownPrice

```ts
getPositionMaxDrawdownPrice: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the worst price reached in the loss direction during this position's life.

Throws if no pending signal exists.

### getPositionMaxDrawdownTimestamp

```ts
getPositionMaxDrawdownTimestamp: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the timestamp when the worst loss price was recorded during this position's life.

Throws if no pending signal exists.

### getPositionMaxDrawdownPnlPercentage

```ts
getPositionMaxDrawdownPnlPercentage: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL percentage at the moment the worst loss price was recorded during this position's life.

Throws if no pending signal exists.

### getPositionMaxDrawdownPnlCost

```ts
getPositionMaxDrawdownPnlCost: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL cost (in quote currency) at the moment the worst loss price was recorded during this position's life.

Throws if no pending signal exists.

### getPositionHighestProfitDistancePnlPercentage

```ts
getPositionHighestProfitDistancePnlPercentage: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL percentage between the current price and the highest profit peak.

Computed as: max(0, peakPnlPercentage - currentPnlPercentage).
Throws if no pending signal exists.

### getPositionHighestProfitDistancePnlCost

```ts
getPositionHighestProfitDistancePnlCost: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL cost between the current price and the highest profit peak.

Computed as: max(0, peakPnlCost - currentPnlCost).
Throws if no pending signal exists.

### getPositionHighestMaxDrawdownPnlPercentage

```ts
getPositionHighestMaxDrawdownPnlPercentage: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL percentage between the current price and the worst drawdown trough.

Computed as: max(0, currentPnlPercentage - fallPnlPercentage).
Throws if no pending signal exists.

### getPositionHighestMaxDrawdownPnlCost

```ts
getPositionHighestMaxDrawdownPnlCost: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL cost between the current price and the worst drawdown trough.

Computed as: max(0, currentPnlCost - fallPnlCost).
Throws if no pending signal exists.

### getMaxDrawdownDistancePnlPercentage

```ts
getMaxDrawdownDistancePnlPercentage: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the peak-to-trough PnL percentage distance between the position's highest profit and deepest drawdown.

Computed as: max(0, peakPnlPercentage - fallPnlPercentage).
Throws if no pending signal exists.

### getMaxDrawdownDistancePnlCost

```ts
getMaxDrawdownDistancePnlCost: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the peak-to-trough PnL cost distance between the position's highest profit and deepest drawdown.

Computed as: max(0, peakPnlCost - fallPnlCost).
Throws if no pending signal exists.

### getPositionEntryOverlap

```ts
getPositionEntryOverlap: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, ladder?: IPositionOverlapLadder) => Promise<boolean>
```

Checks whether the current price falls within the tolerance zone of any existing DCA entry level.
Use this to prevent duplicate DCA entries at the same price area.

Returns true if currentPrice is within [level - lowerStep, level + upperStep] for any level,
where step = level * percent / 100.
Returns false if no pending signal exists.

### getPositionPartialOverlap

```ts
getPositionPartialOverlap: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, ladder?: IPositionOverlapLadder) => Promise<boolean>
```

Checks whether the current price falls within the tolerance zone of any existing partial close price.
Use this to prevent duplicate partial closes at the same price area.

Returns true if currentPrice is within [partial.currentPrice - lowerStep, partial.currentPrice + upperStep]
for any partial, where step = partial.currentPrice * percent / 100.
Returns false if no pending signal exists or no partials have been executed yet.

### stop

```ts
stop: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Stops the strategy from generating new signals.

Sets internal flag to prevent strategy from opening new signals.
Current active signal (if any) will complete normally.
Backtest will stop at the next safe point (idle state or after signal closes).

### commitCancelScheduled

```ts
commitCancelScheduled: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Cancels the scheduled signal without stopping the strategy.

Clears the scheduled signal (waiting for priceOpen activation).
Does NOT affect active pending signals or strategy operation.
Does NOT set stop flag - strategy can continue generating new signals.

### commitClosePending

```ts
commitClosePending: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Closes the pending signal without stopping the strategy.

Clears the pending signal (active position).
Does NOT affect scheduled signals or strategy operation.
Does NOT set stop flag - strategy can continue generating new signals.

### commitCreateSignal

```ts
commitCreateSignal: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, dto: ISignalDto) => Promise<void>
```

Queues a user-supplied signal DTO to be consumed by the next backtest tick instead of
params.getSignal.

priceOpen decides the outcome via the existing pipeline: omitted → opens immediately at the
current price; provided → opens immediately if already reached, otherwise registers a
scheduled signal. Validated, and rejected if a signal or deferred action is already in flight.

### setPendingSignal

```ts
setPendingSignal: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, dto: IPendingSignalDto) => Promise<void>
```

Registers a position that is ALREADY open on the exchange as the strategy's pending
signal, with an explicit context — for callers outside any execution context (listeners,
cron handlers, external scripts). The in-context form is the exported `setPendingSignal`
function. Never scheduled, no open gate; throws before anything is written when
`priceOpen` is missing, when a signal or a deferred action is in flight, or when the
current price already sits beyond the stop or the take-profit. `id` is optional and
generated when absent.

### commitCreateTakeProfit

```ts
commitCreateTakeProfit: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Reports that the pending position's take-profit order was actually filled on the exchange
(e.g. by candle high/low), forcing a close that bypasses the framework's VWAP-based TP check.

The exchange and the strategy are parallel states: the framework evaluates SL/liquidation by closed-candle touch and TP by VWAP,
but the real order may fill on high/low. The close is deferred and emitted with closeReason
"take_profit" on the next backtest tick. No-op if no pending signal exists.

### commitCreateStopLoss

```ts
commitCreateStopLoss: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Reports that the pending position's stop-loss order was actually filled on the exchange
(e.g. by candle high/low), forcing a close that bypasses the framework's touch-based SL check (closed-candle granularity).

The exchange and the strategy are parallel states: the framework evaluates SL/liquidation by closed-candle touch and TP by VWAP,
but the real order may fill on high/low. The close is deferred and emitted with closeReason
"stop_loss" on the next backtest tick. No-op if no pending signal exists.

### getStrategyStatus

```ts
getStrategyStatus: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<StrategyStatus>
```

Returns the in-memory deferred strategy-state snapshot for the current backtest iteration.

### getPaused

```ts
getPaused: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Returns the paused state of the strategy.

While paused the strategy opens nothing new: getSignal is not called and a
queued createSignal DTO is held until resume. Existing pending/scheduled
signals keep being monitored and close normally.

### setPaused

```ts
setPaused: (symbol: string, paused: boolean, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Pauses or resumes new position opening for the strategy.

While paused getSignal is NOT called and a queued createSignal DTO is NOT
consumed (it stays queued and drains after resume); existing signals keep
being monitored and close normally. The flag survives signal transitions
until an explicit setPaused(false). When the flag actually flips, a
PauseContract event is emitted (see listenPause) for notification
generation.

### commitPartialProfit

```ts
commitPartialProfit: (symbol: string, dto: number | IPartialDto, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Executes partial close at profit level (moving toward TP).

Closes a percentage of the active pending position at profit.
Price must be moving toward take profit (in profit direction).

### commitPartialLoss

```ts
commitPartialLoss: (symbol: string, dto: number | IPartialDto, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Executes partial close at loss level (moving toward SL).

Closes a percentage of the active pending position at loss.
Price must be moving toward stop loss (in loss direction).

### commitPartialProfitCost

```ts
commitPartialProfitCost: (symbol: string, dto: number | IPartialCostDto, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Executes partial close at profit level by absolute dollar amount (moving toward TP).

Convenience wrapper around commitPartialProfit that converts a dollar amount
to a percentage of the invested position cost automatically.
Price must be moving toward take profit (in profit direction).

### commitPartialLossCost

```ts
commitPartialLossCost: (symbol: string, dto: number | IPartialCostDto, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Executes partial close at loss level by absolute dollar amount (moving toward SL).

Convenience wrapper around commitPartialLoss that converts a dollar amount
to a percentage of the invested position cost automatically.
Price must be moving toward stop loss (in loss direction).

### commitTrailingStop

```ts
commitTrailingStop: (symbol: string, percentShift: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Adjusts the trailing stop-loss distance for an active pending signal.

CRITICAL: Always calculates from ORIGINAL SL, not from current trailing SL.
This prevents error accumulation on repeated calls.
Larger percentShift ABSORBS smaller one (updates only towards better protection).

Updates the stop-loss distance by a percentage adjustment relative to the ORIGINAL SL distance.
Negative percentShift tightens the SL (reduces distance, moves closer to entry).
Positive percentShift loosens the SL (increases distance, moves away from entry).

Absorption behavior:
- First call: sets trailing SL unconditionally
- Subsequent calls: updates only if new SL is BETTER (protects more profit)
- For LONG: only accepts HIGHER SL (never moves down, closer to entry wins)
- For SHORT: only accepts LOWER SL (never moves up, closer to entry wins)

### commitTrailingTake

```ts
commitTrailingTake: (symbol: string, percentShift: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Adjusts the trailing take-profit distance for an active pending signal.

CRITICAL: Always calculates from ORIGINAL TP, not from current trailing TP.
This prevents error accumulation on repeated calls.
Larger percentShift ABSORBS smaller one (updates only towards more conservative TP).

Updates the take-profit distance by a percentage adjustment relative to the ORIGINAL TP distance.
Negative percentShift brings TP closer to entry (more conservative).
Positive percentShift moves TP further from entry (more aggressive).

Absorption behavior:
- First call: sets trailing TP unconditionally
- Subsequent calls: updates only if new TP is MORE CONSERVATIVE (closer to entry)
- For LONG: only accepts LOWER TP (never moves up, closer to entry wins)
- For SHORT: only accepts HIGHER TP (never moves down, closer to entry wins)

### commitTrailingStopCost

```ts
commitTrailingStopCost: (symbol: string, newStopLossPrice: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Adjusts the trailing stop-loss to an absolute price level.

Convenience wrapper around commitTrailingStop that converts an absolute
stop-loss price to a percentShift relative to the ORIGINAL SL distance.

### commitTrailingTakeCost

```ts
commitTrailingTakeCost: (symbol: string, newTakeProfitPrice: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Adjusts the trailing take-profit to an absolute price level.

Convenience wrapper around commitTrailingTake that converts an absolute
take-profit price to a percentShift relative to the ORIGINAL TP distance.

### commitBreakeven

```ts
commitBreakeven: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Moves stop-loss to breakeven when price reaches threshold.

Moves SL to entry price (zero-risk position) when current price has moved
far enough in profit direction. Threshold is calculated as: (CC_PERCENT_SLIPPAGE + CC_PERCENT_FEE) * 2

### commitActivateScheduled

```ts
commitActivateScheduled: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Activates a scheduled signal early without waiting for price to reach priceOpen.

Sets the activation flag on the scheduled signal. The actual activation
happens on the next tick() when strategy detects the flag.

### commitAverageBuy

```ts
commitAverageBuy: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, dto?: number | IAverageBuyDto) => Promise<boolean>
```

Adds a new DCA entry to the active pending signal.

Adds a new averaging entry at currentPrice to the position's entry history.
Updates effectivePriceOpen (mean of all entries) and emits average-buy commit event.

### commitDividend

```ts
commitDividend: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, dto: IDividendDto) => Promise<boolean>
```

Records a dividend / staking accrual on the open position (see commitDividend).
A negative amount records a charge. Context-free variant: the strategy,
exchange and risk/action registrations are validated explicitly. Returns
false when no pending signal exists or the DTO is invalid.

### getPositionAccruals

```ts
getPositionAccruals: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<ISignalAccrual[]>
```

Returns the dividend / staking accruals recorded on the current pending signal
(see getPositionAccruals). Returns null if no pending signal exists.

### commitSignalNotify

```ts
commitSignalNotify: (symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<SignalNotificationPayload>) => Promise<...>
```

Emits a `signal.info` notification for the currently active pending signal.

### getData

```ts
getData: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<BacktestStatisticsModel>
```

Gets statistical data from all closed signals for a symbol-strategy pair.

### getReport

```ts
getReport: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, columns?: Columns$b[]) => Promise<string>
```

Generates markdown report with all closed signals for a symbol-strategy pair.

### dump

```ts
dump: (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, path?: string, columns?: Columns$b[]) => Promise<void>
```

Saves strategy report to disk.

### list

```ts
list: () => Promise<{ id: string; symbol: string; strategyName: string; exchangeName: string; frameName: string; status: "rejected" | "pending" | "fulfilled" | "ready"; }[]>
```

Lists all active backtest instances with their current status.

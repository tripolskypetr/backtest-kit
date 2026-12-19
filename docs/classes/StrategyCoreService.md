---
title: docs/class/StrategyCoreService
group: docs
---

# StrategyCoreService

Implements `TStrategy$1`

Global service for strategy operations with execution context injection.

Wraps StrategyConnectionService with ExecutionContextService to inject
symbol, when, and backtest parameters into the execution context.

Used internally by BacktestLogicPrivateService and LiveLogicPrivateService.

## Constructor

```ts
constructor();
```

## Properties

### loggerService

```ts
loggerService: any
```

### strategyConnectionService

```ts
strategyConnectionService: any
```

### strategySchemaService

```ts
strategySchemaService: any
```

### riskValidationService

```ts
riskValidationService: any
```

### strategyValidationService

```ts
strategyValidationService: any
```

### exchangeValidationService

```ts
exchangeValidationService: any
```

### frameValidationService

```ts
frameValidationService: any
```

### actionValidationService

```ts
actionValidationService: any
```

### validate

```ts
validate: any
```

Validates strategy and associated risk configuration.

Memoized to avoid redundant validations for the same symbol-strategy-exchange-frame combination.
Logs validation activity.

### getPendingSignal

```ts
getPendingSignal: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<IPublicSignalRow>
```

Retrieves the currently active pending signal for the symbol.
If no active signal exists, returns null.
Used internally for monitoring TP/SL and time expiration.

### getTotalPercentHeld

```ts
getTotalPercentHeld: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the still-held share of the position as a percentage.
100 = nothing has been closed (full position), 0 = fully closed.
Correctly accounts for DCA entries between partial closes.

### getRemainingCostBasis

```ts
getRemainingCostBasis: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the remaining cost basis in dollars after partial closes.
Correctly accounts for DCA entries between partial closes.

### getPositionEffectivePrice

```ts
getPositionEffectivePrice: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the effective (DCA-averaged) entry price for the current pending signal.

This is the harmonic mean of all _entry prices, which is the correct
cost-basis price used in all PNL calculations.
With no DCA entries, equals the original priceOpen.

Returns null if no pending signal exists.

### getPositionInvestedCount

```ts
getPositionInvestedCount: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of DCA entries made for the current pending signal.

1 = original entry only (no DCA).
Increases by 1 with each successful commitAverageBuy().

Returns null if no pending signal exists.

### getPositionInvestedCost

```ts
getPositionInvestedCost: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the total invested cost basis in dollars for the current pending signal.

Equal to entryCount × $100 (COST_BASIS_PER_ENTRY).
1 entry = $100, 2 entries = $200, etc.

Returns null if no pending signal exists.

### getPositionPnlPercent

```ts
getPositionPnlPercent: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the unrealized PNL percentage for the current pending signal at currentPrice.

Accounts for partial closes, DCA entries, slippage and fees
(delegates to toProfitLossDto).

Returns null if no pending signal exists.

### getPositionPnlCost

```ts
getPositionPnlCost: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the unrealized PNL in dollars for the current pending signal at currentPrice.

Calculated as: pnlPercentage / 100 × totalInvestedCost
Accounts for partial closes, DCA entries, slippage and fees.

Returns null if no pending signal exists.

### getPositionLevels

```ts
getPositionLevels: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number[]>
```

Returns the list of DCA entry prices for the current pending signal.

The first element is always the original priceOpen (initial entry).
Each subsequent element is a price added by commitAverageBuy().

Returns null if no pending signal exists.
Returns a single-element array [priceOpen] if no DCA entries were made.

### getPositionPartials

```ts
getPositionPartials: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<ISignalPartial[]>
```

Returns the list of partial closes for the current pending signal.

Each entry records a partial profit or loss close event with its type,
percent closed, price at close, cost basis snapshot, and entry count at close.

Returns null if no pending signal exists.
Returns an empty array if no partial closes have been executed.

### getPositionEntries

```ts
getPositionEntries: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<ISignalEntry[]>
```

Returns the list of DCA entry prices and costs for the current pending signal.

Each entry records the price and cost of a single position entry.
The first element is always the original priceOpen (initial entry).
Each subsequent element is an entry added by averageBuy().

Returns null if no pending signal exists.
Returns a single-element array [{ price: priceOpen, cost }] if no DCA entries were made.

### getScheduledSignal

```ts
getScheduledSignal: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<IScheduledSignalRow>
```

Retrieves the currently active scheduled signal for the symbol.
If no scheduled signal exists, returns null.
Used internally for monitoring scheduled signal activation.

### getBreakeven

```ts
getBreakeven: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks if breakeven threshold has been reached for the current pending signal.

Validates strategy existence and delegates to connection service
to check if price has moved far enough to cover transaction costs.

Does not require execution context as this is a state query operation.

### getStopped

```ts
getStopped: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks if the strategy has been stopped.

Validates strategy existence and delegates to connection service
to retrieve the stopped state from the strategy instance.

### getPaused

```ts
getPaused: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks if the strategy is paused.

Validates strategy existence and delegates to connection service
to retrieve the paused state from the strategy instance.
Works out of the async-hooks execution context.

### setPaused

```ts
setPaused: (backtest: boolean, symbol: string, paused: boolean, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Pauses or resumes the strategy's own signal generation.

Validates strategy existence and delegates to connection service.
While paused getSignal is not called; existing signals keep being monitored
and close normally. The flag is persisted and survives restarts and signal
transitions until an explicit setPaused(false).
Works out of the async-hooks execution context.

### tick

```ts
tick: (symbol: string, when: Date, backtest: boolean, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<IStrategyTickResult>
```

Checks signal status at a specific timestamp.

Wraps strategy tick() with execution context containing symbol, timestamp,
and backtest mode flag.

CALLER CONTRACT: ticks for the same (symbol, strategy, exchange) MUST NOT
overlap — there is deliberately no internal mutex. `Live.run` satisfies this
(strict `await tick` loop); manual callers must serialize too. Two concurrent
ticks race the retry slot (the slot bypasses the generation throttle): both
consume it, the open gate fires twice CONCURRENTLY with the same signalId,
and two "opened" results are emitted for one position.

### backtest

```ts
backtest: (symbol: string, candles: ICandleData[], frameEndTime: number, when: Date, backtest: boolean, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<...>
```

Runs fast backtest against candle array.

Wraps strategy backtest() with execution context containing symbol,
timestamp, and backtest mode flag.

### stopStrategy

```ts
stopStrategy: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Stops the strategy from generating new signals.

Delegates to StrategyConnectionService.stop() to set internal flag.
Does not require execution context.

### cancelScheduled

```ts
cancelScheduled: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Cancels the scheduled signal without stopping the strategy.

Delegates to StrategyConnectionService.cancelScheduled() to clear scheduled signal
and emit cancelled event through emitters.
Does not require execution context.

### closePending

```ts
closePending: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Closes the pending signal without stopping the strategy.

Clears the pending signal (active position).
Does NOT affect scheduled signals or strategy operation.
Does NOT set stop flag - strategy can continue generating new signals.

Delegates to StrategyConnectionService.closePending() to clear pending signal
and emit closed event through emitters.
Does not require execution context.

### setPendingSignal

```ts
setPendingSignal: (backtest: boolean, symbol: string, dto: IPendingSignalDto, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Registers a position that is ALREADY open on the exchange as the pending signal (public
`setPendingSignal`): validates the context, then delegates to
StrategyConnectionService.setPendingSignal(), which builds the row and refuses a price
already beyond a level before writing. Never scheduled, no open gate. Rejected if a
signal or deferred action is already in flight.

### createSignal

```ts
createSignal: (backtest: boolean, symbol: string, dto: ISignalDto, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Queues a user-supplied signal DTO to be consumed by the next tick instead of getSignal.

Validates the context, then delegates to StrategyConnectionService.createSignal().
Rejected if a signal or deferred action is already in flight. Does not require execution context.

### createTakeProfit

```ts
createTakeProfit: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Reports that the pending position's take-profit order was actually filled on the exchange
(e.g. by candle high/low), forcing a close that bypasses the framework's VWAP-based TP check.

Validates the context, then delegates to StrategyConnectionService.createTakeProfit().
The close is deferred and emitted with closeReason "take_profit" on the next tick/backtest.
Does not require execution context.

### createStopLoss

```ts
createStopLoss: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Reports that the pending position's stop-loss order was actually filled on the exchange
(e.g. by candle high/low), forcing a close that bypasses the framework's touch-based SL check (closed-candle granularity).

Validates the context, then delegates to StrategyConnectionService.createStopLoss().
The close is deferred and emitted with closeReason "stop_loss" on the next tick/backtest.
Does not require execution context.

### getStatus

```ts
getStatus: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<StrategyStatus>
```

Returns the in-memory deferred strategy-state snapshot for this iteration.

Validates the context, then delegates to StrategyConnectionService.getStatus().
Does not require execution context.

### dispose

```ts
dispose: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<void>
```

Disposes the ClientStrategy instance for the given context.

Calls dispose on the strategy instance to clean up resources,
then removes it from cache.

### clear

```ts
clear: (payload?: { symbol: string; strategyName: string; exchangeName: string; frameName: string; backtest: boolean; }) => Promise<void>
```

Clears the memoized ClientStrategy instance from cache.

Delegates to StrategyConnectionService.dispose() if payload provided,
otherwise clears all strategy instances.

### validatePartialProfit

```ts
validatePartialProfit: (backtest: boolean, symbol: string, percentToClose: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether `partialProfit` would succeed without executing it.
Validates context, then delegates to StrategyConnectionService.validatePartialProfit().

### partialProfit

```ts
partialProfit: (backtest: boolean, symbol: string, percentToClose: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, note?: string) => Promise<boolean>
```

Executes partial close at profit level (moving toward TP).

Validates strategy existence and delegates to connection service
to close a percentage of the pending position at profit.

Does not require execution context as this is a direct state mutation.

### validatePartialLoss

```ts
validatePartialLoss: (backtest: boolean, symbol: string, percentToClose: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether `partialLoss` would succeed without executing it.
Validates context, then delegates to StrategyConnectionService.validatePartialLoss().

### partialLoss

```ts
partialLoss: (backtest: boolean, symbol: string, percentToClose: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, note?: string) => Promise<boolean>
```

Executes partial close at loss level (moving toward SL).

Validates strategy existence and delegates to connection service
to close a percentage of the pending position at loss.

Does not require execution context as this is a direct state mutation.

### validateTrailingStop

```ts
validateTrailingStop: (backtest: boolean, symbol: string, percentShift: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether `trailingStop` would succeed without executing it.
Validates context, then delegates to StrategyConnectionService.validateTrailingStop().

### trailingStop

```ts
trailingStop: (backtest: boolean, symbol: string, percentShift: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Adjusts the trailing stop-loss distance for an active pending signal.

Validates strategy existence and delegates to connection service
to update the stop-loss distance by a percentage adjustment.

Does not require execution context as this is a direct state mutation.

### validateTrailingTake

```ts
validateTrailingTake: (backtest: boolean, symbol: string, percentShift: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether `trailingTake` would succeed without executing it.
Validates context, then delegates to StrategyConnectionService.validateTrailingTake().

### trailingTake

```ts
trailingTake: (backtest: boolean, symbol: string, percentShift: number, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Adjusts the trailing take-profit distance for an active pending signal.
Validates context and delegates to StrategyConnectionService.

### validateBreakeven

```ts
validateBreakeven: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether `breakeven` would succeed without executing it.
Validates context, then delegates to StrategyConnectionService.validateBreakeven().

### breakeven

```ts
breakeven: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Moves stop-loss to breakeven when price reaches threshold.
Validates context and delegates to StrategyConnectionService.

### activateScheduled

```ts
activateScheduled: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }, payload?: Partial<CommitPayload>) => Promise<void>
```

Activates a scheduled signal early without waiting for price to reach priceOpen.

Validates strategy existence and delegates to connection service
to set the activation flag. The actual activation happens on next tick().

### validateAverageBuy

```ts
validateAverageBuy: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether `averageBuy` would succeed without executing it.
Validates context, then delegates to StrategyConnectionService.validateAverageBuy().

### averageBuy

```ts
averageBuy: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, cost: number, note?: string) => Promise<boolean>
```

Adds a new DCA entry to the active pending signal.

Validates strategy existence and delegates to connection service
to add a new averaging entry to the position.

### validateDividend

```ts
validateDividend: (backtest: boolean, symbol: string, dto: IDividendDto, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks whether dividend would succeed without executing it.
Validates strategy existence and delegates to the connection service.

### dividend

```ts
dividend: (backtest: boolean, symbol: string, currentPrice: number, context: { strategyName: string; exchangeName: string; frameName: string; }, dto: IDividendDto) => Promise<boolean>
```

Records a dividend / staking accrual (signed amount) on the active pending signal.

### getPositionAccruals

```ts
getPositionAccruals: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<ISignalAccrual[]>
```

Returns the dividend / staking accruals recorded on the current pending signal.
Returns null if no pending signal exists.

### getQueuedOpenAt

```ts
getQueuedOpenAt: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

The earliest backtest minute a queued open command (createSignal, setPendingSignal) was
issued at (the time meta's minute at the call), or null. Used by the backtest orchestrator
to tick an idle strategy on the next minute after the command, off the entry grid.

### hasPendingSignal

```ts
hasPendingSignal: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks if there is an active pending signal for the symbol.

Used internally to determine if TP/SL monitoring should occur on tick.

### hasScheduledSignal

```ts
hasScheduledSignal: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Checks if there is a waiting scheduled signal for the symbol.
Validates strategy existence and delegates to connection service
to check if a scheduled signal exists for the symbol.
Does not require execution context as this is a state query operation.

### getPositionEstimateMinutes

```ts
getPositionEstimateMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the original estimated duration for the current pending signal.

Validates strategy existence and delegates to connection service.
Returns null if no pending signal exists.

### getPositionCountdownMinutes

```ts
getPositionCountdownMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the remaining time before the position expires, clamped to zero.

Validates strategy existence and delegates to connection service.
Returns null if no pending signal exists.

### getPositionActiveMinutes

```ts
getPositionActiveMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes the position has been active since it opened.

### getPositionWaitingMinutes

```ts
getPositionWaitingMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes the scheduled signal has been waiting for activation.

### getPositionHighestProfitPrice

```ts
getPositionHighestProfitPrice: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the best price reached in the profit direction during this position's life.

### getPositionHighestProfitTimestamp

```ts
getPositionHighestProfitTimestamp: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the timestamp when the best profit price was recorded during this position's life.

### getPositionHighestPnlPercentage

```ts
getPositionHighestPnlPercentage: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL percentage at the moment the best profit price was recorded during this position's life.

### getPositionHighestPnlCost

```ts
getPositionHighestPnlCost: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL cost (in quote currency) at the moment the best profit price was recorded during this position's life.

### getPositionHighestProfitBreakeven

```ts
getPositionHighestProfitBreakeven: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<boolean>
```

Returns whether breakeven was mathematically reachable at the highest profit price.

### getPositionDrawdownMinutes

```ts
getPositionDrawdownMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes elapsed since the highest profit price was recorded.

Validates strategy existence and delegates to connection service.
Returns null if no pending signal exists.

### getPositionHighestProfitMinutes

```ts
getPositionHighestProfitMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes elapsed since the highest profit price was recorded.

Alias for getPositionDrawdownMinutes — measures how long the position has been
pulling back from its peak profit level.

Validates strategy existence and delegates to connection service.
Returns null if no pending signal exists.

### getPositionMaxDrawdownMinutes

```ts
getPositionMaxDrawdownMinutes: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the number of minutes elapsed since the worst loss price was recorded.

Measures how long ago the deepest drawdown point occurred.
Zero when called at the exact moment the trough was set.

Validates strategy existence and delegates to connection service.
Returns null if no pending signal exists.

### getPositionMaxDrawdownPrice

```ts
getPositionMaxDrawdownPrice: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the worst price reached in the loss direction during this position's life.

### getPositionMaxDrawdownTimestamp

```ts
getPositionMaxDrawdownTimestamp: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the timestamp when the worst loss price was recorded during this position's life.

### getPositionMaxDrawdownPnlPercentage

```ts
getPositionMaxDrawdownPnlPercentage: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL percentage at the moment the worst loss price was recorded during this position's life.

### getPositionMaxDrawdownPnlCost

```ts
getPositionMaxDrawdownPnlCost: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the PnL cost (in quote currency) at the moment the worst loss price was recorded during this position's life.

### getPositionHighestProfitDistancePnlPercentage

```ts
getPositionHighestProfitDistancePnlPercentage: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL percentage between the current price and the highest profit peak.

Delegates to StrategyConnectionService.getPositionHighestProfitDistancePnlPercentage().
Returns null if no pending signal exists.

### getPositionHighestProfitDistancePnlCost

```ts
getPositionHighestProfitDistancePnlCost: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL cost between the current price and the highest profit peak.

Delegates to StrategyConnectionService.getPositionHighestProfitDistancePnlCost().
Returns null if no pending signal exists.

### getPositionHighestMaxDrawdownPnlPercentage

```ts
getPositionHighestMaxDrawdownPnlPercentage: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL percentage between the current price and the worst drawdown trough.

Delegates to StrategyConnectionService.getPositionHighestMaxDrawdownPnlPercentage().
Returns null if no pending signal exists.

### getPositionHighestMaxDrawdownPnlCost

```ts
getPositionHighestMaxDrawdownPnlCost: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the distance in PnL cost between the current price and the worst drawdown trough.

Delegates to StrategyConnectionService.getPositionHighestMaxDrawdownPnlCost().
Returns null if no pending signal exists.

### getMaxDrawdownDistancePnlPercentage

```ts
getMaxDrawdownDistancePnlPercentage: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the peak-to-trough PnL percentage distance between the position's highest profit and deepest drawdown.

Delegates to StrategyConnectionService.getMaxDrawdownDistancePnlPercentage().
Returns null if no pending signal exists.

### getMaxDrawdownDistancePnlCost

```ts
getMaxDrawdownDistancePnlCost: (backtest: boolean, symbol: string, context: { strategyName: string; exchangeName: string; frameName: string; }) => Promise<number>
```

Returns the peak-to-trough PnL cost distance between the position's highest profit and deepest drawdown.

Delegates to StrategyConnectionService.getMaxDrawdownDistancePnlCost().
Returns null if no pending signal exists.

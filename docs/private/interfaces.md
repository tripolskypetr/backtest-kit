---
title: private/interfaces
group: private
---

# backtest-kit api reference

![schema](../../assets/uml.svg)

**Overview:**

Backtest-kit is a production-ready TypeScript framework for backtesting and live trading strategies with crash-safe state persistence, signal validation, and memory-optimized architecture. The framework follows clean architecture principles with dependency injection, separation of concerns, and type-safe discriminated unions.

**Core Concepts:**

* **Signal Lifecycle:** Type-safe state machine (idle → opened → active → closed) with discriminated unions
* **Execution Modes:** Backtest mode (historical data) and Live mode (real-time with crash recovery)
* **VWAP Pricing:** Volume Weighted Average Price from last 5 1-minute candles for all entry/exit decisions
* **Signal Validation:** Comprehensive validation ensures TP/SL logic, positive prices, and valid timestamps
* **Interval Throttling:** Prevents signal spam with configurable intervals (1m, 3m, 5m, 15m, 30m, 1h)
* **Crash-Safe Persistence:** Atomic file writes with automatic state recovery for live trading
* **Async Generators:** Memory-efficient streaming for backtest and live execution
* **Accurate PNL:** Calculation with fees (0.1%) and slippage (0.1%) for realistic simulations
* **Event System:** Signal emitters for backtest/live/global signals, errors, and completion events
* **Graceful Shutdown:** Live.background() waits for open positions to close before stopping
* **Pluggable Persistence:** Custom adapters for Redis, MongoDB, or any storage backend

**Architecture Layers:**

* **Client Layer:** Pure business logic without DI (ClientStrategy, ClientExchange, ClientFrame) using prototype methods for memory efficiency
* **Service Layer:** DI-based services organized by responsibility:
  * **Schema Services:** Registry pattern for configuration with shallow validation (StrategySchemaService, ExchangeSchemaService, FrameSchemaService)
  * **Validation Services:** Runtime existence validation with memoization (StrategyValidationService, ExchangeValidationService, FrameValidationService)
  * **Connection Services:** Memoized client instance creators (StrategyConnectionService, ExchangeConnectionService, FrameConnectionService)
  * **Global Services:** Context wrappers for public API (StrategyGlobalService, ExchangeGlobalService, FrameGlobalService)
  * **Logic Services:** Async generator orchestration (BacktestLogicPrivateService, LiveLogicPrivateService)
  * **Markdown Services:** Auto-generated reports with tick-based event log (BacktestMarkdownService, LiveMarkdownService)
* **Persistence Layer:** Crash-safe atomic file writes with PersistSignalAdaper, extensible via PersistJsonBase
* **Event Layer:** Subject-based emitters (signalEmitter, errorEmitter, doneEmitter) with queued async processing

**Key Design Patterns:**

* **Discriminated Unions:** Type-safe state machines without optional fields
* **Async Generators:** Stream results without memory accumulation, enable early termination
* **Dependency Injection:** Custom DI container with Symbol-based tokens
* **Memoization:** Client instances cached by schema name using functools-kit
* **Context Propagation:** Nested contexts using di-scoped (ExecutionContext + MethodContext)
* **Registry Pattern:** Schema services use ToolRegistry for configuration management
* **Singleshot Initialization:** One-time operations with cached promise results
* **Persist-and-Restart:** Stateless process design with disk-based state recovery
* **Pluggable Adapters:** PersistJsonBase as base class for custom storage backends
* **Queued Processing:** Sequential event handling with functools-kit queued wrapper

**Data Flow (Backtest):**

1. User calls Backtest.background(symbol, context) or Backtest.run(symbol, context)
2. Validation services check strategyName, exchangeName, frameName existence
3. BacktestLogicPrivateService.run(symbol) creates async generator with yield
4. MethodContextService.runInContext sets strategyName, exchangeName, frameName
5. Loop through timeframes, call StrategyGlobalService.tick()
6. ExecutionContextService.runInContext sets symbol, when, backtest=true
7. ClientStrategy.tick() checks VWAP against TP/SL conditions
8. If opened: fetch candles and call ClientStrategy.backtest(candles)
9. Yield closed result and skip timeframes until closeTimestamp
10. Emit signals via signalEmitter, signalBacktestEmitter
11. On completion emit doneEmitter with { backtest: true, symbol, strategyName, exchangeName }

**Data Flow (Live):**

1. User calls Live.background(symbol, context) or Live.run(symbol, context)
2. Validation services check strategyName, exchangeName existence
3. LiveLogicPrivateService.run(symbol) creates infinite async generator with while(true)
4. MethodContextService.runInContext sets schema names
5. Loop: create when = new Date(), call StrategyGlobalService.tick()
6. ClientStrategy.waitForInit() loads persisted signal state from PersistSignalAdaper
7. ClientStrategy.tick() with interval throttling and validation
8. setPendingSignal() persists state via PersistSignalAdaper.writeSignalData()
9. Yield opened and closed results, sleep(TICK_TTL) between ticks
10. Emit signals via signalEmitter, signalLiveEmitter
11. On stop() call: wait for lastValue?.action === 'closed' before breaking loop (graceful shutdown)
12. On completion emit doneEmitter with { backtest: false, symbol, strategyName, exchangeName }

**Event System:**

* **Signal Events:** listenSignal, listenSignalBacktest, listenSignalLive for tick results (idle/opened/active/closed)
* **Error Events:** listenError for background execution errors (Live.background, Backtest.background)
* **Completion Events:** listenDone, listenDoneOnce for background execution completion with DoneContract
* **Queued Processing:** All listeners use queued wrapper from functools-kit for sequential async execution
* **Filter Predicates:** Once listeners (listenSignalOnce, listenDoneOnce) accept filter function for conditional triggering

**Performance Optimizations:**

* Memoization of client instances by schema name
* Prototype methods (not arrow functions) for memory efficiency
* Fast backtest method skips individual ticks
* Timeframe skipping after signal closes
* VWAP caching per tick/candle
* Async generators stream without array accumulation
* Interval throttling prevents excessive signal generation
* Singleshot initialization runs exactly once per instance
* LiveMarkdownService bounded queue (MAX_EVENTS = 25) prevents memory leaks
* Smart idle event replacement (only replaces if no open/active signals after last idle)

**Use Cases:**

* Algorithmic trading with backtest validation and live deployment
* Strategy research and hypothesis testing on historical data
* Signal generation with ML models or technical indicators
* Portfolio management tracking multiple strategies across symbols
* Educational projects for learning trading system architecture
* Event-driven trading bots with real-time notifications (Telegram, Discord, email)
* Multi-exchange trading with pluggable exchange adapters

**Test Coverage:**

The framework includes comprehensive unit tests using worker-testbed (tape-based testing):

* **exchange.test.mjs:** Tests exchange helper functions (getCandles, getAveragePrice, getDate, getMode, formatPrice, formatQuantity) with mock candle data and VWAP calculations
* **event.test.mjs:** Tests Live.background() execution and event listener system (listenSignalLive, listenSignalLiveOnce, listenDone, listenDoneOnce) for async coordination
* **validation.test.mjs:** Tests signal validation logic (valid long/short positions, invalid TP/SL relationships, negative price detection, timestamp validation) using listenError for error handling
* **pnl.test.mjs:** Tests PNL calculation accuracy with realistic fees (0.1%) and slippage (0.1%) simulation
* **backtest.test.mjs:** Tests Backtest.run() and Backtest.background() with signal lifecycle verification (idle → opened → active → closed), listenDone events, early termination, and all close reasons (take_profit, stop_loss, time_expired)
* **callbacks.test.mjs:** Tests strategy lifecycle callbacks (onOpen, onClose, onTimeframe) with correct parameter passing, backtest flag verification, and signal object integrity
* **report.test.mjs:** Tests markdown report generation (Backtest.getReport, Live.getReport) with statistics validation (win rate, average PNL, total PNL, closed signals count) and table formatting

All tests follow consistent patterns:
* Unique exchange/strategy/frame names per test to prevent cross-contamination
* Mock candle generator (getMockCandles.mjs) with forward timestamp progression
* createAwaiter from functools-kit for async coordination
* Background execution with Backtest.background() and event-driven completion detection


# backtest-kit interfaces

## Interface WalkerStopContract

This interface defines what happens when a "walker," which is a component performing a trading strategy, is told to stop. It’s like a notification that a strategy is being paused or halted.

When a walker needs to be stopped, this interface provides information about exactly which strategy and walker are being affected, and on what trading symbol.  The `walkerName` is especially useful when you have multiple strategies running concurrently on the same asset.

Importantly, these stop signals are only used during backtesting and don’t represent real-time events. The `when` property indicates the precise point in time within the backtest simulation when the walker was stopped, related to the strategy's processing time.

## Interface WalkerStatisticsModel

The WalkerStatisticsModel helps organize and present the results of backtesting different trading strategies. Think of it as a container holding information about how each strategy performed. 

It builds upon the existing IWalkerResults, adding details specifically for comparing strategies against each other. 

Inside, you'll find a list called strategyResults, which contains all the individual results for each strategy that was tested – allowing you to see how they stack up.

## Interface WalkerContract

The WalkerContract represents updates you'll receive as strategies are being compared during a backtest. Think of it as a progress report showing how each strategy performs relative to others.

Each report contains details like the walker's name, the exchange and timeframe used, the symbol being tested, and the name of the strategy that just finished its backtest.

You'll also get key statistics from that backtest, a specific metric value being tracked, and information about the best-performing strategy seen so far.

The report also keeps track of how many strategies have been tested and the total number planned, along with the virtual time of the backtest. Because these are backtest-only events, you can rely on that information for filtering purposes.

## Interface WalkerCompleteContract

This interface represents the final notification that a backtest walker has finished running. It signals that all the strategies have been tested and the comparison is complete. The notification includes details such as the walker's name, the trading symbol being tested, the exchange and timeframe used, and the optimization metric applied. 

You'll find information on the total number of strategies evaluated, along with which strategy performed best and its corresponding metric value and statistics. It also confirms that the walker operates exclusively within the backtest environment and provides the virtual execution time, which is the timestamp of the last candle processed during the backtest, and not actual time.

## Interface ValidationErrorNotification

This notification lets you know when a validation check fails during your backtesting or live trading. It's specifically triggered when the risk validation functions encounter a problem. Each notification has a unique ID to help you track it, along with a detailed error object that includes helpful information like a stack trace and extra data. You'll also find a clear, human-readable message explaining what went wrong, making it easier to understand and fix the issue. Importantly, this notification indicates that the error arose from a live context, not the backtest itself.

## Interface ValidateArgs

This interface, `ValidateArgs`, acts as a blueprint for ensuring the names you're using in your backtesting configurations are correct. Think of it as a safety net to prevent errors caused by typos or incorrect references.

It defines properties like `ExchangeName`, `FrameName`, `StrategyName`, `RiskName`, `ActionName`, `SizingName`, and `WalkerName`. 

Each of these properties expects an enum object - essentially a set of predefined, valid values.  The backtest-kit uses these enums to check if the names you've provided actually exist within its registered components, helping you catch issues early on.  This makes it easier to build robust and reliable backtesting systems.

## Interface TrailingTakeCommitNotification

This notification signals that a trailing take profit action has been executed, providing detailed information about the trade. It includes a unique identifier, timestamp, and whether the event occurred in backtest or live mode. You'll find specifics about the trading pair, strategy, and exchange involved, along with the signal's unique ID.

The notification breaks down the details of the trailing take, including the percentage shift from the original take profit distance, current price, and the trade direction (long or short).  It also provides key pricing information – the entry price, adjusted take profit and stop loss prices, and their original values before any trailing adjustments.

Furthermore, it delivers important financial data like the position cost, leverage multiplier, margin mode, and comprehensive performance metrics including total entries, partial closes, P&L, peak profit, max drawdown, and associated prices and percentages.  The notification also captures the complete history of DCA entries and partial closes, dividend accruals, and crucial timestamps throughout the signal's lifecycle. A free-form note field allows for an optional description of the signal's reason.

## Interface TrailingTakeCommit

This interface describes a trailing take profit event within the backtest-kit framework. It's used to signal when a trailing stop mechanism has adjusted a trade's take profit level.

The `action` property confirms this is a trailing-take event.  The `percentShift` tells you how much the take profit was adjusted as a percentage.

Crucially, it provides details about the trade’s performance up to that point, including the `currentPrice` at the time of adjustment, the overall `pnl`, the `peakProfit` achieved, and the `maxDrawdown` experienced.

You'll also find information about the trade itself, like the `position` direction (long or short), `priceOpen` (entry price), and the updated `priceTakeProfit` and `priceStopLoss`. The original take and stop loss prices, `originalPriceTakeProfit` and `originalPriceStopLoss`, are also included for reference.

Finally, timestamps for when the signal was created (`scheduledAt`) and the position was activated (`pendingAt`) are available.

## Interface TrailingStopCommitNotification

This notification tells you when a trailing stop order has been triggered and executed. It's like a detailed report about what happened when your trailing stop kicked in.

You'll find information about the trade, including the symbol (like BTCUSDT), the strategy that made the signal, and whether it happened during a backtest or live trading.

The notification includes key pricing data like the entry price, take profit, and stop-loss prices, both original and adjusted by the trailing stop. It also breaks down the position's financial history, like how many entries were used (for averaging) and any partial closes that occurred.

You can see the overall profit and loss (both in percentage and USD), as well as the peak profit and maximum drawdown experienced by the position, along with associated prices and entry counts. Detailed information about the DCA entries, partials, and accruals for the position are also provided. Finally, there's a timestamp for when the action happened, and an optional note explaining the signal's reason.

## Interface TrailingStopCommit

This interface represents an event triggered when a trailing stop mechanism adjusts a trade's stop-loss price. It provides detailed information about the adjustment and the state of the associated position.

The `action` property clearly identifies this event as a "trailing-stop" action. 

You'll find the `percentShift` value which indicates how much the stop-loss price was adjusted, expressed as a percentage. It also includes the `currentPrice` at the time of the adjustment, giving you context for the change.

Importantly, the event carries performance data for the position, including the total `pnl` (profit and loss), `peakProfit`, and `maxDrawdown` experienced so far.

The `position` property tells you whether this is a long (buy) or short (sell) trade, while `priceOpen` records the initial entry price. You can see both the `priceTakeProfit` and `priceStopLoss` – the effective prices after the trailing adjustment – alongside their original values (`originalPriceTakeProfit` and `originalPriceStopLoss`) to track how the trailing has impacted them. Finally, `scheduledAt` and `pendingAt` timestamps provide valuable timing information for the event and the position's activation.

## Interface TickEvent

This interface, `TickEvent`, acts as a central container for all the data you receive when something happens in your trading system. Think of it as a standardized report card for every event, whether it's a signal being scheduled, a trade opening, or a position closing. It collects all the relevant details – timestamps, action types, prices, and even DCA entry history – so you don't have to piece them together from different sources.

It breaks down into several key areas:

*   **Basic Information:** You'll find the time the event happened (`timestamp`), what type of event it was (`action`), and details related to the trade like the symbol and signal ID.
*   **Pricing and Order Details:** Important pricing data like the open price, take profit, and stop-loss are included. You’ll also find the original prices before any modifications, helpful for tracking changes.
*   **DCA and Partial Closings:** If your strategy uses dollar-cost averaging (DCA), the `entries` array provides the history of those entries. Similarily, `partials` array tracks any partial close operations.
*   **Performance Metrics:**  Key performance indicators like P&L cost, percentage, and peak/fall P&L are all present.
*   **Specific Event Details:** For closed or cancelled positions, you'll have reasons logged. Duration of the trades are also captured for closed positions.

Essentially, `TickEvent` gives you a comprehensive snapshot of what’s happening in your backtest, enabling more detailed analysis and reporting.

## Interface SyncStatisticsModel

This model helps you understand how your signals are syncing. It bundles together all the individual sync events into a list, allowing you to see every detail of each one.  You'll also find a simple count of the total sync events that occurred, along with the number of times signals were opened and closed during syncing. This provides a quick overview of the syncing activity related to your signals.

## Interface SyncEvent

The `SyncEvent` holds all the important data about what's happening during a trading signal’s lifecycle, making it easy to generate reports. Each event includes details like the exact time it occurred, the trading pair involved, the strategy and exchange used, and a unique ID for the signal. 

You'll find information on the trade's direction (long or short), entry and stop-loss prices, and even the original prices before any adjustments like trailing stops or DCA averaging. It also keeps track of when the signal was initially created, when the position became active, and how many entries and partial closes were executed. 

For closed positions, you'll see the profit and loss (PNL), the highest profit achieved, the largest drawdown, and the reason for the closing. A flag indicates whether the event came from a backtest. Finally, there's a timestamp representing when the event itself was recorded.

## Interface StrategyStatisticsModel

This model bundles together statistics about your trading strategy's actions. It gives you a detailed breakdown of what's happening as your strategy executes.

You'll find a complete list of all events that occurred, along with their specifics, stored in the `eventList` property.  Beyond that, it offers counts for various common events like cancellations, pending order closures, profit-taking actions, loss-taking actions, trailing stops, and more. The `totalEvents` property gives you a simple count of everything.  It also includes event counts related to dividend recordings.

## Interface StrategyPauseNotification

This notification signals a change in the pause state of a trading strategy. It's triggered when the strategy's pause flag is toggled – essentially, when pausing or resuming the strategy. 

When a strategy is paused, it stops creating new trades but continues to manage any existing open positions or pending orders. The notification provides key details about the change, including a unique ID, the exact time of the change, whether it happened during a backtest or live trading, the trading symbol involved, the strategy’s name, the exchange and frame being used, and the new pause state (true for paused, false for resumed). You’ll also find a timestamp indicating when the notification itself was created.

## Interface StrategyEvent

This data structure holds all the details about what's happening with a trading strategy, making it easy to generate reports. It essentially captures every significant action taken, whether it's a new trade, a partial profit taking, or a stop-loss adjustment. Each event includes information like the timestamp, the trading pair involved, the strategy's name, and the current market price.

You'll find details about the position itself, including the entry price, take profit, and stop-loss levels, along with how those levels might have been adjusted by trailing stops. For strategies that use averaging (DCA), you can see the history of entry prices and partial closes.

It also tracks financial information like the P&L and any dividends or staking rewards earned. A "note" field allows for adding extra context to each event, such as comments from code changes. Finally, you can identify whether the action occurred during a backtest or a live trading session.

## Interface SignalScheduledNotification

This notification type signals that a trading signal has been scheduled for future execution. It provides a wealth of information about the upcoming trade, including a unique identifier, the time it was scheduled, and whether it’s part of a backtest or live trading. You'll find details about the trading pair, the strategy that generated the signal, and the exchange it will be executed on.

The notification breaks down the trade specifics – position direction (long or short), target entry price, take profit, and stop loss levels, along with their original values before any trailing adjustments. It also provides details around the execution, including the number of entries for averaging (DCA) and partial closes.

Beyond the core trade parameters, you’ll receive performance metrics such as peak profit, maximum drawdown, and profit/loss percentages, all calculated relative to the entry price.  A historical record of entries and partial closes is included, along with dividend or staking accruals. Finally, the notification includes a timestamp of when the signal was created and an optional note describing the reason for the signal.

## Interface SignalOpenedNotification

This notification tells you when a new trade has been opened. It's like a detailed report card for a freshly started position, whether it's part of a backtest or a live trade.

Here's what you'll find in the notification:

*   **Basic Info:** An ID to track the notification, when it happened (timestamp), and whether it's from a backtest or live trading.
*   **Trade Details:** The trading pair (like BTCUSDT), the strategy that triggered the trade, the exchange used, the trade direction (long or short), and the entry price.
*   **Price Targets:**  Information about the take profit and stop loss prices, as well as their original values before any adjustments.
*   **DCA and Partials:** Details about any averaging (DCA) entries and partial closes that were executed.
*   **Cost & Leverage:** The initial cost of the trade and any leverage multiplier applied.
*   **Risk Management:** Flags indicating if the trade uses isolated margin.
*   **Performance Snapshot:** Key performance indicators (KPIs) like total profit/loss (PNL), peak profit, maximum drawdown, and percentage gains/losses.
*   **Historical Data:**  Records of the trade's entry and exit prices for PNL calculations.
*   **Notes:** A brief explanation of why the signal was triggered.
*   **Timestamps:** When the signal was created, went pending, and when this notification was generated.



Essentially, it provides a comprehensive look at the opening of a new trading position and its initial setup.

## Interface SignalInfoNotification

This notification lets you know when a trading strategy is sharing extra information about an open position. Think of it as a way for strategies to give you updates beyond just entry and exit points.

Each notification includes a unique ID, a timestamp, and whether it's from a backtest or live trading. You'll see details like the trading pair (e.g., BTCUSDT), the strategy's name, and the exchange involved.

It also provides key position data: entry price, take profit and stop loss levels (and their original values before any adjustments), position direction (long or short), and the initial cost.  You'll find information about any averaging (DCA) with the number of entries and partial closes. 

The notification also delivers a snapshot of the position's performance: total PNL, peak profit, maximum drawdown, and percentage profit/loss.  You’ll see how those numbers were calculated, including entry and exit prices. There's a history of all entries and partial closes, as well as any dividends or staking accruals. 

Finally, there's an optional note from the strategy itself, giving you additional context.  There are also optional identifiers for linking this notification to other systems and timestamps representing when the signal was scheduled, pending, and created.

## Interface SignalInfoContract

This structure, `SignalInfoContract`, is designed to let your trading strategies send custom messages and data about their actions. Think of it as a way to communicate important information about open positions – maybe debugging details, custom annotations, or notifications you want to send to external systems. 

When a strategy uses the `commitSignalInfo()` function, this contract defines the data that gets passed along. It includes details like the trading symbol, the strategy’s name, the exchange being used, and the current price. You'll also find the original data used to generate the signal, a custom note from the strategy, and an optional ID to link events. 

Crucially, it tells you whether the event came from a backtest (historical data) or live trading, and provides timestamps and date information for precise tracking.  Essentially, it's a standardized way for strategies to share valuable context about their trading decisions.

## Interface SignalEventContract

This interface defines what happens when a pending trade is either opened or closed within the backtesting framework. You can use it to keep track of the status of your signals without needing to constantly monitor every single data point. When a signal is opened or closed, an event is triggered, letting you know which symbol, strategy, and exchange is involved.

The event includes details like the timeframe, all the signal data, and the reason for closing, if applicable. You’ll also get the current price at the time of the event (entry price when opening, closing price when closing), whether it’s a backtest or live trade, and the exact timestamp of the event. This helps you understand precisely when the event occurred, whether it's based on real-time data or historical backtest data. Essentially, it provides a clear log of the lifecycle of your pending signals.


## Interface SignalData

This interface describes the data for a single, completed trading signal – think of it as a record of one trade. Each signal has a name, a unique ID, and details about the asset being traded (like its symbol and whether you were going long or short).  Crucially, it includes the profit and loss (PNL) of the trade, expressed as a percentage, along with a reason explaining why the signal was closed. Finally, it stores the exact timestamps for when the trade was opened and closed, allowing for a full timeline of its life.

## Interface SignalCommitBase

This interface describes the core information you'll find in every signal commit event, whether you're running a backtest or live trading. Each signal commit provides details like the trading pair’s symbol, the name of the strategy that generated it, and the exchange used. Backtesting events will also include the timeframe used, while live events will not.

You'll get a unique ID for each signal, along with its timestamp and a `Date` representation of that time. The signal commit will also tell you how many entries or partial closes have been executed. A key piece of information is the `originalPriceOpen`, representing the price at which the initial trade was placed. The full signal data is included, and there’s even a field for an optional note to describe the reason behind the signal.

## Interface SignalClosedNotification

This notification tells you when a trading position managed by a strategy has been closed, whether it's a backtest or a live trade. It provides a comprehensive snapshot of the closed position, including details like the strategy used, the exchange it ran on, the trade direction (long or short), and the entry and exit prices. You’ll find key metrics like profit/loss (both as a percentage and in USD), peak profit, and maximum drawdown, alongside information about any DCA entries and partial closes that occurred. Essentially, it's a detailed report card for each closed trading opportunity, giving you insight into its performance and the factors that influenced its outcome. The 'closeReason' field explains why the position was closed – whether it was a take profit, stop loss, or other event.



The notification includes a wealth of data:

*   **Identification:** Unique identifiers for the signal, notification, and trade.
*   **Timing:** Precise timestamps for various stages, from creation to closure.
*   **Pricing:** Entry, exit, take profit, and stop loss prices, both original and adjusted for trailing.
*   **Position Details:** Details about DCA entries, partial closes, and accrued dividends.
*   **Performance:** Detailed calculations of P&L, peak profit, and maximum drawdown.
*   **Reasoning:** Explanation for why the position was closed and any relevant notes.

## Interface SignalCancelledNotification

This notification tells you when a trading signal that was scheduled to execute was cancelled before it actually happened. It provides a wealth of information about the cancelled signal, including a unique identifier, the timestamp of the cancellation, and the reason why it was cancelled. You'll find details about the trading strategy involved, the exchange it was intended for, and the intended trade direction (long or short). 

The notification also includes details about the planned trade, such as the take profit and stop loss levels, as well as information about the position's financial metrics like cost, PNL, and leverage. It also keeps track of partial closes and DCA entries if any were planned before cancellation. Lastly, you can see when the signal was initially scheduled and how long it waited before being cancelled, and notes on why the cancellation occurred. This is useful for troubleshooting and understanding why a signal didn't execute as planned.

## Interface Signal

The `Signal` object holds all the information about a trading signal generated by a strategy. It keeps track of when a position should be opened, potentially when to take partial profits, and any accruals related to the signal.  The `priceOpen` property simply tells you the price at which the position was initially entered.

Internally, the `_entry` property is an array of objects detailing the specific entry events for the signal - when the strategy indicated a buy or sell. `_partial` similarly stores any partial profit-taking instructions. Finally, `_accruals` manages any accruing values tied to the signal, like interest or dividends.

## Interface Signal$5

This interface, Signal$5, represents a trading signal with some key details about its execution. It keeps track of the entry price for a position, which is simply the price at which the trade was initiated. 

You'll also find information here about entries, partial adjustments, and accrued values related to the signal.  Essentially, it acts as a record of the signal's history and how it has impacted a trade over time. The `_entry`, `_partial`, and `_accruals` properties are likely used internally to manage the signal's lifecycle and calculations.

## Interface Signal$4

This `Signal$4` object represents a trading signal, providing key information about a potential trade. It keeps track of the entry price used when initiating a position. 

Furthermore, it stores details about entries – specifically, a list of `ISignalEntry` objects outlining the specifics of each entry point. It also maintains a record of partial adjustments or modifications to the position through `ISignalPartial` entries.

## Interface Signal$3

This describes a signal's details within the backtest-kit framework. The `priceOpen` property tells you the price at which a trade was initiated. The `_entry` property holds information about when and how a position was first opened, detailing the entry points. Similarly, `_partial` keeps track of any partial exits that occurred during the signal’s lifecycle.

## Interface Signal$2

The `Signal$2` interface represents a trading signal that accumulates historical data. It essentially holds a record of how the signal has performed over time.

The `_accruals` property is the core of this signal; it's a list containing details about each historical instance of the signal, providing a timeline of its behavior. Examining `_accruals` lets you analyze the signal's past performance, like how often it triggered and what the results were.


## Interface Signal$1

This `Signal` object holds crucial information about a trading signal. It tracks the initial entry price of a position with the `priceOpen` property. 

The `_entry` array stores details about each entry point taken based on the signal, recording when and how the position was initiated. 

Similarly, `_partial` keeps track of any partial exits or adjustments made to the position, allowing you to analyze the signal's effectiveness throughout its lifecycle. 

Finally, `_accruals` records any accumulated values, perhaps representing things like dividends or interest earned during the signal's duration.

## Interface ScheduleStatisticsModel

The ScheduleStatisticsModel gives you a clear picture of how your scheduled signals are performing. It tracks everything from the total number of signals scheduled, opened, and cancelled, to key performance indicators like cancellation and activation rates. You’ll find a detailed list of all scheduled events, allowing you to examine individual signal behavior. Metrics like average wait times for cancellations and activations help you identify potential bottlenecks or areas for optimization in your trading strategy. The cancellation rate indicates how often signals are being cancelled, while the activation rate shows how many scheduled signals successfully become active trades.

## Interface SchedulePingContract

This contract, `SchedulePingContract`, provides information about scheduled signals as they're being monitored. Think of it as a regular check-in happening every minute while a signal is active – meaning it's not canceled or activated yet.

It's primarily used to help you keep track of the signal’s lifecycle and build custom monitoring logic. You can listen for these pings to react to changes in the signal's state, or trigger actions based on market conditions.

Each ping contains details about the trading pair (symbol), the strategy using it, the exchange involved, and the timeframe (or frame name) associated with the signal. You'll also get the full signal data, the current price, whether it’s a backtest or live execution, and a timestamp with precise timing depending on whether you are in backtest or live mode. This timestamp represents either the candle’s timestamp during backtesting or the wall-clock time during live trading.

## Interface ScheduleEventContract

This interface helps you keep track of when signals are scheduled and when they’re removed before they ever actually start trading. Think of it as a notification system for signals that are waiting to be activated.

You'll receive these notifications – either "scheduled" for when a signal is added to the schedule, or "cancelled" when it's removed – without needing to monitor all the regular trading signals. This is useful if you just want to know about the scheduling process itself.

Each notification includes details like the trading symbol, the strategy that created it, the exchange it's on, and the timeframe it's associated with.  You also get the complete signal data, the reason for cancellation (if applicable), the current price at the time of the event, whether it's a backtest or live trade, and the exact timestamp and date/time of the event. When a signal is cancelled, a 'reason' property will tell you why - such as a timeout, price rejection, or user cancellation.

## Interface ScheduledEvent

This data structure holds all the important details about trading events, whether they were scheduled, opened, or cancelled. Think of it as a central record for each signal, collecting key information like when it happened, what action was taken (scheduling, opening, or cancelling), and the specific trading details. 

You’ll find things like the trading symbol, a unique signal ID, the position type (long or short), and any notes associated with the signal. For scheduled events, it includes the planned entry price and stop-loss/take-profit levels. 

If a signal was cancelled, you'll see reasons like "timeout" or "user initiated," along with a cancellation ID. Opened positions have a timestamp indicating when they became active and duration information. For signals that use DCA (Dollar Cost Averaging), details about the total entries and partial closes are also included. It even tracks the unrealized profit/loss (PNL) at the time of the event, giving you a snapshot of the signal’s financial performance.

## Interface RiskStatisticsModel

This model helps you understand how often your risk controls are being triggered and why. It collects information about risk rejection events, giving you a breakdown of what's happening. 

You'll find a complete list of all the risk events that occurred, along with a total count of all rejections. To help pinpoint issues, it also organizes rejections by the specific trading symbol involved and by the strategy that generated them. This allows you to easily identify which symbols or strategies are most frequently encountering risk controls.

## Interface RiskRejectionNotification

This notification alerts you when a trading signal is blocked by your risk management rules. It’s a way to understand why a signal didn't get executed, whether you're running a backtest or live trading. 

The notification includes important details like the symbol involved, the name of the strategy that generated the signal, and a clear explanation of *why* the signal was rejected. You’ll also find data about the current market price, the trade direction (long or short), and the planned take profit and stop-loss levels. 

It even provides information on your active positions, leverage settings, and a unique identifier for tracking the rejection. This comprehensive data helps you diagnose and refine your risk management rules to improve trading outcomes.

## Interface RiskEvent

This data structure captures information about when a trading signal was blocked due to risk management rules. Each time a signal is rejected – meaning the system wouldn't place a trade based on it – this record is created. It includes details like when the rejection occurred, which trading pair was involved, the specifics of the signal itself, the name of the strategy and exchange, the timeframe being used, the current market price, how many positions were already open, and a unique ID for tracking the specific rejection. 

You’ll also find a note explaining why the signal was rejected and whether the event happened during a backtest or live trading. This information is really useful for understanding and analyzing your risk management effectiveness and identifying potential issues.

## Interface RiskContract

The `RiskContract` represents a rejected trading signal due to risk validation. It's designed to help you understand *why* a signal wasn't executed, focusing on actual risk management events instead of every possible signal.

Think of it as a detailed report card for each rejected trade.  You'll find key information like the trading pair (`symbol`), the signal itself (`currentSignal`), which strategy tried to execute it (`strategyName`), and the timeframe it applied to (`frameName`). It also includes the exchange involved (`exchangeName`), the market price at the time of rejection (`currentPrice`), and how many other positions were already open (`activePositionCount`).

A unique identifier (`rejectionId`) helps track each rejection, along with a human-readable explanation (`rejectionNote`) describing the reason for the rejection.  You’ll also see a precise timestamp (`timestamp` and `when`) to know exactly when the rejection happened, and whether it was during a backtest or live trading (`backtest`).  The `when` field is particularly important, showing the virtual execution time during backtests and the real-world time during live trading.

## Interface ProgressWalkerContract

The `ProgressWalkerContract` provides updates on the progress of a background task, like when analyzing trading strategies. It tells you which walker, exchange, and frame are being used, along with the trading symbol involved.

You’ll see information about the total number of strategies being evaluated and how many have already been processed, giving you a clear picture of how far along the process is. A percentage completion value shows the overall progress.

Importantly, these progress updates are specific to backtesting scenarios – they’re not meant for live trading. The `when` property gives you a timestamp representing when the last strategy was analyzed, using the candle timestamp and never representing real-world time.

## Interface ProgressBacktestContract

This interface helps you monitor the progress of a backtest. It provides updates during the backtesting process, giving you information about how far along the system is.

You'll see details like the exchange and strategy being used, the trading symbol, the total number of historical data points (frames) the backtest will analyze, and how many have already been processed. 

A progress percentage lets you easily visualize the completion status, and a timestamp shows the virtual time the backtest is currently simulating. It’s a way to keep track of lengthy backtest runs and ensure everything is proceeding as expected. Finally, a flag confirms this event is specifically related to a backtest, ensuring consistency in how progress is tracked.

## Interface PerformanceStatisticsModel

This model holds all the performance data collected during a backtest, organized by the strategy that generated it. Think of it as a single container for everything you need to understand how a trading strategy performed.

You'll find the strategy's name, a count of all the performance events recorded, and the total time it took to calculate those metrics.  The `metricStats` property is key – it breaks down the performance data into categories, allowing you to analyze different aspects of the strategy's behavior.  Finally, the `events` array contains all the individual, raw data points that make up the performance statistics, which you can use for more detailed analysis.


## Interface PerformanceContract

The `PerformanceContract` helps you understand how quickly your trading strategies are running. It’s like a detailed log that captures timing information during backtesting or live trading. 

Each entry in this log, or "contract," records when something happened, how long it took, and what part of your system was involved. 

You’ll find details like the exact time of the event (both the system time and the trading timeframe time), the type of operation being performed (like order placement or data retrieval), and the names of the strategy, exchange, and trading symbol. 

The `PerformanceContract` is invaluable for identifying slowdowns, optimizing your code, and making sure everything runs smoothly. It’s particularly useful in backtest mode to understand how your strategy performs over time, but it also provides useful performance insights when trading live.

## Interface PauseContract

This interface describes the notifications you'll receive when a trading strategy is paused or resumed. When a strategy pauses, it stops generating new trades, but any existing orders will still be managed and closed as usual.

The notification includes details like the trading symbol involved (e.g., BTC/USDT), whether the strategy is now paused or resumed, and the exact time of the change.  You'll also find information about the strategy’s name, the exchange it’s using, the timeframe being analyzed (like "1m" or "5m"), and whether this is a live trading event or a backtest simulation. This extra information allows you to customize how you respond to these events—for example, sending different notifications for live and backtest pauses. The timestamp and `when` property give you the time of the pause/resume event which is useful for logging and display purposes.

## Interface PartialStatisticsModel

This model helps you understand the results of your trading backtests, specifically focusing on partial profits and losses. It keeps track of every event that contributed to your profit or loss, letting you analyze them in detail. 

You'll find a comprehensive list of these events in the `eventList` property, along with the total number of events recorded in `totalEvents`.  The `totalProfit` tells you how many times your trades resulted in a profit, while `totalLoss` shows you the number of times they resulted in a loss. These details can be really helpful for fine-tuning your trading strategies.

## Interface PartialProfitContract

This interface represents a notification that a trading strategy has reached a partial profit milestone, like 10%, 20%, or 30% profit. It's used to keep track of how a strategy is performing and to manage take-profit actions along the way. Each profit level is only reported once for each trade, even if prices move rapidly.

The notification includes details like the trading pair (e.g., BTCUSDT), the strategy name, the exchange used, and the frame involved (which is empty for live trading).  You'll also find the original signal data, the current market price when the profit level was hit, and the specific profit percentage achieved. A flag indicates whether this event came from a backtest (historical data) or live trading. Importantly, a timestamp and a date are provided, with the "when" representing the virtual execution time during backtests.

## Interface PartialProfitCommitNotification

This notification tells you when a partial profit has been taken on a trade, whether it's happening in a test environment or live trading. It provides a wealth of information about the trade, including a unique ID, when it happened, and whether it was part of a backtest. You'll see details like the trading pair, the strategy that triggered it, and the current price at the time of the partial close.

The notification also breaks down the trade's history, including the original entry price, take profit and stop loss levels, and how many entries and partials have been executed.  Crucially, it provides a full P&L picture, from entry to partial close, along with data about peak profit and maximum drawdown.  You can even see the DCA entry history, partial close history, and any dividend or staking accruals related to the trade.  Finally, a note field allows for optional human-readable descriptions for clarity.

## Interface PartialProfitCommit

This describes what happens when your trading strategy takes a partial profit – closing off a portion of your position. It contains all the key details about that event, letting you understand exactly what happened and why. You’ll find information such as the percentage of the position that was closed, the current market price at the time, and a breakdown of the profit and loss (pnl) realized from that partial closure. 

It also includes important historical data like the highest profit reached during the position’s lifetime, the biggest drawdown experienced, the original entry and take profit/stop loss prices (before any trailing adjustments), and timestamps marking when the signal was created and the position was activated. Essentially, this provides a complete picture of the partial profit decision and its context within the larger trading strategy.

## Interface PartialProfitAvailableNotification

This notification signals that a trading strategy has reached a pre-defined profit milestone, like 10%, 20%, or 30% gain. It's triggered either during backtesting or in live trading. The notification includes a unique ID, the timestamp of when the milestone was hit, and detailed information about the trade, such as the symbol, strategy name, exchange, and the entry and exit prices.

You'll find data about the position itself—whether it's a long or short trade—along with the original and adjusted take profit and stop loss prices.  It also provides key performance indicators (KPIs) like total profit/loss (both in USD and percentage), maximum drawdown, and peak profit, alongside a history of entries and partial closes. Additional details like DCA entry information, leverage multiplier, and margin type (isolated or not) are also included for a full picture of the trade's progression. The notification even contains notes, scheduled and pending timestamps, and the creation timestamp of the notification itself.

## Interface PartialLossContract

The PartialLossContract represents a notification that a trading strategy has reached a predefined loss level, like a 10% or 20% drawdown. It’s designed to help you keep track of how your strategies are performing, especially in situations where they might be experiencing losses. This notification is triggered when a signal hits these loss milestones, allowing components like reporting services and user-defined callbacks to react.

Each notification includes a lot of important information: the trading symbol, the strategy's name, the exchange and frame being used, and the full signal data from when the trade was initiated.  You’ll also find the current market price and the specific loss level reached (expressed as a percentage). The contract also clarifies whether the event occurred during a backtest or live trading session, and provides timestamps and date information for precise tracking.  Essentially, it's a detailed record of partial stop-loss events, helping you monitor and analyze strategy performance.


## Interface PartialLossCommitNotification

This notification signals that a partial closing of a trading position has occurred, whether it’s during a backtest or live trading. It provides a wealth of details about the trade, including a unique identifier, the exact time it happened, and whether it was part of a test or real-world execution.

You’ll find information on the specific strategy and exchange involved, along with key price points like the entry price, take profit, and stop loss levels—both as initially set and after any trailing adjustments.  

The notification also breaks down the position's history, detailing any DCA entries, previous partial closes, and associated accruals.  It provides a comprehensive view of the position’s performance, including P&L, peak profit, maximum drawdown, and relevant pricing data. Finally, you can see the details surrounding signal creation, scheduling, and pending states, alongside any associated notes.

## Interface PartialLossCommit

This describes a partial loss event within a trading strategy. When a strategy takes a partial loss, this object provides details about what happened. 

It tells you the percentage of the position that was closed, the current market price at the time, and the profit and loss (pnl) realized from that partial closure.  

You'll also find information on the position’s performance, including the highest profit achieved (peak profit) and the largest drawdown experienced. The object also includes the original entry price, take profit, and stop loss prices, as well as how they may have been adjusted due to trailing. 

Finally, it provides timestamps marking when the signal was created and when the position was initially activated.

## Interface PartialLossAvailableNotification

This notification signals that a trading strategy has reached a predefined loss level, like -10% or -20%. It's a heads-up about the position’s performance, letting you know when it’s experiencing a significant drawdown.

The notification includes a lot of useful details like when the loss level was hit, whether it’s from a backtest or live trading, the trading pair involved, and the strategy that generated the signal. You’ll also find information about the entry price, current market price, and the stop-loss and take-profit levels, both the original and adjusted for trailing. 

It also gives a breakdown of the trade's financial performance, including the cost of entry, profit/loss percentages and amounts in USD, historical entry and partial close points, and key metrics like peak profit and maximum drawdown, all helping you assess the trade’s risk and potential. The notification also specifies the total entries and partials, illustrating how the position was built and managed.

## Interface PartialEvent

This interface, `PartialEvent`, bundles together all the key information you need when tracking profit and loss milestones during a trade. Think of it as a snapshot of what's happening during a trade’s lifecycle, detailing events like hitting a 10% profit or a stop-loss trigger. Each event includes details such as the exact time it occurred, whether it's a profit or loss, the trading symbol involved, the strategy name, and a unique signal identifier.

It also holds crucial price points like the initial entry price, take profit levels, and stop-loss orders, along with their original values when the signal was first generated. If your strategy uses dollar-cost averaging, you'll find information about the total entries and the original entry price before averaging.  You can see how much has been partially closed, what the unrealized profit and loss looks like at that specific moment, a descriptive note about the signal, and timestamps for when the position became active and when the signal was initially created. Finally, a flag indicates whether the trade is occurring in backtest or live mode.

## Interface OrderSyncOpenNotification

This notification tells you when a trading position has opened, either immediately or as part of a scheduled order. It’s like a detailed report card for a newly established trade, providing insights into its performance.

It identifies the unique signal and order, along with the time it was opened and whether it occurred during a backtest or live trading. You'll see the trading pair involved, the strategy that initiated the trade, and the exchange it was executed on.

Crucially, it breaks down the trade's financial details:

*   **Profit & Loss (PNL):** Total profit or loss, peak profit, maximum drawdown, and percentage changes.
*   **Entry and Partial History:** Details on all the entries and partial closes made for the position.
*   **Pricing Information:**  Entry, take profit, and stop-loss prices, along with the original values before adjustments.
*   **Trade specifics**: Direction of trade (long or short), the cost of entry, and the leverage multiplier used.

This information enables you to analyze performance, understand the nuances of signal creation, and ultimately refine your trading strategies. It also includes details about scheduled signals, giving insights into when resting orders were placed.

## Interface OrderSyncCloseNotification

This notification signals that a trading signal has been closed, whether it was due to hitting a take profit or stop loss, time expiration, or manual closure. It provides a wealth of information about the closed position, including details like the unique signal ID, the trading pair involved, and the exchange used.

You'll find data related to the position's performance, such as the total profit and loss (PNL), peak profit achieved, and maximum drawdown experienced. It also breaks down the entry and partial close history, along with any dividend or staking accruals. 

The notification also specifies the direction of the trade (long or short), entry and exit prices, and original price levels before any adjustments. It includes details about how the position was managed, like the number of entries and partials. Finally, timing information like signal creation, activation, and closing timestamps are provided, along with a reason for the closure.

## Interface OrderSyncCheckNotification

This notification provides information about a signal's order being checked, a process that happens when the trading framework verifies if an order associated with a signal is still active on the exchange. It's a ping sent to an external order management system to confirm the order's status. These checks are throttled to avoid overwhelming the system, ensuring they only occur about once every 15 minutes per signal.

The notification contains a wealth of details about the signal and its associated order, including the symbol being traded, the strategy that created it, and the exchange used. You'll find information about the order type (active or scheduled), pricing, position direction (long or short), and various price points like open, take profit, and stop loss, both original and adjusted for trailing.

It also tracks financial metrics like cost, leverage, and profit/loss (PNL), including peak profit and maximum drawdown figures.  A detailed history of entries and partial closes is included, along with dividend and staking accruals. Finally, timestamps are provided for when the signal was created, became pending, and when this specific order check notification was generated. This data offers a comprehensive snapshot of the signal's performance and order status.

## Interface OrderSyncBase

This describes the core information shared by all order synchronization events within the backtest-kit framework. Each event provides details about an order, whether it's an active order (like opening or closing a position) or a resting order being placed as part of a scheduled signal.

You'll find essential information like the trading symbol, the name of the strategy that generated the signal, and the exchange being used. The `backtest` property tells you if the event originated from a backtest or live trading environment. 

A unique `signalId` identifies each signal, and a `timestamp` and associated `Date` object represent the event's time. The complete signal data is also included in the `signal` field.  Finally, the `attempt` field tracks the number of previous failures for a particular order, helping manage retries and ensuring stability.

## Interface OrderStopContract

This event signals that a trading order associated with a signal has been definitively closed or canceled by the system. It's like a final notification about an order's fate, occurring just before the framework cleans everything up.

There are two main scenarios: the order might have been an active, open position that's now being closed, or it could have been a scheduled order that's being canceled.

The `reason` property tells you *why* the order was closed or canceled: either the system couldn't find the order anymore (perhaps it was filled or canceled elsewhere – "deleted"), or the system reached its retry limit due to temporary issues ("exhausted").  It's only used in live trading, backtest doesn't use this.

The event provides a wealth of information, including the trading pair, the strategy involved, where the trade happened, the signal ID, the time of the event, and detailed financial information about the position up to that point, such as PnL, peak profit, and drawdown. You'll also find details about the original and adjusted prices for entry, take profit, and stop loss, along with information about any DCA (Dollar Cost Averaging) or partial closing strategies used. It also provides when the signal was created and when the position became active.

## Interface OrderStopCheckNotification

This notification signals a terminal event for an order check—essentially, it means the system is winding down a monitored order due to a specific, unrecoverable issue. It's a rare occurrence, happening just once when an order is either confirmed as missing ("deleted") or has repeatedly failed checks ("exhausted").  The notification contains a wealth of information about the order, including its type ("active" for open positions, "schedule" for resting orders), the reason for termination, and key data points like the current price, entry/exit prices, P&L metrics, and entry/partial close history.  This detailed data allows for a full understanding of the order's lifecycle and the circumstances leading to its closure or cancellation. 

The notification includes the signal's creation and pending timestamps, plus detailed financial and performance metrics like peak profit, maximum drawdown, and the history of entries and partial closures. You'll find the original order parameters as well as values adjusted for trailing stops or DCA averaging. All relevant price points are included, alongside the original cost and leverage multiplier used for the position. This information is valuable for post-mortem analysis and debugging, providing a comprehensive view of what transpired with the monitored order.

## Interface OrderRejectOpenNotification

This notification signals that an order attempt failed definitively—meaning the exchange rejected it, and retrying won't help. It's a live-only event, meaning it only happens with real trades, and it won't show up during backtesting.

The notification provides a wealth of detail about the failed order. You'll find information like the unique identifier of the signal, the timestamp of the rejection, and the specific reason provided by the exchange (in the `message` field).

It also includes comprehensive performance data tied to the position, such as profit and loss (PNL), peak profit, maximum drawdown, entry and exit prices, and a history of entries and partial closes. The data paints a complete picture of the position's lifecycle up to the point of rejection.

Key details like the order type (scheduled or active) and the number of prior failed attempts (`attempt`) are also included, helping you understand the context of the rejection. You’ll also find information about the position's direction (long or short), the original and adjusted take profit/stop loss prices, and relevant details such as the cost of the entry and the PNL multiplier.

## Interface OrderRejectOpenContract

This describes what happens when a trade attempt is definitively blocked—either a live order to open a position or a scheduled entry. It's a signal that the system couldn't fulfill your request. 

The `action` property simply tells you *why* it was rejected – because of an attempt to open something.  

If the rejection was related to a scheduled entry (like a limit order), the `scheduled` property will be set to `true`.  

Finally, the `cost` property shows you the total cost associated with the trade that was rejected.

## Interface OrderRejectCloseNotification

This notification signals a rejection of a closing order—essentially, a forced close due to a problem with the broker. It only happens when the system tries to close a position and the broker declines, usually because of an error on their end. Importantly, this doesn't indicate a temporary hiccup; it’s a definitive rejection.

The notification provides a wealth of information about the rejected close:

*   **Details:** You’ll find the unique ID of the notification, when it occurred, the trading symbol, strategy name, and the name of the exchange involved.  The `signalId` is crucial, linking it back to the original order.
*   **Reason:**  The `message` field gives you the actual error message from the broker, explaining why the close was rejected.
*   **Position Data:** It includes the current market price, your Profit and Loss (PNL) at the time of rejection, along with peak profit and maximum drawdown metrics recorded during the position's lifetime. You also get details about the entry and partial close history.
*   **Trade specifics:** It specifies the trade direction (long or short) and important price points like entry, take profit, and stop loss prices, both as originally set and after any adjustments.
*   **Additional Info**: The notification also gives you details like the total cost of the initial position, leverage multiplier being used, and timestamps for various events like signal creation and position activation.  There’s even a `note` field for any custom explanation.



It's a live-only event, meaning you’ll only receive it during active trading, and it’s designed to help you understand and potentially reconcile discrepancies with the exchange’s records.

## Interface OrderRejectCloseContract

This interface describes what happens when a trading system's attempt to close a contract is definitively rejected. Think of it as a final "no" from the system – the order couldn't be executed, and the system has to handle it.

The `action` property always indicates that the rejection is related to a closing signal, clarifying the reason for the refusal. 

Crucially, the `closeReason` property tells you exactly *why* the closing order was rejected; it's the original reason the system tried to close the contract in the first place, and it's being re-applied now. This helps in understanding and responding to the failed closure.

## Interface OrderRejectBase

This event signifies that an order was definitively rejected by the exchange – it's not a temporary problem that will automatically retry. It's a notification about a permanent failure, mirroring what's happening on the exchange side.  You'll only see this event when trading live, as backtesting bypasses the exchange interaction.

Here’s what the information tells you:

*   **Type:** Indicates whether the rejected order was an active trade or a scheduled entry.
*   **Symbol, Strategy Name, Exchange Name, Frame Name:**  These identify the specific trade, strategy, exchange, and timeframe involved in the rejection.
*   **Signal ID:**  A unique identifier for the signal that triggered the order. This is critical for tracking.
*   **Timestamp & When:** Gives you the exact time of the rejection, either the virtual execution time in backtest or the real-time clock in live mode.
*   **Signal Data:** Provides the complete details of the signal that led to the rejected order.
*   **Attempt Count:** Shows how many consecutive times the order attempt failed before being permanently rejected.
*   **Price Information:**  Includes current market price, entry price, take profit, and stop loss levels, both the effective (trailing-adjusted) and original values.
*   **PNL Metrics:** Snapshot of the position’s profit and loss, peak profit, and maximum drawdown at the time of rejection.
*   **Scheduling Details:**  Provides timestamps related to signal creation and position activation.
*   **Entry & Partial Close Counts:** Details about the number of averaging entries and partial close orders.
*   **Message:**  Contains the human-readable explanation for the rejection, as provided by the broker adapter.



This event doesn’t happen for temporary errors, which are automatically retried. It's intended to be a purely informational signal—it shouldn’t influence the trading logic itself.

## Interface OrderOpenContract

This event, `OrderOpenContract`, tells you when a limit order placed by the trading framework has been filled and a position is officially opened. It's designed to help you keep external systems in sync with what's happening in the trading process, whether you’re auditing trades or connecting to another order management system. 

Think of it as confirmation that a limit buy or sell order was actually executed on the exchange. During backtesting, it’s triggered based on price movements – when the candle's low is below the target price for a long position, or the candle’s high is above the target price for a short position. In live trading, it’s fired when the exchange confirms the order fill.

The event provides a wealth of information, including the current market price, the total profit and loss (PNL) of the position so far, the peak profit, maximum drawdown, and the costs associated with entering the position. You’ll also find details about whether the order was a scheduled (limit) order versus an immediate market order, the original and effective take profit and stop-loss prices, and timing information like when the signal was initially created and when the position was activated.  The total number of entries (for DCA averaging) and partial closes is also provided, allowing you to understand the complexity of the position.

## Interface OrderFillOpenNotification

This notification confirms that a trade has been successfully opened or a resting order has been placed by the exchange. It’s a vital confirmation received *only* after the exchange has definitively executed your order – no rejected or temporary attempts trigger this. Think of it as the final word from the exchange on your order's status. 

Here’s a breakdown of what you’ll find in this notification:

*   **Key Details:** You’ll see the unique identifier, the exact time the exchange confirmed the action, the trading pair (like BTCUSDT), the strategy that initiated the trade, and the exchange used.
*   **Order Type:** It specifies whether it's an "active" order (a filled position order) or a "schedule" order (a resting entry order that was placed).
*   **Performance Snapshot:** This notification delivers a snapshot of the position’s performance, including P&L, peak profit, maximum drawdown, and percentages—providing insight into the trade's initial profitability and risk profile.
*   **Entry History:** You’ll find a history of all entries made in the position, as well as any partial closures.
*   **Pricing Information:** Discover the effective entry, take profit, and stop-loss prices, along with the original prices before any trailing adjustments.
*   **Additional Data:**  You’ll also get information on total entries, partials, schedule and pending timestamps, along with a helpful note that describes the signal’s reasoning.

## Interface OrderFillOpenContract

This data represents a confirmed order execution, indicating either a new position has been opened or a resting order has been placed. The `action` property tells you specifically what happened: either a signal triggered an open trade ("signal-open") or a resting entry order was put in place ("schedule"). If the order was a resting entry, the `scheduled` property will be true, letting you know that it’s related to a pre-set order. Finally, `cost` provides the total cost associated with establishing the position.

## Interface OrderFillCloseNotification

This notification signals a confirmed order closure on a live trading environment – it’s the final confirmation that your order actually went through with the exchange. It's a critical piece of information, arriving *after* the order closure process has completed successfully.

Here's a breakdown of what you can learn from this notification:

*   **Details of the Trade:** You'll find information about the trading pair (symbol), the strategy that initiated the trade, the exchange used, and a unique identifier for both the signal and the order.
*   **Performance Metrics:** A wealth of performance data is included – profit and loss (PNL), peak profit, maximum drawdown, entry and exit prices, and more.  This provides a complete picture of the position’s lifecycle.
*   **DCA and Partial Closures:** You can review the history of any dollar-cost averaging (DCA) entries and partial closing orders executed during the position's lifespan.
*   **Reason for Closure:**  The notification explains *why* the position was closed – whether it was a take-profit, stop-loss trigger, or time expiration.  A note field allows for additional explanation.
*   **Timing Information:** You’ll see timestamps for signal creation, position activation, and the gate confirmation, offering insights into the trading timeline.
*   **Position Details**:  You can learn the trade direction (long or short), entry/exit prices, initial position cost, leverage used, and margin mode.



Essentially, this notification gives you a comprehensive, post-trade report, allowing you to analyze and understand the full scope of the trading action that just occurred.

## Interface OrderFillCloseContract

This interface represents a confirmed exit event for a contract in your backtest. It signifies that an order to close the contract has been fully executed by the broker, whether that was triggered by a Take Profit, Stop Loss, a time-based condition, or a manual closing action. The `action` property is always "signal-close" to clearly identify this as a close event. 

The `closeReason` provides valuable insight into *why* the position was closed, giving you context for analyzing your strategy’s performance. This information can help you understand if your strategy is behaving as expected and potentially identify areas for optimization.

## Interface OrderFillBase

This document describes the `OrderFillBase` event, which is a notification about a confirmed order execution – meaning the broker has actually placed the order on an exchange. It's important to understand that this event *doesn't* happen during backtesting or when orders are rejected or transient. Think of it as the final confirmation that your trading action has been processed.

Here's what the `OrderFillBase` event tells you:

*   **Type:** Whether the order was an active order (like opening a new position or closing one) or a resting order (placed when a scheduled signal was created).
*   **Key Details:**  You'll find information like the trading symbol, strategy name, exchange, timeframe, a unique signal ID, the exact timestamp, and the complete signal details.
*   **Contextual Information:**  It also includes details about how many attempts were made to confirm the order, the market price at the time of confirmation, the current P&L, peak profit, maximum drawdown, and the trade direction (long or short).
*   **Pricing Data:**  You can see the effective entry price, take profit price, and stop-loss prices, along with their original values *before* any trailing adjustments were applied. 
*   **Scheduling Details:** If it's a scheduled order, you'll find the timestamps of when the signal was created and when the position was activated.
*   **Averaging and Partial Closings:** Information regarding DCA entries and partial closes is also provided.

Essentially, this event provides a comprehensive audit trail for your confirmed order executions, allowing you to track the performance and details of your trades in a reliable way. It’s a crucial source of information for monitoring and analyzing your trading activity.

## Interface OrderContinueContract

This event signals that the backtest-kit framework is still actively monitoring an order, instead of marking it as definitively filled or cancelled. It's a continuation of the initial order check process. The `type` property tells you whether it's an order associated with an open position (`active`) or a resting entry order (`schedule`).

The `attempt` number is crucial; a value of 0 means the order check confirmed the order’s health, resetting any failure counters. A value greater than 0 indicates a temporary failure was tolerated, meaning the framework is still assuming the order is open on the exchange, but it's keeping track of consecutive failures.  Too many failures and the framework will likely end the monitoring.

Key details about the order, such as the trading pair, strategy name, exchange, timeframe, signal ID, timestamp, and the signal itself, are all included. You'll also find essential performance information like current P&L, peak profit, max drawdown, and entry/stop loss prices – both the original and adjusted values due to trailing or averaging.  Finally, the event contains information about DCA and partial closes, which are helpful for detailed analysis. Keep in mind this event only occurs in live mode; backtests don't perform these ongoing checks.

## Interface OrderContinueCheckNotification

This notification signals that a check on an open order is still valid, meaning the order remains active or a temporary issue was handled. It's a follow-up to an earlier order check request and provides detailed information about the order's status. The information includes the order type (active position or scheduled entry), the number of times any temporary failures have been tolerated, and a wealth of data about the position's performance. 

You'll find details like the current market price, the trade direction (long or short), entry and exit prices, profit/loss calculations, and a historical record of entries and partial closes. The notification also provides context, such as the strategy name, exchange, and a human-readable note about the signal. This is a live-only notification, meaning it’s not available in backtesting environments. The system throttles these notifications to prevent overwhelming the adapter with updates.

## Interface OrderCloseContract

This event lets you know when a trading signal has been closed, whether it was due to hitting a take profit or stop loss, time expiring, or a manual close. It's designed to help external systems, like order management tools or audit logs, stay in sync with what's happening in the backtest.

The event provides lots of details about the closed position, including the current market price, the overall profit and loss (both total and peak), and the maximum drawdown experienced. You'll also find information about the original and effective entry, take profit, and stop loss prices, as well as the creation and activation timestamps. It specifies the trade direction (long or short), and importantly, the reason why the signal was closed. Finally, it tells you how many entries were involved (whether it was a single entry or an averaged position) and how many partial closes were executed.

## Interface OrderCheckContract

This interface, `OrderCheckContract`, is all about keeping track of orders related to your trading signals. It's a signal sent to ensure that orders placed by your strategies are still active on the exchange. Think of it as a regular health check for your open positions and pending orders.

When a signal is active (an open position) or scheduled (a resting order waiting to be filled), the framework periodically pings the external order management system. The system then needs to confirm whether the order is still open, or if it’s been filled, canceled, or liquidated elsewhere.

If the order check confirms the order's existence, everything continues as normal. If the check fails temporarily (perhaps a network hiccup), the framework will try again a few times before treating it as a permanent issue. However, if the order is confirmed as deleted—meaning it's no longer on the exchange—the system will close the signal (if active) or cancel the scheduled order.

This entire process doesn't happen during backtesting because there's no real exchange to interact with.

**Key details within the signal:**

*   You’ll see information about the trading pair, strategy, exchange, timeframe, signal ID, and the time of the event.
*   The `attempt` property tells you how many times a check has failed consecutively, which is useful for understanding the severity of potential problems.
*   The signal also includes current price, P&L details, and original price levels for your position, useful for monitoring performance.
*   For scheduled orders, `scheduledAt` and `pendingAt` provide insights into when the order was created and activated, respectively.
*   `totalEntries` and `totalPartials` represent the number of DCA entries and partial closes, respectively.

## Interface MetricStats

This data structure helps you understand how a specific performance measure, like order execution time or trade settlement duration, behaved during a backtest. It collects a bunch of information about that measure, providing not just the average, but also things like the minimum, maximum, and standard deviation. You'll find details like the total time spent, the number of times the measure was recorded, and percentiles like the 95th and 99th, which are useful for spotting outliers. It also tracks wait times between events, giving you a fuller picture of timing patterns. Essentially, it's a compact package of statistics designed to analyze and interpret performance data from your trading simulations.

## Interface MessageModel

This describes the structure of a single message within a chat history, like you'd find in a conversation with an AI. Each message has a `role` which tells you who sent it – whether it's a system instruction, something the user typed, a response from the AI assistant, or a result from a tool the AI used. The `content` is the actual text of the message, and sometimes there's additional `reasoning_content` to show the AI's thought process.

If the AI assistant made any calls to external tools, those are listed in the `tool_calls` section.  Messages can also include `images`, which can be provided as Blobs, raw bytes, or base64 encoded strings. Finally, a `tool_call_id` identifies which tool call a particular message is related to.

## Interface MaxDrawdownStatisticsModel

This model holds information about maximum drawdown events that occurred during a backtest or trading simulation. It provides two key pieces of data: a detailed list of each drawdown event that was recorded, showing them in chronological order from most recent to oldest, and a simple count of how many drawdown events took place overall. You can use this to understand the frequency and magnitude of losses experienced during the simulated trading period.

## Interface MaxDrawdownEvent

This data structure represents a single instance of a maximum drawdown event that occurred during a trade. It tells you when the drawdown happened (timestamp), which asset was involved (symbol), and which trading strategy generated the signal (strategyName). You'll also find a unique identifier for the signal (signalId) and whether the position was a long or short trade.

The record provides key financial details, including the overall profit and loss (pnl) for the position, the highest profit achieved (peakProfit), and the maximum drawdown experienced (maxDrawdown). It also captures the specific price levels at which the drawdown occurred, such as the current price at the time of the event, the entry price, and the configured take profit and stop loss levels. Finally, a flag indicates whether this drawdown event took place during a backtesting simulation.

## Interface MaxDrawdownContract

This defines the information shared whenever a new maximum drawdown occurs for a trading position. It's like getting a notification that a position has hit a new low point.

The notification includes details like the trading symbol, the current price, and the exact time the drawdown happened. You’ll also get the name of the strategy and exchange involved, plus the timeframe being used. 

Crucially, it provides the signal data that led to the position, and a flag to indicate whether this is happening in a historical simulation or in live trading.

Think of it as a way to keep an eye on potential risks and adjust your trading strategies accordingly, based on how much a position has lost from its peak. This data is emitted whenever a new drawdown level is reached.

## Interface LiveStatisticsModel

This model provides a comprehensive snapshot of your live trading performance, packed with statistical insights. It tracks every event from trade openings to closures, giving you a detailed history. 

You'll find core metrics like total events, win/loss counts, win rate, and average PNL to quickly assess your profitability. More advanced indicators like Sharpe Ratio, Sortino Ratio, and Calmar Ratio help evaluate risk-adjusted returns. 

It also digs deeper into trade characteristics, showing average durations, median PNL, and insights into consecutive win/loss streaks.  You can analyze directional pressure with metrics like buyerPressure, sellerPressure, and pressureImbalance. Finally, it assesses the overall trend with classifications and confidence levels, giving you a complete picture of market behavior and your strategy's performance. Keep in mind that most numeric values are set to null if they're unreliable due to calculation errors.

## Interface IWorkerRunParams

The `IWorkerRunParams` interface helps you configure how a worker process is launched. Think of it as a set of options you can provide to tell the worker where to find its code and which worker to use if you have multiple available. You don't need to specify every option – if you leave something out, it will automatically use sensible defaults. The `workerPath` tells the system where the worker’s main code file is located; if you don’t provide this, it will default to the script that started the process itself. Similarly, `workerName` identifies which specific worker to run, and if you skip that, it'll pick the first one that's been registered.


## Interface IWorkerPaperArgs

This interface defines the arguments you pass to a worker process that simulates live trading without actually executing orders. Think of it as a "paper trading" environment. 

The `paper` property, when set to `true`, tells the worker to operate in this simulated mode, allowing you to test your strategies and observe how they would perform in a real-world scenario without risking any actual capital.  All workers run within a single child process, sharing resources efficiently.

## Interface IWorkerLiveArgs

This interface, `IWorkerLiveArgs`, defines the settings for running your trading strategies in a live environment. Think of it as telling the backtest-kit framework that you want to execute your strategies against real-time market data. The key here is the `live` property, which being set to `true` signifies that the system should be operating in a live trading mode, not just a simulation. This allows for execution of strategies with actual orders and real-world conditions. Remember that when using this, all the symbols processed by a single worker will operate within the same child process.

## Interface IWorkerCallbacks

The `IWorkerCallbacks` interface lets you hook into different stages of a worker's lifecycle within the backtest-kit framework. Think of it as a way to add custom actions at specific points, but don't worry, these actions are completely optional – if you don't need a callback, just leave it out.

Specifically, `onWaitForInit` is triggered just before a worker pauses and waits for everything to be initialized. This is a handy spot to load additional configuration or schema information, especially if those things are loaded dynamically. You can use this to ensure all the necessary pieces are in place before the worker truly starts running.

## Interface IWorkerBacktestArgs

This interface defines the arguments passed to a worker process when performing a backtest. Essentially, it controls how the backtest pipeline is executed for a group of symbols. 

The `backtest` property is a simple flag that signals the worker to run the backtest process.  You *must* specify the `frameName` to indicate the timeframe for the backtest – if you have multiple timeframes registered, this removes any ambiguity.

Finally, the `cache` property lets you tell the system to pre-load candle data for the specified timeframe before the worker process even starts. This can speed things up, but be aware that downloading and caching these candles happens before any worker starts and is serialized globally, so it can add to the initial startup time.

## Interface IWorkerArgs

This interface, `IWorkerArgs`, defines the core information needed to kick off a backtesting run. Think of it as the initial setup instructions for a worker process.  You use it to tell the backtest-kit which strategy and exchange to use, though it doesn’t handle the list of symbols being tested directly – those are provided later.  If you only have one strategy and one exchange registered, you can often leave those fields blank and let the system figure it out.  You can also provide custom callbacks to hook into different stages of the worker's lifecycle.  Finally, a unique `workerName` is essential to identify each worker.

## Interface IWarmCandlesParams

This interface defines the information needed to download and store historical candlestick data. Think of it as a blueprint for requesting a chunk of past price data. 

You'll use this when you want to prepare your backtest by making sure all the historical data is already loaded. It specifies which trading pair (like BTCUSDT), which exchange you're using, the timeframe of the candles (like 1-minute or 4-hour), and the start and end dates for the data you need. Essentially, it allows you to tell the system exactly what historical data to grab and save for later use in a backtest.


## Interface IWalkerStrategyResult

This interface describes the outcome of running a single trading strategy within a backtest comparison. It bundles together essential information about that strategy’s performance. 

You'll find the strategy's name, so you know exactly which strategy produced the results.  Detailed statistics about the backtest are included, giving you a comprehensive view of its performance.

A key metric value is also provided, which is used to compare the strategy against others. Finally, the `rank` property shows you where this strategy sits in the overall comparison, with the best performing strategy receiving a rank of 1.

## Interface IWalkerSchema

The IWalkerSchema defines how to set up A/B testing for different trading strategies within the backtest-kit framework. Think of it as a blueprint for comparing strategies against each other.

You’ll give each test a unique identifier using `walkerName` and can add a helpful `note` for yourself or other developers. The schema also specifies the `exchangeName` and `frameName` to use consistently across all strategies being compared.

Crucially, you’ll list the `strategies` you want to test – these must already be defined in the system. You can also choose a `metric` like Sharpe Ratio to optimize for during the comparison. 

Finally, you can include optional `callbacks` to hook into different stages of the testing process.

## Interface IWalkerResults

The `IWalkerResults` interface holds all the information gathered after running a comparison of different trading strategies. It essentially packages up the outcome of a full test. You'll find details like the specific trading symbol that was evaluated, the exchange the strategies were run on, the name of the testing framework used (the "walker"), and the timeframe used for the backtest. Think of it as a container for everything you need to understand the context of a backtest run.

## Interface IWalkerCallbacks

The `IWalkerCallbacks` interface lets you hook into the backtest-kit’s testing process, allowing you to respond to events as strategies are run. Think of it as a way to get notified about what's happening behind the scenes.

You can define functions to be triggered when a strategy begins (`onStrategyStart`), finishes (`onStrategyComplete`), encounters an error (`onStrategyError`), or when the entire testing process is done (`onComplete`). `onStrategyComplete` also provides useful stats and a metric value from the backtest. This gives you flexibility to log progress, perform custom calculations, or update your user interface as the backtesting unfolds.

## Interface ITrailingTakeCommitRow

This interface represents a single step in a trading plan involving a trailing take-profit and commitment order. Think of it as a record of one action to be taken based on the trailing stop's movement. It holds the type of action—specifically, a "trailing-take"—along with the percentage shift that triggered it. You'll also find the price at which the trailing stop was initially set, which provides context for the shift. This information is crucial for recreating and analyzing past trading decisions.

## Interface ITrailingStopCommitRow

This interface represents a single action that needs to be taken related to a trailing stop order. Think of it as a record of a trailing stop adjustment – it tells the system to adjust a trailing stop based on a specific price shift. 

Each record contains the type of action, which is always "trailing-stop" in this case. It also includes the percentage shift that should be applied to the trailing stop, and the price at which the trailing stop was initially set. This information allows the trading system to accurately update the stop price according to the desired strategy.

## Interface ISweepTrade

The `ISweepTrade` interface represents a single trade executed within the backtest kit framework. It contains key information about the trade’s origin, execution details, and performance. 

Each trade is linked back to the specific idea (`ideaId`) and author (`author`) that initiated it, allowing for easy analysis of performance by idea or author. The `symbol` field clearly identifies the trading pair used. 

You'll find details on when the trade was opened (`entryTimestamp`) and closed (`exitTimestamp`), along with the `exitReason` explaining why it was closed. The `holdMinutesActual` provides the actual holding duration. 

Performance metrics like `pnlPercent` (profit and loss as a percentage) are also included. Finally, the `absorbedIdeas` array tracks other ideas that were blocked from entering trades while this trade was active, providing insight into opportunity cost and signal crowding.

## Interface ISweepTrack

This interface, `ISweepTrack`, represents a single author's performance under a specific trading rule. Think of it as a detailed report card for an author's strategy, capturing their raw results over a simulated trading period. Each track line describes a unique combination of rule parameters and an author.

The key is that it avoids simple "good" or "bad" judgments; instead, it provides continuous data so you can decide who to trust based on the numbers.  It includes the rule's key parameters: the `holdMinutes` (how long the trade is held), `profitLockPercent`, `hardStopPercent`, and `trailingTakePercent`, which all influence performance.

For each author and rule combination, it tracks `ideas` (every trade attempt), `hits` (successful trades where the lock or trailing took over before the stop), and calculates `hitRate` (hits divided by ideas). This comprehensive information allows users to analyze the author's performance directly, without artificial thresholds or bans imposed by the system. It's designed for detailed filtering and analysis, ensuring no information is lost.

## Interface ISweepSchema

This schema defines how a sweep (a single test run) is registered and configured within the backtest-kit framework. Each sweep needs a unique name to identify it in the registry. 

You'll also specify which data source, or "exchange," to use for fetching historical price data to generate trading signals. Be aware that the system expects a complete set of candles; missing data will result in truncated profiles and potentially impact results.

The `gridAxes` property lets you customize how different trading parameters are adjusted during the sweep.  You can freeze a parameter by setting it to a single value or let it be swept according to default settings.

You can control the order in which sweep reports are ranked using the `reportOrder` property.  Finally, `callbacks` allow you to hook into different stages of the sweep process, but these are optional and don't affect the main execution flow.

## Interface ISweepResult

This interface, `ISweepResult`, provides a complete summary of a backtesting simulation. It includes information about the trading pair being tested, like the symbol itself.

You'll find counts of various elements used in the simulation, such as the total number of ideas considered, directional ideas implemented, and profiles created. It also gives insights into trade durations, reporting average and percentile holding times.

Critically, it includes a `reports` property, which is a detailed report bucket containing performance metrics for each grid point, a ranking of the best performing points, and tracking information by author.  Essentially, it's a package containing all the key performance indicators from the simulation run.

## Interface ISweepPointReport

The `ISweepPointReport` provides a summary of performance metrics for a single grid point in your backtest. It essentially collects detailed information about all trades executed at that specific price level.

You'll find key performance indicators like total and average profit percentages, win rate, and profit factor, giving you a good sense of how successful trading was at that point. It also includes drawdown metrics like `maxSeriesDrawdownPercent` and ratios like Calmar and Recovery Factor to assess risk-adjusted performance.

Holding time statistics, such as average and percentile holding minutes, help understand trade duration.  Sharpe and Sortino ratios evaluate performance against risk, accounting for the time capital was tied up in trades.  The `exitReasons` property breaks down trades by why they were closed, providing insight into trading behavior.  Crucially, a complete list of all trades at that point (`tradesList`) is included, allowing for detailed investigation of individual trade outcomes.

## Interface ISweepParams

This interface defines the settings used when running a sweep, which is essentially a systematic testing process. It bundles together essential components like a logger for tracking what's happening and grid axes, which define the parameter combinations you’re exploring.  You’ll also find a `reportOrder` setting that controls how the results are presented, ensuring a consistent and organized view of your backtesting outcomes. These properties are pre-configured with sensible defaults, simplifying the setup process.

## Interface ISweepMetricReport

This interface holds the results of a single sweep run, focusing on how each grid point performed based on a single profitability metric. It’s like a summary card for one particular test.

Inside, you'll find a list of reports, each representing a single grid point and sorted to highlight the best performers. 

There’s also a section that identifies the top-performing grid points across different ranking criteria.

Finally, a compact list of "tracks" provides insights into the rules and authors that contributed to these results – it's not a simple yes/no, but a detailed record allowing you to understand the reasoning behind the outcomes and which combinations of rules were successful. This data is organized to be easily searchable and analyzed.

## Interface ISweepIdeaProfile

`ISweepIdeaProfile` holds all the information about a single trading idea’s performance over a specific time period, essentially painting a picture of its journey.  It includes the idea itself, the time it was entered, the initial price, and a detailed sequence of candles showing how the price moved. 

Crucially, the profile doesn't involve re-fetching data for each step – it’s calculated once based on the longest possible hold time.  You’ll find summary statistics here like whether the idea was ultimately successful (`hit`), the biggest gains and losses (`maxMfePercent`, `maxMaePercent`), and how long it took to reach those points.

There’s also information about potential "shakeouts" – the worst price drops before a favorable move – and a `medianMovePercent` that gives a sense of how frequently the price stayed above the entry level. This profile acts as a complete diagnostic for evaluating the idea, without the grading system needing to look at the raw data. It also flags if the data was cut short (`truncated`) before the full time period could be observed.

## Interface ISweepIdea

An `ISweepIdea` represents a single trading prediction, or idea, published by someone. Each idea has a unique identifier, a timestamp indicating when it was published, and specifies the trading pair it relates to, like "BTCUSDT". The idea also tells you the predicted direction of the trade – whether the author thinks the price will go up or down – and who the author is. Importantly, backtest-kit simulates trading based on these ideas, processing candles one idea at a time.

## Interface ISweepGridPoint

This interface defines a single point within a sweep grid, representing a specific trading level. Each point has settings to control risk and reward. 

You can set a `hardStopPercent` to limit potential losses, a `trailingTakePercent` to automatically adjust the take profit as the price moves in your favor, and `holdMinutes` to determine how long a position can be held. 

Finally, `profitLockPercent` allows you to lock in profits by setting a price floor; if the price rises above that level, it will exit when it pulls back to the floor, effectively securing the gain. If you don't want a profit lock, you can set this value to zero.

## Interface ISweepGridAxes

This interface, `ISweepGridAxes`, defines the ranges of values that will be tested for key trading parameters like hard stops, trailing take levels, hold times, and profit locks. It's essentially a blueprint for creating a grid of trading strategies to evaluate.

Each property within the interface—`hardStopPercent`, `trailingTakePercent`, `holdMinutes`, and `profitLockPercent`—represents a different axis of this grid.  The values provided for each property are the specific levels that will be tested for each parameter.

`hardStopPercent` governs the maximum acceptable loss for a trade, influencing how aggressively a position is exited in unfavorable conditions. `trailingTakePercent` controls how much price retracement is allowed before a trailing stop is triggered, balancing profit retention and risk. `holdMinutes` determines the maximum time a position can be held open, impacting trading frequency. Finally, `profitLockPercent` establishes a profit level where a fixed floor is implemented, protecting profits while allowing continued price movement.

The "Ignored" sections for each property describe scenarios where a particular value won’t be actively used, explaining the trade behavior in those specific circumstances.  Importantly, every parameter is actively considered—no axis is simply ignored without specific documentation. This ensures a complete and controlled evaluation of trading strategies.

## Interface ISweepCallbacks

This interface defines a set of callbacks that provide updates during a backtesting simulation. Think of them as a way to get real-time notifications about what's happening under the hood, instead of just seeing a final result.

You'll receive `onProgress` updates as the simulation works through various stages like processing ideas or grid points, letting you know how far along each stage is. `onIdeas` will tell you how many ideas have been received, separating total ideas from those with a directional bias.

`onProfiles` is triggered when all profiles are built, indicating the completion of a candle pass for each idea.  `onAuthorsTrained` gives you insights into how well individual authors are performing based on different grading rules, providing raw performance data.

`onGridPoint` provides detailed information about each grid point evaluation, including trades executed. The `onRanking` callback signals the completion of ranking calculations for a particular criterion, revealing the sorted reports and the top performer. Finally, `onDone` is called when the entire simulation is complete, presenting the overall `ISweepResult`.

## Interface ISweepBest

This interface represents the best result found when scanning for opportunities. It highlights a single criterion that was the winning factor.  

You’ll find all the details about the associated trades and tracking information within the `report` property. Think of it as a pointer to the complete picture, rather than containing everything itself to avoid repetition. The `criterion` property tells you exactly which ranking method led to this winning result. If no winning result was found, the `report` will be null.

## Interface ISweepAbsorbedIdea

This interface represents an idea that wasn't able to be acted upon during a backtest. It happens when a trader’s existing position already occupies the time slot where the new idea would normally be executed. Crucially, the author of the absorbed idea will always be the same as the author who holds the position preventing the trade. The interface stores both the idea’s identifier and the author’s ID, making it easy to analyze ideas specific to each trader without needing to combine data from different sources.

## Interface ISweep

The `ISweep` interface provides a way to execute a complete backtesting sweep for a specific trading symbol. It allows you to define a set of trading ideas, and then the sweep process will systematically evaluate those ideas through a series of steps. These steps involve applying profiles, filtering strategies based on author, evaluating grid performance, and ultimately ranking the ideas. The `run` method takes the symbol you're backtesting and an array of `ISweepIdea` objects as input, and it returns a `ISweepResult` containing the findings of the entire sweep.


## Interface IStrategyTickResultWaiting

This type represents a tick result specifically when a scheduled trading signal is waiting for the price to reach its entry point. You'll see this result repeatedly as the system monitors the signal. 

It contains essential information like the signal itself, the current price being observed, the strategy and exchange names, the trading symbol, and the timeframe. 

Importantly, the progress towards take profit and stop loss will always be zero in this 'waiting' state, as the position isn't yet active.  You’ll also find the unrealized profit and loss (which is currently theoretical), plus whether the result is from a backtest or live trading. Finally, there's a timestamp indicating when the tick result was generated.

## Interface IStrategyTickResultScheduled

This interface describes a tick result within the backtest-kit framework, specifically when a trading strategy generates a signal that’s scheduled to wait for a particular price level. It indicates that the strategy has decided on a trade, but execution is pending until the price reaches the desired entry point. The information provided includes details like the strategy's name, the exchange being used, the timeframe, the trading symbol, and the current price at the time the signal was scheduled.  It also tracks whether the event is part of a backtest or live trading scenario and records the exact time the signal was created. Essentially, this data represents a paused trade opportunity, waiting for the market to move.

## Interface IStrategyTickResultOpened

This interface describes what happens when a new trading signal is created within the backtest-kit framework. It signifies that a signal has been generated, validated, and saved. 

You'll see this result when a strategy produces a new signal. It contains essential details about the signal, including its ID, the strategy and exchange it came from, the timeframe being used, the trading pair, and the current price at the moment the signal was opened. The `backtest` property tells you if this is happening during a simulation or in a live trading environment. Finally, `createdAt` provides a timestamp indicating when the signal was actually generated.

## Interface IStrategyTickResultIdle

This interface describes what happens when a trading strategy isn't actively giving signals – it's in an "idle" state.  Think of it as a notification that the strategy isn't making any moves right now. 

The `action` property simply confirms that this is an idle event.  You'll also find details about the specific trading environment, like the strategy's name, the exchange being used, the timeframe (e.g., 1-minute candles), and the trading pair (like BTCUSDT).  The current price at that moment is recorded, too.

Finally, it tells you whether the event is part of a backtesting simulation or a live trade, and provides a timestamp for when the data was generated. This information is helpful for monitoring and debugging your strategy's behavior.


## Interface IStrategyTickResultClosed

This interface represents the result when a trading signal is closed, providing a complete picture of what happened and the outcome. It tells you precisely why the signal closed – whether it was due to a time limit expiring, a take-profit or stop-loss being triggered, or a manual closure. You'll find details like the final price used for the calculation, the exact timestamp of the closure, and a breakdown of the profit and loss, including fees and slippage.

The result also keeps track of important identifiers like the strategy name, the exchange used, the time frame, and the symbol being traded.  A flag indicates whether the event occurred during a backtest or in live trading. If the signal was manually closed, a unique close ID is included.  Finally, the 'createdAt' field records when the result itself was generated, referencing the candle time in backtests or the execution time during live trading.

## Interface IStrategyTickResultCancelled

This interface describes what happens when a planned trade signal is cancelled before it actually executes. It's useful for understanding why a signal didn't lead to a trade – perhaps it was cancelled because it was superseded by another signal, or it triggered a stop loss before a position could be opened.

The `action` property simply confirms that this is a cancellation event.  You'll also find the details of the cancelled signal itself in the `signal` property, along with the final price (`currentPrice`) at the time of cancellation and a timestamp (`closeTimestamp`).  The `strategyName`, `exchangeName`, `frameName`, and `symbol` fields help you trace the event back to its origin.

A `backtest` flag indicates whether the cancellation occurred during a backtest simulation or in a live trading environment.  The `reason` property provides further insight into *why* the signal was cancelled, and a `cancelId` is available if the cancellation was initiated through a manual cancel request. Finally, `createdAt` records when the cancellation event was generated, which can be valuable for debugging or analysis.

## Interface IStrategyTickResultActive

This interface represents a tick result when a strategy is actively monitoring a signal, waiting for a take profit, stop loss, or time expiration. It holds all the relevant information about the current situation, including the signal being watched, the current price being monitored, and details about the strategy and trading pair involved. 

You'll find details like the strategy's name, the exchange and timeframe used, and crucial progress indicators like the percentage traveled towards the take profit or stop loss. The interface also keeps track of the unrealized profit and loss (PNL) and distinguishes between backtest and live trading environments. Timestamps are included to track when the event occurred and when the last candle was processed, which is particularly useful in backtesting scenarios.

## Interface IStrategySchema

This schema outlines the structure for defining a trading strategy within the backtest-kit framework. Think of it as a blueprint for how a strategy will generate buy and sell signals. 

Each strategy needs a unique name for identification. You can also add a note to explain the strategy's purpose or logic.

The `interval` property controls how frequently the strategy can produce signals, preventing it from overwhelming the system. The core of the strategy is the `getSignal` function; this function is responsible for analyzing data and returning a signal, or nothing if no action should be taken. It takes the symbol, date and current price as input and returns a signal.

You can also configure lifecycle callbacks, like `onOpen` and `onClose`, to trigger custom logic at specific points in the strategy's execution.  Risk management is supported through properties like `riskName` and `riskList` to help categorize and manage risk profiles. Finally, `actions` and `info` provide options for attaching custom identifiers and runtime data for monitoring and external integration.

## Interface IStrategyResult

This interface, `IStrategyResult`, is designed to represent a single run of a trading strategy during a backtest. Think of it as a container holding all the important information about how a strategy performed. It includes the strategy's name, allowing you to easily identify it, and a comprehensive set of statistics summarizing its performance.

You'll also find a numerical value associated with the strategy – this is the metric used to rank strategies, and it can be null if the strategy's backtest wasn’t valid. Finally, the `firstEventTime` and `lastEventTime` properties tell you the earliest and latest points in time that the strategy generated trading signals. If a strategy didn't produce any signals, these values will be null.

## Interface IStrategyPnL

The `IStrategyPnL` interface represents the outcome of a trading strategy's performance, specifically focusing on profit and loss. It breaks down the results, giving you a clear picture of how your strategy performed financially. 

The `pnlPercentage` shows your profit or loss as a percentage, making it easy to compare strategies.  You'll also find the `priceOpen` and `priceClose` values, representing the entry and exit prices respectively, but crucially, these have already been adjusted to account for trading fees and slippage – so you're seeing a more realistic picture.

The `pnlCost` gives you the absolute profit or loss in dollars, calculated based on your total investment.  `pnlEntries` tells you the total amount of capital you invested to begin with.

Finally, `pnlDividends` details any dividends or staking rewards earned, allowing you to see their contribution to the overall profit and enabling you to understand the price impact of those rewards. This value is also incorporated into the `pnlCost` and `pnlPercentage` calculations.

## Interface IStrategyCallbacks

This interface lets you hook into key moments in your trading strategy’s lifecycle within backtest-kit. Think of it as a way to get notified about what’s happening—when a signal is opened, becomes active, goes idle, or eventually closes. 

You can set up callbacks for each of these states – `onOpen`, `onActive`, `onIdle`, `onClose` – to react to the changes.  There are also hooks for scheduled signals (`onSchedule`, `onCancel`, `onSchedulePing`) which are useful for delayed entries and custom monitoring. 

Beyond the main signal lifecycle, you get notified on every tick (`onTick`) and for partial profit/loss scenarios (`onPartialProfit`, `onPartialLoss`), giving you insight into the trading performance. `onWrite` allows you to interact with the data persistence during backtesting, while `onBreakeven` signals when the stop-loss is adjusted to protect capital.  Finally, `onActivePing` provides a minute-by-minute check on active signals for dynamic adjustments.


## Interface IStrategy

The `IStrategy` interface defines the core functions for executing trading strategies.

The `tick` function processes each price update, checking for signals, take profit/stop loss conditions.

You can use `getPendingSignal` and `getScheduledSignal` to retrieve active signals and monitor TP/SL and expiration times.

`getBreakeven` checks if the price has moved enough to cover transaction costs, and is useful for setting breakeven levels.

`getStopped` and `getPaused` check the strategy's status (stopped or paused). `setPaused` lets you temporarily halt new positions.

`getTotalPercentHeld` and `getRemainingCostBasis` track your remaining investment. `getPositionEffectivePrice` gives the average entry price.

`getPositionPnlPercent` and `getPositionPnlCost` calculate unrealized profit and loss.

`backtest` allows for testing the strategy using historical data.

The `stopStrategy`, `cancelScheduled`, `activateScheduled`, `closePending`, and `createSignal` functions provide controls for managing the strategy's actions.

`createTakeProfit` and `createStopLoss` handle external confirmation of filled orders.

`getStatus` provides a snapshot of the strategy's internal state for debugging.

Functions like `partialProfit`, `validatePartialProfit`, and `trailingStop` allow for user-triggered adjustments to the position.

Several `get...` functions provide detailed information about the position, including profit metrics and drawdown data, all designed to help you understand and optimize performance. Finally, `dispose` cleans up resources when the strategy is no longer needed.

## Interface IStorageUtils

The `IStorageUtils` interface defines the core functions that any storage system used by backtest-kit needs to provide. Think of it as a contract ensuring consistency across different storage solutions. 

It handles events related to signal status changes: when a signal is opened, closed, scheduled, or cancelled.  Each of these events triggers a corresponding function (`handleOpened`, `handleClosed`, `handleScheduled`, `handleCancelled`) which allows the storage system to react and record this information.

You can also use it to retrieve individual signals by their ID (`findById`) or list all signals that are currently stored (`list`).

Finally, it includes methods for managing “ping” events related to actively running or scheduled signals, keeping track of when these signals were last interacted with via `handleActivePing` and `handleSchedulePing`. These help maintain an updated timestamp for signals that are open or scheduled.

## Interface IStorageSignalRowScheduled

This interface represents a signal row that's been scheduled for execution. It holds essential information about the signal at the time it was scheduled. 

Specifically, it tells you the signal's current status is "scheduled," meaning it's waiting to be triggered. It also records the VWAP price that was in effect when the signal was created, which is helpful for understanding the context of the signal’s creation and ensuring consistency with other scheduled data. Think of it as a snapshot of the market conditions when the signal was placed on the schedule.

## Interface IStorageSignalRowOpened

This interface represents a signal that has been opened in your backtesting system. It holds essential information about that opened signal. 

Specifically, it tells you the signal's status is "opened" and provides the current price at the time the signal was triggered – this price is the same value you'd find in the `IStrategyTickResultOpened` data. Think of it as a snapshot of the market conditions when the trading decision was made.

## Interface IStorageSignalRowClosed

This interface represents a trading signal that has been closed, meaning a trade based on that signal has ended.  It contains all the vital information about the signal’s performance and circumstances surrounding its closure. You’ll find details like the final profit and loss (PNL) achieved, the closing price, and the reason why the signal was closed. The timestamps and closing reasons are synchronized with the data from when the signal ended, making it easy to compare and analyze. This record is specifically for signals that have already been closed and realized a profit or loss.

## Interface IStorageSignalRowCancelled

This interface represents a signal row that has been cancelled. It’s a simple way to mark a signal as no longer active or valid within the backtest-kit system. 

The core information it holds is the `status`, which will always be set to "cancelled" to clearly indicate the signal's state. This allows the system to track and manage signals that have been revoked or are no longer being used.


## Interface IStorageSignalRowBase

This interface, `IStorageSignalRowBase`, defines the basic information needed to store a trading signal, regardless of its specific status. It's the foundation for how signals are saved, ensuring we have a record of when they were created.

Each signal will include a `createdAt` timestamp, marking exactly when it was generated based on the strategy's calculations.  There’s also an `updatedAt` timestamp to track any changes made later. Finally, a `priority` field helps manage the order in which these signals are processed, using the current system time to determine the order.


## Interface IStateInstance

The `IStateInstance` interface provides a way to manage mutable data associated with each trading signal. Think of it as a container for tracking key metrics about a trade's performance over time, like its peak unrealized profit, how long it's been open, or if it's approaching a capitulation point. This is particularly useful for strategies that use large language models and need to monitor trade confirmation metrics.

The interface outlines how to initialize the state, read its current value, and update it.  When reading the state, you're protected from looking into the future; if the data you're trying to access hasn't happened yet, you won't get it.  Updating the state is designed to work even if a backtest restarts, ensuring the data remains consistent. Finally, the `dispose` method allows you to clean up any resources held by the instance when it’s no longer needed.

## Interface ISizingSchemaKelly

This defines a way to calculate how much to invest in each trade using the Kelly Criterion. The `method` property simply confirms that this sizing strategy is using the Kelly Criterion. The `kellyMultiplier` determines how aggressively you'll apply the Kelly formula; a smaller number like 0.25 (the default) means a more conservative approach, while a larger number would risk more capital per trade. Essentially, it lets you control how much of your available capital to allocate based on the expected win probability and reward of each trade.

## Interface ISizingSchemaFixedPercentage

This schema defines a trading strategy where you consistently risk a fixed percentage of your capital on each trade. It's straightforward to implement and provides a simple way to manage your risk exposure. The `method` property is always set to "fixed-percentage" to identify this specific sizing approach. You'll also specify the `riskPercentage`, which represents the percentage of your capital you're comfortable losing on a single trade – for example, a value of 1 would mean risking 1% of your capital per trade.

## Interface ISizingSchemaBase

This interface, `ISizingSchemaBase`, lays out the fundamental structure for defining how much of your account to allocate to each trade. Think of it as the blueprint for your sizing strategies. 

It includes essential details like a unique name to identify your sizing approach, a place for developer notes, and limits on position size – both as a percentage of your total account and in absolute units (minimum and maximum). You can also attach callbacks to your sizing schema to customize its behavior further, enabling you to respond to specific events during the trading process.

## Interface ISizingSchemaATR

This schema defines how your trading strategy determines the size of each trade, using the Average True Range (ATR) as a key factor. It's designed to help manage risk by adjusting trade sizes based on market volatility. 

Essentially, you specify a percentage of your capital you're willing to risk on each trade – for example, 1% or 2%.  The `atrMultiplier` then dictates how far your stop-loss will be placed away from the entry price, calculated using the current ATR value. A higher multiplier means a wider stop-loss and potentially smaller position size to stay within your risk percentage. This approach allows the strategy to adapt to changing market conditions.

## Interface ISizingParamsKelly

This interface defines the parameters needed to use the Kelly Criterion for determining trade sizes within the backtest-kit framework. It allows you to provide a logger to help with debugging and understanding how the sizing calculations are being performed. The `logger` property lets you hook up a logging service, which is useful for tracking the sizing process and identifying any potential issues. Essentially, it's about controlling how your trade sizing decisions are made and having a way to observe that process.

## Interface ISizingParamsFixedPercentage

This interface defines the parameters needed when you want to size your trades based on a fixed percentage of your capital. It's particularly useful when you want consistent risk management by always allocating the same proportion of your portfolio to each trade.

The `logger` property is important for troubleshooting – it allows you to see debug messages related to the sizing calculations, helping you understand how your trades are being sized. Think of it as a way to peek behind the scenes and verify everything is working as expected.

## Interface ISizingParamsATR

This interface defines the parameters used to control how much of your capital is allocated to a trade when using an Average True Range (ATR) sizing strategy.  It's designed for use when setting up your trading system's sizing logic. The `logger` property lets you specify a service for logging debugging information, which helps in troubleshooting and understanding how your sizing strategy is behaving. Essentially, it provides a way to track and monitor the sizing decisions made by your backtest.

## Interface ISizingCallbacks

The `ISizingCallbacks` interface lets you hook into the sizing process within backtest-kit. Specifically, it provides a way to observe and potentially influence how position sizes are determined. The `onCalculate` callback is triggered immediately after the framework calculates a position size. This is a handy spot to log the calculated size for monitoring purposes or to add extra checks to ensure the sizing logic is behaving as expected.

## Interface ISizingCalculateParamsKelly

This interface defines the data needed to calculate position sizes using the Kelly Criterion. When using this method, you'll provide the win rate, expressed as a number between 0 and 1, representing the percentage of winning trades. You'll also need to specify the average win/loss ratio, which tells the system how much you typically win compared to how much you lose on each trade. These two values are crucial for determining an optimal bet size based on the Kelly Criterion formula.

## Interface ISizingCalculateParamsFixedPercentage

This interface defines the information needed to calculate the size of a trade using a fixed percentage of your account balance. It requires you to specify the calculation method, which must be "fixed-percentage," and the price at which you want to place a stop-loss order. The stop-loss price helps to determine the appropriate trade size based on risk management principles.

## Interface ISizingCalculateParamsBase

This interface defines the core information needed when calculating how much of an asset to buy or sell. It ensures that all sizing calculations, whether they're for initial positions or managing existing ones, have access to the same fundamental data. You'll find the trading symbol, like "BTCUSDT", alongside your current account balance and the anticipated price at which you plan to enter the trade. These three pieces of information are essential for determining an appropriate trade size.

## Interface ISizingCalculateParamsATR

This interface defines the information needed when calculating position sizes using an ATR (Average True Range) approach. It requires you to specify that you're using the "atr-based" sizing method, and also provides the current ATR value, which is a key factor in determining how much to trade. Essentially, it’s a container for the data necessary to size a trade based on the ATR indicator.

## Interface ISizing

The `ISizing` interface is the key to figuring out how much of an asset your trading strategy should buy or sell. It's a core part of how backtest-kit executes your strategies.

The `calculate` property is where the magic happens; it's a function that takes a set of parameters related to risk and returns a number representing the calculated position size. Think of it as the engine that determines how much to trade based on your strategy's risk tolerance and the current market conditions.

## Interface ISignalRow

This interface, `ISignalRow`, represents a complete trading signal within the backtest-kit framework. Think of it as a package containing all the details needed to execute a trade. 

Each signal gets a unique identifier (`id`) and a cost associated with it. You'll find details about the entry price (`priceOpen`), how long the position is expected to last (`minuteEstimatedTime`), and how leverage (`multiplier`) impacts potential profits.  

There's room for custom data (`payload`) – a handy place to store extra information relevant to your strategy. The signal also includes identifiers for the exchange, strategy, and frame it belongs to. Timestamps (`scheduledAt`, `pendingAt`) track when the signal was created and when the trade became active.

Beyond the basics, it records information about partial closes (`_partial`), which are crucial for calculating overall profitability.  You can also manage trailing stop-loss and take-profit prices (`_trailingPriceStopLoss`, `_trailingPriceTakeProfit`), and track the historical entry prices used in a DCA strategy (`_entry`).  Accruals (`_accruals`) like dividends are factored in. 

Finally, `_peak` and `_fall` track the best and worst prices seen during the position's life, giving valuable insights into its performance. The `timestamp` property holds the creation time within the backtesting or live environment.

## Interface ISignalPartial

This interface, `ISignalPartial`, represents a small portion of a trade that was closed, either for a profit or a loss. It’s used when a position is partially closed, like when hitting a take profit or stop loss target. 

Each `ISignalPartial` tells you the type of close (profit or loss), the percentage of the position closed, and the price at which that portion was closed.

You'll also find information about the cost basis at the time of the partial close, which helps calculate the effective entry price. It also includes the number of entries that existed at that time and a timestamp for when the partial close happened. Finally, there’s an optional note field, which is a simple text description that can be added for clarity, such as why the partial close was triggered.

## Interface ISignalIntervalDto

The `ISignalIntervalDto` helps manage how frequently signals are sent. It's designed to allow you to retrieve multiple signals at once, rather than requesting them individually. Think of it as a way to bundle signals together and release them after a defined time interval has passed. Each signal within this bundle gets a unique identifier, a UUID, to easily track it.

## Interface ISignalEntry

An `ISignalEntry` represents a single purchase made when building up a trading position. Think of it as one step in a dollar-cost averaging (DCA) strategy. Each entry includes the price it was bought at, how much it cost in dollars, and the precise time it happened. You can also add a short note to each entry to help you remember why it was made, like a label for a specific stage in a trading plan. This data is part of a larger record of a position's history.

## Interface ISignalDto

The `ISignalDto` represents the data for a trading signal, which is what a strategy generates to suggest a trade. Think of it as a blueprint for a trade order.

It contains essential information like the ticker symbol being traded, whether you're going long (buying) or short (selling), and a short explanation of why the signal was generated.

You can include custom data using the `payload` field – this is a flexible place to store any extra information that might be helpful.

The `ISignalDto` also specifies price levels for taking profit (`priceTakeProfit`), limiting losses (`priceStopLoss`), and an estimated duration for the trade (`minuteEstimatedTime`).  It also includes details about the trade's cost, leverage, and margin type. 

The system automatically assigns a unique ID to each signal, though you can provide one if you wish.  The system will validate that the take profit and stop loss prices make sense relative to the entry price based on the trade direction.

## Interface ISignalCloseRow

This interface represents a signal event, specifically when a position is closed. It builds upon the standard signal information by adding details related to how the close was initiated. If a close was triggered by a user action, this interface provides fields to store the unique identifier of that action (closeId) and any notes the user provided (closeNote). Think of it as a way to track and document user-driven position closures within your trading system.

## Interface ISignalAccrual

This interface represents a single dividend or staking reward earned on a trading position. Think of it as a record of how much value your position gained or lost due to accruals. The `type` property tells you whether the accrual is in cash (like USD) or in units of the asset itself.

The `amount` is the actual value of the accrual; positive values mean you received something (like a dividend), while negative values mean you owe something. The `currentPrice` gives you the market price at the time the accrual happened, and `timestamp` notes when it was recorded. Finally, the `note` field is optional and allows you to add a descriptive label, like "Q3 dividend" or "staking reward for epoch 1234," to help you understand the accrual later. It's important to know that the backtest framework doesn’t automatically schedule these accruals; the application logic is responsible for determining when and how much accrual should be added.

## Interface ISessionInstance

This interface outlines how different backtest environments—whether they store data locally, persistently, or use dummy data—should interact with session data. Think of a session instance as a container for information specific to a particular trading setup, like a symbol, strategy, exchange, and timeframe. It's a place to store things that need to be shared between different parts of your trading strategy during a backtest run.

This could be anything from the results of an AI signal to the state of an indicator or temporary calculations.

The `waitForInit` method lets you signal when the session is ready to be used.  `setData` allows you to write new data to the session, associating it with a specific timestamp.  `getData` retrieves that data, but smartly avoids looking into the future. Finally, `dispose` is used to clean up any resources the session might be holding when the backtest is complete.

## Interface IScheduledSignalRow

This interface, `IScheduledSignalRow`, represents a signal that's waiting for a specific price to be reached before a trade can be executed. Think of it as a signal on hold. 

It builds upon the standard `ISignalRow` and is designed for situations where you want to enter a position at a particular price level.  

Once the market price hits the `priceOpen` value, this "scheduled" signal transforms into a regular pending signal, ready for immediate action. 

A key feature is that the `pendingAt` timestamp will initially reflect the time the signal was scheduled, and later update to the actual time it was triggered. The `priceOpen` property defines the target price level where the trade will become active.

## Interface IScheduledSignalCancelRow

This interface, `IScheduledSignalCancelRow`, builds upon the `IScheduledSignalRow` to represent a scheduled trading signal that has been cancelled by a user. It's specifically used when a user manually requests the cancellation of a previously scheduled signal. 

The `cancelId` property stores the unique identifier assigned to that user cancellation request.  

Along with the `cancelId`, the `cancelNote` property allows you to include a brief explanation or reason provided by the user when they initiated the cancellation. This note provides additional context about why the signal was cancelled.


## Interface IScheduledSignalActivateRow

This interface, `IScheduledSignalActivateRow`, builds upon the `IScheduledSignalRow` to handle situations where a signal is activated manually by a user. It adds two key pieces of information: an `activateId` which uniquely identifies the user's activation request, and an `activateNote` allowing the user to provide a short explanation or reason for the activation.  Essentially, it’s designed to track and provide context for activations that aren't triggered automatically by the system.


## Interface IRuntimeRange

This interface, `IRuntimeRange`, essentially defines the timeframe your backtest will cover. It's like setting the beginning and end dates for your historical data analysis.

You'll find two key pieces of information here: `from` which tells you the very first date your strategy will be tested, and `to` which indicates the last date included in the backtest. Think of `from` as the "start date" and `to` as the "end date" for your trading simulation. This allows you to precisely control which historical period your strategy is evaluated against.

## Interface IRuntimeInfo

This interface provides essential details about the current trading environment during a backtest or live trade. It lets your strategy know what symbol it's trading, the period it's analyzing (if it’s a backtest), and any custom data you’ve added for monitoring. You'll also find information about the exchange, the strategy itself, and the timeframe being used. 

Specifically, you can access the symbol being traded (like "BTCUSDT"), the start and end dates of the backtest if applicable, and a space for any extra data you’ve defined within your strategy. The `context` property gives you names of the exchange and the strategy being executed, alongside the timeframe. 

Finally, it includes the precise timestamp of the current candle or tick, the current market price, and a flag indicating whether the strategy is operating in backtest mode.

## Interface IRunContext

This interface, `IRunContext`, is like a central hub of information when code within the backtest-kit framework needs to know its surroundings. It merges two key pieces of data: how the code fits into the overall trading setup (exchange, strategy, frame) and the specific, real-time details of the trade happening now (symbol, timestamp, whether it's a backtest). Think of it as providing a complete picture to your code so it can make informed decisions. The backtest-kit uses this unified context to manage and distribute the data efficiently.

## Interface IRiskValidationPayload

This data structure holds the information needed to assess risk when making trading decisions. It builds upon the basic risk check arguments by including details about the current trading signal, like its price, and the overall state of your portfolio. You'll find information about how many positions are currently open, and a list detailing each of those active positions. This allows risk validation functions to evaluate the potential impact of a new trade within the context of existing holdings.

## Interface IRiskValidationFn

This defines the structure for functions that check if a trade is safe to execute. Think of it as a gatekeeper for your trades. If the function approves the trade, it simply does nothing or returns nothing. However, if it finds a reason to reject the trade – maybe the risk is too high – it needs to tell you why by providing a specific rejection result or by raising an error, which will be transformed into such a rejection result. This lets backtest-kit clearly communicate why a trade wasn't allowed.

## Interface IRiskValidation

This interface helps you define how to validate risk parameters within your trading strategies. Think of it as setting up rules to ensure your risk checks are behaving as expected.

It has two main parts: a `validate` function where you put the actual validation logic – this is the core of your risk check – and an optional `note` field. The `note` is just a handy place to add a description, explaining what the validation is doing or why it's important. This makes it much easier to understand your risk validation rules later on.

## Interface IRiskSignalRow

This interface, `IRiskSignalRow`, helps with managing risk during trading. It builds upon the existing `ISignalDto` to add important details about a trade's initial setup. Specifically, it holds the entry price (`priceOpen`), the original stop-loss price (`originalPriceStopLoss`), and the original take-profit price (`originalPriceTakeProfit`) that were set when the signal was initially generated. This information is valuable when validating risks associated with a position, as it provides access to the initial trade parameters.

## Interface IRiskSchema

This interface, `IRiskSchema`, allows you to define custom risk controls for your trading portfolio within the backtest-kit framework. Think of it as a way to create your own rules to manage risk at a portfolio level.

You start by giving each risk control a unique `riskName` for easy identification. You can also add a `note` to explain the purpose of the risk control to other developers.

Optionally, you can include `callbacks` to execute custom logic at different stages—like when a trade is rejected or allowed. 

The heart of the risk control is the `validations` array. This is where you define the specific rules and checks that will be applied to your trades. You can provide either pre-built validation functions or create your own custom validation logic.

## Interface IRiskRejectionResult

This interface, `IRiskRejectionResult`, holds information when a risk validation check fails. It’s designed to provide details about why the validation didn't pass, making it easier to understand and fix the issue. Each rejection has a unique `id` to help track it specifically, and a `note` field offers a clear, human-readable explanation of the problem. Think of it as a notification letting you know something went wrong and giving you a hint as to what.

## Interface IRiskParams

This interface, `IRiskParams`, defines the core configuration for managing risk within the backtest-kit trading framework. Think of it as the set of rules and tools your risk management system uses.

It includes essential details like the name of the exchange you're trading on, a way to log debugging information, and a time service to ensure accurate data during backtesting and live trading.  The `backtest` flag clearly distinguishes between simulated historical testing and real-time operations.

Most importantly, `onRejected` provides a specific way to handle situations where a trading signal is blocked due to risk constraints. You’ll use this callback to record and report why a trade wasn't executed, which is vital for understanding your risk controls. It's designed for emitting risk-related events separate from standard schema callbacks.

## Interface IRiskCheckOptions

This interface, `IRiskCheckOptions`, helps manage how risk checks are performed when multiple trading signals might be happening at the same time. It specifically deals with ensuring that positions are properly accounted for during these concurrent operations. The `reserve` property acts as a safety net, creating a temporary placeholder in the system's record of active positions. This ensures that all signals see the updated position size *before* any new trading orders are placed, preventing unexpected or overlapping trades. Essentially, it's a way to keep things consistent and prevent conflicts when several things are happening simultaneously.

## Interface IRiskCheckArgs

The `IRiskCheckArgs` interface holds all the necessary information for a risk check, which is performed before a trading signal is created. Think of it as a safety net – it ensures conditions are suitable to open a new position.  It carries data directly from the `ClientStrategy` context, so it contains details like the trading symbol ("BTCUSDT" for example), the pending signal itself, the name of the strategy making the request, and information about the exchange, risk profile, and timeframe being used.  You’ll also find the current price and timestamp, which are important for assessing the potential risk of the trade.

## Interface IRiskCallbacks

This interface provides a way to get notified about the outcomes of your risk checks within the backtest-kit framework. Think of it as a listener for what happens when your trading signals are either approved or denied based on your risk rules.

The `onRejected` callback gets triggered whenever a trading signal is blocked because it violates your defined risk limits. You can use this to log the rejected signal, adjust your strategy, or take other actions.

Conversely, the `onAllowed` callback is called when a trading signal successfully passes all of your risk checks, signaling that it’s safe to proceed. This lets you confirm the signal is valid and ready for execution. 


## Interface IRiskActivePosition

This interface represents an active trade position being monitored by the risk management system. It holds all the essential details about a trade, letting you see what positions different strategies have open. 

You'll find information like the strategy and exchange responsible for the trade, the trading symbol (like BTCUSDT), and whether it's a long or short position. 

The interface also includes the entry price, stop-loss, and take-profit levels, giving you a complete picture of the risk parameters. You can even see when the position was opened and an estimate of how long it's been active.

## Interface IRisk

The `IRisk` interface is designed to help your trading strategies stay within predefined risk boundaries and track positions effectively. It provides functions to evaluate whether a trading signal should be executed, and it does so in a way that prevents multiple strategies from exceeding their limits simultaneously.

The `checkSignal` method lets you verify if a signal aligns with your risk rules, while `checkSignalAndReserve` takes this a step further by atomically checking the signal *and* temporarily marking space for the potential position – this is crucial to avoid race conditions when multiple strategies are running concurrently. Think of it as a reservation system; it guarantees that when a strategy is allowed to proceed, it’s the only one currently holding that space.

If a signal is approved and space is reserved, `addSignal` formally registers the new position, and when a position closes, `removeSignal` cleans up the record. It's vital to remember that if `checkSignalAndReserve` succeeds, you *must* either `addSignal` or `removeSignal` afterward, to prevent inconsistencies in your risk tracking.

## Interface IReportTarget

This interface, `IReportTarget`, helps you fine-tune what data gets logged during your backtesting runs. Think of it as a set of switches that control different types of events to be recorded. You can choose to enable logging for strategy commits, risk rejections, breakeven points, partial closes, heatmap data, walker iterations, performance metrics, scheduled signals, live trading events, backtest signal closures, signal synchronization, tracking highest profits, monitoring maximum drawdowns, and logging budget information. By selectively activating these options, you gain control over the verbosity of your backtest reports and focus on the specific areas you want to analyze.

## Interface IReportDumpOptions

This interface, `IReportDumpOptions`, helps you control what data gets saved when generating reports within the backtest-kit framework. Think of it as a set of labels you apply to your trading data. You can specify the trading pair (like "BTCUSDT"), the name of the strategy you're using, which exchange the data comes from, and the timeframe (like 1 minute or 1 hour).  It also lets you identify specific signals and optimization runs via unique IDs.  Essentially, it organizes your backtest results so you can filter and search them later.

## Interface IRecentUtils

This interface defines the core functionality for managing recent trading signals. It allows systems to track and access the most recent signals generated by strategies.

The `handleActivePing` method is used to record new signals as they are generated, ensuring the system always has the most up-to-date information.

To retrieve a specific signal, `getLatestSignal` lets you look up the most recent signal for a particular trading pair, strategy, exchange, and timeframe, with a built-in safeguard to prevent looking into the future.

Finally, `getMinutesSinceLatestSignalCreated` provides a way to determine how long ago a signal was generated, helping to control how much historical data is considered.

## Interface IPublicSignalRow

This interface, `IPublicSignalRow`, is designed to give external systems and users a clear view of a trading signal's details, particularly around stop-loss and take-profit levels. It builds upon the `ISignalRow` interface and adds key information for transparency.

You'll find properties that describe the initial cost of entering a position, the original stop-loss and take-profit prices that were set when the signal was first created, and how much of the position has been closed through partial executions. Even if the stop-loss or take-profit is adjusted later (like with a trailing stop), the original values remain accessible.

The interface also provides details about the entry and partial close history, the original entry price (which isn’t affected by averaging), and performance metrics like unrealized P&L, peak profit, and maximum drawdown. The `accruals` property shows any dividends or staking rewards earned by the position. This interface is useful for reporting, building user interfaces, and generally understanding the full picture of a trading signal’s lifecycle.

## Interface IPublicCandleData

This interface defines the structure of publicly available candlestick data. Each candle represents a specific time period and provides key price points and volume information. You'll find a timestamp indicating when the candle began, the opening price, the highest and lowest prices reached during that time, the closing price, and the total trading volume. This data is fundamental for analyzing price action and building trading strategies.

## Interface IPositionSizeKellyParams

The `IPositionSizeKellyParams` interface helps you define the parameters needed for calculating position sizes using the Kelly Criterion. It's all about figuring out how much of your capital to allocate to a trade based on your expected performance. You'll provide a `winRate`, representing the proportion of times you expect to win, expressed as a number between 0 and 1. You also specify a `winLossRatio`, which reflects the average profit you make on a winning trade compared to the average loss on a losing trade. These values are crucial for determining a sizing strategy that balances risk and reward.

## Interface IPositionSizeFixedPercentageParams

This interface defines the settings you'll use when sizing your trades based on a fixed percentage of your account balance, but without specifying a particular sizing method.  It's focused on controlling where your stop-loss will be placed.

The `priceStopLoss` property is essential; it tells the system the specific price at which you want to set your stop-loss order.  This value directly impacts the risk management of your trades.

## Interface IPositionSizeATRParams

This interface defines the parameters needed to calculate your position size using an ATR (Average True Range) based strategy. It’s specifically for the sizing portion of your trading system, focusing on how much of your capital to allocate to a trade.  The core of this is the `atr` property, which represents the current Average True Range value – a measure of volatility. You'll provide this value to the sizing logic to help determine the appropriate position size.

## Interface IPositionOverlapLadder

This interface, `IPositionOverlapLadder`, helps you define how to detect overlapping positions when using dollar-cost averaging (DCA). It essentially sets up a buffer zone around each DCA level. 

You specify this buffer using `upperPercent` and `lowerPercent`.  `upperPercent` tells the system how much above each DCA level is considered an overlap, while `lowerPercent` does the same for below the level.  Both percentages are expressed as values between 0 and 100 – for example, 5 represents 5 percent. By adjusting these values, you can fine-tune how aggressively or leniently the system identifies potential position overlaps.

## Interface IPersistStrategyInstance

This interface lets you customize how your trading strategies save and load their data. Think of it as a way to control where and how the framework remembers the state of a specific strategy for a particular trading symbol, strategy name, and exchange. 

If you want to use a database instead of a file, or some other storage method, you can build an adapter that implements this interface. 

The `waitForInit` method is called to set up the initial storage, `readStrategyData` retrieves any saved data, and `writeStrategyData` saves the current state back out. Setting the data to `null` with `writeStrategyData` will effectively clear the stored state.

## Interface IPersistStorageInstance

This interface lets you customize how backtest-kit saves and loads signal data. Think of it as a way to control where your trading signals are stored – you’re not limited to just files. 

Each backtest or live trading session gets its own separate storage instance.

When you implement this interface, you'll need to handle the initialization of storage, read all previously saved signals, and write new signals back to storage. The signals are identified by a unique ID, and reading involves looking at all stored entries. This allows you to use databases, cloud storage, or any other method you prefer for persisting your signals.

## Interface IPersistStateInstance

This interface defines how to handle saving and loading strategy state information, specifically for a single, well-defined combination of data source and storage bucket. Think of it as a way to make sure your strategy remembers its progress even if something unexpected happens.

If you're building your own custom way to store this state – perhaps using a database instead of files – you can implement this interface.

The `waitForInit` method is called to get things set up initially. `readStateData` retrieves any previously saved state. `writeStateData` is used to save the state back, and `dispose` allows for clean-up when the strategy is no longer needed.

## Interface IPersistSignalInstance

This interface lets you customize how backtest-kit saves and loads signal data for a particular trading setup. Think of it as a way to control where and how the framework remembers what signals were generated. 

Each signal instance is tied to a specific combination of symbol, trading strategy, and exchange. 

If you want to use a database instead of files, or some other custom storage solution, you’ll need to create a class that implements this interface.

The `waitForInit` method is called to set up the storage space when a new context starts. `readSignalData` retrieves previously saved data, and `writeSignalData` is used to store new signal data – or clear existing data if you pass in `null`.

## Interface IPersistSessionInstance

This interface defines how to handle persistent data for individual trading sessions. Think of it as a way to safely store and retrieve information related to a specific trading strategy, exchange, timeframe, and symbol – ensuring that even if things go wrong, your session's progress isn't lost.

If you want to customize how backtest-kit stores session data—perhaps using a database instead of files—you can create a class that implements this interface. 

The `waitForInit` method prepares the storage space. `readSessionData` retrieves previously saved data, `writeSessionData` saves new data along with a timestamp, and `dispose` cleans up any resources used.

## Interface IPersistScheduleInstance

This interface helps backtest-kit remember scheduled signals—those instructions your strategy might have to execute later—for a specific trading setup. Think of it as a way to save and load those signals so your backtest can accurately replay a strategy's actions, even across sessions.

Each time your strategy is run, the system uses a unique combination of symbol, strategy name, and exchange name to identify the context where these signals are stored.

If you want to customize how these signals are saved, such as using a database instead of a file, you can create a custom adapter that implements this interface.

The `waitForInit` method lets you prepare the storage area for your signals. `readScheduleData` retrieves a previously saved signal, and `writeScheduleData` saves a new signal or clears the existing one.

## Interface IPersistRiskInstance

This interface lets you customize how backtest-kit saves and loads your risk positions. Think of it as a way to connect the framework to your own storage system, whether that's a database, a cloud service, or something else entirely. 

The `waitForInit` method lets you set up your storage when the risk context is first created.  `readPositionData` is responsible for retrieving previously saved position data, like past trades, for a specific point in time. Finally, `writePositionData` handles saving the current state of your risk positions so you can recover them later. By implementing this interface, you can replace the default file storage with your preferred method.

## Interface IPersistRecentInstance

This interface helps backtest-kit remember the last signal used for a specific trading setup. Think of it as a way to save the signal that was active when a backtest ended, so you can pick up where you left off if you're running a live strategy. Each trading setup—defined by the symbol, strategy name, exchange, and timeframe—has its own isolated storage.

If you want to customize how recent signals are saved (perhaps using a database instead of a file), you can build a custom adapter that implements this interface. 

The `waitForInit` method prepares the storage space for a particular trading context. `readRecentData` retrieves the most recently saved signal from storage. Finally, `writeRecentData` saves the current signal along with a timestamp, ensuring you have a record of the last active signal.

## Interface IPersistPartialInstance

This interface helps backtest-kit remember partial profit/loss information for your trading strategies. It focuses on keeping track of data specific to a combination of a financial instrument (symbol), your strategy's name, and the exchange you're using. Think of it as a way to save progress on individual trade signals, so your backtest can pick up where it left off.

If you want to change how this data is stored—for instance, saving it in a database instead of a file—you can create a custom adapter that implements this interface.

The `waitForInit` method lets you set up the storage space when things start up.  `readPartialData` retrieves previously saved data for a particular signal, and `writePartialData` is used to store new data.

## Interface IPersistNotificationInstance

This interface lets you customize how notifications are saved and loaded, offering an alternative to the default file-based storage. It's designed to manage notifications separately for backtesting and live trading environments, ensuring each has its own storage space.

To use it, you’ll create a custom adapter that implements these methods.  `waitForInit` prepares the storage when needed, `readNotificationData` retrieves all saved notifications, and `writeNotificationData` handles saving new notifications.  Finally, `dispose` cleans up any resources used by your storage, like closing files, when the system is shutting down or changing adapters.

## Interface IPersistMemoryInstance

This interface defines how a piece of memory data is stored and retrieved for a specific trading context, like a particular signal and a named storage area. It's primarily used to handle the storage of information for Large Language Models (LLMs) in trading strategies.

You can think of it as a way to customize how your trading system remembers things. If the standard file-based storage isn't what you need, you can build your own adapter that follows this interface.

The methods let you initialize the storage, read existing memory entries by their ID, check if an entry exists, write new data, softly delete (hide, but not permanently remove) entries, and list all the available entries. There’s also a way to clean up and release any resources the storage is using when it's no longer needed.  Soft deletes are important – they keep the files around but filter them out, allowing for potential recovery later.

## Interface IPersistMeasureInstance

This interface defines how to persist measure data, essentially acting as a bridge for caching information related to your backtesting. It allows for saving and retrieving data, like API responses, for each individual bucket in your backtest. 

A useful feature is soft deletion; instead of permanently removing data, entries are marked as removed but remain on disk, which can be helpful for auditing or recovery. 

If you need to customize how this data is stored – perhaps using a different database or storage method – you can create your own adapter that implements this interface. 

Here's a breakdown of what the methods do:

*   `waitForInit`: Sets up the storage space for a specific bucket.
*   `readMeasureData`: Retrieves a cached data entry based on a unique key.
*   `writeMeasureData`: Saves a data entry to the cache, associating it with a key and a timestamp.
*   `removeMeasureData`: Marks a data entry as removed, making it invisible to normal read operations.
*   `listMeasureData`: Provides a way to see all the keys of data entries that haven't been marked as removed.

## Interface IPersistLogInstance

This interface defines how log data is persistently stored within the backtest-kit framework. Think of it as a way to customize where and how your trading logs are saved, allowing you to move beyond simple file storage if needed. The framework uses a single, global log storage area for each running process.

The `waitForInit` method lets you ensure the log storage is ready before any logging begins. `readLogData` is used to retrieve all the existing log entries.  `writeLogData` handles adding new log entries, making sure not to overwrite any existing ones – maintaining an append-only log. Finally, `dispose` is called when the log storage is no longer needed, allowing you to clean up any resources like file handles or database connections.


## Interface IPersistJsonBase

This interface provides a basic set of functions for any custom way you might want to store and retrieve data used by the backtest-kit. It ensures your storage method can handle the essential operations like initializing, reading, writing, and checking for the existence of data. 

Think of it as a contract – if you build a custom storage solution, it needs to provide methods for waiting for initialization, getting a specific piece of data, seeing if data exists, saving data, and listing all the available data identifiers. The listing function returns data in a sorted order, which helps with things like checking data integrity. This core interface is designed to be simple and flexible, allowing you to connect backtest-kit to various persistence mechanisms.


## Interface IPersistIntervalInstance

This interface helps track which intervals have already happened for a specific data bucket, preventing them from firing repeatedly. Think of it as a way to remember if a trading signal has already been triggered for a given timeframe and market condition. 

Implementations of this interface allow you to customize how this "fired" status is stored, moving beyond the default file-based approach. 

The `waitForInit` method prepares the storage for a new bucket. `readIntervalData` retrieves information about a previously fired interval. `writeIntervalData` records that an interval has occurred. You can effectively "reset" an interval using `removeIntervalData` – marking the record as soft-deleted so the trading signal can fire again later. Finally, `listIntervalData` provides a way to see all the intervals that have already been processed.

## Interface IPersistDictionaryInstance

This interface lets you manage how dictionaries are saved and loaded for specific signals. Think of it as a way to customize how data associated with a particular signal is stored, especially when you want your trading system to recover gracefully from unexpected crashes.

If you're building a system that needs to persist data related to signals – like settings or analysis results – you can create a custom adapter that implements this interface.  It gives you control over the saving and loading process.

The `waitForInit` method is a starting point, used to set up the storage when things begin.  `readDictionaryData` retrieves the previously saved dictionary.  `writeDictionaryData` saves the current dictionary data, along with a timestamp. Finally, `dispose` allows you to clean up any resources used by your custom storage.

## Interface IPersistCandleInstance

This interface defines how backtest-kit stores and retrieves candle data for a specific trading symbol, time interval, and exchange. Think of it as a way to manage a local, persistent cache of historical price data. 

The `waitForInit` method prepares the storage area when needed. `readCandlesData` fetches a range of cached candles, and critically, returns `null` if even one candle in the requested range is missing, signaling that the data needs to be fetched from the live exchange.  `writeCandlesData` is used to store newly fetched candle data into the cache, with safeguards to prevent writing incomplete or duplicate data.  

`listCandlesData` provides a way to stream through all the cached candles within a specified time range, efficiently handling potentially massive datasets without loading everything into memory at once.  Finally, `dispose` allows for proper cleanup of resources like open files when the cache is no longer needed.  You can create custom implementations of this interface to use different storage mechanisms than the default file-based system.

## Interface IPersistBudgetInstance

This interface lets you customize how budget data is stored and retrieved, ensuring it's safe even if something unexpected happens. It's like creating your own specialized vault for budget information, tied to a specific budget record and name. 

If you need to store budget data somewhere other than the default file system – perhaps in a database or cloud storage – you'll implement this interface.

The `waitForInit` method sets things up when the storage is first needed. `readBudgetData` fetches the existing budget data, `writeBudgetData` saves new or updated data along with a timestamp, and `dispose` cleans up when you're done with the storage. Think of it as controlling the lifecycle of your budget data's storage.

## Interface IPersistBreakevenInstance

This interface lets you manage how breakeven data – the point where a trade becomes profitable – is saved and loaded for your trading strategies. Think of it as a way to customize where and how this information is stored, potentially moving away from the default file-based storage. 

Each strategy, exchange, and asset combination has its own dedicated space to hold this breakeven information, organized by the unique identifier of each trading signal.

When you build custom adapters, you'll need to implement the `waitForInit` method to set up the storage initially, and then use `readBreakevenData` to retrieve existing data and `writeBreakevenData` to save new or updated information for each signal. This allows your backtest kit to remember where a trade stands regarding profitability.

## Interface IPendingSignalDto

This interface describes a signal representing an already-open position that you want to manage within the backtest framework. Think of it as telling the system, "Hey, I already have this trade going, and here's some info about it."  The `id` is like the trade number the broker uses, crucial for closing the position or checking its status. The `priceOpen` is important because it records the actual price the trade was executed at, which might not always match the price you initially intended. You don't need to schedule this signal; it's treated as immediate.

## Interface IPartialProfitCommitRow

This interface describes a single instruction to take a partial profit on a trade within the backtest-kit framework. Think of it as a record of one specific action to close a portion of your position. 

Each instruction specifies that the action is a "partial-profit," indicates what percentage of the total position size should be closed, and records the price at which that partial profit was executed. This information is crucial for accurately reconstructing the trading history during backtesting and analysis.

## Interface IPartialLossCommitRow

This interface represents a single instruction to partially close a position, and it's part of a queue of actions. It contains information about the specific partial loss that needs to be executed. You'll find the `action` property, which always indicates this is a "partial-loss" instruction, the `percentToClose` property specifying what percentage of the position to close, and the `currentPrice` representing the price at which that partial loss actually occurred. Think of it as a record of a single step in closing a larger position.

## Interface IPartialDto

This interface describes a partial position close order you can submit to the backtest kit. You can specify how much of your remaining position you want to close, represented as a percentage between 0 and 100.  If you just provide a number, it's interpreted as the percentage to close.  You can optionally add a note to the partial close order, which will be stored alongside the trade details. This note can be helpful for remembering the reasoning behind the partial close.

## Interface IPartialData

This interface describes a small piece of data used to save and load the state of a trading signal. Think of it as a snapshot of key information, specifically the profit and loss levels that have been hit. Because some data types can't be directly saved, this interface converts sets of profit and loss levels into arrays so they can be stored, and then restored later. This allows the framework to remember where a signal has been, even after it's been shut down and restarted. The information is stored separately for each signal, making it easy to manage and retrieve.

## Interface IPartialCostDto

This interface, `IPartialCostDto`, helps you specify how much of a trade to close partially. It’s used when you're telling the backtest kit to record a partial profit or loss on a position. You can provide a simple number, which represents the total cost of the partial close, or use the full object to also include an optional note related to the transaction. The `cost` property is essential and tells the system exactly how much of the position's value to close. The `note` property is there for you to add extra details about the partial close, which can be helpful for record-keeping and analysis.

## Interface IPartial

The `IPartial` interface helps keep track of how your trading signals are performing, specifically focusing on profit and loss milestones. It's used by the system to monitor signals and notify you when they reach certain profit or loss levels, like 10%, 20%, or 30%.

When a signal is making money, the `profit` method steps in to see if any new profit milestones have been hit, and if so, sends out notifications. The same logic applies to losses with the `loss` method, alerting you when a signal reaches defined loss percentages.

Finally, when a signal is finished – whether it hit a target, stop-loss, or expiration – the `clear` method cleans up the tracking data and ensures everything is properly stored and reset for the next signal.

## Interface IParseArgsResult

The `IParseArgsResult` object holds the outcome of processing command-line arguments. It takes the initial set of input parameters and enriches them with flags that dictate the trading environment. Specifically, it tells you whether the system should operate in backtest mode, simulating trades against historical data, or in paper trading mode, mimicking live conditions with real-time data, or finally, in live trading mode, which involves actual financial transactions. This result is essentially a confirmation of how the trading framework should behave.

## Interface IParseArgsParams

This interface describes the information needed to run a trading strategy from the command line. Think of it as a checklist of what the backtest-kit needs to know to get started. It specifies things like which cryptocurrency pair to trade (symbol), what trading strategy to use, which exchange to connect to, and the timeframe of the price data you want to analyze. You'll provide these details to kick off a backtest.

## Interface IOrderBookData

This interface defines the structure of order book data, which represents the current buy and sell orders available for a trading pair. It contains information about the symbol being traded, along with lists of bids (buy orders) and asks (sell orders). Each bid and ask entry provides details about the price and quantity available at that level. Think of it as a snapshot of the market's current order flow.


## Interface INotificationUtils

This interface serves as a blueprint for components that want to send notifications about what’s happening during a backtest or live trade. If you're building something to display information, log events, or integrate with external services, you'll likely need to implement this interface.

It defines a set of methods, each handling a specific event like a trade opening, closing, partial profit availability, or errors encountered during the process.  There are also methods for handling order synchronization, checks, fills, rejections, and more detailed status updates.  The `getData` method lets you retrieve a list of all stored notifications, while `dispose` allows you to clear them out. Essentially, this provides a standardized way to react to different occurrences within the trading system and keep track of them.

## Interface INotificationTarget

This interface lets you fine-tune which notifications your trading strategy receives, helping to keep things focused and efficient. Instead of getting every single notification, you can specify exactly what you need.

Here's a breakdown of what each property controls:

*   **signal:**  Notifications about signals – when they open, are scheduled, close, or get canceled.
*   **partial\_profit:** Alerts when a strategy reaches a pre-defined partial profit level.
*   **partial\_loss:** Alerts when a strategy hits a pre-defined partial loss level.
*   **breakeven:** Notifications when the price hits the breakeven point.
*   **strategy\_commit:** Confirms actions like partial profit/loss take, order cancellations, and scheduled signal executions.
*   **order\_sync:** Events related to order synchronization during live trading, including when orders are filled or scheduled.
*   **order\_check:** Checks the status of orders with the exchange. This is throttled to avoid excessive notifications.
*   **order\_fill:**  Confirms that an order has been filled by the broker – a definitive confirmation after any initial synchronization.
*   **order\_reject:**  Notifications when an order is permanently rejected by the broker.
*   **order\_continue:**  Notifications that confirm an order is still open or a temporary error was tolerated.  This is also throttled.
*   **order\_stop:**  Notifications when an order check stops permanently (order is deleted or tolerance exhausted).
*   **risk:** Alerts when the risk manager blocks an order.
*   **info:**  Manual messages or strategy-triggered notifications with notes.
*   **pause:** Notifications about changes to the strategy's paused state.
*   **common\_error:**  Non-fatal errors that are logged but don't stop the process.
*   **critical\_error:** Fatal errors that will terminate the backtest or live session.
*   **validation\_error:**  Notifications for errors found when validating strategy configuration or data.



By setting these properties to `true` or `false`, you only receive the notifications that are crucial for your strategy's logic.

## Interface InitialDispatchScheduleContract

This interface describes the initial information sent when a resting order is created – an order that waits for a specific price to be reached. Think of it as the order's starting point. 

The `type` property confirms that this is a "schedule" type, which specifically identifies it as a resting order. 

Crucially, the `signal` property holds all the details of the trading signal that triggered this order. This includes all the information about that signal that was known when the order was initially set up, like the price and other relevant data.

## Interface InitialDispatchContractBase

This interface defines the core information shared by all initial dispatch events within the backtest-kit framework. Think of it as the foundation for how a strategy starts its execution. It contains essential details like the trading pair's symbol, the name of the strategy using it, and which exchange it's running on.

You'll also find information about the backtest environment itself, including a frame name (if applicable) and the current market price at the time the event happened. 

A crucial flag, `backtest`, indicates whether this event originates from historical data (backtest) or a live trading environment.  The `timestamp` and `when` properties give you the time of the event, with slightly different meanings depending on whether it’s a backtest or live event.  Essentially, `when` is a `Date` object representation of `timestamp`.

## Interface InitialDispatchActiveContract

This data represents the initial information received when a trade is opened and actively being managed. It signifies that a signal triggered an order, that order has been filled, and the system is now tracking the position. You’ll find the type is always "active" to clearly identify this as an active position. 

The most important part is the `signal` property, which provides all the public details about the trade as it was originally generated – essentially a snapshot of the signal that led to the trade's opening. This allows you to remember the initial conditions and rationale behind the position.

## Interface InfoErrorNotification

This component handles notifications about errors that occur during background processes, specifically designed to be recoverable. Each notification carries a unique identifier (`id`) so you can track and manage them. 

You'll also find a human-readable explanation of the problem (`message`) and details about the error itself, including a stack trace and additional information, all packaged within the `error` property. Importantly, these notifications aren't related to the backtest environment; the `backtest` flag will always be false. The `type` field confirms that the notification represents an informational error.

## Interface IMethodContext

This interface, `IMethodContext`, acts as a little messenger, carrying crucial information about which parts of your trading system should be used. It tells the backtest-kit framework exactly which strategy, exchange, and frame configurations to load for a particular operation. Think of it as providing a shortcut—instead of explicitly specifying these components everywhere, the framework uses this context to automatically find the right ones.  The `exchangeName` tells it which exchange definition to use, `strategyName` points to the strategy, and `frameName` specifies the frame, which is especially important during backtesting. When running live, the `frameName` will be empty, indicating that the standard live configuration should be used.

## Interface IMemoryInstance

This interface outlines how different memory systems – whether they store data locally, persistently, or just as a placeholder – should behave within the backtest-kit framework. The `waitForInit` method gets everything ready to go before you start using it. 

You'll use `writeMemory` to save information, associating it with a unique ID, a description, and a timestamp.  Searching for data is done with `searchMemory`, which uses a smart scoring system to find the most relevant results based on your query and a specific time. `listMemory` lets you retrieve all entries up to a certain time.

If you need to clean things up, `removeMemory` deletes individual entries, and `readMemory` fetches a single entry. Finally, `dispose` is a way to clean up and release any resources that the memory system is using when you’re done with it.

## Interface IMCPTextMessage

This interface represents a simple text message used within the Model Context Protocol (MCP). Each message has a unique identifier, `id`, so the system can keep track of it. The `type` property always indicates this is a "text" message, helping to ensure everything is handled correctly. Finally, the `text` property holds the actual content of the message – the human-readable text you want to send or receive.

## Interface IMCPSignalNotifyCommand

This command is used to send out a notification about a trading signal related to a specific trading pair. Think of it as a way to inform the system about a new signal for a symbol like BTCUSDT. The notification includes a human-readable note to provide more context. 

It’s part of a process called MCP, which manages communication within the trading system. When a signal notification is sent, it's linked to a particular MCP schema—essentially, the trading strategy that's actively using it. The system uses the symbol to identify the pending signal it should be associated with.


## Interface IMCPSchema

This schema defines how a Model Context Protocol (MCP) connects to a specific trading strategy. Think of it as a configuration that links a name for the MCP to the strategy it will control.  If you have multiple strategies, this schema clearly identifies which strategy the MCP should interact with, avoiding any confusion.

You can customize several aspects of the trading process through this schema. For instance, you can set the entry cost for opening positions or adjust the leverage used.  You can also define specific permissions, limiting which actions the MCP can perform. 

Furthermore, it allows you to customize how the portfolio information is communicated to an external agent, or even skip that communication entirely. Finally, you can specify optional callbacks that get triggered at different stages of the trading lifecycle.  It’s a flexible way to tailor the MCP’s behavior to your specific needs.

## Interface IMCPPositionOpenCommand

This command is used to tell the backtest-kit system to open a new position. Think of it as giving instructions to buy or sell a specific trading pair, like BTCUSDT.  You specify whether you want to go long (buy) or short (sell). 

The command also includes the name of the strategy using it and a note – a simple explanation for why the trade is being made. This note is just for clarity and helps you understand the reasoning behind the trade when reviewing results.  The system will manage the trade with a fixed take profit and stop loss, automatically adjusting the stop loss to match grid levels.

## Interface IMCPPositionCloseCommand

This command tells the system to close an existing position for a specific trading pair, like BTCUSDT. It's used when a strategy, running under a particular schema, needs to finalize a trade. The command includes the symbol being traded, the name of the strategy’s schema initiating the closure, and a note to explain why the position is being closed – this is helpful for tracking and understanding trading decisions. Think of it as a request to officially complete a trade, with a clear explanation attached.

## Interface IMCPImageMessage

This interface defines a message used within the Model Context Protocol (MCP) to send image data, often things like rendered charts or visuals. Each image message has a unique ID, clearly identifies itself as an "image" type, and specifies the format of the image data using a standard MIME type. The actual image data is included as a base64-encoded string, which allows it to be transmitted as text. Think of it as a structured way to send pictures across your system.

## Interface IMCPContext

The `IMCPContext` provides a snapshot of your portfolio's holdings, giving you a look at what you own for each asset you're trading. Think of it as a regular update on your assets, delivered specifically to your trading strategy. This context is organized by the trading symbol, so you'll have separate views for each asset your strategy is actively involved with. It's designed to be a core piece of information passed to your strategy during its execution.

## Interface IMCPCallbacks

These callbacks provide a way to observe the actions taken by your trading system after certain events occur, without directly interfering with its live operation. Think of them as a way to peek under the hood and see exactly what the system did. They're all optional – if you don't need to monitor a specific event, you simply don't provide the corresponding callback.

Here's a breakdown of each callback:

*   `onStatus`:  This callback gets triggered after the system retrieves and displays the current portfolio status. It provides the snapshot the system used and any messages generated.
*   `onPositionOpen`:  You'll receive this when a new position is successfully opened. It includes the signal details used to initiate the trade, like TP/SL levels and any notes associated with it.
*   `onPositionClose`: This one fires when a position is successfully closed. It tells you which pending signal prompted the closing action.
*   `onAverageBuy`:  This is specific to dollar-cost averaging (DCA) entries. It's called after a DCA buy is confirmed, revealing the pending signal it's linked to.
*   `onSignalNotify`: This callback is for when a note or notification is attached to a pending signal. It identifies the signal the notification pertains to.

If a callback encounters an error, it will be logged, but the overall process will continue uninterrupted.

## Interface IMCPAverageBuyCommand

This interface defines the data needed to execute a command that adds a small purchase to an existing, pending trade. It's used by the backtest-kit framework to automatically add these "dollar-cost average" (DCA) entries. 

Essentially, it tells the system which trading pair (like BTCUSDT) to buy a small amount of and which trading strategy is requesting the action. The system then uses this information to figure out how much to buy and add it to the existing trade plan.

## Interface IMarkdownTarget

This interface lets you fine-tune what kinds of reports the backtest-kit framework generates. It's all about controlling which details you want to see about your trading strategy's performance.

You can selectively enable reports for things like entry and exit signals, risk rejections, and when your stop-loss price moves to your entry price.  There are also options to track partial profits and losses, generate a portfolio heatmap, and analyze performance bottlenecks.

If you’re optimizing a strategy, you can turn on reports to help with comparisons.  You can also get detailed logs for scheduled signals, live trading events, and signal synchronization.

Finally, you can track key milestones like reaching your highest profit or experiencing the maximum drawdown, and even monitor your budget-related activities like deposits and withdrawals. Essentially, it's a way to pick and choose the information that's most valuable to you.


## Interface IMarkdownDumpOptions

This interface defines the options used when exporting data to Markdown files. Think of it as a blueprint for organizing and labeling the information you're sharing. It contains details like the directory where the file should be saved, the filename itself, and important identifiers such as the trading symbol, the strategy being used, the exchange, the timeframe, and even a unique signal ID. By providing these properties, you ensure that your exported reports are well-structured and easily identifiable.

## Interface ILogger

The `ILogger` interface is how different parts of the backtest-kit framework communicate about what's happening. It's a standard way to record events, which helps with understanding and fixing problems.

You can use it to write messages about everything from agent actions to storage updates, with different levels of importance. 

The `log` method is for general messages about important events. `debug` is for very detailed information useful when you're trying to figure something out. `info` is for routine updates and confirmations, and `warn` is for things that might be a problem but aren’t stopping the system.

## Interface ILogEntry

This interface, `ILogEntry`, represents a single record within the backtest system’s log history. Each log entry gets a unique ID to easily identify it later. You can categorize entries by their type - whether they're standard logs, debug messages, informational notes, warnings, or messages from an agent. 

Each entry also includes a timestamp to track when it was created and a `priority` used for managing log rotation.  The `createdAt` and `timestamp` properties offer convenient ways to display the log in a user-friendly format, reflecting the time within the backtest simulation.

For more detailed context, each log entry can optionally include `methodContext` and `executionContext` – these provide extra information about where and how the log was generated.  A `topic` property identifies the specific function or method that produced the log, and an `args` array holds any additional data passed along with the log message.

## Interface ILog

This interface, ILog, builds on the existing logging framework, letting you not only record events but also access a history of those logs. It merges the standard logging severity levels you're familiar with, like informational or error messages, with the ability to associate logs with specific AI agents. 

You can retrieve all logged entries using the `getList` method, which returns a promise containing an array of log entries.  The `dispose` method is used to clean up any resources the logging adapter might be using, like file handles, which is especially important when switching between different logging configurations or when the application shuts down.  For some simpler logging setups, this method might do nothing.

## Interface IListenPingIntervalOptions

The `IListenPingIntervalOptions` interface lets you configure how often your backtest kit system checks for new data. It's all about setting the timing. 

Specifically, you'll use the `interval` property to define the period between these checks. Think of it as the gap between data updates – you can set it to things like `"1m"` for every minute, or `"1d"` for every day, depending on your testing needs.

## Interface ILauncherPaperArgs

The `ILauncherPaperArgs` interface is used when you want to run your trading strategies through the live data pipeline, but without actually executing any real trades. It essentially simulates a live trading environment.

The only property it contains, `paper`, is set to `true`, acting as a signal to the system to operate in a paper trading mode. This allows you to test and observe how your strategies would perform with real-time data, offering a safe way to identify and correct any issues before deploying them with real capital.


## Interface ILauncherLiveArgs

This interface, `ILauncherLiveArgs`, tells the backtest-kit framework that you want to run your trading strategies in a live environment. It’s essentially a signal to use real-time data and execute actual trades, rather than just simulating them. The `live` property, set to `true`, clearly indicates that the live pipeline should be activated. Think of it as saying, "Let's trade with real money now!"

## Interface ILauncherCallbacks

The `ILauncherCallbacks` interface lets you hook into the lifecycle of the backtest-kit launcher. Think of it as a way to subtly influence how the system starts up. 

You can provide a function to be called right before the launcher pauses and waits for everything to be ready.  This is a prime opportunity to load any configuration or schema information that isn't immediately available. If you don't need this extra setup, simply omit the `onWaitForInit` callback, and it won't be invoked.


## Interface ILauncherBacktestArgs

This interface defines the arguments used to start a backtest run. Essentially, it tells the system to execute the backtesting process across all symbols within a specified timeframe. 

You can specify which timeframe to use with the `frameName` property; if you don't, it will default to the first timeframe registered.

The `cache` property lets you pre-load a 1-minute candle cache for the timeframe you're using, which can improve performance. It defaults to a global configuration setting.

## Interface ILauncherArgs

This interface defines the core settings you provide when starting a backtest or trading simulation. Think of it as the basic blueprint for launching a trading run. You specify which symbols, like "BTCUSDT," you want to trade, and optionally, which specific strategy and exchange you want to use.  If you don’t specify a strategy or exchange, the system will automatically pick one from its available options.  You can also hook into the process with lifecycle callbacks, which allow you to run custom code at different points during the run.  Finally, `launcherName` helps uniquely identify the configuration being used.

## Interface IJsonlLocation

This interface represents the location of a single data record within a JSONL file. Think of it as a pointer to a specific line in the file. It tells you exactly where that line begins (`offset`, measured in bytes from the start of the file) and how long the line is (`length`), excluding any trailing newline character. This is useful for efficiently accessing and processing individual records in a large JSONL journal.

## Interface IHeatmapRow

This interface, `IHeatmapRow`, provides a comprehensive snapshot of a trading strategy's performance for a single trading pair like BTCUSDT. It bundles together key metrics, giving you a quick way to assess how a strategy is performing.

You'll find information about profitability (`totalPnl`, `avgPnl`), risk (`maxDrawdown`, `stdDev`), and trade statistics (`totalTrades`, `winCount`, `lossCount`).  It also includes advanced ratios like the Sharpe Ratio and Sortino Ratio, which help evaluate risk-adjusted returns.

The data dives deeper into winning and losing trades, offering insights like average win/loss amounts and maximum win/loss streaks.  It also gives you a sense of trade duration and market behavior with metrics like `buyerPressure` and `sellerPressure`. Finally, it provides a glimpse into the overall trend and confidence level based on log-price regression. Essentially, this provides a detailed performance report for each trading pair you're evaluating.

## Interface IGetCandlesSampledConfig

The `IGetCandlesSampledConfig` interface defines how to configure fetching historical price data. 

It focuses on the relationship between the interval your trading strategy needs (`interval`) and the interval the data source provides natively (`nativeInterval`). Think of `nativeInterval` as the underlying data frequency – like daily data ("1d") from a particular exchange.  Your strategy's requested `interval` needs to be the same as or a factor of this `nativeInterval` to ensure compatibility. The default value for `nativeInterval` is set to "1d" if you don't specify one.

## Interface IGetCandlesFilledParams

This interface defines the parameters needed to request historical candlestick data. You'll use it when you want to fetch price charts for a specific trading symbol. 

To get the data, you must specify the trading symbol you're interested in, the time interval (like 1 minute, 1 hour, or 1 day), and the starting date from which you want to retrieve the data. Finally, you can control how many candlesticks are returned by setting a limit.

## Interface IGetCandlesFilledConfig

This configuration helps control how backtest-kit handles potentially problematic data when fetching historical candle data.  It allows you to specify a limit on how many consecutive "anomalous" candles—those that might be incorrect or unusual—the system can automatically correct by filling them in with flat values. Similarly, you can set a maximum number of gaps, representing missing or problematic candles in a sequence, before the process stops. These settings are designed to prevent errors and ensure a more stable backtesting experience when dealing with imperfect historical data. The default values are pulled from global configuration, but you can override them to adjust the behavior to your specific needs.

## Interface IFrameSchema

This defines the structure of a backtest period, controlling how often your strategy receives signals and how often it examines existing ones. Think of it as setting the rhythm of your backtest.

The `entryInterval` dictates how frequently your strategy is asked for new trading signals and how often background checks happen. It acts as the base "tick" for the backtest.  The `watchInterval` determines how often your strategy looks at signals and handles events like stop-loss triggers or take-profit executions. This interval is independent from `entryInterval` and can be adjusted based on the frequency of data in your backtest.

You can assign a unique `frameName` to easily identify the specific configuration being used. Add a `note` for your own documentation purposes. The `interval` property is an older name for `entryInterval` and shouldn't be used alongside `entryInterval` itself. `startDate` and `endDate` define the time range of your backtest.  Finally, `callbacks` allows you to define custom actions that are triggered at specific points in the backtest.

## Interface IFrameParams

This interface defines the settings used to create a foundational building block for backtesting, a "Frame." Think of a Frame as a specific time window in your backtest, holding data and allowing trading logic to execute. 

It builds upon a base set of settings and adds a logging mechanism for internal debugging purposes. 

You’ll find two key time intervals defined here: `entryInterval` dictates how often your trading strategy will analyze data and attempt to enter trades, while `watchInterval` controls how often the system monitors market conditions. These intervals are automatically calculated based on your provided settings, resolving to common values like one minute if needed.

## Interface IFrameCallbacks

This section describes the functions you can use to respond to events happening within the backtest framework's timeframe generation process. Specifically, `onTimeframe` lets you react when a set of time periods are created, allowing you to log details about those periods – like the start and end dates and the interval used – or perform checks to ensure they're what you expect. This is a handy way to monitor and confirm the timeframes being used for your backtesting.

## Interface IFrame

The `IFrames` interface helps manage the different timeframes your backtesting strategy will use. Think of it as the engine that provides the sequence of dates your trading logic will run against.

Specifically, the `getTimeframe` function is the key part – you give it a stock symbol and a timeframe name (like "daily" or "hourly"), and it returns a promise containing an array of dates. These dates represent the specific points in time your backtest will analyze, spaced according to the timeframe’s interval. It’s a crucial piece behind the scenes that orchestrates the order of operations for your backtest.

## Interface IExecutionContext

The `IExecutionContext` interface provides essential information about the current trading environment. Think of it as a package of details passed along to your strategies and exchanges during execution. It includes the trading symbol, like "BTCUSDT," so your code knows exactly what asset it's working with. You'll also find the current timestamp, which is critical for time-sensitive operations. Finally, it indicates whether the code is running in a backtesting simulation or in a live trading environment.

## Interface IExchangeSchema

This interface describes how backtest-kit interacts with different cryptocurrency exchanges. Think of it as a blueprint for connecting to a data source – whether that's an API or a database – and translating that data into a format backtest-kit can understand.

Each exchange you want to use needs to define this schema.  You'll specify a unique identifier for the exchange, and optionally, a note for developers. The most crucial part is `getCandles`, which dictates how backtest-kit gets historical price data.

You can also customize how order quantities and prices are formatted to match the specific exchange's rules, although sensible defaults are provided.  If you need order book or aggregated trade data, you can define functions for those too – otherwise, backtest-kit will indicate that those functionalities aren't supported.

Finally, there's a place for optional callbacks that let you respond to events like the arrival of new candle data.

## Interface IExchangeParams

This interface, `IExchangeParams`, defines the configuration needed to connect to an exchange within the backtest-kit framework. Think of it as the blueprint for how your backtesting system interacts with a simulated exchange. It's essential because it provides the tools for fetching historical data, formatting orders, and understanding the market depth.

Specifically, you'll need to provide a logger for debugging, an execution context that holds information about the current simulation (like the trading symbol and the timeframe), and a suite of methods to access exchange data.

These methods include retrieving historical candle data, formatting trade quantities and prices to adhere to exchange rules, fetching order books, and accessing aggregated trade information. All these functions are necessary to simulate realistic trading conditions. The framework uses default implementations for many of these if you don't provide your own, but you’ll generally want to customize them for accuracy.

## Interface IExchangeCallbacks

This interface lets you hook into events happening when the trading system receives price data from an exchange. Specifically, the `onCandleData` function gets triggered whenever new candlestick data arrives. You can use this to react to updates in price charts, perform real-time analysis, or trigger other actions based on the incoming data. The function receives details like the symbol, time interval of the candles, the starting date, the number of candles fetched, and the actual candle data itself.

## Interface IExchange

The `IExchange` interface defines how backtest-kit interacts with exchanges to get historical and future market data. It allows you to retrieve candle data – essentially, price charts – for a specific trading pair and time interval, whether you need data from the past or to simulate future conditions during a backtest. You can also format trade quantities and prices to match the exchange's requirements.

To help with strategy development, the interface provides ways to calculate the VWAP (Volume Weighted Average Price) and the closing price of recent candles. It also enables fetching order book data and aggregated trades to understand market depth and activity. 

Retrieving historical candles is flexible; you can specify the number of candles, a start and end date, or a combination of these to retrieve the data you need, always ensuring that the data respects the context of the backtest and avoids looking into the future.

## Interface IEntity

This interface, `IEntity`, serves as the foundation for anything that gets saved or loaded from storage within the backtest-kit framework. Think of it as the common starting point for all your data objects, like trades, orders, or account information. It's a simple contract ensuring all persisted objects share a basic structure, promoting consistency and simplifying data management. If you're creating something that needs to be stored, it should implement this interface.

## Interface IDumpInstance

The `IDumpInstance` interface defines how to save different types of data during a backtesting process. Think of it as a way to record key events and information so you can review and analyze what happened later. It lets you store message histories, individual data records, tabular data, plain text, errors, JSON objects, and MCP status updates, all linked to a specific dump identifier.  Each time you need to save something, you provide the data and that identifier – the instance itself knows where to store it.  Finally, when you're finished, you can call `dispose` to free up any resources it’s holding.

## Interface IDumpContext

The IDumpContext helps keep track of where your trading data is coming from. Think of it as a label attached to each piece of data you’re saving. It tells the system which trade the data belongs to (using `signalId`), which strategy or agent generated it (`bucketName`), and whether it's from a backtest or live trading (`backtest`).  Each piece of data also gets a unique ID (`dumpId`) and a descriptive label (`description`) to make it easier to find and understand later.

## Interface IdlePingContract

The IdlePingContract represents notifications that occur when a trading strategy isn't actively making trades. Think of it as a signal that the strategy is in a waiting or idle state.

It's triggered periodically by the system and provides useful information for tracking the lifecycle of your strategy.

The contract includes details like the trading symbol ("BTCUSDT"), the name of the strategy in idle mode, the exchange it’s running on, and the execution environment (backtest or live). You’ll also find the current price, the time of the ping, and whether it’s from a backtest or live execution. The `when` property holds the time of the event, which is particularly important to understand: in backtest mode, it reflects the virtual time of the historical candle being processed, while in live mode, it's the actual wall-clock time.

## Interface IDividendDto

This data structure represents a dividend or staking reward that your trading strategy receives. It contains the amount of the dividend, which can be in US dollars (for cash dividends) or in the units of the asset itself (for staking rewards).  You'll also specify the type of accrual, defaulting to "cash," and can add an optional note to describe the dividend for clarity. Essentially, it's a way to record and process incoming rewards within your backtesting environment.

## Interface IDividendCommitRow

This interface represents a single dividend or staking reward commitment that's been queued for processing. Think of it as a record of how much reward is being added to an account.

Each record clearly indicates whether it’s a dividend ("dividend") or another type of accrual. The `accrualType` property specifies whether the reward is in cash (like USD) or in the asset itself (like tokens).

The `amount` field tells you how much is being added, with positive numbers meaning a credit and negative numbers indicating a charge.  You'll also find the `currentPrice` which captures the price of the asset when the accrual happened and the `totalAccruals` representing the running total of accruals.


## Interface IDictionaryInstance

The `IDictionaryInstance` interface defines how data can be stored and retrieved within the backtest framework, acting like a special kind of map that's tied to the timeline of trading signals.  Think of it as a place to keep temporary information related to a specific signal, like calculations or flags that need to be reset at the start of a new backtest.

Crucially, every operation you perform—getting, setting, checking for existence—is linked to a specific `when` timestamp. This timestamp prevents you from looking into the future and ensures fair backtesting.  Entries with timestamps later than the `when` you're requesting effectively don't exist.

The `waitForInit` method initializes the dictionary.  The `get` method retrieves values, but returns `null` if the data isn't available or it's from the future. `set` adds or updates data, with the `when` timestamp being key to its visibility. `has` checks for the existence of data, also respecting the look-ahead bias.  `delete` and `clear` remove data, and `keys`, `values`, `entries`, and `size` give you views of the current data, all filtered by the `when` timestamp.  Finally, `dispose` cleans up any resources used by the dictionary.

## Interface ICommitRowBase

This interface, `ICommitRowBase`, acts as a foundation for handling commit events within the backtest-kit. Think of it as a way to temporarily hold onto information about a trade before it's officially recorded. It ensures that these commit events happen at the right time, within the correct operational environment.

Each commit event includes the `symbol` – the trading pair involved, like "BTC-USDT" – and a flag indicating whether the backtest is being run in backtest mode (`backtest`). This setup allows the system to manage trade data efficiently, especially when dealing with complex strategies or simulations.

## Interface ICheckCandlesParams

This interface defines the information needed to check if candle data is already available in your backtesting storage. Think of it as a way to quickly verify if you have the historical data you need without having to search through all the files. You'll provide the trading pair (like "BTCUSDT"), the exchange you're using, the timeframe of the candles (like "1m" for one-minute candles), and the start and end dates you want to check. Essentially, it's a structured way to ask: "Do I have candles for this symbol, exchange, timeframe, between these dates?"

## Interface ICandleData

This interface defines a single candlestick, the fundamental building block for analyzing price movements. Each candlestick represents a specific time interval and contains key information about that period. You’ll find the timestamp indicating when the candle began, along with the opening, high, low, and closing prices, giving you a snapshot of the price action. Finally, the volume property tells you how much trading activity occurred during that time. This structure is essential for backtesting trading strategies and calculating indicators like VWAP.

## Interface ICandle

The `ICandle` interface defines the structure for representing a single candlestick in your trading data. Each candlestick holds information about a specific time period, including the exact timestamp when the period ended. You'll find the opening price, the highest price reached, the lowest price touched, the closing price, and the trading volume for that time. Think of it as a snapshot of market activity during a particular interval.

## Interface ICacheCandlesParams

This interface helps you control how backtest-kit manages and prepares its historical data. It lets you define callbacks that run just before specific caching steps, giving you opportunities to log progress, perform additional checks, or adjust settings. You'll find callbacks for when the warm-up phase begins and also before the initial validation check gets underway. These callbacks provide information like the trading symbol, the data interval, and the time range being processed, allowing for customized pre-processing actions.

## Interface IBudgetWithdrawRow

This interface, `IBudgetWithdrawRow`, represents a single withdrawal transaction recorded within a budget. It describes a situation where an asset has been removed from a budget. Each withdrawal is defined by a `type` which will always be "withdraw", the `asset` that was withdrawn (identified by its string name), the `amount` of the asset withdrawn (as a number), and an optional `note` to provide additional details about the withdrawal. Think of it as a record showing what was taken out, how much, and why.

## Interface IBudgetWithdrawDto

This interface defines the structure for requests to withdraw funds from a budget. It allows you to specify which asset you want to withdraw, how much of it, and optionally add a note for your records.  The system will prevent withdrawals if you attempt to remove more of an asset than you currently hold. Think of it as a way to tell the system, "I want to take out this much of this particular asset, and here's a note about why." The `asset` field identifies the currency or token, while `amount` specifies the quantity to remove.

## Interface IBudgetValue

The `IBudgetValue` represents a budget's state at a particular point in time. Think of it as a snapshot of your trading account, including the starting capital and a record of all transactions that have occurred up to that point. The `journal` property holds a chronological list of these transactions, detailing income, expenses, and any adjustments to the capital.  You can use the `getState(when)` function to see the budget's status up to a specific date, ensuring you only consider past events and not future predictions.

## Interface IBudgetReserveRow

This interface represents a record of funds being set aside, indicating that a certain amount was taken from available funds. Each reserve record includes a unique identifier (`id`) and the specific `amount` reserved. A `note` field provides additional context for the reserve.  The `overdraft` property is a special flag that appears when a reserve exceeds the available balance, indicating a temporary imbalance. This flag is automatically cleared when the balance is restored, and its presence is solely due to timing differences in how transactions are recorded, not a genuine deficit. The system keeps track of any rejections or warnings associated with these overdraft situations, maintaining a complete record even if they’re short-lived.

## Interface IBudgetReserveDto

This data structure represents a request to set aside a portion of your available funds for a specific trading strategy or signal. Think of it as earmarking a certain amount of your capital.  You specify the unique identifier of the strategy you're reserving funds for (the `id`), the amount you want to reserve – which must be a positive number – and an optional note to help you remember why you made the reservation. This action moves the specified amount from your readily available funds to a reserved pool, linked to the provided identifier.

## Interface IBudgetReleaseRow

This interface describes a record representing a budget release within the backtest-kit framework. It signifies a situation where funds are returned to a free pool, and any associated profit or loss is recorded against capital. Each release has a unique identifier, a numerical amount associated with the release, a profit and loss value, and an optional note providing additional context. Think of it as documenting a return of capital and how it impacts the overall profitability.

## Interface IBudgetReleaseDto

This interface describes a budget release, essentially a way to return reserved funds and record the profit or loss associated with a trade. It includes the unique identifier of the reserve being released, allowing you to track which funds are being freed up. You’ll also specify the realized profit and loss from the position, which is added to your capital account. Finally, there’s a field for an optional note to provide extra context or explanation for the release.

## Interface IBudgetRejectRow

This interface describes a scenario where a budget request, either for reserving or withdrawing funds, was denied. It essentially means the transaction didn't go through, and the overall balance remains the same. 

The `type` always indicates this is a rejection.  The `action` specifies whether the rejected request was an attempt to reserve funds (`"reserve"`) or withdraw them (`"withdraw"`).

The `asset` field tells you which asset was involved; it will be "capital" for reserves and the asset label for withdrawals.  You'll find the `requested` amount, which is the amount the user tried to reserve or withdraw, and the `available` amount, which represents the balance at the time of the request.

## Interface IBudgetInstance

The `IBudgetInstance` interface provides a way to manage and track financial data changes over time, acting like a record-keeping system for trading strategies. It allows you to read the historical state of your budget up to a specific point in time using the `getState` method.  You can also record new actions and their impact on your budget with `setState`, ensuring that changes are applied correctly and in chronological order.  The `waitForInit` method prepares the instance for use, and `dispose` cleans up any resources when you're finished with it. This interface is designed to be flexible, supporting different storage methods like local storage, persistent databases, or even dummy data for testing.

## Interface IBudgetInitial

This interface defines the starting point for a budget within the backtest-kit framework. Think of it as setting the foundation for your trading simulation – specifically, how much money you begin with. 

The `initialCapital` property represents the initial amount of funds you're allocating to the strategy. It’s crucial because the system uses this value to track performance and calculate metrics throughout the backtest. 

If this value is missing during setup, the system won't allow you to proceed and will prompt you to provide it, ensuring accurate and meaningful results from your backtesting.

## Interface IBudgetHistoryRowBase

This interface defines the common structure for all entries recorded in a backtest journal. Think of it as the basic building block for tracking what happened during a trading simulation. Each row represents an action, and it includes details like the exact time it occurred, the trading symbol involved, and a sequence number to maintain the order of events. Crucially, it also records the account balance after that particular action took place. The strategy name, exchange, and frame are tied to the overall backtest, so they’re not repeated in each individual row.

## Interface IBudgetDepositRow

This interface represents a deposit transaction within a budget. It's used to track when money is added to an asset, like when you receive payment or contribute to a fund. Each deposit is defined by its type, which is always "deposit," the asset involved (identified by its string name), the amount deposited as a number, and an optional note to provide context about the deposit. Think of it as a record detailing how a particular asset's balance increased.

## Interface IBudgetDepositDto

This data structure represents a deposit to your budget, like receiving dividends or staking rewards. It’s used to record how much of a specific asset you're adding. You'll specify the asset, such as "ETH," and the amount you’re receiving, which must be a positive number.  You can also include an optional note to provide more context or a description for the deposit.

## Interface IBudgetContext

The `IBudgetContext` interface provides essential information about a budget-related event within a backtesting or live trading environment. It acts like a standardized package of data, similar to what's used internally for managing state.

Think of it as a record key—it includes the strategy name, the exchange, the frame (which is blank during live trading), whether it’s a backtest or live run, the specific budget's name, and the logical time of the action. The `symbol` property identifies the instrument associated with the event, and can be null if no instrument is involved. 

Critically, `IBudgetContext` also contains the `initialCapital`. This is vital for the very first budget creation—essentially, it's the starting capital for that record. After the record is established, this value is no longer used and attempting to create a record without it is prevented.

## Interface IBudgetBalance

IBudgetBalance represents the financial state of a trading budget at a specific point in time. Think of it as a snapshot of your budget's health. 

It includes details like the budget’s name, the date and time the snapshot was taken, and key figures such as your total capital, which reflects your initial investment plus any profits. You'll also find information on how much capital is currently being used (deployed), how much is readily available (free), and a breakdown of the assets you hold.  Essentially, this object provides a clear view of what's in your budget and how it's being utilized.

## Interface IBrokerOrderVerdictTransient

This interface represents a temporary issue encountered while trying to place or manage an order. Think of it as a signal that something went wrong, but it's likely a short-term problem like a network hiccup or a temporary exchange issue. 

The framework uses this to manage retries – it will automatically attempt to resubmit the order a limited number of times. 

It’s important to note that adapters or listeners don't create this verdict directly; they indicate a transient issue by throwing a specific type of error. The `reason` property will always be "transient," and the `error` property contains information about the underlying failure, if available.

## Interface IBrokerOrderVerdictRejected

This interface represents a definitive rejection of an order by the backtest-kit framework. It signals that the order cannot proceed, and further attempts are not worthwhile. 

Essentially, if your trading adapter or listener receives an error that indicates a fundamental problem preventing order execution – like a lack of available liquidity – this `IBrokerOrderVerdictRejected` is what the framework uses to communicate that rejection.

It's important to note that your adapter doesn’t create this verdict directly; instead, it communicates rejections through normal returns, throwing specific errors, or throwing generic errors to influence this verdict. The "rejected" reason signifies a terminal condition, meaning retries won't help. The `error` property provides more details about the underlying rejection cause, allowing for potential debugging or adjustments to your strategy.

## Interface IBrokerOrderVerdictDeleted

This interface represents a situation where an order has been definitively removed – think of it as the system confirming that an order you were expecting is no longer available. It's a signal generated by the backtest-kit framework itself, not something your custom code creates directly. 

Essentially, it means the framework has determined an order is gone, likely because it was canceled on the exchange or elsewhere. This triggers immediate action; checks related to this order are handled right away, bypassing any tolerance limits. 

The `reason` property will always be "deleted" in this case, clearly indicating the order's removal.  You’ll also find an `error` property, which holds the original `OrderDeletedError` that led to this verdict, providing details about why the order was deleted.

## Interface IBrokerOrderVerdictConfirmed

This interface represents a final decision made by the backtest-kit framework about an order. It signals whether an order attempt was approved or rejected. Think of it as the framework's confirmation that an order is good to go or still valid. 

Adapters don't create this confirmation; instead, they communicate their decision to the framework by returning a value or throwing an error. A normal return or `true` means the order is confirmed, while specific errors signal permanent rejections or deletions. This allows the framework to consistently handle different outcomes and move forward. 

The `reason` property, set to "confirmed," indicates that the order was allowed to proceed or remains open.

## Interface IBrokerOrderVerdictBase

This interface, `IBrokerOrderVerdictBase`, serves as the foundation for how the backtest-kit framework handles decisions about orders. Think of it as the common structure for responses from your broker simulation, whether it's approving an order or flagging a potential issue. The `__type__` property is crucial; it’s a special identifier that tells the framework exactly what *kind* of order verdict it's dealing with, allowing it to process the response correctly. It's a key element in the system's ability to manage order confirmations and checks in a standardized manner.

## Interface IBroker

The `IBroker` interface is how your trading framework connects to a real brokerage or exchange, allowing for live order execution. It's designed to work *before* the core trading logic changes its internal state, providing a safety net – any errors during these calls won't affect the framework's current condition. When backtesting, these calls are skipped.

Here's a breakdown of the key methods:

*   **`waitForInit`**: This is called once at the start to establish the connection with the exchange, load credentials, and importantly, reconcile any existing orders or positions. It's a crucial step to ensure you're not trading on top of pre-existing, unmanaged orders. This is lazy, meaning it happens before the *first* trading action, not when the framework is initially enabled.

*   **`onOrderCloseCommit`**:  This handles closing positions (take-profit, stop-loss, manual close). Throwing an error here can either skip the close attempt (transient error) or reject it entirely (terminal error, forcing an immediate close).

*   **`onOrderOpenCommit`**: This deals with opening new positions. It handles both initial entries and activating previously placed orders. Throwing an error here leads to either a retry or a complete rejection of the order.

*   **`onOrderActiveCheck`**:  Continuously checks the status of open positions.  Errors here can cause a tolerance period for retries or an immediate forced close.  It has a throw-driven or imperative commit-function wiring variant.

*   **`onOrderScheduleCheck`**: Monitors scheduled (resting) orders before activation.  Errors lead to order cancellation. Again, it has a throw-driven or imperative commit-function wiring variant.

*   **`onSignalActivePing`**:  A key per-tick hook for active positions, providing event-driven control. It’s used to reconcile framework view with the real exchange state, and allows you to commit actions like closing positions or setting protective orders.

*   **`onSignalSchedulePing`**: Similar to the above but for scheduled orders.  Used to poll the exchange and activate or cancel resting orders.

*   **`onSignalIdlePing`**:  A hook for when the strategy is idle—primarily for housekeeping or heartbeats.

*   **`onSignalScheduleOpen`**:  Handles the initial placement of a resting/limit order.  You place the real order here and then monitor it with `onSignalSchedulePing`.

*   **`onSignalScheduleCancelled`**:  Called when a scheduled order is cancelled; requires you to cancel the real order on the exchange.

*   **`onSignalPendingOpen`**:  Informational hook called when a new position is opened; used to place confirmation and protective orders.

*   **`onSignalPendingClose`**: Informational hook called when a position is closed; used for final actions like recording P&L.

*   **`onPartialProfitCommit`, `onPartialLossCommit`, `onTrailingStopCommit`, `onTrailingTakeCommit`, `onBreakevenCommit`, `onAverageBuyCommit`**:  Hooks related to specific order types like partial profits, trailing stops, and DCA entries.

## Interface IBreakevenData

This interface, `IBreakevenData`, is designed to store information about whether a breakeven point has been achieved for a specific trading signal. It’s a simplified version of the full breakeven state, primarily used for saving and loading data, for example when persisting information across sessions. The `reached` property is a simple boolean that indicates whether the breakeven condition has been met; this makes it easy to convert to and from a JSON format for storage. Think of it as a snapshot of breakeven status, kept separate from the detailed state calculations.

## Interface IBreakevenCommitRow

This interface represents a single entry in a queue of actions related to breakeven calculations. Think of it as a record of when and why a breakeven point needs to be re-evaluated. Each entry specifies the action being taken, which will always be "breakeven" in this context, and the price at the time that the breakeven was initially established. This information allows the system to track and potentially adjust positions based on changing market conditions and previously defined breakeven levels.

## Interface IBreakeven

This interface, `IBreakeven`, helps manage when a trade's stop-loss gets adjusted to the entry price, essentially reaching a breakeven point. Think of it as a system that automatically moves your stop-loss to cover your initial investment once the price moves favorably.

It keeps track of these breakeven events and lets you know when they happen, factoring in transaction costs. This is primarily used by the trading strategy to monitor signals and ensure you’re protecting your profits. 

The `check` method is the core of the process. It evaluates if breakeven conditions are met – has the price moved sufficiently to cover costs, and hasn't breakeven already been reached? If so, it marks the signal as breakeven and alerts connected services.

When a trade closes, the `clear` method resets the breakeven state, removing the tracking and persisting the changes to keep everything organized.

## Interface IBidData

This interface, `IBidData`, represents a single bid or ask found within an order book. It provides the essential information about that specific price level: the `price` itself, which is stored as a string, and the `quantity` of assets available at that price, also stored as a string. Think of it as a snapshot of one line in the order book, detailing how much is being offered at a given price.

## Interface IAverageBuyDto

This data transfer object, or DTO, is used when you’re adding a new DCA (Dollar-Cost Averaging) buy order to your backtest. Think of it as a way to tell the backtest kit exactly how much you spent and any notes you want to associate with that purchase.  You can provide just a number, representing the cost in USD, or you can give a full object with both a cost and a note. The `cost` property is required and tells the system how much you paid for the asset, while the `note` property lets you add a helpful description for your records. If you don't specify a `cost`, it will default to a globally configured value.

## Interface IAverageBuyCommitRow

This interface represents a single step in a recurring average-buy (or DCA) strategy. 

Each entry records the price at which a purchase was made, the cost of that purchase in dollars, and keeps track of the total number of entries accumulated so far. 

Think of it as a log of each time your automated buying process kicks in to acquire more of an asset at a gradually lower average price. The `action` property simply identifies this record as being related to an average-buy operation.

## Interface IAggregatedTradeData

This interface defines a single trade event as it happened, providing key details for analyzing trading activity. Each trade is uniquely identified by an `id`, and you'll find the `price` at which it occurred, along with the `qty` (quantity) of the asset that changed hands.  The `timestamp` tells you exactly when the trade took place. Finally, the `isBuyerMaker` flag indicates whether the buyer initiated the trade, which can be helpful in understanding trade direction and market dynamics.

## Interface IAgentLogger

This interface, `IAgentLogger`, is designed specifically for recording what your AI agent is doing. Think of it as a separate channel for tracking your model's actions, like its reasoning process, tool usage, and generated responses. This keeps those details distinct from the framework's internal logging, which focuses on the health and performance of the backtest-kit itself. 

It’s intended for you, the user, to review the agent's history. 

The `agent` method is the main tool you'll use; it lets you log messages related to your agent's activities, providing a clear record of its behavior.

## Interface IActivityEntry

An `IActivityEntry` represents a single, ongoing trading run, whether it's a backtest or a live trade. Think of it as a record that keeps track of what's happening right now.

Each activity gets a unique entry when it starts, and that entry is removed when the activity finishes or encounters an error. 

This system helps the framework understand if multiple trading activities are running simultaneously, preventing conflicts and ensuring everything runs smoothly. 

The entry includes the trading symbol (like "BTCUSDT"), details about the strategy and exchange being used, and a flag indicating whether it’s a backtest or a live trade.

## Interface IActivateScheduledCommitRow

This interface represents a queued request to activate a scheduled commit within the backtest-kit framework. Think of it as a message telling the system to trigger a pre-planned action. 

It contains a few key pieces of information:  First, it specifies the action type as "activate-scheduled," confirming its purpose.  Next, it identifies the signal being activated using `signalId`.  Finally, there's an optional `activateId` which can be used to trace user-initiated activations, providing more context for debugging or auditing.

## Interface IActionStrategy

The `IActionStrategy` interface gives action handlers a peek at the trading signal's status. Think of it as a way for actions to know if there's a signal waiting to be acted upon, like a pending order or a future scheduled event. This helps actions avoid unnecessary steps – for example, an action might skip a profit-taking step if there's no existing signal to work with.

It provides methods to check for both pending signals (currently open positions) and scheduled signals (events waiting to happen) for a specific symbol. To use these checks, you'll need to specify if it's a backtest scenario, the symbol involved, and some contextual information about the strategy and exchange.

## Interface IActionSchema

This defines how you can add custom event handlers to your trading strategies within the backtest-kit framework. Think of actions as a way to hook into the strategy's execution flow and do extra things, like manage state, log events, send notifications, or trigger custom logic.

You register these actions with a unique identifier, and can add a note to help explain what it does.

Each action has a `handler`, which is essentially the code that gets executed. You can provide a constructor for this handler, or just parts of its functionality.

Finally, you can add optional `callbacks` to manage the action's lifecycle and react to specific events that happen during the strategy’s run. These callbacks give you even more control over when and how your action responds to what’s going on.

## Interface IActionParams

This interface, `IActionParams`, bundles together all the information an action needs to run effectively within the backtest-kit framework. Think of it as a package containing both the action’s defined structure and the current environment it's operating in.

It includes a logger to help you keep track of what's happening during execution, as well as information about which strategy and timeframe the action belongs to. 

You'll also find details about the exchange being used, whether the action is running a backtest, and a crucial context object (`IActionStrategy`) giving you access to the strategy's signal and current position information. Essentially, it gives your actions the necessary knowledge to make informed decisions within the system.

## Interface IActionCallbacks

This interface, `IActionCallbacks`, provides a way to hook into different events and lifecycle stages of your trading actions within the backtest-kit framework. Think of it as a customizable listener that allows you to react to what's happening behind the scenes.

You can set up functions to run when an action handler is initialized (`onInit`) or needs to be cleaned up (`onDispose`), allowing for resource management like database connections.

You’ll also receive notifications for various signal events: general signals (`onSignal`), live trading signals (`onSignalLive`), backtest signals (`onSignalBacktest`), when a breakeven is reached (`onBreakevenAvailable`), partial profit or loss levels are hit (`onPartialProfitAvailable`, `onPartialLossAvailable`), and when a scheduled signal is pinged (`onPingScheduled`, `onScheduleEvent`, `onPingActive`, `onPingIdle`).  `onPingIdle` specifically fires when there's no active signal.

`onRiskRejection` gets called if a signal is rejected by the risk management system.

For actions using limit orders, `onOrderSync` provides a crucial chance to validate and potentially reject order attempts with specific reasons.  This is exception-based – throwing an error means the order will be handled specially. `onOrderCheck` is a live, per-tick gate to ensure orders are still active on the exchange.



The `onPendingEvent` callback notifies you when a pending position is opened or closed.  It’s not a continuous monitor but signals key lifecycle moments.



These callbacks enable you to add custom logic for resource management, event tracking, and manual exchange interaction, offering flexibility beyond standard Broker adapters.

## Interface IAction

This interface, `IAction`, is your gateway for connecting custom logic to the backtest-kit trading framework. Think of it as a series of event handlers that let you react to what's happening during a backtest or live trade.

You can use these event handlers to do things like log trade signals, update a dashboard, feed data to analytics tools, or even manage your own custom trading logic.

Here's a breakdown of the key event types you can respond to:

*   **`signal`**: General trade signal notifications, triggered every time a strategy is evaluated, whether in backtest or live mode. `signalLive` and `signalBacktest` split this up by mode.
*   **Breakeven & Profit/Loss Events**: Respond to events when stop-loss moves to the entry price or when partial profit/loss levels are hit.
*   **Scheduled Signal Events**: Deal with events related to scheduled signals, including creation, cancellation, and waiting periods.
*   **Pending Signal Events**: Handle events related to signals that are waiting to be triggered, including opening and closing.
*   **Active & Idle Pings**: React to periodic pings during active pending signals or when no signal is active.
*   **Risk Rejection**: Get notified when a signal fails risk validation.
*   **Order Synchronization**: A critical event that lets you control order openings and closures via limit orders – throwing an error here allows you to reject the order.
*   **Order Checks**: Monitor pending orders to ensure they still exist on the exchange, handling potential order deletion or failure.
*   **`dispose`**: A cleanup method to release resources when you're done with the action handler.



By implementing these methods, you can tailor the backtest-kit to your specific needs and integrate it seamlessly into your trading workflow.

## Interface HighestProfitStatisticsModel

This model holds all the information about the highest profit events recorded during a backtest. It provides two key pieces of data: a complete list of those events, ordered from most recent to oldest, and the total number of highest profit events that occurred.  You can access the individual events using `eventList` and get a count of all events via `totalEvents`. This helps in analyzing peak performance moments within a trading strategy.


## Interface HighestProfitEvent

This data structure represents the single best profit moment for a specific trade. It captures key details like when the record was achieved (timestamp), which asset was being traded (symbol), and which trading strategy was used (strategyName). 

You'll also find the unique identifier for the signal that triggered the trade (signalId), whether the trade was a long or short position, and the overall profit and loss (pnl) of the closed position. 

Beyond the final PnL, it records the highest profit reached during the trade's lifetime (peakProfit), the largest loss experienced (maxDrawdown), and the price levels involved – the record price, the entry price, the take profit level, and the stop loss level. Finally, it indicates whether the event happened during a backtesting simulation.

## Interface HighestProfitContract

This interface describes the data you'll receive whenever a new record high profit is reached during trading. It provides details about the trade, including the symbol being traded (like "BTC/USDT"), the current price, and the exact time the profit was achieved. You’ll also find information about the strategy being used, the exchange it's on, the timeframe (e.g., "1m"), and the signal that triggered the trade. 

A key piece of information is whether the update came from a backtest or a live trading session, allowing you to handle them differently. This information can be really useful for building custom logic – for example, you could automatically set a trailing stop or take partial profits when certain profit milestones are hit. The `when` property gives you the timestamp as both a number and a `Date` object for flexibility.

## Interface HeatmapStatisticsModel

This model provides a comprehensive overview of your portfolio's performance, aggregating statistics across all the assets you're tracking. It essentially gives you a "big picture" view of how your trading strategy is performing overall.

You'll find key metrics here like total portfolio profit and loss, Sharpe ratio (a measure of risk-adjusted return), and the total number of trades executed. It also breaks down more nuanced aspects, such as the average peak profit and fall (loss) experienced, and the average duration of both winning and losing trades.

For a more in-depth understanding, the model includes measures like the portfolio's peak profit, maximum drawdown, and annualized Sharpe ratio, all vital for assessing risk and long-term viability.  Finally, you can see expectancy, certainty ratio, and expected yearly returns—indicators that offer further insight into potential future performance. The data is presented in a structured way with an array of individual symbol statistics alongside overall portfolio summaries.

## Interface DoneContract

The `DoneContract` lets you know when a background task, either a backtest or a live trading run, finishes. It's like a notification that provides details about what just completed.  

You'll get this notification after a background process using `Live.background()` or `Backtest.background()` is done. It contains key information like the exchange used, the strategy's name, and the name of the frame (if it's a backtest).

Crucially, it tells you whether the execution was a backtest or a live trade and provides the trading symbol involved.  

Finally, `DoneContract` includes a timestamp, which indicates when the execution completed – the last candle processed in backtest mode, or the last tick in live mode.

## Interface DividendCommitNotification

This notification details a dividend or staking accrual that has been recorded for a trading position. Think of it as a record of earned rewards, which can either increase (credit) or decrease (charge) the overall profit of the trade. The notification includes a unique ID, a timestamp, and whether it originated from a backtest or live trading environment.

It provides crucial information about the trade itself, like the symbol being traded (e.g., BTCUSDT), the strategy that generated the signal, and the exchange where it was executed. You'll also find details about the accrual, including the type (cash or asset), the amount, and the current market price if the accrual is an asset.

The notification also contains a wealth of historical position data, such as DCA entries, partial close history, and the complete accrual history.  Key performance metrics like unrealized PNL, peak profit, and maximum drawdown are included, giving you a snapshot of the position's performance up to that point.  Finally, you’ll find details around how the position was initially set up, including the original entry price, take profit, and stop loss levels, along with any notes explaining the signal's reasoning.

## Interface DividendCommitBase

This interface defines the common data shared among dividend and staking events within the backtest-kit framework. It provides information about the accrual itself, like whether it's a cash payment or an increase in asset units, and the amount involved. You’ll also find key performance indicators associated with the position, such as peak profit, maximum drawdown, and overall profit and loss, all calculated up to the point of the event.

The data also includes details about the trade’s setup, like the entry and exit prices, original stop loss and take profit values, and timestamps for when the signal was created and the position became active. Essentially, it's a snapshot of the position's health and history at a specific moment, incorporating both the accrual event and the broader performance metrics. Understanding these properties helps in analyzing the impact of dividends and staking on trading strategies.

## Interface DividendCommit

This describes a commitment to receive a dividend or staking reward on an existing position. Think of it as a record showing that a dividend is due. The `action` property specifically identifies this record as relating to a dividend event. It’s a simple way to categorize different types of actions recorded on a position.

## Interface CronHandle

This little guy, the `CronHandle`, is your key to managing scheduled tasks within the backtest-kit framework. Think of it like a ticket you get when you register a job to run at a specific time. When you're done with that job and want to stop it from running, you simply discard this `CronHandle`.  It automatically cancels the scheduled task, ensuring a clean and organized system. It's a simple way to ensure that your temporary or experimental tasks don't clutter up the scheduling system indefinitely.

## Interface CronEntry

The `CronEntry` defines how and when a specific function (the "handler") gets executed within your backtesting environment. Each entry needs a unique `name` to identify it and prevent duplicates – this name can't include a colon.  The `interval` determines how often the handler runs; it could be a standard time interval like "1m" or "1h," or if left undefined, it triggers the handler only once on the very first matching tick.

You can control the scope of the handler’s execution using the `symbols` list.  If this list is empty, the handler runs just once for every interval across all backtests. Providing a list of symbols enables a "fan-out" behavior, causing the handler to run once for *each* symbol in the list at each boundary.  Finally, the `handler` itself is the function that gets called when the entry’s conditions are met. It’s important to remember that the handler only runs on the first tick to reach a new boundary, with subsequent ticks waiting for the previous execution to complete.

## Interface CriticalErrorNotification

This notification signals a critical error within the backtest-kit system, indicating a problem so severe that the process needs to be stopped. Each critical error notification has a unique identifier (`id`) and a human-readable explanation (`message`) to help you understand what went wrong. The `error` property contains detailed information about the error, including a stack trace and any related data. You'll notice the `backtest` property is always false, because these critical errors originate from the live trading environment, not the backtesting simulation itself. The `type` property confirms it's a "error.critical" notification, ensuring accurate processing within the framework.

## Interface ColumnModel

This interface helps you define how data should be displayed in a table. Think of it as a blueprint for each column you want to show. 

You'll specify a unique `key` for each column, a user-friendly `label` that will appear as the header, and a `format` function to transform the raw data into something readable. 

Finally, `isVisible` allows you to control whether a column is shown based on certain conditions, making your tables dynamic and adaptable.

## Interface ClosePendingCommitNotification

This notification signals that a pending trading signal was closed before a position actually opened. It provides detailed information about this early closure, which is useful for understanding why a signal didn't result in a trade.

The notification includes a unique identifier (`id`) and timestamp (`timestamp`) for tracking purposes. You'll also find details like the trading pair (`symbol`), the strategy that generated the signal (`strategyName`), and the exchange used (`exchangeName`).  Crucially, it tells you the direction of the trade (`position`), the prices at which the signal was closed (`currentPrice`) and intended to open (`priceOpen`), as well as the original take profit and stop loss levels.

For positions using dollar-cost averaging (DCA), you can see the history of entries (`entries`) and partial closes (`partials`). The notification also breaks down the profit and loss (`pnl`, `pnlPercentage`), peak profit, and maximum drawdown experienced up to the closure point.  Additional data, like the original entry price (`originalPriceOpen`), costs (`cost`), and multiplier (`multiplier`) provides a complete picture of the signal's execution. 

Finally, the `note` field offers a human-readable explanation for the signal’s reason, while `createdAt` marks when the notification itself was created. This comprehensive data helps debug and analyze signal behavior and potential issues.

## Interface ClosePendingCommit

This event signals that a previously opened position has been closed. It's used to communicate the final details of a trade that’s now finished.

The `action` field confirms that this is a closing event.  You can optionally provide a `closeId` to help track why the position was closed, useful for user tracking or debugging.

Alongside the basic closing information, the event provides key performance metrics. You'll find `pnl`, representing the position’s total profit and loss.  The `peakProfit` shows the highest profit the position ever reached, and `maxDrawdown` indicates the biggest loss experienced during its life. These metrics allow you to analyze the performance of each trade in detail.

## Interface CancelScheduledCommitNotification

This notification signals that a previously scheduled trading signal has been canceled before it could be executed. It provides detailed information about the canceled signal, including the reason for cancellation (if provided). You'll find specifics like the trading pair, strategy name, exchange, signal ID, and the planned trade direction (long or short).

The notification also outlines key price levels the signal was targeting—the original entry price, take profit, and stop loss prices—along with any adjusted prices due to trailing. Crucially, it includes financial details such as the expected cost of the trade, potential profit and loss, and a breakdown of the position’s history including entries and partial closes.  You can also see metrics like peak profit, maximum drawdown, and the original creation timestamp of the signal itself. Lastly, the notification confirms whether the cancellation happened during a backtest or live trading environment.

## Interface CancelScheduledCommit

This interface lets you signal the cancellation of a previously scheduled event, often used in trading scenarios. When you cancel, you can optionally provide a reason using the `cancelId` property – this is helpful for tracking why a scheduled action was aborted. Along with the cancellation, you can also include performance data, like the total profit and loss (`pnl`), the highest profit achieved (`peakProfit`), and the largest drawdown experienced (`maxDrawdown`) up to the point of cancellation. Providing this information offers valuable insight into the position's history, even though it’s being cancelled.

## Interface BudgetStatisticsModel

This model helps you understand the overall activity recorded in your budget journal. It holds the complete list of budget events, along with key summary numbers. You can see the total number of events that have been tracked, how many were rejected (meaning a reserve or withdrawal failed), and how many involved overdrafts at the time they were recorded. Essentially, it provides a snapshot of the health and history of your budget management.

## Interface BudgetContract

The `BudgetContract` represents a single entry in your budget journal, providing information about changes to your budget’s balance. Think of it as a record of every time money moves in or out of a specific budget category. Each record is tied to a particular trading strategy, exchange, and timeframe (backtest or live), and uniquely identifies a budget name within that context.

Key details included with each `BudgetContract` are:

*   The strategy, exchange, and timeframe it belongs to.
*   Whether it's a backtest run or a live transaction.
*   The name of the budget it affects.
*   The symbol associated with the action, which might be missing if not applicable.
*   The precise time the event occurred, both as a timestamp and a JavaScript `Date` object.
*   Critically, it gives you the balance *after* the transaction happened.

This information is vital for generating budget reports and allows you to monitor your trading activity and track your budget’s health over time. You can "listen" to these events in real-time to keep a close eye on your finances.

## Interface BreakevenStatisticsModel

This model helps you understand how often your trading strategy reaches breakeven points. It keeps track of individual breakeven events, giving you a detailed list of when and how they occurred. You'll also find a simple count of the total number of times breakeven has been achieved, which can be useful for assessing overall performance. Think of it as a way to monitor your strategy's progress towards profitability.

## Interface BreakevenEvent

The `BreakevenEvent` holds all the details whenever a trading signal reaches its breakeven point. Think of it as a snapshot of what happened at that precise moment – you'll find information like the exact time, the trading symbol involved, and the name of the strategy that generated the signal. 

It also includes key price data, like the entry price, take profit target, and stop-loss levels, along with the original prices set when the signal was initially created.  If a dollar-cost averaging (DCA) strategy was used, you'll see the total number of entries and the original entry price before averaging.

Furthermore, the event captures information on partial exits, unrealized profit and loss, a description of why the signal was triggered, and timestamps indicating when the position became active and the signal was initially scheduled. A flag indicates if the event occurred during a backtest or in live trading.

## Interface BreakevenContract

The `BreakevenContract` represents a significant milestone in a trading strategy—when the stop-loss for a signal is moved to the entry price, effectively eliminating the initial risk. This happens when the price moves favorably enough to cover transaction costs. It's a one-time event for each signal, ensuring accuracy in tracking.

The information included provides a full picture of what happened: the trading pair involved (`symbol`), the specific strategy that generated the signal (`strategyName`), the exchange and frame used (`exchangeName`, `frameName`), and detailed signal data (`data`).  You'll also find the current price that triggered the breakeven, whether it was a backtest or live trade (`backtest`), and precise timestamps (`timestamp`, `when`) for when this event occurred—critical for analysis, especially in backtesting where it reflects the candle triggering the change. This data is valuable for services like report generation and for users who want to monitor the progress and safety of their strategies.

## Interface BreakevenCommitNotification

This notification signals that a breakeven point has been reached for a trade, essentially confirming the trade has recovered its initial investment. It provides a wealth of information about the trade, including the trading pair, strategy used, and the exchange where it occurred. You'll find details like the entry and exit prices, the number of entries and partial closes, and a breakdown of profit and loss – both overall and at peak profit and maximum drawdown. 

The notification also distinguishes between backtesting and live trading, and includes original price information before any adjustments like trailing stop-loss. There’s a historical record of all entries and partials, along with dividend/staking accruals. Finally, a note field can provide additional context regarding the signal's rationale.

## Interface BreakevenCommit

The BreakevenCommit represents a signal triggered when a strategy adjusts a position to breakeven. It contains detailed information about the trade, including the current market price when the adjustment happened, the overall profit and loss (PNL) of the position, and the highest profit and largest drawdown it achieved. You'll also find the original entry price, the initial take profit and stop loss levels, and the current effective stop loss which resets to the entry price upon a breakeven action. Finally, the signal includes timestamps for when it was created and when the position initially activated, providing a complete snapshot of the trade’s history up to this point.

## Interface BreakevenAvailableNotification

This notification signals that a trading position has reached a point where its stop-loss can be moved to the entry price – essentially, breaking even. It's a helpful indicator suggesting the trade has at least recovered its initial investment.

The notification includes a wealth of information about the trade, such as its unique ID, the time it happened, whether it's from a backtest or live trading, the symbol involved (like BTCUSDT), the strategy and exchange used, and the signal’s original identifier.

You'll also find details about the current price, the original entry price, the trade direction (long or short), and the adjusted take profit and stop-loss levels, along with their original values before any trailing adjustments.

Furthermore, the notification provides a detailed history of the position, including all entry points (if using DCA), partial closes, and a comprehensive overview of its performance. This includes profit/loss metrics like total PNL, peak profit, maximum drawdown, and the total amount invested.  You'll also find a human-readable note explaining the reason for the signal, and timestamps related to the signal’s creation and activation.

## Interface BeforeStartContract

This interface marks the beginning of a strategy execution run within the backtest-kit framework. It's a signal emitted right before the strategy starts processing data for a particular trading symbol. Think of it as a "get ready" notification, allowing you to set things up before the actual trading simulation or live execution begins.

You'll receive this event only once per run, and it's always paired with a corresponding "run ended" event later on, ensuring you know when a run is truly complete.  Any errors in your setup code within this event won't crash the entire run—they’ll be handled separately.

The information provided includes the trading symbol, the name of the strategy being used, the exchange providing the data, the timeframe of the run, and whether it’s a backtest or a live run. You’ll also get the current price and a timestamp of when the event occurred.  In backtesting, this timestamp represents the intended start time of the historical data being replayed. In live trading, it's the current time.


## Interface BacktestStatisticsModel

This model holds all the key statistical data generated after running a backtest of your trading strategy. It's designed to give you a comprehensive view of how well your strategy performed, with a wide range of metrics to analyze.

The `signalList` contains all the individual trade details, like entry and exit prices, and profits/losses. You’ll also find basic counts like total signals, winning trades, and losing trades. 

For assessing performance, you'll find metrics like win rate (percentage of winning trades), average profit per trade, total profit across all trades, and measures of risk like standard deviation (volatility). More advanced ratios like the Sharpe Ratio and Sortino Ratio help evaluate risk-adjusted returns.

The model also includes insights into trade durations, how consistently you win or lose, and even metrics to assess the overall market pressure and trend, including the level of buyer and seller strength. Finally, it provides metrics related to trade sizes, and drawdowns. 

Keep in mind that many of these values might be null if the calculations involved unsafe or undefined results.

## Interface AverageBuyCommitNotification

This notification tells you when a new entry has been added to an ongoing average-buy (DCA) position. It provides a wealth of detail about the trade, including when it happened (timestamp), whether it's a backtest or live trade (backtest), the trading pair (symbol), and the strategy responsible (strategyName). You’ll find key information like the execution price (currentPrice), the cost of the entry (cost), and the overall state of the position, including the total number of entries and partials. 

The notification also gives you insight into the performance of the position so far, like peak profit and maximum drawdown, along with the profit/loss in both percentage and USD. A history of all DCA entries and partial closes is included, alongside any dividend or staking accruals. Lastly, there’s a note field for any extra details about why the signal was generated.

## Interface AverageBuyCommit

This interface describes an "average-buy" event, which happens when a new purchase is made to gradually lower the average cost of a trading position.  Each time this event occurs, it provides details about the purchase, including the price it was executed at (`currentPrice`), the total cost of that specific buy (`cost`), and how it impacts the overall average entry price (`effectivePriceOpen`).

You'll also find key performance indicators associated with the position itself, like current unrealized profit (`pnl`), the highest profit achieved (`peakProfit`), and the largest drawdown experienced (`maxDrawdown`). The event also includes the original entry price that started the position (`priceOpen`), as well as the current, potentially adjusted, take profit and stop loss levels (`priceTakeProfit`, `priceStopLoss`), and their original values before any trailing adjustments. Finally, it logs the timing of the signal's creation (`scheduledAt`) and when the position was actually activated (`pendingAt`).

## Interface AfterEndContract

This interface, `AfterEndContract`, signals the completion of a strategy run, whether it finished normally, encountered an error, or was stopped prematurely. It's designed to provide a guaranteed, one-time notification for cleanup tasks like flushing data buffers or sending completion reports.

You’ll receive one of these events paired with a `BeforeStartContract` event for each strategy run, ensuring you have context for what happened before the run ended. Any errors within your cleanup logic won't disrupt the broader system – they’ll be handled separately.

When running backtests, the `when` property reflects the exact historical time of the last processed candle or, if no candles were processed, the start date of the frame. In live trading, `when` represents the current time rounded to the nearest minute.

The event includes essential details about the run: the trading symbol, the strategy’s name, the data exchange used, the timeframe, whether it was a backtest or live run, and the final average price. The `timestamp` is simply the numerical representation of the `when` date, making it easy to serialize for logging or communication.

## Interface ActivePingContract

The `ActivePingContract` helps you keep track of what's happening with your pending trading signals while they're active. Think of it as a regular update, sent every minute, telling you about a signal that’s still open and hasn't been closed yet.

It gives you key details like the trading pair (symbol), the strategy managing it, the exchange being used, and the timeframe it's associated with.  You'll also get all the original signal data, plus the current market price at the time of the update.

The `backtest` flag tells you whether this is a simulation or a live trade, and a timestamp and date provide precise timing information. You can use this information to build custom logic to manage your signals based on these updates, like automatically adjusting positions or closing signals based on price movements. The `ActivePingContract` is delivered to you through `listenActivePing` or `listenActivePingOnce`.

## Interface ActivateScheduledCommitNotification

This notification signals that a scheduled trading signal has been manually activated, bypassing the usual price check. It provides a wealth of detail about the trade, including its unique identifier, the timestamp of activation, and whether it occurred during a backtest or live trading. You'll find specifics about the trade's direction (long or short), entry and exit prices, leverage, and DCA history, alongside comprehensive P&L information, including peak profit and maximum drawdown.  Essentially, it's a comprehensive snapshot of a manually triggered trading opportunity, allowing you to analyze why and how it was activated. The notification also includes data about dividend or staking accruals, and a human-readable note explaining the signal’s rationale.

## Interface ActivateScheduledCommit

This data structure represents an event triggered when a previously scheduled trade is activated. It contains comprehensive details about the trade being executed, including the action being performed ("activate-scheduled"). You’ll find key information such as the trade direction (long or short), entry price, and stop-loss/take-profit levels – both their original values and any adjusted values. 

The data also provides performance metrics related to the position, like total profit and loss (PNL), peak profit, and maximum drawdown, offering insight into the trade's history.  A unique identifier for the activation reason can be included if needed, along with the market price at the time of activation, the signal creation timestamp, and the activation timestamp.

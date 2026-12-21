---
title: private/classes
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


# backtest-kit classes

## Class WorkerValidationService

The `WorkerValidationService` is responsible for making sure all your worker instances – the components that do the actual trading – are properly set up and available. It keeps track of each worker, checking that they exist and that any related things like trading strategies, exchanges, and data frames are also valid. Think of it as a quality control system for your workers.

You can add workers to the service, and it prevents you from registering the same worker twice. It also has a handy `validate` function to confirm a worker is ready, and a `list` function to see all the workers it's managing. The service works efficiently by remembering which workers have already been validated, so it doesn't waste time re-checking them.

## Class WorkerUtils

The `WorkerUtils` class is the core of how backtest-kit distributes work across multiple processes, enabling parallel execution of trading strategies. It's designed to seamlessly handle both backtesting and live trading scenarios without requiring different code paths.

Essentially, `WorkerUtils` lets you split a large portfolio of symbols across several processes to speed up testing or trading. Each process (either a forked child or a dedicated container) handles a subset of the symbols.

The `run` method is the main entry point. You give it a list of symbols and some optional parameters, and it sets up a worker process to handle those symbols. Here's what happens depending on where you're running the code:

*   **Parent Process (Backtest):** It downloads historical data for the symbols, forks a new process to execute the trading logic, and ensures everything runs in sync.
*   **Child Process (Forked):**  It re-executes the same `run` call, but only processes the symbols assigned to it based on its assigned index.
*   **Manual Sharding (Docker):**  Each container handles its symbols independently, caching its own data and running the trading logic.

You can call `run` multiple times with different symbol lists to distribute a larger portfolio. The `dispose` function returned by `run` lets you cleanly shut down the worker process or stop the trading logic.

`getWorkerSymbolList` provides access to the list of symbols currently assigned to a worker process. It's useful for inspecting which symbols a specific worker is handling.

`getWorkerIndex` reveals the unique identifier of the worker process - this number ensures the correct symbols are executed in each process.





## Class WorkerSchemaService

The WorkerSchemaService acts as a central place to keep track of configurations for different trading workers. It stores information about each worker, including which trading mode it’s designed for (like backtesting, paper trading, or live trading), and any associated strategies, exchanges, and data frames. 

Think of it as a directory that holds blueprints for your trading workers.

The service performs a quick check when a worker's information is added to make sure the basic details are correct. More in-depth validation happens later, when the worker is actually running. 

You can use the `register` method to add a new worker configuration, or `override` to update an existing one.  If you need to retrieve a worker’s configuration, the `get` method will fetch it for you based on its name.

## Class WalkerValidationService

The WalkerValidationService helps you manage and check the settings for your parameter sweeps, often used in optimizing trading strategies. It keeps track of all your defined sweeps and makes sure they're correctly set up before you start running them. 

It's designed to be efficient; it remembers validation results to avoid repeating checks.

Here's what you can do with it:

*   You can register new sweeps using `addWalker()`.
*   `validate()` confirms a sweep exists and that all its related strategies, risks, and actions are also valid.
*   `list()` lets you see all the sweeps you've registered.

The service relies on other components like the logger and schema services to function properly, so it's part of a larger system for verifying your trading setup.

## Class WalkerUtils

WalkerUtils is a helper class designed to simplify running and managing automated trading strategies, often referred to as "walkers." It provides a straightforward way to execute these strategies, automatically handling details like identifying the specific trading system and strategy being used.

Think of it as a central tool for orchestrating your trading experiments.

It offers several key functions: you can run a walker to analyze performance, run it in the background if you only need things like logging, or even completely stop it from generating new trading signals.  You can also easily gather all the results from a walker, create comprehensive reports in markdown format, and even save these reports as files. Finally, WalkerUtils lets you see a list of all the walkers currently running and their status.  The class is designed to be readily accessible, ensuring easy integration into your trading workflow.

## Class WalkerSchemaService

The WalkerSchemaService helps you keep track of your walker schemas in a safe and organized way. It uses a special type of storage system to ensure everything is consistent and predictable. You can add new walker schemas using `addWalker()`, and then find them later by their assigned name using `get()`. 

Before adding a new schema, `validateShallow()` checks it quickly to make sure it has all the essential parts and the right types. If you need to update an existing schema, `override()` lets you make changes to just specific parts of it. 

The service also has a built-in logger (`loggerService`) to help you track what's happening, and `_registry` is the internal storage behind the scenes.

## Class WalkerReportService

The WalkerReportService helps you keep track of how your trading strategies are performing during optimization runs. It essentially monitors the progress of a "walker" – a process that tests different strategy parameter combinations – and saves the results to a database. 

This service listens for events from the walker, recording key metrics and statistics for each test run. It also keeps track of the best-performing strategy found so far and logs the overall optimization progress. Think of it as a detailed logbook for your strategy experimentation.

To use it, you subscribe to the walker’s events, and the service will automatically record the data. When you’re finished, you can unsubscribe to stop the logging.  It ensures you don't accidentally subscribe multiple times and potentially flood your database.

## Class WalkerMarkdownService

The WalkerMarkdownService is responsible for creating and saving detailed reports about your trading strategies as they're being tested. It listens for updates from the backtest process, carefully collects the results for each strategy, and then organizes this information into readable markdown tables.

Think of it as a reporter that automatically summarizes the performance of your strategies.  It keeps data separate for each strategy you’re testing, ensuring a clear and organized view of their individual performance. You can then save these reports to your computer’s log directory.

You can subscribe to receive updates as the testing progresses, and unsubscribe when you’re done. The service provides functions to retrieve specific data, generate the full report, and save it to disk. It also has a way to completely clear the stored data when needed.

## Class WalkerLogicPublicService

This service helps manage and run "walkers," which are essentially automated trading tests or simulations. It's designed to simplify the process of running these tests by automatically passing along important information like the strategy being used, the exchange it's connected to, and the specific test environment. 

Think of it as a helper that makes sure everything needed for each walker has the right settings. It relies on another service, `WalkerLogicPrivateService`, to actually perform the walker comparisons.

The `run` method is the primary way to use this service. You give it a stock symbol and some context details, and it will execute the backtests for all strategies related to that symbol, automatically configuring them with the provided information. The result is a series of walker results that you can then analyze.

## Class WalkerLogicPrivateService

The WalkerLogicPrivateService helps you compare different trading strategies against each other. It orchestrates the process, essentially running each strategy one after another and keeping track of how they're performing.

As each strategy finishes running, you'll receive updates on its progress.  The service also monitors the best-performing strategy in real-time.

Finally, once all strategies have completed, it presents a complete ranked list of their results.

The service relies on other components like the BacktestLogicPublicService to actually run the backtests, and it uses services for managing time, schema, and generating reports. You don't directly interact with most of these internal services – you primarily work with the `run` method.

The `run` method is the main entry point, taking the symbol to trade, a list of strategies to compare, the metric you're using to evaluate them (like profit or drawdown), and some context information about the exchange, frame, and walker. It then kicks off the comparison process.

## Class WalkerCommandService

WalkerCommandService acts as a central access point for interacting with the walker functionality within the backtest-kit framework. Think of it as a simplified interface, designed to make it easier for different parts of the system to work with the core walker logic.

It bundles together several key services, including those responsible for handling walker logic, schemas, validations (for strategies, exchanges, frames, and the walker itself), and risk assessments. This allows it to manage the complex processes involved in running and verifying a backtest.

The `validate` function is a crucial component, ensuring that the walker and its associated configurations are set up correctly. It’s designed to be efficient by remembering previous validation results, and includes extra safety checks to catch potential issues. 

Finally, the `run` method is the workhorse, kicking off the comparison process for a specific trading symbol, while keeping track of important context details like the walker, exchange, and frame names.

## Class TimeMetaService

TimeMetaService helps you keep track of the latest candle timestamp for your trading strategies. It's like having a reliable clock that knows exactly when the last candle closed for a specific symbol, strategy, exchange, and timeframe.

Think of it as a central place to get the current candle time, especially when you need it outside of the normal trading loop, like when executing commands between ticks. It remembers these timestamps, and if it doesn't have one yet, it waits a short time for the first signal.

The service manages a cache of these timestamps, updating them automatically after each trading tick. It also has a way to clear the cache, which is important to do when starting a new strategy to avoid using outdated information. This ensures that your system is always working with the most recent data. You can clear the entire cache or just specific entries.

## Class SystemUtils

The `SystemUtils` class helps keep your backtest simulations isolated from each other. Imagine running multiple tests at once – you don't want one test accidentally affecting the data or settings of another. 

This class provides a way to create a "snapshot" of the system’s event listeners. Think of it as temporarily pausing the communication network within the backtest framework.

The `createSnapshot` property lets you generate one of these snapshots, which effectively clears the listener state, preventing different backtest sessions from interfering with each other’s events. After a session is complete, you can restore the original listener state.

## Class SyncUtils

SyncUtils helps you understand and analyze the lifecycle of your trading signals. It gathers information about signal openings and closings, like when a limit order gets filled or a position is exited.

You can use it to get statistical summaries of your signal activity – things like total events, how many signals were opened versus closed. It also lets you create detailed markdown reports that show each signal event with information like the symbol traded, action taken, entry and exit prices, and profit/loss details.

Finally, SyncUtils can save these reports directly to files, which is useful for keeping records and sharing information. The reports are organized by symbol, strategy, and whether they’re from a backtest or live trading.

## Class SyncReportService

The SyncReportService is designed to keep a detailed record of signal activity, specifically when signals are created and closed. It acts as an observer, listening for events related to those signal lifecycles.

Whenever a signal is opened (like when a limit order is filled) or closed (when a position is exited), the service captures relevant information. This information includes details about the signal itself when it’s opened and profit/loss along with the reason for closure when it's closed.

The service then stores these events in a report database, which can be used for auditing and tracking order management. To prevent accidental duplication of these records, it uses a mechanism that ensures only one subscription is active at a time.

You can start listening for these signal sync events using the `subscribe` method, which returns a function to stop listening.  The `unsubscribe` method provides a clean way to stop receiving those events when you no longer need them.

## Class SyncMarkdownService

This service helps you keep track of your trading signals and create reports about them. It focuses on "sync" events – when a signal is opened or closed.

Essentially, it listens for these signal events, gathers all the details for each trade (like the symbol, strategy, exchange, and time frame), and organizes them. Then, it can produce nicely formatted markdown reports that summarize the signal's lifecycle, including opening, closing, and overall statistics. These reports are saved to disk for later review.

You can subscribe to receive these sync events and the service makes sure you don't accidentally subscribe multiple times. When you're done, you can unsubscribe, which clears all the collected data.

The `tick` method is the workhorse that processes each event, adding important timestamps and routing it to the right storage location. You can request specific data for a particular trade combination, generate a full report, or even save the report directly to a file. Finally, the `clear` function allows you to wipe clean either a specific set of data or everything tracked by the service.

## Class SweepValidationService

The SweepValidationService helps keep track of your trading strategies, or "sweeps," and makes sure they're set up correctly. It's like a safety net that confirms each sweep exists and is compatible with the exchanges you're using. 

When you register a new sweep, this service ensures that you haven't already registered one with the same name, preventing duplicates. 

Before using a sweep, the validation function checks if it's registered and that the exchange it relies on is valid – it only does this check once per sweep name to save time.

You can also use the list function to see a summary of all the sweeps currently being managed.



The service relies on other services for logging and exchange validation. Internally, it maintains a record of all registered sweeps.

## Class SweepUtils

The `SweepUtils` framework lets you systematically test many trading strategies, called "ideas," against historical data. It’s designed to quickly evaluate a wide range of parameters and identify potentially strong strategies without extensive backtesting.

The process involves running each idea once and creating a "profile" based on that single candle. These profiles are then used to calculate a grid of possible outcomes, evaluating each strategy based on several key metrics like Sharpe ratio, Sortino ratio, profit and loss, and recovery rate. The framework identifies the four best-performing strategies based on these rankings.

Here's a breakdown of how it works:

**Parameter Control:** You can adjust various settings (like exit strategies and holding times) to see how they impact performance.
*   **Exits:** Settings control how trades are exited, including hard stops, trailing stops, profit locks, and time limits.
*   **Entry:** Every strategy idea is initially allowed to execute.
*   **Author Grading:** Strategies are evaluated independently, without any interaction or consensus-building between them.
*   **Reporting:** The final report organizes the results by ranking, and also provides detailed performance data for each strategy.

**How it Operates:**

1.  **Data Preparation:** The `run` method initiates the process by providing the system with symbol data, a sweep name, and a list of trading strategies.
2.  **Idea Filtering:** Certain strategies are automatically filtered out – those from other symbols, neutral strategies, and duplicate submissions.
3.  **Profile Generation:** Each idea gets executed once to create a performance profile.
4.  **Grid Evaluation:** The system calculates results across a grid of parameter combinations, using the generated profiles.
5.  **Ranking:** The framework identifies the best-performing strategies based on pre-defined metrics.

**Important Considerations:**

*   **Quick Evaluation:** This is a fast screening tool. The results are not definitive and should be confirmed with a more thorough backtest using the `Backtest.run` method.
*   **Data Edge Handling:** Strategies near the edge of the data set might have incomplete data, potentially impacting results.
*   **Independent Evaluation:** Strategies are evaluated in isolation; interaction between them is not considered.
*   **The `run` Method:** This is the primary entry point to execute the parameter sweep and generate the results. You must register a sweep schema before using it.

## Class SweepSchemaService

The SweepSchemaService acts as a central hub for managing sweep schemas, essentially a collection of rules and configurations for data processing. It keeps track of these schemas, associating each one with a unique name. When a new schema is added or an existing one is updated, a quick check ensures it has the necessary basic information.

The service provides a few key operations:

*   **register:**  Allows you to add a new schema or replace an existing one with a fresh set of instructions.
*   **override:** Lets you modify parts of a schema without replacing the whole thing – useful for making adjustments.
*   **get:** Retrieves a specific schema based on its name, making it easy to access when needed.

Think of it as a librarian for sweep schemas, making sure they’re organized and accessible to the system.

## Class SweepGlobalService

SweepGlobalService acts as the main doorway for interacting with the Sweep functionality. Think of it as the first line of defense, checking that everything referenced is valid and then passing the work along to other specialized components. 

It relies on a few key helpers: a logger for tracking events, a connection service to manage existing sweep data efficiently, and a validation service to ensure sweeps are correctly set up.

The core function is `run`, which takes a symbol, sweep name, and a list of ideas as input.  It then orchestrates a complete simulation process, including analyzing profiles, filtering ideas, evaluating them on a grid, and finally, ranking them based on the simulation results. This provides a full picture of how the ideas perform within the sweep.

## Class SweepCoreService

This component, the SweepCoreService, acts as the central brain for running sweep simulations. It ensures everything is set up correctly before kicking off the simulation process. Think of it as the gatekeeper – it verifies that the sweep details are valid and then passes the work on to other parts of the system.

Inside, it relies on two other services: one for handling connections and another for validating sweep references. 

The `run` function is the key entry point, taking details like the symbol, sweep name, and ideas as input, and then delivering the final simulation results. It orchestrates the entire sweep process, from analyzing profiles to generating rankings.


## Class SweepConnectionService

This service manages connections to different "sweeps," which are essentially pre-configured setups for running trading simulations. It acts as a central point for accessing and running these sweeps, ensuring efficiency and consistency.

The core functionality revolves around a caching system: when you request a specific sweep, it creates and stores a client instance. This means you don’t have to recreate the setup every time, saving resources. If the sweep's configuration doesn't include certain details, it provides sensible defaults.

You can use the `run` method to kick off a full simulation for a given symbol, following a defined sequence of steps like filtering ideas, evaluating them against grid axes, and ultimately producing rankings. The simulation will only include allowed symbols.

Finally, the `clear` function provides a way to completely reset the cached sweep clients, forcing the system to reload the configurations from scratch when needed. You can clear a specific sweep or clear all cached sweeps.

## Class StrategyValidationService

This service helps keep track of your trading strategies and makes sure they're set up correctly. Think of it as a central place to register your strategies and confirm they have everything they need to run – like valid risk profiles and actions. The service efficiently remembers previous validation checks to speed things up.

You can use it to register new strategies using `addStrategy`, double-check that a strategy exists and is properly configured with `validate`, and get a complete list of all registered strategies with `list`. It relies on other services for risk and action validations, keeping everything organized and consistent. It manages a registry of strategies, ensuring everything is in order before trading.

## Class StrategyUtils

StrategyUtils is a helpful tool for examining how your trading strategies are performing. Think of it as a central place to gather insights about your strategies’ activity.

It lets you pull together statistical data, like how often a strategy is taking profits or stopping losses. You can then use this data to create clear, readable reports in markdown format. 

These reports present a chronological view of strategy events, including details like the symbol being traded, the action taken, the price at the time, and when it happened. You can choose which columns to include in the report.

Finally, StrategyUtils can automatically save these reports to files, making it easy to track and share your strategy's performance over time. The filenames are descriptive, so you know exactly what each file represents.

## Class StrategySchemaService

The StrategySchemaService helps keep track of your trading strategies and their associated information. It acts as a central place to store and manage these strategy definitions.

Think of it as a library where you can register new strategies and easily look up existing ones by name. 

It uses a special system to ensure the strategy information is consistent and well-structured. When you add a new strategy, it quickly checks to make sure everything is set up correctly.

You can also update existing strategy definitions, making small changes without having to recreate the whole thing. The service provides a way to retrieve these strategy definitions whenever you need them.

## Class StrategyReportService

This service helps you keep a detailed record of what your trading strategies are doing, writing each action to a separate JSON file. Think of it as an audit trail for your strategies.

To start logging events, you need to call `subscribe()`.  After that, whenever your strategy takes actions like canceling scheduled signals, closing positions, or adjusting stop-losses, this service will automatically write them down.  Each event has its own file, so you can easily review them later.

When you're finished logging, you can call `unsubscribe()` to stop the process and clean up. This service writes events immediately as they happen, unlike other reporting methods that might collect them first. It’s designed for tracking and verifying what your strategy did at each step. 

It provides a set of functions like `cancelScheduled`, `closePending`, `partialProfit`, and more, each responsible for logging a specific type of trading action.  Each of these functions records essential details about the action, such as the symbol traded, the strategy name, and the profit and loss information. `averageBuy` helps to track DCA entries, and `dividend` logs dividend or staking accruals.

## Class StrategyMarkdownService

This service helps you keep track of what your trading strategies are doing and generate reports about them. Think of it as a detailed logbook for your strategies.

It collects information about actions like canceling orders, closing positions, taking profits, and adjusting stop-losses.  Instead of writing each action to a file immediately, it temporarily stores these events for faster processing, up to a limit of 250 per strategy and trading symbol.

Here's how you use it:

1.  **Start collecting:** Use `subscribe()` to tell the service to start recording events.
2.  **Let it run:** As your strategies execute, the service automatically records actions.
3.  **Get the data:** You can then use `getData()` to get a summary of the events or `getReport()` to create a nicely formatted Markdown report.  `dump()` lets you save that report to a file.
4.  **Stop collecting:** When you're done, use `unsubscribe()` to stop recording and clear the data.

The service remembers its settings and reports, so you don’t need to re-generate things every time. It's designed to be efficient, especially when dealing with a lot of data from backtesting or live trading. You can also clear the accumulated data if you want to start fresh.



The `getStorage` property manages where these events are temporarily kept, creating new storage areas as needed for different strategy and symbol combinations.

## Class StrategyCoreService

This service acts as a central hub for strategy operations, providing access to various data and functions related to strategy execution. It integrates with other services like `StrategyConnectionService` and `ExecutionContextService` to manage and inject essential context information.

Here's a breakdown of what it does:

*   **Validation:** It validates strategy configurations and associated risk settings, optimizing performance through memoization and logging activity.
*   **Signal Retrieval:**  It fetches pending signals, including information for monitoring TP/SL and expiration times.
*   **Position Data:** It provides detailed information about the current position, such as the percentage held, remaining cost basis, effective entry price, DCA entries, total invested cost, PnL percentages and costs, levels (DCA entry prices), partial closes, entries, scheduled signals, breakeven status, and more.
*   **State Management:** It offers functions to check and modify the strategy’s state, like pausing or stopping it.
*   **Execution Control:** It handles tick events, backtesting runs, and provides methods to cancel scheduled signals, close pending positions, or create signals.
*   **Monitoring:** It offers access to statistics on position performance, including the highest profit/loss points and durations.

Essentially, this service simplifies interactions with strategies by providing a unified interface for data access, validation, and control. It is a critical component for both backtesting and live trading environments.

## Class StrategyConnectionService

The `StrategyConnectionService` acts as a central hub for managing and routing strategy operations within the backtesting framework. It intelligently connects trading strategies to their implementations, ensuring the correct strategy is used for each symbol and exchange combination.

Here's a breakdown:

*   **Smart Strategy Routing:** It automatically directs requests to the right strategy based on the symbol and strategy name.
*   **Performance Optimization:**  It caches frequently used strategy implementations to reduce overhead and speed up execution.
*   **Initialization Management:**  It makes sure strategies are properly initialized before any trading actions are taken.
*   **Handles Both Live and Backtest:**  It works seamlessly for both real-time trading (`tick()`) and historical backtesting (`backtest()`).

The service provides several key methods to interact with strategies:

*   **`getStrategy()`:** Retrieves the correct strategy instance (cached for performance).
*   **`getPendingSignal()`, `getTotalPercentHeld()`, `getRemainingCostBasis()`, etc.:** These methods provide valuable information about the current state of a strategy's position – like the percentage held, cost basis, entry prices, P&L, and more.  They're essential for monitoring and analysis.
*   **`tick()` and `backtest()`:** These are the main methods for executing live trades or running backtests, respectively.
*   **`stopStrategy()`, `cancelScheduled()`, `closePending()`:** Control functions for pausing, canceling, or closing positions.
*   **`createSignal()`, `setPendingSignal()`:** Methods to inject and manage signals.
*   **`validate...`, `...`:** A set of functions that provide validation methods like validatePartialProfit, validateAverageBuy.



The service also offers comprehensive methods to get position details, calculate performance metrics, and manage signal lifecycle, contributing to a robust and efficient backtesting workflow.

## Class StorageLiveAdapter

The `StorageLiveAdapter` acts as a central point for managing how your trading strategy's data is stored, providing flexibility to switch between different storage methods without changing your core strategy code. Think of it as a connector that can plug into various storage backends like disk persistence, in-memory storage, or even a dummy adapter for testing. 

You can easily choose your preferred storage method using convenient shortcuts like `usePersist`, `useMemory`, or `useDummy`. The adapter handles events like signals opening, closing, scheduling, and cancellation, passing these on to the currently selected storage backend. 

It also provides methods to retrieve signals by ID or list them all, similar to working with a database.  The `getInstance` property efficiently manages the storage utils instance, building it only once and caching it for repeated use while allowing for refreshing when needed, for example when the working directory changes.  The `useStorageAdapter` function offers the most control, allowing you to specify a custom storage adapter directly.

## Class StorageBacktestAdapter

The `StorageBacktestAdapter` helps manage how your backtesting framework stores information about trading signals. Think of it as a flexible layer that lets you choose different storage methods without changing the core backtesting logic. By default, it uses an in-memory storage, which is quick but data disappears when the backtest ends. 

You can easily switch to other storage options, like persisting data to disk for later analysis or using a "dummy" adapter that just ignores write operations for faster testing. The adapter keeps track of events like signals being opened, closed, or scheduled, and provides functions to find signals by ID or list them all. A key feature is its ability to "memoize" - building the storage utils only once and reusing it, but with a "clear" function to refresh it when the environment changes, ensuring a clean slate for each backtest iteration.

## Class StorageAdapter

The StorageAdapter is responsible for handling how your trading signals are stored, whether they come from backtesting or live trading. It automatically keeps track of new signals by listening for updates and ensuring they're saved properly. 

You can think of it as a central place to access and manage all your signals. It makes sure you don’t accidentally subscribe to signal updates multiple times, and provides a way to easily clean up and unsubscribe when you're done. 

To get started, you enable the storage to begin receiving signals. If you need to stop tracking signals, you can disable it – and it’s safe to disable it multiple times. You can then retrieve specific signals by their ID or list all signals from either your backtest or live trading environment.

## Class StateLiveAdapter

The `StateLiveAdapter` is a flexible tool for managing trading state, allowing you to easily swap out different storage methods. Think of it as a central hub for keeping track of important information about your trades, such as peak performance and how long a position has been open. 

It’s designed to work even when your application restarts, thanks to its default file-system-based storage.  You can also switch to in-memory storage for quick testing, or a dummy adapter if you simply want to ignore any state changes.

The adapter is particularly useful for implementing complex trading rules, like ones based on large language models (LLMs).  For example, it can help you automatically exit trades that aren't performing as expected, even if those trades have been open for a long time. It remembers important data like peak performance and the duration of open positions across restarts.

To clean up resources, `disposeSignal` is available to clear out cached state data when a signal is closed.

You can get and set state using `getState` and `setState`. Several convenience functions – `useLocal`, `usePersist`, `useDummy`, and `useStateAdapter` – let you quickly change the underlying storage mechanism. If you're switching between strategy iterations and the working directory changes, it's a good idea to call `clear` to refresh the adapter's cache.

## Class StateBacktestAdapter

The `StateBacktestAdapter` helps manage and store information about trading signals during backtesting, allowing you to swap out different storage methods easily. It’s designed to track key metrics like peak percentage gain and how long a position has been open – useful for things like automated trading decisions based on LLM analysis.

You can choose where this data lives: in memory for speed (the default), on disk for persistence, or even use a dummy adapter that just throws away the data for testing purposes.  The system remembers the data for each signal, but frees up resources when a signal is closed.

The `disposeSignal` function is important for cleaning up this remembered data, ensuring resources aren't unnecessarily held. Functions like `useLocal`, `usePersist`, and `useDummy` let you quickly change how the state is stored.  If you need more specialized storage, you can even plug in your own custom adapter. The `clear` function ensures that if your base file paths change (like when running multiple backtesting iterations), the adapter resets and uses the new paths.

## Class State

This `State` class helps you manage data associated with individual trading signals, keeping that data organized and linked to specific moments in time. Think of it as a container for information like trade size or a peak percentage, that you want to track as a trade progresses.

It's designed to work within your trading strategies, letting you store and update these values as your strategy executes. The `initialData` you provide when creating a `State` object sets a starting point for this data, and that initial value can even be calculated based on the signal itself—allowing you to tailor it to the specific trade.

To protect against potential issues, reading older data will return the initial value, and changes to earlier points in time can overwrite existing data (important for things like replaying backtests).

Importantly, you need to explicitly enable the state using `State.enable()` – this ensures that the data is properly managed and cleaned up when a signal is finished, preventing problems down the road. Once enabled, you can easily read and update the state using `getState()` and `setState()`, which automatically figure out the relevant context without you needing to pass anything extra.  You can also disable the state using `disable()`, which is safe to call even if you've already disabled it.

## Class SizingValidationService

The SizingValidationService helps you keep track of your position sizing strategies and makes sure they're all set up correctly. Think of it as a central hub for managing how you determine the size of your trades. You can register new sizing strategies using `addSizing`, and the service will remember them. 

Before you actually use a sizing strategy, you should `validate` that it exists – this prevents errors and ensures things run smoothly. It's also designed to be efficient; it remembers the results of validations to avoid unnecessary checks. 

If you ever need to see a list of all the sizing strategies you’ve registered, the `list` function will give you that information. The service uses a logger to help you understand what’s happening behind the scenes.

## Class SizingSchemaService

The SizingSchemaService helps you keep track of your sizing schemas in a safe and organized way. It uses a registry to store these schemas, ensuring that they are consistently structured and typed. You can add new sizing schemas using the `register` method, and update existing ones with the `override` method. To retrieve a sizing schema that you’ve already registered, simply use the `get` method and provide its name. Before a sizing schema can be added, it’s quickly checked to ensure it has the necessary properties with `validateShallow`.

## Class SizingGlobalService

This service handles the calculations needed to determine how much of an asset to trade, ensuring that trades align with pre-defined risk management rules. It’s a central component, working behind the scenes to manage position sizing for both internal strategy execution and external use.

The service relies on a connection to a sizing data source and a validation service to ensure calculations are accurate and compliant. 

The core functionality lies in the `calculate` method, which takes in parameters defining the trade and a context for tracking sizing operations and returns a calculated position size. This is the primary way to get the position size.

## Class SizingConnectionService

The SizingConnectionService acts as a central hub for all position sizing calculations within the backtest-kit framework. It intelligently directs requests to the specific sizing method you've defined, like fixed percentage or Kelly Criterion. 

To optimize performance, it remembers which sizing methods it’s already set up, so it doesn’t have to recreate them every time you need them. 

You tell it which sizing method to use by providing a "sizingName" when you ask it to calculate a position size. If your strategy doesn’t have a custom sizing configuration, this name will be an empty string. 

Essentially, it makes sure the right sizing logic gets applied with your risk management rules in place.

## Class SessionLiveAdapter

The `SessionLiveAdapter` is designed to manage live trading session data in a flexible way. Think of it as a central hub that lets you choose how and where your session information is stored. It offers several storage options: a default file-system based storage, an in-memory option for testing, and even a "dummy" mode that simply throws away data.

You can easily switch between these storage methods using convenient functions like `useLocal`, `usePersist`, `useDummy`, and `useSessionAdapter`, allowing you to adapt your data handling to different scenarios. The adapter uses a clever system to remember which storage option is in use for each specific trading combination (symbol, strategy, exchange, and timeframe), so you don't have to worry about manually configuring things. 

If your project’s working directory changes (like when a strategy restarts), calling `clear` is important to refresh the adapter's memory and prevent unexpected behavior. The `getData` and `setData` methods are how you read and update this session data during a live trading run.

## Class SessionBacktestAdapter

The `SessionBacktestAdapter` provides a flexible way to manage data during backtesting. Think of it as a central hub for storing and retrieving information related to your trading strategies. It uses a pattern that allows you to easily swap out how and where this data is stored – whether it's just held in memory, saved to a file, or even discarded entirely.

By default, it keeps everything in memory, which is fast but not permanent. You can easily change this to store your data on disk for later review, or switch to a “dummy” mode that’s useful for testing without actually writing anything. There's also the option to plug in your own custom storage solutions.

The `getData` and `setData` methods let you read and write the session values for a specific trading symbol, strategy, exchange, and timeframe.  

You can switch between the different storage options using `useLocal`, `usePersist`, `useDummy`, or `useSessionAdapter`.  The `clear` method helps ensure that the data is refreshed correctly when the working directory of your project changes.

## Class SessionAdapter

The SessionAdapter acts as a central point for handling data storage during both backtesting and live trading. It intelligently directs data operations to either the backtest storage (SessionBacktest) or live trading storage (SessionLive), depending on whether you're running a backtest or a live session. 

You can use `getData` to retrieve existing data for a specific signal, providing details like the symbol, strategy name, exchange, frame, and the date/time you're interested in. Similarly, `setData` lets you update that data, again ensuring it's stored in the correct location based on your backtest setting. This adapter simplifies data management by abstracting away the differences between backtest and live environments.

## Class ScheduleUtils

ScheduleUtils is a helpful tool for keeping track of your scheduled signals, especially when you need to monitor their performance and identify any potential issues. Think of it as a central place to get information about signals that are waiting to be executed.

This utility provides easy ways to retrieve statistics, like how many signals are queued, how many were cancelled, and how long they've been waiting. You can also generate reports in a readable markdown format, making it easier to understand what's happening with your signals. 

It’s designed to be simple to use – it exists as a single, readily available instance. It can pull data and create reports for specific symbols and strategies, and even save those reports directly to a file on your system.

## Class ScheduleReportService

The ScheduleReportService helps you keep track of how your scheduled signals are performing. It monitors signal events like when a signal is scheduled, when it’s opened, or when it’s cancelled, and records these events in a database. This is useful for understanding potential delays in order execution.

The service connects to your signal emitter to listen for these events. It automatically calculates how long a signal takes from being scheduled until it's executed or cancelled.  You can subscribe to start monitoring signals, and an unsubscribe function is provided to stop the monitoring. The system ensures that you don't accidentally subscribe multiple times, avoiding duplicate entries. 



The `tick` property is the engine that processes those signals and writes the data. You'll also find a `loggerService` for debugging purposes.

## Class ScheduleMarkdownService

The ScheduleMarkdownService is responsible for creating reports detailing the scheduling and cancellation of trading signals. It keeps track of these events – when signals are scheduled and when they're cancelled – specifically organized by the trading strategy being used.

The service automatically generates easy-to-read markdown tables summarizing these events, along with helpful statistics such as the cancellation rate and average wait times. These reports are then saved as files in the logs directory, making it simple to review and analyze your trading activity.

You can request reports for specific symbols and strategies, or clear the stored data if needed. The system cleverly manages storage, ensuring that each combination of symbol, strategy, exchange, frame, and backtest has its own isolated data area. The service subscribes to signal events to gather information, and you can unsubscribe when you no longer need these reports.

## Class RiskValidationService

This service helps keep track of your risk management setups and makes sure they're valid before you use them. Think of it as a central place to register and check your risk profiles.

It lets you add new risk profiles, ensuring they're properly defined.  You can then use the validation feature to confirm a particular risk profile exists before your trading strategies try to use it, preventing errors.

To make things efficient, the service remembers the results of previous validations, so it doesn’t have to re-check things repeatedly.  Finally, it provides a way to see a full list of all registered risk profiles. 

Here's a quick rundown of what you can do:

*   **addRisk():**  Register a new risk profile with its associated rules.
*   **validate():** Double-check that a specific risk profile is actually registered and ready to use.
*   **list():** Get a complete overview of all the risk profiles you’ve registered.

## Class RiskUtils

This class offers tools to analyze and report on risk rejections within your trading system. It's like having a central place to understand why orders are being rejected and how frequently. 

You can use it to get summarized statistics like total rejection counts, broken down by symbol and strategy, providing an overview of potential issues. It can also generate detailed markdown reports that display individual rejection events, including details like the symbol, strategy, position, price, and the reason for the rejection. 

Finally, it provides a convenient way to export these reports directly to files, making it easy to share or archive your risk rejection data. The reports are organized with a clear filename structure, making them simple to locate and manage. This class relies on information gathered by the RiskMarkdownService, which keeps track of rejection events.

## Class RiskSchemaService

The RiskSchemaService helps you keep track of your risk schemas in a safe and organized way. It uses a special system to make sure your schemas are always the right type.

You can add new risk profiles using the `addRisk()` function (which is actually `register` under the hood), and then find them again later by their names using `get()`. If you need to make changes to an existing risk profile, you can update it partially with `override()`.

Before adding a new risk profile, `validateShallow()` checks that it has all the essential parts and that they’re the expected types, helping you avoid errors down the line.  The service keeps everything neatly stored internally using a registry.

## Class RiskReportService

This service is designed to keep a record of when risk management flags a trade as unacceptable, storing this information in a database. It acts like a safety net, capturing every signal that's rejected by the risk system and noting why it was rejected, along with the details of the trade itself.

The service listens for these rejection events and saves them for later analysis and auditing. To prevent it from overwhelming the database, it includes a throttling mechanism – only the first rejection event for a specific trade setup within a defined time window gets recorded.

You can easily start and stop this process using the `subscribe` and `unsubscribe` functions, which are designed to prevent accidental duplicate subscriptions. The service also utilizes a logger to help with debugging.

## Class RiskMarkdownService

The RiskMarkdownService is designed to automatically create and save reports detailing risk rejections in your trading system. It keeps track of every time a rejection occurs, organizing them by the specific symbol and trading strategy being used.

It listens for "risk rejection" notifications, and as it receives them, it gathers the information and then generates neatly formatted markdown tables that provide details about each rejection.  You’ll get overall statistics, like the total number of rejections, broken down by symbol and strategy.

These reports are saved as files on your disk in a specific directory structure, making them easy to find and review. You can also request specific data or generate reports for just certain symbols and strategies. The service handles the underlying storage, creating separate storage areas for each unique combination of symbol, strategy, exchange, frame, and backtest configuration to ensure data isolation.  There's also a way to clear out this accumulated data if needed, either for everything or just a specific symbol/strategy combination.

## Class RiskGlobalService

The RiskGlobalService is a central component for managing risk within the trading framework. It acts as a gatekeeper, ensuring that trading signals adhere to predefined risk limits before they're executed. This service utilizes a connection to a risk management system and performs validations to maintain safe trading practices.

It has several key functions:

*   **Signal Validation:** `checkSignal` and `checkSignalAndReserve` verify whether a trading signal is permissible based on configured risk rules, with `checkSignalAndReserve` providing an extra layer of safety against simultaneous validation attempts.
*   **Signal Registration:** `addSignal` records when a trade is initiated, associating it with specific risk parameters.
*   **Signal Removal:** `removeSignal` cleans up records when a trade is closed, keeping the risk management system current.
*   **Data Clearing:** `clear` allows for removing risk data, either selectively based on specific criteria or completely.

Internally, it leverages services for connection management, risk validation, and exchange and frame validation, and includes logging to track validation activities. The validation process is also optimized to prevent redundant checks.

## Class RiskConnectionService

This service acts as a central hub for managing risk checks within the backtest-kit framework. It intelligently routes risk-related operations to the correct risk management implementation, ensuring that each strategy's risk rules are applied correctly.

It uses a clever caching mechanism to avoid repeatedly creating risk management instances, which improves performance. Think of it like remembering which expert to consult for different types of risk scenarios.

Here's a breakdown of what it offers:

*   **Risk Routing:** It directs requests to the right risk management system based on a "riskName" identifier. If a strategy doesn't need specific risk configuration, this name will be empty.
*   **Memoization:** It stores previously used risk management instances, so they don’t need to be recreated every time—like a shortcut to a frequently visited location.
*   **Signal Validation:** The `checkSignal` method validates signals against established risk limits, including things like portfolio drawdown and symbol exposure.
*   **Concurrent Safety:** `checkSignalAndReserve` is a special function designed to safely handle signals in situations where multiple operations might happen at the same time.
*   **Signal Management:**  It allows you to register new signals (`addSignal`) and remove closed ones (`removeSignal`) within the risk management system, keeping track of open positions.
*   **Cache Clearing:**  You can manually clear the cached risk management instances when needed using `clear`.

It relies on other services like `RiskSchemaService` and `TimeMetaService` to perform its functions, and it's integrated into the dependency injection container.

## Class ReportWriterAdapter

The ReportWriterAdapter helps you manage and store your trading data and analytics results in a flexible way. Think of it as a central point that handles writing information to different storage locations, like JSONL files, and ensures that you're not creating multiple copies of the same data.

It uses a system where you can easily swap out the way data is stored – for example, switching from JSONL files to a different format – without changing the rest of your code. It keeps track of the storage instances for different report types (like backtest results, live trading data, or walker runs) and makes sure there's only one instance of each, which is efficient and avoids conflicts.

The `useReportAdapter` function allows you to customize which storage method is used. When you first write data for a specific report type, the adapter automatically sets up the necessary storage. You can even use a "dummy" adapter to temporarily disable writing any data, which is useful for testing or debugging. Finally, a `clear` method lets you flush all existing storage, helpful when your application’s working directory changes.

## Class ReportUtils

ReportUtils helps you control which parts of your backtest or trading system generate detailed log files. Think of it as a way to turn on and off different types of reporting, like tracking backtest results, live trading activity, or performance metrics.

The `enable` property lets you pick which report types you want active.  When you enable a report type, it starts immediately recording data to JSONL files, adding useful information that you can later analyze.  Crucially, `enable` gives you a function you *must* call later to stop the reporting – forgetting to do so can cause issues with your system's memory.

If you just want to temporarily stop a specific report type from logging, use the `disable` property. This immediately stops the reporting for that service without requiring a separate cleanup function.

## Class ReportBase

The `ReportBase` class provides a way to log events and data as JSONL files, which is useful for analyzing backtesting results and other trading data. It's designed to write data sequentially to a single file for each report type, ensuring that the data isn't corrupted. 

The class handles writing data in a stream, managing how quickly data is written to avoid overwhelming the system. It also includes safeguards to prevent write operations from taking too long, timing out after 15 seconds to maintain stability. It will automatically create the necessary directories to store the report files.

You can specify what to search for when filtering reports through metadata like the trading symbol, strategy name, exchange, and the timeframe used.

The `waitForInit` method sets up the file and stream – it’s safe to call this multiple times.  The `write` method is used to actually add your data to the file, including essential details like timestamps and metadata. Finally, `dispose` cleans up resources when you’re finished with the report, ensuring a clean exit.

## Class ReportAdapter

This component helps manage and store your backtesting reports in a flexible way. Think of it as a central hub that handles where your data goes.

You can easily swap out different storage methods – like writing to JSONL files or using a completely custom solution – without changing much of your core code. It intelligently keeps track of these storage options, so you don’t create unnecessary duplicates.

If you’re moving your project directory around, the `clear` function ensures a fresh start for your reports.  There's even a "dummy" mode to temporarily halt reporting if you need it, useful for debugging or testing. Finally, `useJsonl` brings you back to the standard JSONL file output if you've experimented with other methods.

## Class ReflectUtils

This class, `ReflectUtils`, is your go-to for getting real-time performance snapshots of your trading positions. Think of it as a reporting tool that lets you quickly check things like profit, drawdown, and how long a position has been running – all without directly digging into the underlying trading engine.

It provides a suite of methods to calculate and retrieve various metrics, including unrealized P&L (both percentage and dollar amount), highest profit levels, and drawdown information. These methods consider factors like partial closes, slippage, and fees for a more accurate picture.

Importantly, it's designed to work seamlessly in both live and backtesting environments. The `backtest` parameter allows you to tailor the calculations to the specific context. Because it's a singleton instance, you can access these metrics conveniently from anywhere in your code.

Here's a breakdown of what you can do:

*   **Profit and Loss:** Get the unrealized P&L as a percentage or dollar amount. Find the highest profit achieved and when it occurred.
*   **Drawdown:**  Understand the extent of your losses by finding the worst drawdown price and its associated timestamp.  See how long you've been in a drawdown state.
*   **Time-Based Metrics:** Track how long a position has been active, waiting, or in a drawdown.
*   **Distance Calculations:** Determine the P&L distance between the current price and the peak profit or worst drawdown.



Essentially, `ReflectUtils` provides a unified and validated way to monitor the health of your positions and gain insights into their performance.

## Class RecentLiveAdapter

RecentLiveAdapter helps you work with recent trading signals, providing a flexible way to store and retrieve them. It’s designed so you can easily switch between different storage methods – either keeping signals on your computer’s disk (persistent storage) or holding them only in memory. Think of it as a central manager for accessing recent signals, letting you plug in different storage backends as needed.

The system remembers the storage utils instance to speed things up, but has a `clear` function to reset this if your environment changes.

You can choose to use the default persistent storage, or opt for the faster, in-memory storage. It offers methods to get the most recent signal for a specific trading setup and also to calculate how long ago that signal was created. The adapter pattern allows you to swap out the storage implementation without changing the rest of your code.

## Class RecentBacktestAdapter

This component helps manage and access recent backtest signals, offering flexibility in how those signals are stored. You can choose between keeping the signals in memory for speed or persisting them to disk for long-term storage. It uses a pattern that allows you to easily swap out the storage mechanism without changing the rest of your code.

The system creates a single storage utility instance when you need it, and keeps that instance around for efficiency.  However, you can clear this cached instance if your environment changes, ensuring a fresh start. 

You can use predefined adapters for memory or persistence, or even provide your own custom storage adapter. Methods are available to retrieve the most recent signal, calculate the time elapsed since a signal was created, and manage the active storage adapter.

## Class RecentAdapter

RecentAdapter manages how recent trading signals are stored and accessed, whether you're running a backtest or a live trading system. It automatically keeps track of the latest signals by listening for updates and makes it easy to retrieve them. To prevent issues, it ensures only one subscription to the update feed exists at a time, and provides a way to cleanly stop that process.

You can enable or disable this signal tracking functionality. Getting the latest signal is straightforward: just provide the trading symbol, context (strategy, exchange, timeframe), and a timestamp. The system checks both backtest data and live data, and won’t return signals from the future.  Similarly, you can get the time elapsed since the last signal or confirm whether any signal exists for a given symbol and timeframe. This last check is particularly helpful to avoid errors when calculating things like cooldown periods.

## Class PriceMetaService

The PriceMetaService helps your strategies get up-to-date price information, even when they're not actively processing ticks. It keeps track of the latest prices for each symbol, strategy, exchange, and timeframe combination, storing them in a way that allows you to quickly access them. Think of it as a price memory bank for your strategies. 

If your strategy needs a price outside of the regular tick processing, this service provides that value, either from a cached price or by fetching it from the exchange. If a price hasn’t been received yet, it waits a short time to see if one comes in.

The service automatically updates prices after each tick thanks to the StrategyConnectionService. It's designed to be cleaned up when a strategy starts, ensuring the price data remains fresh and doesn't become outdated. You can clear the whole price memory or just specific entries if needed. This service is a singleton, meaning there's only one instance managing all the price data.

## Class PositionSizeUtils

This class offers a collection of helpful tools for determining how much of an asset to trade, focusing on different sizing strategies. Think of it as a toolkit for calculating your position size.

Inside, you'll find methods like fixed percentage, Kelly Criterion, and ATR-based sizing—each designed to cater to various risk tolerances and trading styles. The system carefully checks that the information you provide aligns with the specific sizing method you're using, ensuring accurate results. 

Essentially, it simplifies the process of deciding how much to invest in each trade, offering pre-built calculations to help you manage risk effectively.

## Class Position

The `Position` utility provides helpful tools for determining take profit and stop loss prices when you're setting up trades. It automatically handles whether you're going long or short, so you don’t have to worry about that yourself.

You can use the `moonbag` function to quickly calculate those levels based on a fixed take profit that's set at 50% from the current price. 

Alternatively, the `bracket` function allows for more customized take profit and stop loss percentages, giving you finer control over your risk and reward. It takes your position type (long or short), current price, and your desired stop loss and take profit percentages as input to return the calculated price levels.

## Class PersistStrategyUtils

This class helps manage how strategy data is saved and loaded, particularly when a strategy needs to remember its state between runs. It uses a clever system to make sure each strategy gets its own dedicated storage space, and you can even swap out the storage mechanism if you need something different, like a custom file format or a dummy storage for testing. 

The class automatically creates and manages these storage instances, and ensures updates are handled reliably. It's the behind-the-scenes worker that allows ClientStrategies to keep track of things like pending actions and signals even if the system restarts.

You can customize how strategies are persisted by providing your own "constructor" for the storage. If you’re just getting started, you can easily switch to the default file-based storage or even a dummy storage that does nothing – perfect for development and testing. The `clear` function is important for resetting the storage when the working directory changes.

## Class PersistStrategyInstance

This class helps you save and load the state of your trading strategy to a file. It's designed to be reliable, even if your program crashes unexpectedly.

The class is built around a specific file where it stores strategy data, identified by keys like the trading symbol, strategy name, and the exchange it's used on.  You don't need to worry about managing the storage details; this class handles the writing and reading of the strategy's data.

The `waitForInit` method ensures that the storage is properly set up before you start saving data.  `readStrategyData` retrieves the saved strategy information, while `writeStrategyData` updates the saved state—you can even use it to completely clear the saved data by passing in `null`. Think of it as automatically backing up and restoring your strategy's memory.

## Class PersistStorageUtils

This class helps manage how signal data is saved and loaded persistently, ensuring signals are reliably stored even if things go wrong. It’s particularly important for live trading environments where signal state needs to be preserved. 

It uses a clever system to create storage instances, remembering which one to use for backtesting versus live trading. You can even swap in your own custom storage solutions if the built-in options aren't what you need. Each signal gets its own file, making it easy to manage individual signal data.

The class automatically handles reading and writing all signals for a given mode (like backtest or live), and it makes sure those operations happen reliably. If you change your working directory, you'll want to clear the cache.  There's also a "dummy" mode that's useful for testing, as it doesn't actually save anything.

## Class PersistStorageInstance

This class provides a way to store and retrieve trading signals using files on your computer. It’s designed to be reliable, even if your program unexpectedly closes. Each signal you work with is saved as its own JSON file, making it easy to manage and understand what's been saved. 

The `backtest` property simply indicates whether this storage is being used for backtesting purposes.  Internally, it uses a file-based system to handle the actual saving and loading of data.

Before you start using it, the `waitForInit` method makes sure the file storage is ready.  You can use `readStorageData` to load all of your signals back into the system, and `writeStorageData` to save the current state of your signals. The system automatically handles writing files safely to avoid data loss.


## Class PersistStateUtils

This class helps manage how your trading strategy's data is saved and loaded, making it more robust. It automatically handles creating and storing these data instances, so you don't have to worry about the technical details.

Essentially, it remembers which data storage to use for each specific signal and bucket, ensuring you’re always accessing the correct one.  You can even swap out the default storage (like using a simple file) with a custom solution.

If something unexpected happens (like a crash), the system can pick up where it left off. There's also a "dummy" mode for testing where no data is actually saved.  You can clear the stored data if your working directory changes. When signals are no longer needed, it cleans up the associated storage to avoid clutter. Finally, you can easily switch between different data storage implementations.

## Class PersistStateInstance

This class provides a simple way to save and load data related to a specific signal, like settings or intermediate calculations. It acts as a bridge to file-based storage, ensuring your data is saved reliably.

Think of it as a container for a particular piece of information, identified by both a signal ID and a bucket name. The bucket name essentially acts as a unique identifier for the data within the signal’s storage.

It offers functions to load existing data, save new data, and handles the actual file operations behind the scenes. Importantly, it doesn't worry about cleaning up temporary memory; that’s handled elsewhere, so you don't have to. 

The `waitForInit` method makes sure the underlying storage is ready before you try to read or write anything.

## Class PersistSignalUtils

This class, `PersistSignalUtils`, helps manage how signal data is stored and retrieved for your trading strategies, ensuring stability even if things go wrong. It cleverly caches storage instances, meaning it creates only one storage location for each unique combination of symbol, strategy, and exchange.

You can customize how this storage works by providing your own signal instance creators using `usePersistSignalAdapter`.  Alternatively, there are convenient shortcuts: `useJson` uses a standard file-based storage and `useDummy` is a testing tool that does nothing at all.

`readSignalData` fetches previously saved signal information, and `writeSignalData` saves new or updated signal data.  These operations are designed to be reliable and safe, even in unexpected situations.  If your trading environment changes – for example, if you move your project directory – you can clear the internal cache with `clear` to ensure everything starts fresh.

## Class PersistSignalInstance

This class, `PersistSignalInstance`, helps you reliably save and retrieve signal data for your trading strategies. It’s designed to work with a file-based storage system and ensures your data isn’t lost even if something unexpected happens. 

Essentially, it manages the persistence of signal data, using the trading symbol, strategy name, and exchange name to identify the specific data being stored. 

Here's a breakdown of what it does:

*   It uses the trading symbol as a unique identifier for each signal’s data.
*   It makes sure writes to the storage are handled safely and atomically, protecting against data corruption.
*   It offers methods to load and save signal data, providing a simple way to persist your strategy’s state.
*   It initializes the underlying storage mechanism to prepare it for saving and retrieving data.

## Class PersistSessionUtils

This class helps you manage and save session data for your trading strategies, ensuring that information isn't lost if something goes wrong. It cleverly keeps track of where this data is stored, creating a dedicated spot for each strategy, exchange, timeframe, symbol, and whether it's a backtest or live trading session.

It's designed to work with different storage methods – you can use the default file-based storage or plug in your own custom solutions. The class intelligently caches these storage locations so it doesn't have to recreate them every time.

You'll find functions to read saved session data, write new data, and even clear out the cache when needed. There’s also a handy "dummy" mode that lets you disable saving altogether, useful for testing. To keep things clean, you can also manually drop specific storage entries when a session is finished.



The `waitForInit` function allows you to control when the initial setup for a session storage happens, and it’s designed to allow for a gated first-time configuration. 

The `usePersistSessionAdapter` method lets you define and use a new class to handle the persistence.

## Class PersistSessionInstance

This class helps your trading strategies remember their state between restarts. It’s a way to save and load information like settings or progress.

It stores this data in files, organizing it by the strategy name, exchange, the specific timeframe you’re using (like 1-minute or 1-hour charts), and the trading symbol.  The filename ensures each symbol's data is kept separate, even if multiple symbols are using the same strategy.

The class handles writing the data to disk safely, and importantly, doesn't worry about cleaning up internal caches – that’s handled by a separate utility function.  When you need to load a strategy’s previous state, this class is responsible for reading it from the file.

## Class PersistScheduleUtils

This utility class helps manage how scheduled signals are saved and loaded, especially for strategies that need to remember their state. It intelligently creates storage instances for each strategy, ensuring that each one has its own dedicated space to store signal information. You can customize how this storage works by providing your own "adapter," which is essentially a blueprint for creating the storage instances. 

The class handles reading and writing these signals, ensuring the process is reliable and safe even if there are interruptions. If a signal hasn't been saved before, it automatically creates the necessary storage.

There's a built-in cache to avoid repeatedly creating these storage instances, and you can clear this cache if your environment changes. You can also easily switch between different storage methods, like using a file-based system or a dummy system for testing.

## Class PersistScheduleInstance

This class helps your trading strategy remember its schedule, like when to place orders, by saving that information to a file. It's designed to be reliable, even if your program crashes unexpectedly.

It keeps track of the trading symbol, the name of your strategy, and the exchange you're using to identify the schedule it manages. 

The class handles saving and loading schedule data, making sure the information is stored safely and consistently. You can use it to retrieve existing schedule data or to update the schedule with new instructions. It uses a file to store the schedule, and makes sure that updates happen safely to prevent data corruption.

## Class PersistRiskUtils

This class helps manage how your trading positions are saved and retrieved, particularly for risk management. It’s designed to keep track of active positions safely and reliably. 

The system remembers which storage method to use for each risk profile, allowing you to customize how data is persisted. It automatically creates storage instances when needed, and ensures that reading and writing position data is done carefully and without data loss.

You can swap out the default storage mechanism – like using a file or a dummy instance for testing – with a custom one if you require. 

The `clear` function is useful to make sure that the system re-initializes when the environment changes.

## Class PersistRiskInstance

This class helps you save and load trading positions to a file, ensuring your data is kept safe even if things go wrong. It's designed to work within a specific trading context, using a consistent file name for storing position data. 

Think of it as a reliable way to keep track of your positions – the class automatically handles saving the data and making sure it’s done safely.

Here's a breakdown of how it works:

*   It stores position data using a predetermined file name.
*   It uses a special key ("positions") within that file to organize the data.
*   It ensures that updates to the data are written safely and reliably.
*   The `waitForInit` method makes sure the storage is ready before you start using it.
*   `readPositionData` fetches the saved position information.
*   `writePositionData` saves new or updated position information.



It takes the risk name and exchange name as inputs during setup, which helps identify the specific trading context the data belongs to.

## Class PersistRecentUtils

This class helps you manage how recent trading signals are saved and retrieved, ensuring data consistency and safety. It keeps track of these signals based on specific details like the trading symbol, strategy name, exchange, and timeframe.

The class uses a clever system to avoid creating unnecessary instances, remembering which ones it has already created.  You can even customize how these instances are created using adapters, letting you swap in different storage methods like JSON files or even a dummy version for testing.

If you need to read the most recent signal for a particular trading scenario, `readRecentData` fetches it, and `writeRecentData` saves new signals.  The class also provides ways to clear its memory, which is useful when your environment changes. It simplifies persisting recent signal data, especially in backtesting and live trading environments.

## Class PersistRecentInstance

This class helps you save and load the most recent signal data for a specific trading strategy. Think of it as a way to remember the last known state of your strategy's calculations. 

It's designed to work with files, ensuring your data is safely stored. The class keeps track of details like the trading symbol, strategy name, exchange, timeframe, and whether you're running a backtest or live trading. 

You can use it to retrieve the last saved signal or write new signal data, which is useful for resuming strategies or analyzing performance over time. The `waitForInit` method ensures the storage is properly set up before you start reading or writing data.

## Class PersistPartialUtils

This class, PersistPartialUtils, helps manage and store partial profit/loss information for trading strategies. It's designed to be reliable, even if things go wrong, by keeping track of this data safely.

It smartly creates storage locations for each strategy and symbol combination, ensuring each one gets its own dedicated space.  You can even customize how this data is stored using your own methods, or switch between different storage types like files or a dummy setup for testing.

If you need to retrieve or update partial profit/loss data for a specific signal, `readPartialData` and `writePartialData` are your go-to functions. They automatically set up the storage if it doesn't already exist.

The `usePersistPartialAdapter` function lets you swap out the way partial data is stored, and `clear` is useful if your environment changes, like when you move your working directory. Finally, `useJson` and `useDummy` provide easy ways to switch to default file-based storage or a "dummy" mode that doesn't actually save anything.

## Class PersistPartialInstance

This class, PersistPartialInstance, helps your trading strategies safely store and retrieve temporary data. Think of it as a reliable way to save bits and pieces of your strategy's state to a file. It uses the strategy name, exchange name, and a unique signal ID to organize this data within its storage.

The class handles the underlying file storage details for you, ensuring data is written safely and consistently, even if something unexpected happens. You can use it to save information like partially completed calculations or intermediate results.

To start, you provide the strategy's symbol, name, and the exchange it uses when you create an instance.  You can then use `readPartialData` to retrieve existing saved data identified by a signal ID, and `writePartialData` to save new data back.  `waitForInit` makes sure the storage is properly set up before you try to read or write anything.

## Class PersistNotificationUtils

This class helps manage how notification data is saved and loaded, making sure it's handled consistently across different trading modes like backtesting and live trading. It keeps track of storage instances, allowing you to customize how notifications are persisted if needed.

The default method for saving notifications is to append them to a single file, but you can switch to a layout where each notification has its own file.  There's also a “dummy” mode that’s useful for testing because it pretends to save notifications without actually writing anything to disk.

The class automatically handles creating and closing these storage connections, and offers ways to refresh these connections if your working directory changes. You can tell it to use a different storage method entirely by providing a custom constructor.  Essentially, it simplifies the process of storing and retrieving notification data, and the framework itself uses this class behind the scenes.

## Class PersistNotificationJsonlInstance

This class provides a way to persistently store notifications during backtesting or live trading. It uses a simple JSONL (JSON Lines) format, creating a journal file to record each notification. Think of it as an append-only log; once a notification is written, it’s never changed.

The journal keeps a running record of notifications, allowing you to replay events for debugging or analysis.  The class manages this process, ensuring that only new notifications are written and that you can retrieve a fixed-size window of the most recent notifications. When you're finished with the notifications, disposing of them clears only the memory used by your program, leaving the persistent journal file untouched.

You can control whether this storage is used for a backtest or live trading scenario when you create an instance of this class. The class takes care of initializing the journal, writing notifications in batches, and reading them back in the correct order.  It also handles closing the journal when it's no longer needed.

## Class PersistNotificationInstance

This component handles saving and loading notifications, acting as a central place to keep track of them. It’s designed to be reliable, even if things go wrong unexpectedly during operation. 

Each notification is stored in its own individual JSON file, making it easy to manage and access specific notifications. When retrieving notifications, it scans through all the files to gather the necessary data.

The system is built to be crash-safe, ensuring that data isn't lost if interruptions happen. This implementation works differently when running tests, giving you a bit more flexibility. 

It also provides a way to make sure the storage is ready before you start working with notifications and a simple way to clean up when you’re finished with it.

## Class PersistMemoryUtils

This utility class helps manage how your trading strategies store and retrieve data persistently, especially when dealing with potentially large amounts of memory. It ensures that storage instances are created efficiently and only when needed, based on the signal ID and bucket name. You can even customize how this persistence works by using your own storage adapters.

The class provides methods to read, write, and delete data, and it makes sure these operations are handled carefully to avoid data corruption. If you need to rebuild indexes or clean up old data, it offers tools for iterating through stored keys.

For testing or development purposes, there are options to switch to dummy storage where no data is actually saved. You can also clear the internal cache when your working directory changes, ensuring everything stays synchronized. Finally, it's designed to work smoothly with crash-safe memory persistence, so you can be confident that your data is protected.

## Class PersistMemoryInstance

This component provides a way to persistently store and retrieve memory data, typically to disk, associating it with a specific signal and bucket. It acts as a bridge, handling the complexities of file-based storage so you don't have to.

It manages data by giving each piece a unique identifier and organizing it into buckets.  You can read data using its ID, check if a piece of data exists, or write new entries. When you need to remove something, it does so gently, marking it as deleted rather than physically removing it, which makes things safer and easier to manage. 

The listing function filters out any data that has been marked for deletion, ensuring you only see the active entries.  Importantly, this implementation doesn’t handle cleanup of cached memo data; that's taken care of elsewhere.

## Class PersistMeasureUtils

This utility class, `PersistMeasureUtils`, helps manage how your backtesting framework stores data retrieved from external APIs, ensuring it can be saved and reloaded later. It uses a clever system where each set of data (identified by a combination of timestamp and symbol) gets its own storage instance, keeping things organized. 

You can customize how this storage works by plugging in your own adapter to handle the data persistence. This allows you to connect to different storage systems if you need to. The class handles reading, writing, and even deleting data safely, and it makes sure operations are done reliably.

If a particular storage area hasn't been used before, it automatically creates it on the fly, simplifying the setup.  You can also clear the entire cache if you need to, like when your working directory changes.  There are built-in options for using a standard file-based storage or a dummy implementation for testing purposes.


## Class PersistMeasureInstance

This class provides a way to store and retrieve trading measure data persistently, typically using files. It essentially acts as a manager for your data, handling things like saving, loading, and even "soft deleting" entries. Think of it like a digital filing cabinet for your measure data.

The class uses a "bucket" name to organize your data into separate storage areas. It allows you to read data based on a unique key, write new data, and remove data by marking it as deleted instead of physically removing it.  

When you need a list of all your measure data, it conveniently filters out any entries that have been marked for deletion, so you only see the active data. It also handles initializing the underlying storage system.


## Class PersistLogUtils

This class provides tools for saving and retrieving log data, particularly useful for backtesting strategies. It manages a single, shared log instance to prevent file clutter and ensure consistency.

The default storage method is a single JSONL file that efficiently stores logs as a continuous sequence, but you can easily switch to a system where each log entry is stored in its own file.  The class also includes a "dummy" mode that's helpful for testing without actually writing anything to disk.

Think of this class as a central hub. If you need to change how logs are stored (like switching storage methods), you can use its `usePersistLogAdapter` method to plug in a different storage engine.  Remember to clear the existing log data using `clear()` if you need to reset everything, especially when your working directory changes.

## Class PersistLogJsonlInstance

This class provides a straightforward way to save and retrieve log data using a JSON Lines (JSONL) file. It's designed to be append-only, meaning new log entries are always added to the end of the file, ensuring data integrity and making it ideal for debugging.

The class manages a single log file, located in a `./dump/data/log/` directory. Each log entry is written as a separate line in the file, and assigned a unique identifier.

To use it, you can initialize the journal and then stream log data to be saved by calling `writeLogData`, which handles appending new entries in a single chunk. To retrieve recent log entries, `readLogData` fetches the newest `CC_MAX_LOG_LINES` entries, providing a sliding window of recent activity.  The `dispose` method cleans up the file handles when you're finished, but leaves the log file on disk for analysis.

## Class PersistLogInstance

This class provides a way to save and load log data to files, which is useful for keeping track of what happened during a backtest. It stores each log entry as its own individual JSON file, making it easy to read them back later. 

The system adds new log entries to the storage without ever deleting or changing existing ones, ensuring the log remains complete and accurate. The write process is designed to be robust even if something interrupts it mid-way. 

You can use `waitForInit` to make sure the storage is ready before you start working with it. `readLogData` fetches all stored log entries, and `writeLogData` adds new ones. Finally, `dispose` doesn't really need to do anything because the file-based storage handles cleanup automatically.

## Class PersistJsonlBase

This class, `PersistJsonlBase`, is designed for efficiently storing data, like financial data or log entries, in a way that's optimized for writing and rarely needing to be changed. It creates a single journal file for each type of data you're storing, with each piece of data appearing as a separate line in the file. Importantly, it never overwrites existing data – if you write the same data twice, the latest version is simply added on top.

Think of it as a very detailed record-keeping system, where every action is permanently logged.  It's especially useful when you're dealing with large amounts of data that you primarily write once, such as stock prices or system logs.

The `waitForInit` feature is clever; it only loads the list of keys and their file locations into memory, which means even massive files won't bog down your computer.  Writes are handled in a queue, ensuring that data is written in the order you intended and that readers will always see the most recent version. If you need to read back all data, or just the tail of the data, the `entries` method provides a way to stream it without loading the entire file into memory.

Finally, when you’re finished with the class, the `dispose` method gracefully closes the file, leaving the data intact for later use or re-indexing.

## Class PersistJsonBase

`PersistJsonBase` is designed to help you reliably store and retrieve data to files, especially when dealing with lots of information. It’s a foundational class that simplifies the process of saving data to disk in a safe and organized manner.  This class makes sure that your files are written correctly, even if things go wrong during the write process, preventing data corruption. 

It keeps track of where your data is stored and automatically checks for and cleans up any damaged files.  You can easily iterate through all your stored data using an asynchronous generator. 

The constructor takes a name for your data and the main directory where you want to store it.  It provides methods like `readValue` to retrieve data, `hasValue` to check if data exists, and `writeValue` to save data. The `keys` method provides a way to list all the IDs of the entities you've stored. Finally, `waitForInit` sets up the initial storage directory and ensures everything is valid when the system starts.

## Class PersistIntervalUtils

This utility helps keep track of when specific intervals have fired within your backtesting strategies. It stores this information as simple markers in a directory structure under `./dump/data/interval/`, essentially acting as a memory of what's already happened.  If a marker exists for a particular time interval and key, it means that interval has already been processed; if it's missing, it indicates the interval hasn't fired yet.

You can customize how these markers are stored and managed. For example, you can swap out the default file-based storage for a different implementation or even use a "dummy" implementation that does nothing – useful for testing. 

The system lazily loads data, meaning it only creates the necessary storage structures when needed. There are methods to read, write, and delete these markers, and you can also clear the entire cache of stored intervals.  If your working directory changes during a backtest, it’s a good idea to clear the cache to ensure accurate interval tracking.

## Class PersistIntervalInstance

This class helps you store and manage interval data, like markers for when a trading strategy should run, using files. It acts as a middleman, handling the actual file storage while providing a more user-friendly way to interact with it.

Think of it as a system for keeping track of when to trigger actions – perhaps a task needs to run every hour, or a certain condition needs to be checked daily. This class ensures that the information about these triggers is reliably saved to a file.

It allows you to read, write, and even "soft delete" these markers. When you "soft delete," the data isn't truly erased from the file; instead, a flag is set to indicate it's no longer active.  This is useful because it lets you temporarily disable a trigger without losing the data entirely, so it can be re-enabled later.  The listing function will not show deleted markers.

You specify a "bucket" name when you create it – this is like a folder for organizing your interval data. The underlying storage handles the actual saving and loading from files.

## Class PersistDictionaryUtils

This utility class helps manage how dictionaries are saved and loaded, ensuring they're handled safely, especially after unexpected interruptions. It keeps track of these dictionaries based on their signal ID and a descriptive name.

The class intelligently creates storage instances – only one per unique combination of signal ID and dictionary name – and allows you to swap out the way it saves data. You can use the default file-based storage, a dummy version for testing that doesn't actually save anything, or provide your own custom storage method.

To ensure data consistency, it provides methods to initialize storage, read existing data, and write new data. It also includes a way to clear out its internal memory of storage configurations and a method to remove specific storage entries when they’re no longer needed. This framework makes persisting and retrieving your dictionary data reliable and adaptable.

## Class PersistDictionaryInstance

This class helps you store and retrieve dictionaries of data persistently, typically to a file. It's designed to work specifically with backtest-kit, associating your data with a particular signal and giving each dictionary a unique name. Think of it as a convenient way to save settings or state information related to a specific trading signal.

The class automatically handles the underlying file storage and ensures that writes are done safely.  You don’t need to worry about managing the actual file operations; this class takes care of that for you.  

Importantly, cleanup and invalidation of any memo caches are handled externally, not within this class itself. When you're finished with the dictionary data, remember that a separate utility function will take care of properly releasing any associated resources.

## Class PersistCandleUtils

This utility class helps manage and store candle data for trading strategies, acting like a smart cache. It intelligently handles how candle data is saved, giving you options for different storage methods like a simple append-only journal (JSONL) or individual files for each candle.  

It keeps track of these storage instances for each symbol, interval, and exchange, ensuring resources are cleaned up properly when you need to switch storage types or refresh the cache.  

The system makes sure the data it provides is complete - it only serves a set of candles if *all* expected timestamps are present, otherwise it flags that the data is missing and needs to be re-fetched.  

You can control how the data is stored by switching between different storage adapters. There's even a "dummy" adapter that's useful for testing, as it effectively ignores all data.  

The `listCandlesData` function provides a way to stream the cached data in ascending order, useful for checking consistency or aligning data. Finally, a `clear` function is available to reset the entire cache, important when your working directory changes.

## Class PersistCandleJsonlInstance

This class provides a simple way to store and retrieve candle data, essentially acting as a persistent storage layer for your trading backtesting. It saves candle data in a JSONL format, creating separate files for each exchange, symbol, and interval combination within a `dump/data/candle` directory.  The files are append-only, meaning each candle is written once based on its open timestamp, ensuring data integrity.

A key feature is how efficiently it manages data. It doesn’t load all candles into memory; instead, it maintains an index that maps timestamps to their locations on disk.  This allows for quick retrieval of specific time ranges without having to process the entire dataset.

The `waitForInit` method prepares the index during startup. `readCandlesData` fetches candles within a specified window, requiring all expected timestamps to be present to avoid needing to refetch data.  `writeCandlesData` ensures candles are written completely and only once. `listCandlesData` lets you stream candles in chronological order, which is excellent for analyzing large datasets over time without overloading memory.  Finally, `dispose` closes the file handles but leaves the data safely stored on disk.

## Class PersistCandleInstance

This class provides a way to store and retrieve historical candle data to disk, acting as a persistent cache. It’s designed to work with a specific trading symbol, interval (like 1 minute or 1 hour), and exchange.

Each candle's data is saved as a separate JSON file, organized by the timestamp of the candle.  When you need to read data, it will return `null` if any expected candle is missing, which signals that the data needs to be refetched. When writing data, it will skip any candles that are incomplete (meaning their closing time is in the future) and prevent overwriting existing data. If it finds invalid cached data, it will warn you and treat it as if the data wasn't there to begin with. 

It also offers a method to list all candles within a specified time range, allowing you to stream through the historical data. Finally, a `dispose` method is included, but it essentially does nothing because the file-based storage doesn't hold any open resources.

## Class PersistBudgetUtils

This class helps manage how budget data is saved and loaded, ensuring it's reliable even if things go wrong. It keeps track of budget information for different strategies and exchanges, storing them in JSON files within a specific directory structure. Think of it as a smart helper that remembers your budget settings and handles the details of saving and retrieving them.

You can customize how the budget data is stored, choosing from different ways like using a standard file-based system or even a dummy system for testing. It cleverly caches these storage setups to avoid unnecessary work.

The class also provides ways to clear the cache when things change (like when you move your working directory), and to clean up old budget data when it's no longer needed. There's a handy method to initialize the budget storage, and functions to safely read and write budget data.

## Class PersistBudgetInstance

This class provides a way to store and retrieve budget data to a file. Think of it as a simple database for your trading strategies. It uses a file on your computer to keep track of your budget information, organizing it by strategy, exchange, frame, and backtest/live mode. 

The class handles saving and loading budget data, making sure the files are written safely. It uses the strategy's name to identify the budget record, meaning the same record applies to all symbols used by that strategy.

When you’re done with this class, you don't need to worry about cleaning up any resources; a separate utility function takes care of that. This class manages the file storage, allowing you to focus on your trading logic.


## Class PersistBreakevenUtils

This utility class manages the storage of breakeven data, helping to keep track of trading progress over time. It uses a special file structure to organize data, creating separate files for each signal within specific strategy and exchange contexts. The class automatically handles reading and writing this data to disk, ensuring the process is reliable and efficient.

Importantly, it avoids repeatedly creating these storage instances; instead, it keeps a "memoized" cache, meaning it only creates a new instance when needed. This makes it perform better, especially when dealing with many signals.

You can also customize how breakeven data is stored; for example, it allows you to switch to a dummy implementation for testing or use a different storage mechanism altogether.  If you move your project's working directory, you'll need to clear the cache to ensure correct data loading.

## Class PersistBreakevenInstance

This class helps your trading strategies remember important breakeven data for different signals. Think of it as a reliable way to store and retrieve information about when a trade becomes profitable.

It focuses on safely handling this data using files, ensuring that even if there are unexpected interruptions, the information isn't lost. Each strategy and exchange gets its own dedicated storage area, and each signal is identified by a unique ID. 

The class handles the technical details of writing and reading this data to disk, so you can concentrate on the trading logic itself.  You'll provide the symbol, strategy name, and exchange name when you create an instance, and then use its methods to read and write the breakeven data as needed. It also has a `waitForInit` method to make sure everything is ready before you start reading or writing data.


## Class PerformanceReportService

This service helps you understand how your trading strategies are performing by keeping a record of how long different parts take to run. It acts like a detective, monitoring the timing of your strategy’s execution and storing that information in a database.

Think of it as a way to spot bottlenecks – areas where your strategy is slow. You tell it to start watching, and it automatically collects timing data.  

You can easily start and stop this monitoring process. Once you’re done, you can safely stop the tracking without causing any issues. The whole system ensures you don't accidentally subscribe multiple times, which could lead to problems.

## Class PerformanceMarkdownService

The PerformanceMarkdownService helps you understand how your trading strategies are performing by collecting and analyzing key metrics. It listens for performance data, organizes it by strategy, and calculates useful statistics like averages, minimums, maximums, and percentiles. 

It can then generate readable markdown reports, including bottleneck analysis, and saves these reports to files for later review.  You can request the data for a specific symbol and strategy, or generate a full report to inspect. 

The service manages its own internal storage for each unique combination of symbol, strategy, exchange, frame, and backtest to keep performance data isolated and organized.  You can also clear out all accumulated data when it’s no longer needed. It subscribes to a system that provides performance events, and ensures that you can safely unsubscribe when you’re done.

## Class Performance

The Performance class helps you understand how your trading strategies are performing. It provides tools to gather and analyze performance data, pinpointing areas where your strategies might be slow or inefficient.

You can use `getData` to retrieve detailed performance statistics for a specific trading symbol and strategy, seeing things like average execution times, volatility, and percentiles to identify unusual outliers. The `getReport` method takes this data and transforms it into a readable markdown report, which visually breaks down performance by operation type and highlights potential bottlenecks. Finally, `dump` allows you to save these reports directly to your computer, making it easy to track progress and share results with others. The reports will be saved under a default directory, but you can customize the location if needed.

## Class PartialUtils

PartialUtils helps you understand and report on partial profit and loss events within your backtesting framework. It acts as a central point for gathering and presenting this information, making it easier to analyze your strategy's performance.

You can use it to get statistical summaries of partial profits and losses, like the total number of events. It can also create detailed markdown reports that display each partial profit/loss event in an organized table, including things like the action (profit or loss), symbol, strategy name, signal ID, position, level, price, and timestamp.

Finally, PartialUtils makes it simple to save these reports directly to files on your computer in markdown format, with filenames structured around the symbol and strategy name for easy organization. These reports are built using data collected from partial profit/loss signals.

## Class PartialReportService

The PartialReportService helps you keep track of how your trades are performing by logging each time a partial position is exited, whether it’s a profit or a loss. It listens for signals indicating these partial exits and saves details like the level at which the exit occurred and the price. This service makes it possible to analyze your trading strategy's partial closure behavior over time.

You can think of it as a data recorder specifically for partial trade exits, storing this information in a database. 

To get it working, you need to subscribe it to the relevant data streams, and remember to unsubscribe when you no longer need it to prevent unnecessary data logging. The `subscribe` method ensures you don’t accidentally subscribe multiple times, and the `unsubscribe` method safely stops the logging process.

## Class PartialMarkdownService

This service helps you create and save reports detailing your partial profits and losses during trading. It listens for profit and loss signals, keeping track of each event related to a specific trading symbol and strategy.

The service then compiles this information into readable markdown tables, along with overall statistics like total profit/loss events. These reports are saved as files on your disk, organized by symbol and strategy.

You can subscribe to receive these signals, and unsubscribe when you no longer need them. There are methods to retrieve the accumulated data, generate a full report, save the report to a file, and even clear the stored data, either for a specific trading setup or everything at once. The service uses a storage mechanism that keeps data isolated for each unique combination of symbol, strategy, exchange, frame, and backtest.

## Class PartialGlobalService

PartialGlobalService acts as a central hub for managing and tracking partial profit and loss within the trading framework. It's designed to be injected into the core strategy logic, providing a single point of access for these operations. Think of it as a middleman – it logs all partial profit/loss actions before passing them on to the connection service which handles the actual work.

This service utilizes several other services – like validation and schema services – to ensure the strategy, risks, exchanges, and other related components are all correctly configured. It keeps a record of these validations to avoid unnecessary checks. 

The `profit`, `loss`, and `clear` methods are the primary ways to interact with this service.  Each method logs activity at a global level before delegating the actual processing to another component. This centralized logging is useful for monitoring and debugging partial profit/loss events.

## Class PartialConnectionService

The PartialConnectionService manages how your trading system tracks profit and loss for individual signals. Think of it as a central hub that keeps track of these partial results, ensuring each signal has its own dedicated record. It’s designed to be efficient, reusing existing records whenever possible instead of creating new ones repeatedly.

It creates and manages "ClientPartial" objects, which handle the actual profit/loss calculations and event emissions. These ClientPartial objects are cached, meaning they're readily available when needed, and cleaned up when signals are closed, preventing your system from using unnecessary resources.

You'll find this service working behind the scenes, integrated with your trading strategy, and it handles all the details of updating and clearing these partial records, letting you focus on the bigger picture of your trading logic. You use it to record when a signal hits a profit or loss level, and to clear out the record when the signal is finished.

## Class OrderTransientError

This class, `OrderTransientError`, is a way to signal that an order-related operation failed temporarily—think of it as a "try again later" situation. It's not a special case for the backtest-kit itself; any unexpected error is treated as transient by default. Instead, it's primarily for developers to clearly indicate their intent and make code more readable.

Here's a breakdown of how this error affects different parts of the system:

**Open Gate (placing an order):** The system will automatically retry the order with the exact same details, up to a certain number of attempts. Before retrying, it’s crucial to check if the order was already filled by the exchange.

**Close Gate (closing a position):** Similar to opening, the system will repeatedly try to close the position. If retries fail, it will force-close the engine, signaling a more serious problem.

**Checks (verifying order status):** Failed checks are tolerated, and the system continues monitoring. Too many consecutive failures will trigger a terminal error and shut down the engine.

**Important Points:**

*   **Retry Counts:** These counts are persistent, meaning they survive crashes.
*   **Fatal Nature:** Exhausting the retry attempts for *any* of these (open, close, check) leads to a complete shutdown of the system—unlike other errors which are considered normal business outcomes.
*   **Not Framework-Specific:** The backtest-kit doesn't use this error type internally for branching logic.
*   **For Clarity:** The `isOrderTransientError` and `fromError` methods offer a standardized way for applications to identify and handle these errors, ensuring consistency even with potentially duplicated module instances.

In essence, `OrderTransientError` clarifies intent and guides how applications should handle temporary failures within the trading framework.

## Class OrderRejectedError

This error signals a definitive rejection of an order by the exchange – it's not something that can be retried.  It's thrown specifically within order handling components like broker adapters and action handlers, marking an unrecoverable situation.  When thrown, the framework immediately stops trying to open or close the order, wiping out any pending retry attempts and preventing the same order from being re-submitted.  For open orders, the attempt is dropped entirely; for close orders, the position is force-closed, although standard lifecycle events still fire.

Importantly, this error represents a business problem, *not* a network issue. Don't use it for temporary connectivity problems – those should trigger standard retry mechanisms.  The error's message is purely informational, and its identification relies on a unique symbol, not `instanceof`, to work reliably across different code modules.  This error is most relevant in live trading environments, as backtesting typically bypasses the error handling logic. Always use the `isOrderRejectedError` static method for checking the error type.

## Class OrderDeletedError

This error, `OrderDeletedError`, signifies a definitive confirmation from the exchange that an order simply doesn't exist anymore – perhaps because it was canceled by the user or liquidated. It's a critical signal, but it's used very specifically within the backtest-kit framework.

You’ll only throw this error during order checks, which happen when the framework verifies the status of orders with the broker.  When it's thrown, the framework immediately treats it as a terminal event, skipping retry attempts. This means an open position will be closed instantly with a "closed" reason, and a resting order will have its schedule cancelled as "user-initiated."

Importantly, this isn't for every order problem. A filled order or a network hiccup calls for different error handling. Think of it as an acknowledgement that the exchange has truly deleted the order – not a temporary issue.  Throwing this error in the wrong place (like during order creation or closing) will downgrade it to a temporary issue, which is not what you want.

The error itself carries a runtime "brand" to ensure it's recognized even if your code is split across different parts of your project.  Finally, remember that checks don’t run during backtesting because there's no real exchange to query.

## Class NotificationLiveAdapter

This component helps manage and send notifications related to your trading strategies. Think of it as a flexible system for getting updates on what's happening – whether it’s a signal, a partial profit, or an error.

It's designed to be adaptable, allowing you to easily switch between different notification methods, like storing notifications in memory, persisting them to disk, or even ignoring them altogether (using a "dummy" adapter).

You can choose how notifications are sent using methods like `useMemory`, `usePersist`, and `useDummy`, which let you easily change the backend.  If your working directory changes, you'll need to call `clear` to make sure the notifications are handled correctly.

The component provides various methods (`handleSignal`, `handlePartialProfit`, etc.) to deal with different trading events, all of which delegate to the currently active notification adapter. The `getData` method lets you retrieve all stored notifications, and `dispose` clears them out.

## Class NotificationHelperService

The NotificationHelperService is a behind-the-scenes helper designed to manage and send out notifications related to trading signals. It's primarily used by the framework itself, but you'll interact with it through the `commitSignalNotify()` function when setting up your trading strategies.

Think of it as a quality control and broadcasting system. Before a signal is sent, it checks that everything—the strategy, exchange, frame, risk, and actions—are set up correctly. These checks are cleverly remembered, so they only happen once for each setup, saving time.

When everything is validated, `commitSignalNotify()` takes the signal data, combines it with information about the current price and trading context, and sends it out as a notification. This notification is then delivered to any listeners and saved for later review. Essentially, it ensures that your signals are accurate and properly communicated.

## Class NotificationBacktestAdapter

This component acts as a central hub for sending notifications during backtesting, and it's designed to be flexible. You can easily swap out how those notifications are handled – whether they're stored in memory, saved to a file, or simply ignored. 

Think of it as a messenger service for your backtest; it takes different types of events (like signals, profits, losses, and errors) and delivers them to wherever you want them to go.

You can choose between a few pre-built notification methods: a simple in-memory storage, a persistent storage to disk, or a dummy adapter that does nothing. The system remembers the currently selected adapter, but you can always switch it out. The `clear` method is especially useful when your working directory changes during a backtest run, ensuring that notifications are handled correctly with the updated settings. Each `handle...` method represents a different type of event it can notify on.

## Class NotificationAdapter

The NotificationAdapter is the central hub for handling notifications during backtesting and live trading. It automatically keeps track of notifications by listening for signals from the trading system. 

To avoid receiving the same notifications multiple times, a special "singleshot" system ensures subscriptions happen only once. You can easily enable or disable this notification tracking as needed.

You can retrieve all stored notifications, either from the backtest or live trading data. When you're finished, you can clear out all the notifications to start fresh.

## Class MemoryLiveAdapter

The `MemoryLiveAdapter` provides a flexible way to store and retrieve data during live trading, acting as a central hub for memory management. It allows you to easily swap out different storage backends, offering options like storing everything in memory for speed, persisting data to files for restarts, or using a dummy adapter for testing.  You can quickly switch between these storage methods using handy functions like `useLocal`, `usePersist`, and `useDummy`.

The adapter keeps track of memory entries based on signal IDs and bucket names, and it includes methods for writing, searching, listing, removing, and reading these entries. If a signal is closed or cancelled, `disposeSignal` automatically cleans up related memory.  There's also a `clear` function to refresh the memory cache if the working directory changes, ensuring fresh instances are used. If you need even more customization, you can provide your own memory adapter implementation using `useMemoryAdapter`.

## Class MemoryBacktestAdapter

This component provides a flexible way to manage memory storage for backtesting, allowing you to easily swap out different storage implementations. It's designed to be adaptable, letting you choose between keeping data entirely in memory, saving it to disk, or even using a dummy adapter that simply ignores all data. The default setup keeps everything in memory using a BM25 search algorithm for efficient querying.

You can easily switch between these storage options – in-memory, persistent disk storage, or a dummy adapter – using convenient methods. When using persistent storage, your data is saved in a specific directory structure.

The `disposeSignal` method is important for releasing memory associated with a specific signal, preventing memory leaks when signals are closed.  The `writeMemory`, `searchMemory`, `listMemory`, `removeMemory`, and `readMemory` methods provide the core functionality for interacting with the storage.  If you need even more control, you can even provide your own custom memory adapter. Finally, `clear` helps ensure proper instance creation when working environments change during backtesting.

## Class MemoryAdapter

The MemoryAdapter acts as the central hub for managing memory storage within the backtest and live trading environments. It intelligently directs operations to either the backtest memory or the live memory, depending on the specific request.

To ensure efficient resource management, it automatically subscribes to signal lifecycle events, cleaning up any lingering data when signals are closed to prevent memory buildup.  You can explicitly enable or disable this memory storage functionality.

The adapter offers methods for writing data to memory, searching for specific entries using a powerful full-text search, listing all entries, removing individual entries, and reading single entries. All operations are designed to work seamlessly within either a backtesting or live trading context.

## Class MCPValidationService

This service helps keep track of your Model Context Protocols (MCPs) to make sure everything is set up correctly when your trading strategies run. It's like a gatekeeper, ensuring that when a strategy tries to use a particular MCP, that MCP actually exists and has the dependencies it needs.

Think of it as a registry where you register your MCPs. Importantly, you can’t register the same MCP name twice – it enforces uniqueness.

Here's what you can do with this service:

*   **Register MCPs:** You use the `addMCP` function to register a new MCP with its schema.
*   **Validate MCPs:** The `validate` function checks if an MCP is registered and its strategy dependencies are valid. It’s efficient, performing the check only once per MCP name.
*   **List MCPs:** The `list` function lets you see all the MCPs that have been registered.

It works closely with other validation services to ensure a robust and reliable trading environment.

## Class MCPUtils

This class, `MCPUtils`, acts as a bridge between a trading strategy and an agent, allowing the agent to observe and interact with the strategy's live trading activity. It's essentially a toolkit for managing and understanding what's happening in real-time.

You can use it to get a snapshot of the current portfolio, presented in a way that's easy for the agent to understand – think of it as human-readable status updates.  It also lets you manually open and close positions, offering some direct control while still respecting the strategy's constraints.

The class provides several methods for fetching different types of information:

*   `getStatus`: Provides a detailed view of the current portfolio, including open positions, PnL, and queued actions.
*   `getHistoryMessages`: Lets you review past trades, including results, reasons for closure, and notes. This prevents repeating past mistakes.
*   `getAgentMessages`: Displays messages that the strategy itself sends to the agent, like alerts about potential issues or directives.
*   `getNotificationMessages`:  Shows trading events with descriptions, providing context for why positions were opened or closed.
*   `getDefaultMessages`:  Allows creating customized portfolio summaries.

It also includes commands for direct agent interaction:

*   `commitPositionOpen`: Manually opens a position, adhering to predefined safety levels.
*   `commitPositionClose`: Manually closes an existing pending position.
*   `commitAverageBuy`: Adds a dollar-cost averaging (DCA) entry to a pending position.
*   `commitSignalNotify`: Sends a notification to the agent about a pending position.

Importantly, every action taken through this class goes through careful validation to ensure everything is safe and aligned with the overall trading system.

## Class MCPSchemaService

The MCPSchemaService acts as a central place to keep track of different schema definitions used within the backtest framework. It’s essentially a registry that stores these schema records, making them easily accessible when needed. When a new schema is added, the service performs a quick check to make sure it has the basic required components.

Here's a breakdown of what it does:

*   **Registration:** You can register a new schema with a specific name using the `register` method. This process also includes a preliminary validation to ensure the schema has the essential elements. If you try to register a schema with a name that already exists, it will replace the old one.
*   **Retrieval:**  You can get a schema definition back by providing its name using the `get` method.
*   **Partial Updates:** The `override` method allows you to modify existing schemas without completely replacing them; this lets you make targeted updates.

The service uses a logger to help track activity and provides some internal validation to maintain data integrity. Other parts of the framework, like MCPUtils, rely on this service to find and use the correct schemas.

## Class MaxDrawdownUtils

This class helps you analyze and understand the maximum drawdown experienced by your trading strategies. Think of it as a tool to examine how much your strategy lost at its worst points.

It gathers information about maximum drawdowns that have been recorded and provides several ways to access and present that data.

You can retrieve detailed statistics about the maximum drawdown, generate a formatted markdown report summarizing all drawdown events for a specific strategy and trading symbol, or save that report directly to a file. This is particularly useful for evaluating and comparing the risk profiles of different trading setups.

## Class MaxDrawdownReportService

This service is designed to keep track of maximum drawdowns, which represent the largest peak-to-trough decline during a trading period. It listens for drawdown events and records them in a special database for later analysis.

Think of it as a dedicated recorder for those moments when your trading strategy experiences its biggest losses.

The service maintains an internal record of the last drawdown to ensure accurate reporting and prevent excessive logging. It also handles the complexities of subscribing to and unsubscribing from the data stream – you only need to subscribe once, and unsubscribing cleanly stops the recording.

When a drawdown event happens, it captures detailed information about the trade, including the timestamp, symbol, strategy name, position size, prices, and more. This data is then stored as a JSONL record for thorough review.

## Class MaxDrawdownMarkdownService

This service helps you create and save reports about maximum drawdowns, which are important indicators of risk in trading. It listens for drawdown data and organizes it based on the symbol, strategy, exchange, and timeframe you're interested in. 

You can subscribe to receive this data, and unsubscribe when you no longer need it. The `tick` method handles incoming drawdown events. 

To get the raw data, use `getData`.  `getReport` generates a formatted markdown report, and `dump` writes that report directly to a file.  If you need to reset the data, the `clear` method lets you either wipe all accumulated data or selectively clear data for a specific trading setup.

## Class MarkdownWriterAdapter

The MarkdownWriterAdapter helps you manage how your backtest results and other data are written out as Markdown files. It's designed to be flexible, allowing you to easily switch between different storage methods like writing each report to a separate file, appending all reports to a single JSONL file, or completely suppressing Markdown output. 

Think of it as a central point for controlling your Markdown generation, ensuring that you only have one instance of each storage type active at any given time.

You can customize which storage type is used with functions like `useMd`, `useJsonl`, or `useDummy`. If you want to change how the Markdown files are created entirely, you can also set a custom constructor using `useMarkdownAdapter`.

The `writeData` function is what actually writes the Markdown content, and it will automatically set up the storage if it hasn't been initialized already. And if your working directory changes, `clear` lets you reset the storage cache to ensure everything is written to the correct location.

## Class MarkdownUtils

The `MarkdownUtils` class is your go-to tool for controlling how markdown reports are generated within the backtest-kit framework. It lets you turn on and off report generation for different parts of the system, like backtesting, live trading, or performance analysis.

You can use the `enable` function to start accumulating data for reports, and it's crucial to remember to unsubscribe from those services when you're done, to avoid memory issues.  Think of it like starting a subscription and needing to cancel it later.

Conversely, `disable` allows you to stop report generation for specific areas without affecting others. This is useful if you only want reports for certain processes. Unlike `enable`, `disable` immediately stops report generation without requiring a separate cleanup step.

Finally, `clear` lets you reset the data collected for reports without completely stopping the reporting process, allowing you to essentially start fresh with a clean slate.

## Class MarkdownFolderBase

This adapter is designed to create well-organized reports by saving each one as a separate markdown file in its own folder. Think of it as the go-to choice when you want a clear, human-readable directory full of individual reports.

It handles the creation of directories for you, so you don't have to worry about that part. The location of each report file is based on a couple of settings: `path` and `file`, resulting in filenames like `./dump/backtest/BTCUSDT_my-strategy_binance_2024-Q1_backtest-1736601234567.md`. 

The adapter doesn't require any special setup or cleanup routines – it just writes the content directly to the specified file. This makes it simple and efficient for generating reports that you’ll want to browse and examine manually. 

It’s initialized with a name to identify the type of report it's generating.


## Class MarkdownFileBase

The `MarkdownFileBase` class provides a way to automatically generate markdown reports and save them as JSONL files. Think of it as a centralized logging system specifically designed for backtest reports. It creates a single file for each type of markdown report, ensuring that writes are appended only and handled efficiently.

The system takes care of creating the necessary directories and handles potential errors gracefully, emitting them to a central error channel. You can also filter these reports later based on metadata like the trading symbol, strategy name, exchange, or timeframe.

To use it, you specify the type of markdown report you're generating. The class manages the underlying file writing process, including creating the file, handling potential backpressure, and ensuring writes don't take too long.  It initializes once upon creation, and offers a `dump` method to write individual report lines to the file, enriching them with important context. Finally, a `dispose` method cleanly shuts down the writing process when the adapter is no longer needed.

## Class MarkdownAdapter

The MarkdownAdapter helps manage how your markdown files are stored, offering flexibility to switch between different storage methods. Think of it as a central point where you can easily change how your markdown data is handled. It remembers which storage method you're using, so you don't have to configure it repeatedly.

You can choose between a standard folder-based approach, where each markdown dump becomes its own separate file, or a JSONL-based approach that appends data to a single file.  There's also a dummy adapter that’s useful for testing – it simply ignores any markdown data you write. Changing the storage method is simple with handy shortcuts like `useMd()` and `useJsonl()`. The adapter also ensures that only one instance of each markdown storage type exists, improving efficiency.

## Class LookupUtils

The `LookupUtils` class acts like a central log for what's currently happening in your backtesting or live trading environment. It keeps track of active backtests, live sessions, and even individual steps within a strategy. 

Think of it as a registry; whenever a backtest starts or a live session kicks off, an entry is added to this registry, and when it's finished, the entry is removed.

This registry helps the system manage resources and optimize performance. For example, it’s used to determine whether the system should pause briefly while handling incoming candle data, ensuring that things don’t get overloaded.

You don't need to create an instance of `LookupUtils` directly because it's a singleton; it's already available for use. You can add activities using `addActivity`, remove them with `removeActivity`, and get a list of all current activities with `listActivity`.  It’s important to always remove activities, especially within a `finally` block, to avoid leaving behind outdated information if something goes wrong.

## Class LoggerService

The LoggerService is designed to provide consistent logging throughout the backtest-kit framework. It automatically adds important context information to your log messages, such as the strategy name, exchange, frame, symbol, and timestamp. If you don’t provide your own logger, it defaults to a simple "no-op" logger that doesn't actually log anything.

You can customize the logging by providing your own logger implementation using the `setLogger` method.  It uses internal services to manage method and execution contexts. The framework provides methods like `log`, `debug`, `info`, and `warn` that handle the logging process with the added context.

## Class LogAdapter

This component provides a flexible way to handle logging within your backtesting framework. It acts as a central point for managing how log messages are stored, allowing you to easily switch between different storage methods like memory, persistent files, or even a dummy logger that discards all messages. The default setup uses in-memory storage, but you can easily change this to write logs to a file, which is useful for debugging and analysis.

You can use different logging levels like `log`, `debug`, `info`, `warn`, and `agent` to categorize your log messages.  The `getList` method allows you to retrieve all the logged entries, and the `clear` or `dispose` methods are essential for ensuring that any files opened for logging are properly closed when you need to switch log configurations or when your environment changes. This prevents issues like file handles being left open unexpectedly. The `useJsonl` method is particularly useful as it allows logging to a JSONL file with automatic restoration of recent logs on startup.

## Class LiveUtils

The `LiveUtils` class provides tools for running live trading strategies, simplifying interactions with the `liveCommandService`. It acts as a singleton, providing a central point for managing live trading operations.

You can start live trading for a specific symbol and strategy using the `run()` method, which generates results continuously.  If the process crashes, it automatically recovers from saved state.  Alternatively, `background()` runs trading without directly yielding results – useful for tasks like persistence or callbacks.

The class also offers functions to retrieve information about active signals and positions. This includes getting the pending signal (`getPendingSignal`), checking for signals (`hasNoPendingSignal`, `hasNoScheduledSignal`), and calculating metrics like total percentage held (`getTotalPercentHeld`) and remaining cost basis (`getRemainingCostBasis`).

For advanced control, there are methods to manipulate signals, such as canceling scheduled signals (`commitCancelScheduled`) or closing pending signals (`commitClosePending`).  You can also commit new signals to the execution pipeline (`commitCreateSignal`) or adjust trailing stops and take profits.

`LiveUtils` also provides methods for gathering statistics (`getData`, `getReport`) and generating reports that can be saved to disk (`dump`).  Finally, `list()` provides a way to view the status of all active trading instances.

## Class LiveReportService

The LiveReportService helps you keep a real-time eye on your trading strategy as it's running. It diligently records every stage of a trade – from when it's just waiting, to when a position is opened, actively trading, and finally closed. This service captures all the details of these events and saves them to a database so you can monitor and analyze performance on the fly. 

You can think of it as a dedicated log keeper, listening for signal events and automatically writing them down for review. It’s designed to prevent accidentally subscribing multiple times, ensuring it functions reliably. To stop the logging, you'll use the unsubscribe function provided when you start the service.

## Class LiveMarkdownService

The LiveMarkdownService helps you automatically generate and save reports about your live trading activity. It keeps track of everything that happens during your trades – from when a strategy is idle to when positions are opened, active, and closed.

It organizes this information into easy-to-read markdown tables, giving you detailed insights into each trade. You'll also get useful trading statistics like win rate and average profit/loss.

The service automatically saves these reports to your logs folder, making it simple to review your performance over time. You can customize which data is included in the reports and even clear old data when it's no longer needed.  It connects to your trading system to receive updates as they happen, and ensures that you don't accidentally subscribe multiple times.

## Class LiveLogicPublicService

This service acts as a public-facing interface for managing live trading, built on top of a private core. It simplifies the process of running strategies by automatically handling things like knowing which strategy and exchange are currently active – you don’t need to pass this information around explicitly.

The service continuously streams data, including signals to open and close positions, in a never-ending sequence. It's designed to be robust, meaning if the system crashes, it can recover and resume trading from where it left off. 

It keeps track of the current trading time using the system's clock to ensure real-time execution. You provide a symbol (like ‘BTC/USD’) and the service handles the rest, providing a smooth and reliable live trading experience. 

Here's a breakdown of its key components:

*   **loggerService:** Provides logging and context management.
*   **liveLogicPrivateService:** The core engine for live trading logic.
*   **exchangeConnectionService:** Handles communication with the exchange.
*   **run method:** This is your entry point to start live trading for a specific symbol.

## Class LiveLogicPrivateService

This service manages live trading operations using a clever system of asynchronous generators, allowing for efficient streaming of results. It continuously monitors market conditions, checking for signals and yielding updates only when trades are opened or closed, avoiding unnecessary data. The process operates in an endless loop, recovering from potential crashes by re-initializing the trading strategy. 

The service relies on three core components: a logger for tracking events, the strategy core for executing trading logic, and a method context service to manage the operational environment. 

The `run` method is the heart of the service, kicking off the live trading process for a specified symbol and providing a stream of trade results. This generator-based approach ensures the process runs continuously and recovers gracefully if disruptions occur.

## Class LiveCommandService

This service acts as a central point for accessing live trading capabilities within the backtest-kit framework. Think of it as a helper that makes it easy to inject dependencies and manage the various services needed for live trading. 

It includes components for logging, validating strategies and exchanges, and handling schema information.

The `validate` property provides a way to check a strategy and its associated risk settings—it remembers previous validations to save time and resources.

The core functionality is the `run` method, which starts the live trading process for a specific symbol. It continuously generates trading results (opened, closed, or cancelled) and automatically recovers from crashes to keep trading running smoothly. This method passes along information about the strategy and exchange being used.

## Class Level

The Level class helps you define dynamic thresholds, often used for things like adjusting stop-loss levels as a trade ages. It's essentially a lookup table where the key is how long a position has been open (in minutes), and the value is the threshold to apply at that age.

Think of it as a way to make your trading rules change over time.

The `levelMap` property holds this lookup table, and the `_match` and `match` methods find the appropriate threshold based on a given age.  The `_getValue` method calculates the age based on when a signal was sent and the current tick's timestamp.

The `getValue` method is convenient; it automatically pulls the necessary data from the backtest environment to determine the current age and return the corresponding threshold, so you don't have to manually calculate it within your trading strategy. This makes it very useful inside strategy lifecycle callbacks.



It's important to remember that age is calculated from the signal’s `pendingAt` time to the current tick's logical `when` time, not from real-world clock time.

## Class LauncherValidationService

The LauncherValidationService helps ensure your trading systems are set up correctly by checking the validity of launcher instances. It keeps track of registered launchers and verifies that when you try to use one, it actually exists and all its related components – like the strategy, exchange, and frame – are also valid.

Think of it as a safety net during setup, preventing errors down the line.  You register launchers with it, and it makes sure there aren’t any duplicates.

It provides a few key functions:

*   **`addLauncher`**: This is how you register a launcher with the service, preventing you from adding the same launcher twice.
*   **`validate`**:  This function checks a specific launcher to make sure everything is in order, and it only runs the check once for each launcher name, making it efficient.
*   **`list`**: If you need a complete overview, this function provides a list of all the registered launcher schemas.



The service relies on other validation services – for strategies, exchanges, and frames – to perform its checks.

## Class LauncherUtils

LauncherUtils helps you easily start and manage your backtesting or live trading setups. It takes a configuration—which includes things like the trading mode (backtest, paper, or live), the symbols you want to trade, and potentially a specific strategy, exchange, and data frame—and handles the rest. You don't need to specify everything; the framework automatically pulls in the missing pieces from its registries.

The `run` property is the main way you start a launcher. Calling `run` kicks off the trading process in the background and gives you a function to stop it later. Think of it as "fire and forget"—it starts things up without blocking your code, and it automatically warms up the trading data before launching the symbols. If something goes wrong during setup, you'll be notified through a dedicated error channel.  You can safely stop a run even if it's still setting up.

You can also use the `listen` property to get notified *before* a launcher starts. This lets you do things like register additional schema information on demand, or perform other setup tasks that rely on promises.

## Class LauncherSchemaService

The LauncherSchemaService acts as a central place to keep track of different launcher configurations. Think of it as a directory where you store information about how to run trading strategies – whether it's a backtest, a paper trading simulation, or a live trading environment. 

It makes sure the basic information about each launcher is correct when you add it. The service manages these configurations, linking them to names and keeping them organized.

You can use it to:

*   **Register** new launcher setups.  This is how you add a new way to run a strategy.
*   **Retrieve** existing setups by their names.
*   **Update** existing setups, allowing you to make small changes without replacing the entire configuration.



Essentially, it prepares the foundation for launching trading strategies and handles shallow checks to ensure the core components are in place, leaving more detailed validations for later.

## Class IntervalUtils

The `IntervalUtils` class helps you control how often certain functions are executed, especially in trading strategies that operate on time intervals. Think of it as a way to ensure a task only runs once per specific time period, like every minute or every hour.

It offers two main ways to do this: in-memory, where the information about when the function last ran is stored temporarily, and file-based, where the information is saved to a file, so it persists even if your program restarts.

The `fn` function lets you wrap a regular function for once-per-interval execution, providing control over the interval and a way to handle cases where the function might initially return nothing. The `file` function does the same for asynchronous functions, but it saves the 'fired' state to disk.

You can clean up old instances using `dispose` to free up memory, `clear` to completely reset the system, and `resetCounter` to make sure file-based instances start fresh. It's designed to be simple to use, with a single, globally accessible instance named `Interval`.

## Class HighestProfitUtils

This utility class helps you access and understand the highest profit data collected during backtesting or live trading. Think of it as a central place to get reports and statistics about which strategies performed best for specific assets. 

It uses a singleton pattern, so there's only one instance of this class available. 

You can use the `getData` method to pull the raw statistical data, such as highest profit amounts and timestamps, for a given symbol, strategy, and trading environment. 

The `getReport` method lets you create formatted markdown reports summarizing the highest profit events, making it easy to share or review results. 

Finally, the `dump` method simplifies report generation and saving—it automatically creates and saves the markdown report to a file, which is useful for archiving or sharing.

## Class HighestProfitReportService

This service, `HighestProfitReportService`, is designed to keep track of the moments when your trading strategies achieve their highest profit levels. It listens for events indicating these peak profits and records them in a special database for later analysis. 

Think of it as a diligent observer, noting down every time a strategy breaks its profit record. 

It remembers the last profit it recorded to avoid writing too many similar entries. The service keeps a close eye on the data, noting details like the timestamp, symbol traded, strategy name, exchange, frame, and backtest configuration, along with specific information about the signal that triggered the profit.

You can tell it to start watching by using the `subscribe` function. Importantly, you only need to subscribe once – trying to subscribe again simply returns the function to stop watching. When you're finished, `unsubscribe` stops the recording process.

## Class HighestProfitMarkdownService

This service is designed to automatically create and save reports detailing the highest profit performance of your trading strategies. It keeps track of data related to each strategy's performance across different symbols, exchanges, and timeframes.

You start by subscribing to a data stream, and the service will then begin collecting performance information. To stop this collection, you can unsubscribe, which also clears all the accumulated data.

Whenever new performance data arrives, the `tick` method processes it and stores it in a specific location based on the strategy, symbol, exchange and timeframe. You can retrieve accumulated statistics for a particular combination of these factors using the `getData` method.

The `getReport` method generates a formatted markdown report, useful for analysis, while `dump` writes that report directly to a file.  To really clean things up and free up memory, you can use `clear` to remove all stored data, or target specific strategy/symbol combinations to reset their data.

## Class HeatUtils

HeatUtils simplifies creating and working with portfolio heatmaps within the backtest-kit framework. It automatically gathers performance data across all your symbols for a given strategy, making it easy to analyze how different assets contribute to your overall results. 

You can retrieve the raw data with `getData`, which gives you a detailed breakdown of each symbol's performance and portfolio-level metrics. 

To produce a nicely formatted report, use `getReport` – it generates a markdown table that displays key performance indicators like total profit/loss, Sharpe ratio, and maximum drawdown, sorted by profitability. 

Finally, `dump` allows you to save these reports directly to your hard drive, creating files that you can easily share or review later. The utility is designed as a single, readily available instance for ease of use.

## Class HeatReportService

HeatReportService helps you keep track of your trading decisions and their performance by recording when signals close. It acts like a data collector, specifically focusing on closed signals and their associated profit and loss (PNL) information. Think of it as building a visual representation, or heatmap, of your trading activity across all your symbols.

It connects to your signal events, storing each closed signal’s details so you can later analyze your portfolio's overall trading patterns.  To prevent accidental duplicate data collection, it ensures that it only subscribes to signal events once.

You can start this process with `subscribe`, which will give you a way to stop it later via an `unsubscribe` function. The `tick` property handles the actual processing of the signal events, filtering to only record those signals that have closed.

## Class HeatMarkdownService

This service creates a portfolio heatmap to visualize your trading strategy's performance. It listens for closed trade signals and gathers statistics like total profit/loss, Sharpe Ratio, and maximum drawdown for each symbol and overall portfolio. You can then generate reports in Markdown format, which are useful for sharing and analysis.

The service keeps track of data independently for each exchange, timeframe, and backtest mode, ensuring that your live and historical data don't interfere with each other. It handles potential mathematical errors gracefully, ensuring the report is always accurate.

You can subscribe to receive tick events to update the heatmap data, and when you're finished, you can unsubscribe to stop receiving updates. The `dump` method allows you to easily save the generated heatmap report as a Markdown file. Finally, you can clear the accumulated data for specific exchanges/timeframes or completely reset the heatmap to start fresh.

## Class GeneralUnexpectedError

This class, `GeneralUnexpectedError`, signals a serious problem in your code—something that *shouldn’t* happen. Think of it as the equivalent of a Java `Error` or `IllegalStateException`. It’s not meant to be caught and handled like a normal error; instead, it indicates a bug or broken assumption that needs to be fixed.

The framework doesn’t actively respond to this specific error type; it treats it like any other unexpected problem. It’s designed to clearly distinguish these critical malfunctions from anticipated situations handled by `GeneralExpectedError`.

Consider it a way to explicitly state your intent when throwing an error – indicating that a particular code path represents a broken invariant rather than a normal business condition.

This error is different from order-related errors like `OrderRejectedError` or `OrderTransientError`, which are specific to the order processing channels.  `GeneralUnexpectedError` is a general-purpose signal that should be used in your application logic, while the order-related errors are primarily for broker adapters.

To identify a `GeneralUnexpectedError` or its subclasses, use the `isGeneralUnexpectedError` static method, which checks for a unique runtime brand rather than relying on `instanceof`.  This makes it reliable even in complex module setups. The error message should provide diagnostic information for developers, not user-facing details.

## Class GeneralExpectedError

This class, `GeneralExpectedError`, is designed to help your application cleanly separate anticipated problems from genuine bugs. Think of it like the `Exception` in Java – it represents a predictable, business-related issue that your code *should* know how to handle gracefully.  The backtest-kit framework itself doesn’t react specially to this error; its purpose is to allow *your* application to distinguish between expected failures (like validation errors or preconditions not met) and unexpected malfunctions that require more serious attention.

It's distinct from the order-related error types like `OrderRejectedError` which are internal to the framework's order processing. You'll primarily use `GeneralExpectedError` within your application's layers, rather than when working directly with the broker adapters.

You can create custom subclasses of `GeneralExpectedError` to represent specific expected conditions in your domain, and the type checking will automatically recognize them. The error message you provide when creating this error is intended to be user-facing, providing clear feedback to the person triggering the action. It's identified by a special runtime 'brand' that ensures it’s recognized even if your code modules are duplicated, making it reliable across different environments. Use the `isGeneralExpectedError` or `fromError` static methods to check if an error is a `GeneralExpectedError` - avoid `instanceof` for robustness.

## Class FrameValidationService

The FrameValidationService helps you keep track of your trading timeframes and make sure they're properly set up. Think of it as a central manager for all your timeframe configurations.

It lets you register new timeframes with their specific details using `addFrame()`. Before you start trading or performing actions based on a timeframe, you can use `validate()` to confirm it's registered and valid. 

The service is designed to be efficient because it remembers the results of previous validations.  Need to see all the timeframes you've registered? `list()` gives you a handy list of them all.


## Class FrameSchemaService

The FrameSchemaService helps you keep track of your trading frames, essentially acting as a central place to store and manage their definitions. It uses a special system to ensure the frame definitions are typed correctly and safely.

You can add new frame schemas using `register`, or update existing ones with `override`.  If you need to know how frequently a frame's signals are calculated, `getEntryInterval` provides that information. `getWatchInterval` tells you how often a frame's data is re-evaluated. Finally, `get` is the way to retrieve a frame schema once it’s registered. 

The service uses a built-in validator, `validateShallow`, to make sure your frame schemas have the necessary elements before they're added.

## Class FrameCoreService

The FrameCoreService is a central piece of the backtest-kit, handling the creation of timeframes used for testing trading strategies. Think of it as the engine that provides the timeline for your backtest. It works closely with other services – the FrameConnectionService to fetch the data and the FrameValidationService to ensure the data is usable.  It's not something you'll typically interact with directly, as it’s mostly used by the backtesting logic itself, but it's essential for generating the chronological data needed to run your tests.  The `getTimeframe` method is its main function, allowing you to request a series of dates based on a specific trading symbol and timeframe name.

## Class FrameConnectionService

The FrameConnectionService acts as a central hub for managing and accessing different backtest frames. It intelligently directs requests to the correct frame implementation based on the current context. Think of it as a smart router ensuring that your trading logic operates within the intended timeframe.

This service keeps things efficient by caching frequently used frames, preventing redundant creation. This memoization feature significantly speeds up the process, especially when dealing with multiple frames.

It also provides a way to clear the cached frames, which is essential for ensuring that your backtests always use the most up-to-date timeframe data – preventing stale results.  The `getTimeframe` function is your go-to for retrieving the start and end dates for a specific symbol and frame, allowing you to define the precise period your strategy will be tested against. When running in live mode, no frame constraints are applied.

## Class ExchangeValidationService

The ExchangeValidationService helps keep track of your trading exchanges and makes sure they're properly set up before you start trading. It’s like a central registry where you can register new exchanges and check if they’re valid. 

You can add exchanges using `addExchange`, and then use `validate` to confirm an exchange exists before you attempt to use it in your trading logic. To see what exchanges you've registered, the `list` function provides a straightforward way to get a list of them. The service also remembers its validation results to speed things up.

## Class ExchangeUtils

The `ExchangeUtils` class is designed to make working with different cryptocurrency exchanges easier and more consistent within the backtest-kit framework. Think of it as a helpful assistant for common exchange-related tasks.

It uses a special pattern to ensure each exchange you're working with has its own dedicated setup, preventing conflicts.

You can use it to retrieve historical price data (candles), calculate average prices, and get the most recent closing price for a specific trading pair.  It automatically handles the complexities of calculating the correct date range for historical data.

It also helps you format trade quantities and prices to match the precise rules of each exchange, ensuring your orders are valid.

Need the order book or aggregated trade data? `ExchangeUtils` handles fetching that too, simplifying the process. 

Finally, for more advanced scenarios, you can fetch raw candle data, allowing you to specify exact date ranges and limits. It also includes protection against look-ahead bias during backtesting, making your results more reliable.

## Class ExchangeSchemaService

The ExchangeSchemaService helps you keep track of different cryptocurrency exchange configurations in a reliable and organized way. Think of it as a central place to store and manage how your backtesting system interacts with various exchanges.

It uses a special registry to ensure that the information you store for each exchange is consistent and in the right format. You can add new exchange configurations using `addExchange()`, and then easily find them again by their name using `get()`. 

Before adding an exchange, the service performs a quick check (`validateShallow`) to make sure all the necessary information is present.  You can also update existing exchange configurations (`override`) with just the information that has changed. The `register` function is the key to adding new exchange schemas to the system.

## Class ExchangeCoreService

ExchangeCoreService acts as a central hub for all exchange-related operations within the backtest-kit framework. It essentially combines connection to the exchange with the ability to inject crucial information like the trading symbol, the specific point in time, and whether it's a backtest scenario. This allows the exchange to operate with the right context.

Several core functions are provided, including retrieving historical and future candle data (for backtesting), calculating average prices, and getting order book information. There are also utilities for formatting price and quantity values, making sure they are presented correctly within the specified trading context.  A validation process ensures the exchange configuration is correct and avoids repetitive checks. These functions all work together to simulate trading activity, providing the necessary data for backtesting and potentially live trading strategies.

## Class ExchangeConnectionService

The `ExchangeConnectionService` acts as a central hub for interacting with different cryptocurrency exchanges. It intelligently routes your requests—like fetching candles, order books, or average prices—to the correct exchange based on the currently configured exchange name. To make things efficient, it remembers (caches) the connection to each exchange so it doesn't have to recreate it every time.

This service handles a wide range of operations, adjusting its behavior depending on whether you're running a backtest or live trading. For example, when calculating the average price, it uses real-time data from the exchange in live mode, and calculates a volume-weighted average price (VWAP) based on historical candle data during a backtest.

It also ensures that prices and quantities are formatted correctly according to the rules of each specific exchange, which is crucial for placing valid orders. You can retrieve historical candles, get the next batch of candles relative to a specific time, and access aggregated trade data, all managed through this unified service. The system provides logging for all exchange operations, which helps with debugging and monitoring.

## Class DumpAdapter

The `DumpAdapter` acts as a central point for saving different kinds of data—like agent messages, records, tables, and errors—during a backtesting process. It's designed to be flexible, allowing you to choose where this data is stored. By default, it saves data as Markdown files, but you can easily switch to storing the data in memory, discarding it entirely, or using a custom storage solution.

Before using any of the data-saving functions like `dumpAgentAnswer` or `dumpTable`, you need to "enable" the adapter, which connects it to the signal lifecycle events. Conversely, when you're done, you can "disable" it. 

The adapter keeps track of instances for each signal and bucket to prevent it from accumulating stale data. If you change your working directory, it’s helpful to clear the cache to create new instances.

You can change how data is stored using methods like `useMarkdown`, `useMemory`, `useDummy`, or `useDumpAdapter` to inject your own storage mechanism.

## Class DictionaryLiveAdapter

This component provides a flexible way to manage dictionaries, which are essentially key-value stores, within your trading system. It uses a design pattern that lets you easily swap out the underlying storage mechanism – whether that's in-memory, file-based persistence, or even a dummy adapter for testing.

You can choose between different storage options: a default file-system backed store that survives restarts, an in-memory option for quick testing, a dummy adapter that ignores data, or you can even plug in your own custom dictionary implementation. It keeps track of these dictionaries based on a signal ID and a dictionary name.

The adapter automatically handles caching these dictionaries and cleans them up when a signal is closed or cancelled, preventing memory leaks.  You have methods for reading, writing, deleting, and checking for entries, as well as retrieving keys, values, and entries. There are also methods to get the number of entries within a dictionary. Convenient functions allow you to easily switch between the different storage backends.

## Class DictionaryBacktestAdapter

This component, the DictionaryBacktestAdapter, provides a flexible way to manage and store data during backtesting. Think of it as a central hub for keeping track of information related to your trading signals. It uses an adapter pattern, which means you can easily swap out different storage methods without changing the core backtesting logic.

By default, it uses an in-memory storage – meaning data is lost when the backtest ends – but you have options! You can switch to storing data on disk for persistence, use a dummy adapter to effectively ignore data writes (useful for testing), or even bring in your own custom storage solution.

The adapter keeps track of data using memoization, meaning it caches instances to improve performance. When a signal is cancelled, the `disposeSignal` method clears out these cached instances to free up memory.

You interact with the adapter using methods like `get`, `set`, `has`, `delete`, and `clear` to read, write, check for, remove, and wipe data, respectively. You can also retrieve lists of keys, values, entries, or the number of entries currently stored, all while respecting look-ahead guarding to ensure accurate backtest results. Convenient shortcuts like `useLocal`, `usePersist`, `useDummy`, and `useDictionaryAdapter` are available to easily switch between different storage backends.

## Class Dictionary

This component provides a way to store data related to signals within your trading strategies, similar to a JavaScript Map. However, it’s designed specifically for backtesting and live trading environments, ensuring data consistency and preventing issues related to looking ahead in time.

Before you can use it, you must explicitly enable the dictionary using `enable()`. This subscription mechanism automatically cleans up instances when a signal is finished, preventing problems from stale data.  You can also disable it with `disable()`, and calling this method multiple times is safe.

To interact with the dictionary, you use methods like `get`, `set`, `has`, `delete`, `clear`, `keys`, `values`, `entries`, and `size`. These methods retrieve data for the currently active signal, retrieving the necessary context automatically.  You don't need to pass any context arguments; the framework handles it for you.

The dictionary enforces look-ahead bias protection.  Data written to the dictionary is timestamped, ensuring that later reads cannot see data that hasn't yet occurred. This means data is visible only after its timestamp has passed. A restart of a backtest will also clear live-written entries to ensure consistency.  

The `_get`, `_set`, `_has`, `_delete`, `_clear`, `_keys`, `_values`, `_entries`, and `_size` methods are primarily intended for internal use and route requests to the appropriate backtest or live environment.

## Class CronUtils

The `CronUtils` class provides a way to schedule tasks that run at specific intervals related to the virtual time used in backtesting. It’s designed to ensure that even when multiple backtests are running in parallel, these scheduled tasks are executed only once at the correct time, preventing issues where tasks might run multiple times concurrently.

Think of it as a reliable alarm clock for your backtests, making sure things happen at the right moments without any overlap.

Here's a breakdown of how it works:

*   **Registration:** You register tasks (called "entries") with a name and an interval. The system keeps track of these entries.
*   **Coordination:** When a scheduled time arrives, the system uses a "promise" mechanism to coordinate across parallel backtests. Only one handler runs at a time, even if multiple backtests hit the same time.
*   **Watermarking:** A watermark system ensures that tasks fire when they *should* fire, even if virtual time jumps around. It avoids tasks getting skipped due to time jumps.
*   **Garbage Collection:** The system automatically cleans up old entries and fire-once marks to keep things tidy.
*   **Lifecycle Integration:** The `enable` and `disable` methods allow the `CronUtils` to automatically integrate with the backtesting engine, so tasks fire without you having to manually manage the timing.  `dispose` provides a way to completely reset the system.

In essence, `CronUtils` handles the complexities of timing and coordination for your backtesting tasks, allowing you to focus on the logic of those tasks themselves.

## Class ConstantUtils

This class provides a set of useful constants designed to help manage your trading strategies, specifically regarding take-profit and stop-loss levels. These constants are calculated using a method based on the Kelly Criterion, which incorporates an approach to reduce risk over time. They represent percentages of the total distance to your ultimate take-profit or stop-loss target, allowing for a staged exit from your positions. 

For example, `TP_LEVEL1` triggers when the price moves 30% towards your target profit, `TP_LEVEL2` at 60%, and `TP_LEVEL3` at 90%, letting you lock in profits incrementally. Similarly, `SL_LEVEL1` and `SL_LEVEL2` offer levels to reduce exposure or exit completely if the market moves against you. Using these constants helps automate your profit-taking and risk management based on a statistically informed approach.

## Class ConfigValidationService

The ConfigValidationService is designed to double-check your trading configuration settings, making sure everything adds up mathematically and avoids potential pitfalls. It's like having a safety net to prevent mistakes that could lead to unprofitable trades.

This service specifically focuses on verifying things like slippage and fee percentages to ensure they aren't negative, and that your take-profit distance is set adequately to cover those costs. It also makes sure that ranges for parameters like stop-loss distances are logically consistent and that time-related settings are valid positive numbers. Finally, it confirms that your candle data request settings are reasonable to avoid errors. 

It uses a `loggerService` to report any issues it finds during validation. The core function is the `validate` method, which performs all these checks at once.

## Class ColumnValidationService

The ColumnValidationService helps keep your column configurations clean and consistent. It acts as a safety net, making sure your column definitions are set up correctly and won't cause problems later. 

It checks several key aspects, including:

*   Ensuring every column has the essential properties like a unique key, descriptive label, formatting instructions, and visibility settings.
*   Confirming that each key is unique within its group of columns.
*   Verifying that the formatting and visibility instructions are actually functions that can be executed.
*   Making sure the key and label are text strings and aren't empty.

Essentially, it’s designed to prevent errors by catching potential issues early on in the column configuration process.

## Class ClientSweep

ClientSweep is a powerful tool designed to help you discover the best settings for your trading strategies. It efficiently evaluates numerous trading ideas against a range of market conditions, without needing to re-run full backtests for each scenario. Think of it as a way to quickly screen and rank your ideas, focusing on individual strategy performance in isolation – it doesn’t factor in complex interactions between different strategies.

The process involves simulating each idea’s performance forward in time, building a profile of its behavior, and then systematically testing it across various parameter combinations. A crucial part is the automated author ban list, which identifies and excludes underperforming authors to improve overall results. The final rankings are based on common metrics like Sharpe ratio, Sortino ratio, and overall profit.

Importantly, ClientSweep provides callbacks at each stage of the process, allowing you to monitor progress and gain insights.  Remember, it’s a screening tool; the results need further validation with a full backtest engine to confirm the effectiveness of the chosen parameters in a realistic setting. Each run is independent and doesn't rely on prior states.



The `run` method is the primary way to use ClientSweep. You feed it a symbol and an array of trading ideas, and it will generate a `ISweepResult` containing the ranked parameters and other information. It filters ideas, builds performance profiles, trains the author ban list, evaluates grid points, ranks them, and delivers a comprehensive result, all while emitting callback events for monitoring.

## Class ClientSizing

This component, called ClientSizing, helps determine how much of your capital to use for each trade. It's designed to be flexible, allowing you to choose from several sizing methods like fixed percentages, the Kelly Criterion, or using Average True Range (ATR). You can also set limits on how much you're willing to risk in each trade, both in terms of absolute position size and as a percentage of your total capital.

The ClientSizing component is configured with parameters that define the sizing method and constraints.  The `calculate` method is the core of this component. When you provide it with the necessary data (like the amount you're willing to risk), it figures out the optimal position size based on your chosen method and any limits you've set.


## Class ClientRisk

This component handles risk management for your trading strategies, preventing them from exceeding defined limits. Think of it as a safety net that ensures your portfolio stays within acceptable boundaries. It's designed to work across multiple strategies, allowing for a holistic view of risk.

The `ClientRisk` object keeps track of open positions across all strategies. It's like a central logbook that everyone can see, but no one can alter without permission.

**How it works:**

*   **Constructor:**  You set up the risk rules when you create the `ClientRisk` object.
*   **Active Positions:** This keeps a running list of all currently open trades, identifying them using a unique code combining the strategy, exchange, and symbol.
*   **`checkSignal`:** This is the core function - it evaluates each potential trade (signal) to see if it's safe to execute based on your pre-defined rules. It can also run custom validations.
*   **`checkSignalAndReserve`:** This is a more robust version of `checkSignal`. It not only checks the signal, but also *reserves* a spot in the active position map. This is crucial for preventing multiple strategies from simultaneously trying to open positions and exceeding limits.
*   **`addSignal`:** When a trade is successfully opened, this method registers it in the central logbook.
*   **`removeSignal`:** When a trade is closed, this method removes it from the logbook.

**Important Considerations:**

*   `checkSignalAndReserve` requires you to be meticulous. If a trade is checked and reserved, you *must* either open it (`addSignal`) or cancel it (`removeSignal`). Failing to do so can lead to errors in the risk tracking system.
*   The `waitForInit` property is used to initialize the active positions from a persistent store. The `_updatePositions` method handles saving this information to disk. These functions are skipped during backtesting to enhance performance.

## Class ClientFrame

This component, called ClientFrame, is responsible for creating the timeline of data that your backtesting process will use. Think of it as building the calendar for your historical trades. It efficiently generates arrays of timestamps, ensuring that it doesn't recreate the same timeline multiple times by using a caching system.  You can adjust the spacing between these timestamps, ranging from one minute to one day, to match the granularity of your data.

ClientFrame also lets you add custom checks and logging during the timeline creation process. It works closely with the backtesting engine to move through historical periods, providing a structured and optimized way to analyze past performance. 

The `getTimeframe` property is the key function – it's what you call to actually generate the timeline for a specific asset, and it remembers the result so it doesn't have to rebuild it every time.

## Class ClientExchange

The `ClientExchange` acts as a bridge to connect your backtesting environment with real exchange data. It provides several key functions for retrieving historical and future market data, crucial for accurate simulations. You can fetch historical candles by looking backward from a specific point in time, or look forward to get candles needed for signal generation during a backtest.

It also calculates the Volume Weighted Average Price (VWAP) based on recent trades, helping to understand price trends. You can get the last closing price for a given interval, and importantly, it formats trade quantities and prices according to the specific rules of each exchange. 

For more flexible data retrieval, `getRawCandles` allows you to specify start and end dates, or just a limit for how much data to pull, all while preventing any potential look-ahead bias.  You can also retrieve order book data and aggregated trades, which are essential for more sophisticated backtesting strategies. All these functions are designed for efficiency and to avoid accidentally using future data in your historical simulations.

## Class ClientAction

The `ClientAction` component is the central piece for integrating custom actions into your backtesting or live trading strategies. Think of it as a messenger that delivers specific events to your custom action handler. It manages the lifecycle of that handler, making sure it's initialized only once and cleaned up properly when it's no longer needed.

You can use this to extend your strategies with things like:

*   **Connecting to external services:** Send notifications to Telegram, Discord, or email.
*   **Custom Analytics:** Log events, track performance metrics, and build dashboards.
*   **State Management:** Integrate with libraries like Redux or MobX to handle strategy data.

The `ClientAction` component provides several methods to handle different types of events, such as signal events (from backtest or live trading), breakeven and profit/loss notifications, and scheduled events. These events are routed to your action handler, allowing you to build complex and customized trading logic.  There are also specific event types for managing pending orders and risk validations. It's designed to be event-driven and allows for manual wiring of event callbacks to drive external exchanges.

## Class CacheUtils

CacheUtils helps you easily cache the results of your functions, especially those used in trading strategies, to speed things up. Think of it as a way to avoid recalculating the same values over and over again.

It provides a single, easy-to-use object with a few key methods. The `fn` method is your go-to for caching regular functions; you tell it the timeframe (like a 5-minute candle) and a key to identify the specific data being cached.  The `file` method does something similar but stores the cached results in files on your disk, which is great for longer-term persistence and larger datasets.

If you need to completely clear the cache for a function – perhaps because your environment has changed – you can use `dispose`.  You can also clear *everything* the cache is holding with `clear` or reset the file index counter with `resetCounter`.  This is particularly helpful when your project's working directory shifts between strategy runs.

## Class BudgetReportService

The BudgetReportService keeps track of budget-related transactions and saves them to a report database. It essentially listens for changes in your budget, like deposits, withdrawals, or adjustments, and records these events for later analysis.

Think of it as a detailed logbook for your budget activity.

The service uses a "loggerService" and a "tick" to manage these records, writing them out as JSON files. You can subscribe to start this logging process, and a clever feature ensures you don’t accidentally subscribe multiple times – it remembers your subscription and provides a single way to stop it. To stop the logging, simply use the "unsubscribe" function. This function cleanly disconnects the service from monitoring your budget.

## Class BudgetRejectedError

This error signals that a budget-related action, like reserving funds or withdrawing assets, has been denied. It happens when you try to do something with a budget that goes beyond its available resources. Importantly, the system keeps a record of this rejection in the budget's history, so you'll always know why an action failed.

The strategy using the budget is responsible for handling these rejections, usually by skipping the trade for that particular moment.

To reliably identify this specific error type, use the provided `isBudgetRejectedError` function – don't rely on `instanceof` because it doesn’t work correctly across different versions of the code. The error is thrown only when a specific setting is enabled; otherwise, it silently returns `false` and leaves a record in the history. 

You can create a new `BudgetRejectedError` from another error object using `fromError`.

## Class BudgetMissingError

This error pops up when you're trying to use the budget system—like checking balances or running reports—but a necessary record hasn't been created yet. It happens specifically when the system attempts to create this record but doesn’t have the initial capital information needed.

Think of it like this: the system needs to know how much money to start with when creating a budget record. If it doesn't have that information, it won’t create the record, and this error is thrown.

You'll typically see this when setting up your strategy—the first call to budget operations needs to provide the initial capital.  Later calls, or other parts of your system, won’t be able to fix the record, so it’s better to catch this error and make sure the initial capital is provided.

To reliably identify this specific error, use the `isBudgetMissingError` function provided, rather than `instanceof`. This method works even if you're using multiple copies of the library, which can happen with certain build setups.  There's also a helpful `fromError` function to create a `BudgetMissingError` from a generic error object, ensuring consistent error handling.

## Class BudgetMarkdownService

The BudgetMarkdownService helps you create and save reports detailing your budget performance. It keeps track of data related to your trading strategies, exchanges, timeframes, and backtesting runs.

You can subscribe to receive updates as budget information becomes available, though it prevents multiple subscriptions to avoid unnecessary overhead.  Unsubscribing completely stops the service and clears all stored data.

Each time new budget information arrives, the service organizes it and stores it for later reporting. You can request specific data, generate complete markdown reports, or save those reports directly to a file. The service uses a standardized naming convention for these saved report files.

Finally, the service allows you to clear accumulated data, either for a specific set of parameters (strategy, exchange, timeframe, etc.) or to wipe everything clean.

## Class BudgetLiveAdapter

The BudgetLiveAdapter lets you manage your trading budget with different storage options, providing flexibility for various scenarios. It’s designed to be easily swapped out, allowing you to choose between an in-memory budget (great for testing), a persistent file-based budget (good for saving your progress), a dummy budget that ignores all changes (useful for development), or even create your own custom budget adapter.

It keeps track of your budget state, retrieving it based on a given time and updating it with actions you dispatch. The `useLocal`, `usePersist`, and `useDummy` functions let you quickly switch between these storage methods. If your working directory changes, remember to call `clear` to refresh the budget instance and avoid potential issues.

## Class BudgetBacktestAdapter

The BudgetBacktestAdapter provides a flexible way to manage budgets during backtesting, allowing you to easily swap out different storage methods. It uses an adapter pattern, meaning you can choose how your budget data is handled without changing the core backtesting logic. 

By default, it uses an in-memory storage, which is fast but loses data when the process ends. You can switch to a file-based storage for persistence or a dummy adapter for testing purposes.  The adapter keeps track of budget data using memoized instances, which helps optimize performance, but it’s important to clear this cache periodically, especially when the working directory changes. 

You have simple methods to select the storage type, like `useLocal`, `usePersist`, and `useDummy`, or create your own custom adapter. The `getState` method retrieves the budget state up to a specific time, while `setState` inserts new budget actions into the record.

## Class Budget

The `Budget` class manages the financial state of a trading strategy during a backtest or live run. It acts as a shared record of all financial transactions for each symbol, keeping a journal of actions at the precise logical time of those actions. This ensures that each symbol's financial history is accurate and consistent, even when symbols are processed at different rates.

Think of it as a shared ledger that every trading symbol uses to track its financial movements. This ledger isn't tied to a specific signal, making it usable from both callbacks and when directly accessing signals.

Crucially, the budget maintains strict order: past actions are never overwritten, and future events can't influence the past, ensuring a stable record.  The journal is ordered to guarantee consistency across different Node interleavings of symbols. It also ensures that funds are available when needed, even across different timeframes. Any overdrafts are recorded and surfaced, preventing hidden issues.

To use the `Budget`, you must explicitly enable it with `Budget.enable()`, just like `State`. Data emitted by the budget – like transaction history – is available through report generation, markdown output, and user-defined listeners.

The `Budget` class provides methods for reserving, releasing, depositing, and withdrawing funds, all managed within the context of the strategy’s execution. The `getBalance`, `getFree`, and `getHistory` methods allow you to query the budget's state.  Remember that reserved funds can be refused if there isn't sufficient free balance, with options for either returning `false` or throwing an error.


## Class BrokerBase

This class acts as a base for creating adapters that connect your trading strategy to different exchanges or brokers. Think of it as a blueprint for how your strategy communicates with a real-world trading platform.

It provides default behaviors for common actions like placing orders, updating stop-loss levels, and tracking positions. You'll typically extend this class to create your own custom broker adapter tailored to the specific exchange you want to use.

**Here’s a breakdown of what you can do with it:**

*   **Initialization:** The `waitForInit()` method is your chance to set up the connection to the exchange (log in, get API keys, etc.) before trading begins. It's asynchronous, so it can handle more complex setup processes.
*   **Order Management:**  Methods like `onOrderOpenCommit` (for opening positions), `onOrderCloseCommit` (for closing positions), and others let you control how orders are placed and managed on the exchange. The default implementations simply log events, but you'll override them to perform the actual exchange interactions.
*   **Event Handling:**  Several methods (like `onSignalActivePing` and `onSignalSchedulePing`) provide a way to monitor the state of your positions and resting orders on the exchange, allowing you to react to changes.
*   **Notifications:** You can easily integrate notifications (like sending alerts via Telegram or email) within these methods.
*   **Logging:** All actions are automatically logged, which is helpful for debugging and monitoring.

Essentially, this class simplifies the process of creating custom broker integrations by providing a solid foundation and handling the more tedious aspects of exchange communication. You focus on the logic for your specific exchange, while this class handles the basic plumbing.


## Class BrokerAdapter

The `BrokerAdapter` acts as a gatekeeper for communication with your brokerage. It intercepts order-related actions before they affect the core trading logic. During backtesting, these actions are skipped entirely, ensuring that your historical data isn't altered. In live trading, the adapter forwards these actions to your registered brokerage.

Think of it as a safety net and a translator between your trading strategy and the brokerage API.

Here's a breakdown of what it handles:

*   **Order Events:** It manages signals like opening and closing orders (`commitOrderOpen`, `commitOrderClose`), and also handles order checks (`commitOrderCheck`, `commitActivePing`, `commitSchedulePing`, `commitIdlePing`).  These are often handled automatically based on your strategy's activity.
*   **Scheduled Actions:**  It deals with scheduled orders and cancellations (`commitScheduleOpen`, `commitScheduleCancelled`), with specific notes about potential timing discrepancies with the exchange's actual order processing.
*   **Profit/Loss Adjustments:** It intercepts actions like partial profit taking, partial loss adjustments, and trailing stops (`commitPartialProfit`, `commitPartialLoss`, `commitTrailingStop`, `commitTrailingTake`, `commitBreakeven`), giving you a chance to validate or modify them before they're applied.
*   **Averaging Strategies:** It handles the nuances of averaging strategies (`commitAverageBuy`).
*   **Registration & Activation:** You need to register your broker adapter using `useBrokerAdapter` and then activate it with `enable`.  The `enable` call sets up automatic signal routing, and `disable` cleans everything up. `clear` is used to reset the broker instance when configurations change.

Essentially, the `BrokerAdapter` provides a controlled and safe way to interact with your brokerage, separating the core trading logic from the brokerage-specific implementation.

## Class BreakevenUtils

This class is like a helpful assistant for understanding your breakeven protection performance. It provides easy ways to access and review data related to breakeven events, offering both statistical summaries and detailed reports. 

You can use it to get overall statistics like the total number of breakeven events that have occurred. It can also generate nicely formatted markdown reports that show a table of individual breakeven events, including details such as the symbol, strategy name, signal ID, position, entry and breakeven prices, and timestamps.

Finally, this class lets you save those reports directly to a file on your computer, making it simple to share your results or keep a record of your trading activity. The reports are automatically named with the symbol and strategy name for easy organization.

## Class BreakevenReportService

The BreakevenReportService helps you keep track of when your trading signals reach the breakeven point. It’s designed to automatically log these "breakeven" moments, including all the details about the signal that triggered it, into a database.

Think of it as a recorder for your trading progress – it catches those important milestones. You can subscribe to receive these breakeven events and easily unsubscribe when you don’t need it anymore, ensuring you don't accidentally subscribe multiple times. The service uses a logger to provide debug information and a system to ensure data is persistently stored.

## Class BreakevenMarkdownService

This service automatically creates and saves reports detailing breakeven events for your trading strategies. It listens for breakeven signals and organizes them by symbol and strategy, then generates easy-to-read markdown tables summarizing the information. You can request overall statistics or generate reports for specific symbol-strategy combinations. The service also handles saving these reports to disk in a structured directory, making it simple to review and analyze your trading performance. Clearing the data is possible both for specific combinations or to reset everything.

## Class BreakevenGlobalService

The BreakevenGlobalService acts as a central hub for managing breakeven calculations within the trading system. It’s designed to be injected into the core trading logic, streamlining how breakeven information is handled and providing a single point for monitoring.

Think of it as a middleman: it receives requests related to breakeven, logs these requests for tracking purposes, and then passes them on to a dedicated connection service that actually performs the calculations. This approach makes it easy to keep an eye on breakeven activity and ensures consistency across the system.

Several services are injected into this component, allowing it to validate various aspects like strategy and risk configurations before proceeding. The `check` and `clear` functions are key; `check` determines if a breakeven trigger should occur, while `clear` resets the breakeven state when a trade closes. Validation is also handled to ensure resources exist before acting upon them.

## Class BreakevenConnectionService

The BreakevenConnectionService helps track when trades reach their breakeven point. It's like a central manager for keeping tabs on individual trades.

It avoids creating unnecessary tracking objects by remembering (memoizing) them based on the signal ID and whether it's a backtest or live trade.  Think of it as a smart cache.

When you need to check if a trade has hit breakeven or clear its tracking when it closes, this service handles the details.  It's injected into other parts of the system and makes sure the right tracking information is available.

It ensures that each signal gets its own breakeven tracker, configures those trackers with important settings, and cleans them up when they’re no longer needed, preventing resource leaks.  The service also sends out notifications when breakeven conditions are met.

## Class BacktestUtils

This class, `BacktestUtils`, offers handy tools to run backtests and get information about them. It acts as a central point for backtesting operations, making it easy to execute tests and retrieve data.

You can kick off a backtest using the `run` method, which processes data and generates results. If you just need to run a test in the background without checking the results, `background` is a quick way to do it.

Need to know about a pending signal or how much of a position is still open?  Methods like `getPendingSignal`, `getTotalPercentHeld`, and `getRemainingCostBasis` can provide that info. There are also functions to check if a signal is pending or scheduled (`hasNoPendingSignal`, `hasNoScheduledSignal`).

The class offers several ways to interact with ongoing backtests, including functions to adjust the stop-loss or take-profit levels (`commitTrailingStop`, `commitTrailingTake`), record dividends (`commitDividend`), and even activate scheduled signals early (`commitActivateScheduled`). It also provides ways to access and report on backtest statistics. `getReport` and `dump` can create markdown reports, while `list` shows you the status of all active backtests.



The `_getInstance` property ensures that each symbol-strategy combination gets its own isolated backtest instance.

## Class BacktestReportService

The BacktestReportService helps you keep a detailed record of what’s happening during your backtesting runs. It acts like a data logger, capturing every signal lifecycle event – from when a signal is idle to when it's opened, active, or closed. 

Think of it as a way to track your strategy’s decisions over time, allowing you to analyze its performance and pinpoint any issues.

The service listens for these signal events and writes them to a SQLite database, including all the important details. To use it, you subscribe to receive these events, and you can later unsubscribe when you no longer need to log them. It's designed to prevent accidental duplicate subscriptions, making sure your logging stays clean and efficient.

## Class BacktestMarkdownService

The BacktestMarkdownService helps you automatically create and save reports about your backtesting results. It works by listening for trading signals during a backtest and carefully keeping track of each closed trade. It then organizes this information into nicely formatted Markdown tables, which are saved as files in the logs/backtest directory, making it easy to review your strategy's performance.

You can think of it as a reporter that quietly gathers data as your backtest runs. It doesn't deal with opening trades, only closed ones. 

The service uses a clever storage system to keep data separate for each symbol, strategy, exchange, timeframe, and backtest run.  This ensures that reports are isolated and don't interfere with each other.

You can request specific data or reports for particular symbol/strategy combinations, or clear all the accumulated data when you’re finished. It also provides a way to subscribe to and unsubscribe from the backtest events to control when it's actively gathering data.

## Class BacktestLogicPublicService

This service helps you run backtests in a straightforward way. It automatically manages the context needed by your strategies, such as the strategy name, exchange, and frame, so you don't have to pass it around explicitly.

It relies on another internal service to do the actual backtesting work.

You’ll find helpful utilities for managing time, frame schemas, and connecting to exchanges within this service as well.

The core function, `run`, is how you initiate a backtest. It takes a symbol and context, and then streams the results – signals indicating when to open, close, or cancel positions – as a generator. This simplifies the process of working through the backtest data and observing the strategy's performance.

## Class BacktestLogicPrivateService

The `BacktestLogicPrivateService` is designed to efficiently manage and execute backtesting processes. It works by pulling timeframe data, then processing each timeframe one by one, using an asynchronous generator to deliver results as they become available. This streaming approach avoids building up large arrays, which makes it memory-friendly.

When a trading signal opens, the service fetches the necessary candle data and performs the backtesting logic. It then skips ahead to the point where the signal closes before yielding the result.  You can even stop the backtest early by interrupting the generator. 

A special feature, enabled by `CC_BACKTEST_LOCKSTEP`, ensures that parallel backtests stay synchronized, preventing discrepancies in their timelines.

The service relies on several other services to function, including `StrategyCoreService`, `ExchangeCoreService`, and `FrameSchemaService`. It also includes a `handoff` mechanism for synchronization during candle replay.

Finally, the `run` method is the core entry point, starting the backtest for a specific symbol and providing results through the asynchronous generator.

## Class BacktestCommandService

This service acts as a central point for interacting with the backtesting capabilities of the framework. Think of it as a helper that makes it easier to inject dependencies and manage the overall backtesting process. It bundles together several other services responsible for things like validating your trading strategy, checking risk configurations, and validating exchanges and frames used in the backtest.

The `validate` property provides a way to check if your strategy and its related settings are properly configured before you even start the backtest, which helps catch errors early. 

The core functionality lies within the `run` method. It's used to actually initiate the backtest for a given financial instrument (symbol), providing details about the strategy, exchange, and frame to use during the simulation.  The `run` method returns a sequence of results, showing the outcomes of each tick (small time interval) within the backtest, such as trades being scheduled, opened, closed, or cancelled.

## Class ActionValidationService

The ActionValidationService helps keep track of your trading actions and makes sure they’re all set up correctly. It’s like a central organizer for your action handlers, ensuring you don't try to use ones that don't exist.

You can register new actions using `addAction`, providing a name and a schema. The `validate` function is your go-to for double-checking that a specific action is properly configured before it's used, preventing errors down the line. To improve speed, the validation results are remembered so they don’t have to be recalculated repeatedly.  Finally, `list` allows you to see all of the actions you’ve registered.

## Class ActionSchemaService

This service is responsible for keeping track of all your action schemas, which define how your trading strategies interact with the system. It ensures everything is set up correctly and uses TypeScript's type system to prevent errors.

It's like a central catalog where you register your action schemas, validates they’re structured properly, and retrieves them when needed. 
You can register a new action schema with a unique key. It makes sure your action handlers only use approved public methods. 

If you need to make small changes to an existing action schema, the override function lets you update parts of it without having to re-register everything from scratch. You can also get a complete action schema by its key when you need it.

## Class ActionProxy

The `ActionProxy` acts as a safety net when running user-defined code within the trading system. It essentially wraps any action handlers you provide, ensuring that errors in your code don't crash the entire backtest or live trading process. 

Think of it as a secure container for your actions. If something goes wrong in your action's code, the `ActionProxy` catches it, logs the error, and keeps the system running smoothly—it won’t break the backtest.

It uses a factory pattern, so you create instances through `fromInstance`. It handles all the key lifecycle events: initialization (`init`), signal generation (`signal`, `signalLive`, `signalBacktest`), profit/loss updates (`breakevenAvailable`, `partialProfitAvailable`, `partialLossAvailable`), scheduled tasks (`pingScheduled`, `scheduleEvent`, `pendingEvent`, `pingActive`, `pingIdle`), and cleanup (`dispose`).

Certain crucial methods like `orderSync` and `orderCheck` are intentionally *not* wrapped, allowing errors to propagate where they are handled elsewhere in the system. This allows for specific error handling in certain situations, unlike the other action methods. The `params` property holds information related to the current action, and `_target` holds the user-provided implementation that it's wrapping.

## Class ActionCoreService

The `ActionCoreService` is a central component that manages how actions are handled within your trading strategies. Think of it as a dispatcher that takes signals and events and sends them to the appropriate actions defined in your strategy's configuration.

It's responsible for ensuring everything is set up correctly before execution, including validating the strategy's context, associated actions, and risks.  The service retrieves the list of actions from the strategy schema, then sequentially invokes handlers associated with each action. This process is repeated for events like signal arrivals, breakeven notifications, and disposal.

Here's a breakdown of what each method does:

*   **`initFn`**: Initializes each action by loading any persisted state.
*   **`signal`, `signalLive`, `signalBacktest`**: Delivers incoming market signals to the strategy's actions, distinguishing between live and backtesting environments.
*   **`breakevenAvailable`, `partialProfitAvailable`, `partialLossAvailable`**: Passes these specific contract-related events to relevant actions.
*   **`pingScheduled`, `scheduleEvent`, `pendingEvent`, `pingActive`, `pingIdle`**: Handles various scheduled and ping-related events within the strategy.
*   **`riskRejection`**: Informs actions about situations where a signal fails risk validation.
*   **`orderSync`, `orderCheck`**:  Synchronizes order-related actions across all actions. These have stricter error handling.
*   **`dispose`**: Cleans up resources when a strategy finishes execution, invoking a "dispose" handler on each action.
*   **`validate`**: Performs a one-time validation of strategy context and configurations, caching results for efficiency.
*   **`clear`**: Clears cached action data, either for a specific action or globally.

The service utilizes various helper services for tasks like logging, action connection, validation, and schema retrieval.

## Class ActionConnectionService

The ActionConnectionService acts as a central hub for directing different action requests to the correct handler within your backtesting or live trading environment. It ensures that each action is routed to the appropriate `ClientAction` instance, keeping things organized and efficient.

This service cleverly remembers which `ClientAction` instances it has already created using a technique called memoization. This means it avoids recreating the same action handler repeatedly, significantly speeding up operations, especially when dealing with multiple strategies or frames.

To make things even more specific, the cache is keyed by the action's name, the strategy's name, the exchange used, and the frame it belongs to. This allows for precise isolation of actions within each combination.

The service provides dedicated methods for handling various events like signals, breakeven notifications, partial profit/loss adjustments, scheduled pings, and order synchronization. Each method takes an event and associated context, directing it to the corresponding `ClientAction` for processing. 

There's also a `clear` function allowing you to manually flush the cached `ClientAction` instances when needed. This is helpful for cleaning up resources or when a strategy or frame is no longer active.

## Class ActionBase

This class, `ActionBase`, is designed to make creating custom actions for your trading framework much easier. Think of it as a foundation for handling events like signal generation, profit/loss milestones, and risk management – essentially, anything your strategy needs to do during its lifecycle.

It provides pre-built logging and context (strategy name, frame name, etc.) to simplify development, so you only need to implement the parts you need. The class lifecycle starts with initialization (`init`), then progresses through events like `signal`, `breakevenAvailable`, and `partialProfitAvailable`. Finally, it concludes with cleanup (`dispose`).

Specifically, it differentiates between live trading and backtesting scenarios with methods like `signalLive` and `signalBacktest`, enabling tailored actions for each.  The `dispose` method is crucial for cleaning up resources, ensuring a clean exit when the strategy is finished. It's particularly useful for tasks like closing database connections or saving state. Actions also have events triggered by risk management or signal scheduling.





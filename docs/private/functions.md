---
title: private/functions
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


# backtest-kit functions

## Function writeMemory

This function lets you store data in a specific memory location, associating it with the currently active trading signal. Think of it as writing information to a labeled container that’s linked to a particular signal. You'll need to provide a name for the container (`bucketName`), a unique identifier for the memory slot within the container (`memoryId`), the data you want to store (`value`), and a helpful description to remember what's in there. The function handles figuring out whether you're running a backtest or a live trading session, and automatically links the data to the appropriate signal. It's a simple way to persist data for later use within your trading strategy.

## Function warmCandles

This function helps speed up backtesting by pre-loading historical price data, also known as candles, and storing them for quick access. It downloads candle data for a specified date range and trading interval, essentially preparing the data needed for your backtesting strategies in advance. You provide the starting and ending dates for the data you want to pre-cache, and the function handles the download and storage process. This is particularly useful for long backtesting periods or when dealing with frequent data requests.

## Function waitForReady

This function is designed to pause your program's startup until all the necessary data registries are loaded. Think of it as a safety check to make sure everything is in place before you begin trading.

It waits for the registries related to exchanges, trading strategies, and historical data frames (if you're doing backtesting) to be populated. It checks these registries every second, with a maximum wait time.

If you're setting up a backtest, it needs to confirm that all three types of registries—exchange, frame, and strategy—are available. For live trading, it only needs the exchange and strategy registries.

You can use this to avoid errors later on, especially when those registries are being loaded asynchronously or coming from external sources. If the waiting period ends without the registries being ready, it won’t throw an error itself, but rather lets the next step (like starting a backtest or live trading) handle the issue and present a more informative error message.

## Function waitForDone

This function is a handy tool for coordinating your backtest-kit operations. Think of it as a gatekeeper ensuring all background processes – your backtests, live trading, and data walkers – have completed before moving on. It resolves, or finishes, its task in two main scenarios: either waiting for the initial run to begin and then all subsequent runs to finish, or resolving immediately if all processes are already done. Importantly, shutdown holds don't impact this function’s timing, letting you signal completion even if the system continues running in the background.


## Function validate

This function helps you confirm that everything is set up correctly before you run any tests or optimizations. It checks if all the entities you're using – like exchanges, trading strategies, or risk management configurations – are properly registered in the system. 

You can tell it to validate specific parts of your setup by providing a list of what to check, or you can have it check everything at once. This validation process is designed to be efficient, remembering the results so it doesn't have to repeat the same checks unnecessarily. Think of it as a quick sanity check to avoid errors down the line.

## Function stopStrategy

This function lets you pause a trading strategy. 

It essentially tells the strategy to stop creating new trading signals, although any existing signals will finish running. The system will gracefully halt the backtest or live trading session at a suitable point, like when it's idle or a signal has closed. You don't need to specify the mode (backtest or live) because the system figures it out on its own. To stop a strategy, you just provide the symbol of the trading pair it's working with.

## Function shutdown

This function provides a clean way to end the backtest-kit process. It ensures that all active backtests, live trading sessions, and background processes are properly finished before the application exits. Think of it as a graceful exit, allowing everything to wrap up cleanly, like closing database connections and finishing reports. 

You can call this function at any point – before, during, or after running tests – and it will wait for everything to settle down before completing the shutdown. A signal interrupt will also trigger a controlled shutdown process. The function returns a promise so you can wait for the complete teardown if needed, and you can also monitor its execution using provided listeners.

## Function setStrategyPaused

This function allows you to temporarily halt or restart a trading strategy for a specific symbol. Think of it as putting the strategy on hold. When paused, the strategy won't open any new positions, and incoming trading signals will be ignored until you resume it. However, any existing orders or signals that were already in place will continue to be managed as usual. The paused state is saved, so it remains active even if the system restarts. To get notified when the strategy’s paused status changes, you can use the `listenPause` functionality.

## Function setSessionData

This function lets you store information that sticks around during a backtest or live trading session. Think of it as a temporary storage space for things like calculations or intermediate results you need to remember between price updates.  The data is linked to a specific trading symbol, strategy, exchange, and timeframe, so it's organized and easy to find. You can put any object into this storage, or clear it out by passing `null`.  It automatically handles whether you’re in a backtest or live trading environment, making it simple to use in both situations.

## Function setPendingSignal

This function lets your strategy acknowledge a position that's already open on the exchange, essentially telling the backtest kit to start managing it.  Imagine you took a position outside of the backtest kit's direct control – maybe through a resting order or a broker report – and now you want the kit to handle its stop-loss, take-profit, and other settings.

You *must* specify the `priceOpen` – the price at which the position was initially opened. Providing an `id` (like a client order ID) helps the system correctly identify and manage the position later for closing and other actions; if you don’t provide one, the system will generate it automatically.

Important: this function doesn’t immediately execute anything. It places a request into a queue to be processed by the backtest engine during the next available tick. This means the position’s existence and settings are applied from that tick forward, ensuring consistency between backtests and live trading. The engine will validate your request and won't queue it if it detects conflicts or conditions that would immediately trigger a closing action.

## Function setLogger

This function lets you plug in your own logging system to backtest-kit. It’s helpful if you want to send log messages to a specific place, like a database or a custom reporting tool. When you provide a logger, all internal messages from the framework will be routed through it, automatically including useful details like the trading strategy's name, the exchange used, and the symbol being traded. This makes debugging and monitoring your backtesting process much easier. 

To use it, you need to create a logger that conforms to the `ILogger` interface, then pass that logger to the `setLogger` function.

## Function setConfig

This function lets you adjust how the backtest-kit framework operates. You can modify certain settings to tailor the environment to your specific needs, like changing default parameters.  It accepts a configuration object where you only need to specify the settings you want to change, rather than providing a complete configuration.  There’s also a special flag, `_unsafe`, which bypasses some of the validation checks – you'll typically use this in testing environments.

## Function setColumns

This function lets you customize the columns that appear in your backtest reports, like those generated in markdown format. You can adjust the default settings for each column to tailor the report to your specific needs. The system checks to make sure your changes are valid before applying them, but there’s also an option to bypass these checks if you’re working in a test environment. Think of it as fine-tuning how your data is presented.

## Function searchMemory

This function helps you find relevant pieces of information stored in your memory system. Think of it as a powerful search tool that lets you query your memory based on a text string. It uses a sophisticated scoring method called BM25 to rank the results, ensuring you get the most relevant entries first.

It automatically figures out which signal you're working with and whether you're in backtest or live mode, so you don't have to worry about those details.

You provide the name of the memory bucket you want to search and the query you’re looking for. The function then returns a list of matching memory entries, along with their relevance scores and the actual content. The `T extends object` part just means it's flexible and can handle different types of content stored in your memory.

## Function runInMockContext

This function lets you execute code as if it were running within a trading context, but without actually needing a full backtest environment. Think of it as a sandbox for testing or scripting. You can use it to access things like the current timeframe, even if you aren't doing a real backtest.

It’s especially handy when you want to verify that your code works correctly when it relies on the trading environment.

You can customize the context – the exchange, strategy, timeframe, and symbol – to match your needs, but if you don't provide any values, it creates a basic, live-mode setup with placeholder names. The `when` parameter defaults to the current minute. 

Essentially, it provides a safe and controlled way to test context-dependent code.


## Function renderMustache

This function helps you generate text by using templates. It takes a file path to your template and any data you want to insert into it. Think of it as filling in the blanks in a pre-written form. 

The function caches the templates it uses, so reading them doesn’t slow things down.  It uses standard Mustache formatting – double curly braces `{{name}}` escape HTML, while triple curly braces `{{{name}}}` insert the data exactly as it is, without any escaping. This is perfect for things like generating plain text reports or prompts for language models. You can provide data in the `view` parameter, and if you don't, it will default to an empty object.

## Function removeMemory

This function lets you delete a specific memory entry associated with a signal. Think of it as cleaning up old data. It requires two pieces of information: the name of the bucket where the memory is stored and the unique identifier of the memory entry you want to remove. 

Behind the scenes, it smartly handles the process depending on whether you're running a backtest or a live trading session. It also automatically takes care of related signal management within the trading environment.

## Function readMemory

The `readMemory` function lets you retrieve data stored in memory, specifically data linked to the current trading signal. Think of it as accessing a named storage location associated with a particular signal. 

It automatically figures out whether you're running a backtest or a live trading session, and also determines the active signal based on the current trading context. 

You provide a descriptor object (`dto`) that tells it which memory bucket and unique identifier to look for. The function returns a promise that resolves with the data stored at that memory location, assuming it matches the expected data structure.

## Function overrideWorkerSchema

This function lets you tweak an existing worker’s setup without completely replacing it. Think of it as making targeted adjustments – you can update specific parts of a worker's configuration, leaving everything else untouched. It's helpful when you need to modify a worker's behavior without affecting its other settings. You provide a partial worker configuration, and the framework merges it with the existing worker’s configuration.

## Function overrideWalkerSchema

This function lets you tweak a previously defined trading strategy's walker configuration, which is used for comparing different strategies. Think of it as a way to make small adjustments to a strategy's analysis without rebuilding it from scratch. You only need to provide the specific parts of the walker configuration you want to change; everything else stays the same. It’s useful for experimenting with slightly different analysis setups.

## Function overrideSweepSchema

This function lets you modify an existing sweep configuration within the backtest-kit framework. Think of it as updating a partially defined sweep—you can change specific settings without having to recreate the entire sweep from scratch. Only the settings you provide in the `sweepSchema` argument will be altered; everything else remains as it was. Keep in mind that because the framework caches sweep configurations, changes made through this function might not immediately affect previously created sweep instances; you might need to refresh the cache. 

The `sweepSchema` parameter expects a partial configuration object—basically, just the pieces you want to change.


## Function overrideStrategySchema

This function lets you modify a strategy that's already set up within the backtest-kit framework. Think of it as making targeted updates – you can change specific settings without having to redefine the entire strategy from scratch.  It's useful when you need to tweak a strategy’s configuration after it's been initially registered. You provide a partial configuration object, and only the fields you specify will be updated; everything else stays the same.

## Function overrideSizingSchema

This function lets you tweak an existing sizing schema, which controls how much capital your trades use. Think of it as a way to make small adjustments without completely rebuilding the sizing configuration from scratch. You provide a partial configuration – only the settings you want to change – and the function updates the original schema, leaving everything else untouched. This is useful for refining your sizing strategy over time.

## Function overrideRiskSchema

This function lets you tweak an existing risk management setup within the backtest-kit framework. Think of it as a way to make small adjustments to a risk profile that's already been defined – you don't need to recreate it from scratch. You provide a partial configuration, and only the settings you specify will be changed; everything else stays as it was. This is really useful when you want to refine your risk controls without a full replacement.

## Function overrideMCPSchema

This function lets you modify an existing MCP, which is a way of defining how data is organized and shared within the backtest system. Think of it as updating a configuration file – you can change specific settings without having to recreate the entire file.  You provide a partial update to the existing MCP, and only the settings you specify will be altered; everything else stays as it was. This allows for flexible and targeted adjustments to your backtest environment.

## Function overrideLauncherSchema

This function lets you tweak an existing launcher's settings without completely replacing it. Think of it as making small adjustments to how a launcher behaves. You provide a partial configuration – just the parts you want to change – and the function updates the launcher accordingly, leaving the rest of its setup untouched. It's useful for making targeted modifications to launcher behavior without having to redefine the entire configuration from scratch.

## Function overrideFrameSchema

This function lets you modify an existing timeframe setup used for backtesting. Think of it as making small tweaks to a timeframe's configuration—perhaps adjusting the interval or data fields. It doesn't replace the entire timeframe definition; instead, it only changes the parts you specify. This is useful for fine-tuning your backtesting environment without having to recreate the entire timeframe from scratch. You provide a partial configuration object, and the function updates the existing timeframe accordingly, leaving the rest untouched.

## Function overrideExchangeSchema

This function lets you modify an existing exchange’s configuration within the backtest-kit framework. Think of it as a way to tweak a data source without completely replacing it. You provide a partial configuration – just the bits you want to change – and the function updates the exchange, leaving everything else untouched. It's helpful when you need to adjust settings for a specific exchange during your backtesting process.

## Function overrideActionSchema

This function lets you tweak how your action handlers work without having to completely replace them. Think of it as a way to make small adjustments, like changing a callback or updating some settings, to existing handlers. It’s really handy if you need to adapt your handlers for different environments, like development versus production, or if you want to subtly change their behavior without affecting the overall strategy. You only provide the parts you want to change; everything else stays the same.

## Function listWorkerSchema

This function lets you see all the different types of workers your backtest kit is set up to handle. It’s like getting a directory of all the worker blueprints you’ve defined.  You can use this to check your configuration, generate documentation, or create tools that adapt to the workers you’re using. It returns a list of these worker schemas, allowing you to inspect their details.


## Function listWalkerSchema

This function lets you see a complete list of all the different types of data processing steps (walkers) that are currently set up in your backtesting environment. Think of it as a way to inspect the building blocks of your trading strategy. It’s particularly handy if you're trying to understand how your system is configured, generate documentation, or create a user interface that adapts to the available walkers. The function returns a list containing information about each registered walker.

## Function listSweepSchema

This function lets you see a complete list of the different trading strategies, or "sweep schemas," that your backtest kit is using. Think of it as a way to check which strategies are loaded and ready to be tested. It's particularly helpful if you're troubleshooting your setup, creating documentation, or building user interfaces that need to display the available strategies. The result is a simple list of these strategy definitions.

## Function listStrategySchema

This function helps you get a complete picture of all the trading strategies your backtest-kit setup knows about. Think of it as a way to see a list of all the different trading approaches you've defined. It's great for checking what's available, creating documentation, or building tools that automatically display all your strategies. The result is an array containing information about each registered strategy.


## Function listSizingSchema

This function lets you see all the different sizing strategies that are currently set up within your backtesting environment. Think of sizing as how much of an asset you buy or sell – this function gives you a look at all the rules for making those decisions. It's really handy if you're trying to understand how your system is configured, create tools to manage these settings, or simply check that everything is working as expected. The function returns a list of these sizing configurations, making it easy to inspect them.

## Function listRiskSchema

This function lets you see a complete list of all the risk schemas currently set up in your backtest. Think of it as a way to peek under the hood and check what risk configurations are active. It’s helpful for troubleshooting, creating documentation, or building interfaces that need to display these risk settings. The function returns a promise that resolves to an array of risk schema objects, giving you a detailed view of each one.

## Function listMemory

This function lets you peek into the memory associated with your signal. Think of it as a way to see all the saved data entries linked to your current trading strategy. It automatically figures out whether you're running a backtest or a live trade and retrieves the relevant memory entries. You provide a `bucketName` to specify which set of data you want to view, and the function returns a list of memory entries, each including a unique identifier (`memoryId`) and its content.

## Function listMCPSchema

This function gives you a way to see all the different data structures, or "schemas," that your backtest kit is using to manage information. Think of it as a catalog of the various models your system understands. It’s really helpful when you're trying to figure out what data is available, or when you need to create tools that work with all these different models. It brings back a list of these schemas, which you can then use for things like debugging or building interactive interfaces.

## Function listLauncherSchema

This function helps you discover all the different trading strategies or "launchers" that are set up within your backtest-kit environment. It essentially gives you a complete overview of what's available for testing or analysis. Think of it as a way to see all the potential trading approaches you’ve defined, making it easier to explore, debug, or create user interfaces that dynamically display these options. The result is a list of schema objects, each describing a launcher.

## Function listFrameSchema

This function lets you see all the different types of data structures, or "frames," that backtest-kit knows about. Think of it as a way to list all the possible blueprints for organizing your trading data. It's handy for understanding what's available, checking if everything's set up correctly, or even creating tools that adapt to the specific frames you're using. It returns a list of these blueprints, allowing you to inspect their details.

## Function listExchangeSchema

This function helps you discover all the different exchanges your backtest-kit setup knows about. Think of it as a way to see a complete list of supported trading venues. It returns a promise that resolves to an array, where each item describes an exchange’s configuration. This is really handy if you’re trying to understand your system’s capabilities, create tools that adapt to different exchanges, or simply check that everything is set up correctly.

## Function listenWalkerProgress

This function lets you keep track of how a backtest is progressing. It’s designed to be used with the Walker, which runs your trading strategies.

You provide a function that will be called after each strategy finishes running.

The function receives information about the strategy's progress, like its name and results. Importantly, the updates are handled one at a time, even if your callback function takes some time to process, ensuring things don't get out of order or overwhelmed.  This lets you monitor and react to the backtest's completion in a controlled way. To stop listening for these progress updates, the function returns another function that you can call to unsubscribe.

## Function listenWalkerOnce

This function lets you set up a listener that reacts to changes happening within a trading simulation, but only once a specific condition is met. You provide a filter – a test that determines which changes you're interested in – and a callback function that gets executed when that condition is true. After the callback runs, the listener automatically stops, so you don't have to worry about manually cleaning up.

It's perfect for scenarios where you need to wait for a particular event to occur, like a specific order being filled or a certain indicator reaching a threshold.

Here’s how it works:

*   You give it a test (`filterFn`) that checks each event.
*   You give it a function (`fn`) that should run when the test passes.
*   The function handles the first matching event and then stops listening.


## Function listenWalkerFilter

This function lets you listen for specific events as they happen during a backtesting process. Think of it as setting up a filter – you provide a condition (`filterFn`) that determines which events you're interested in. Only the events that meet that condition will then trigger your callback function (`fn`). It's a way to focus on particular data points without being overwhelmed by everything that's happening. Importantly, this function maintains the subscription so you keep receiving matching events continuously.

## Function listenWalkerComplete

This function lets you be notified when the backtest process finishes running all your strategies. It's like setting up a listener that gets triggered when the whole testing cycle is done.  Importantly, even if your notification function takes some time to run (like making an asynchronous request), the notifications will be processed one after another in the order they arrive, avoiding any potential conflicts. This makes sure things are handled cleanly and reliably when the backtest completes. To stop listening, the function returns another function that you can call.

## Function listenWalker

The `listenWalker` function lets you keep track of what's happening as your backtest runs. It's like setting up an observer that gets notified after each strategy finishes within the backtest process.

You provide a function (`fn`) that will be called with details about each strategy’s completion. Importantly, even if your provided function does something asynchronous (like making an API call), the updates are handled one at a time to avoid any issues with multiple things happening simultaneously. It ensures that each strategy's event is processed in the order it occurred.


## Function listenValidation

This function lets you keep an eye on any problems that pop up when your trading strategies are being checked for risk. It’s like setting up a little listener that alerts you whenever a validation check fails.

When a validation error happens, this listener will call the function you provide, giving you the details of the error. 

Importantly, the errors are handled one at a time, even if the function you provide needs to do some processing. This ensures things run smoothly and avoids any conflicts. Think of it as a safety net for catching and managing potential issues in your risk validation process.


## Function listenSync

This function lets you react to synchronization events related to orders, like when a signal is being opened or closed. It's designed to handle situations where processing might take some time, ensuring things happen in the right order.

Think of it as a safety gate: if your code throws an error while handling these synchronization events, it can prevent the order from being fully executed.

The errors your code might throw are treated differently: some errors will cause the system to retry the operation, while others will lead to immediate cancellation. Certain errors are considered protocol violations and handled as retriable.

You provide a function as input, and this function will be called whenever a synchronization event occurs. This allows you to perform necessary actions or validations during that process.

## Function listenStrategyCommitUnique

This function lets you keep an eye on changes happening to your trading strategies. It’s like setting up a listener that gets notified whenever a new strategy commit occurs.  The really useful part is that it prevents you from getting overwhelmed by repetitive notifications; it only reports the first commit for each unique signal ID, even if there are multiple commits happening quickly. 

You provide two things: a filter to determine which commits you're interested in, and a function that gets executed when a matching commit is detected.  This way, you can focus on the most important strategy updates without getting bogged down in the details. It's designed to help you react to new strategy signals in a clean and efficient way.


## Function listenStrategyCommitOnce

This function lets you react to specific strategy changes within your backtesting environment, but only once. You provide a filter that defines which changes you're interested in, and a function to handle that particular event. Once the filter matches an event, your function runs, and the subscription automatically stops – perfect for situations where you need to react to a one-off event and then move on. Think of it as setting up a temporary alert for a very specific situation.

## Function listenStrategyCommitFilter

This function lets you monitor changes to your trading strategies, but with a twist: you can specify a filter. You provide a function (`filterFn`) that decides which strategy updates you want to be notified about. Only strategy updates that pass this filter will trigger the callback function (`fn`) you provide. The listener keeps working until you explicitly unsubscribe, ensuring you continuously receive relevant strategy event updates.

## Function listenStrategyCommit

This function lets you keep an eye on what’s happening with your trading strategies. It’s like setting up a listener that gets notified whenever certain actions occur, such as a scheduled signal being cancelled, a pending order being closed, or adjustments to your stop-loss and take-profit levels. 

The notifications happen one after another, even if your code needs to do some extra work (like asynchronous operations) to process each event. This ensures things happen in the right order and avoids any potential conflicts.

You provide a function that will be called whenever one of these events occurs, and this function will receive details about the specific event that happened. The function you provide will return a function that can unsubscribe from the event listener when you're done with it.

## Function listenSignalWaitingUnique

This function lets you listen for specific "waiting" events from your trading strategies – those moments when an order is placed but hasn't yet filled. It's designed to handle situations where "waiting" signals can repeat frequently. The function will only notify you the first time a waiting event meets your criteria for a particular signal ID, then it stops sending notifications for that signal.

You provide a filter function to define which waiting events you're interested in and a callback function that will be executed when a matching event is found. Think of it as a way to react to a key change in a resting order's status, without being bombarded with redundant updates. It's particularly useful for backtesting scenarios or when you need to track the initial acceptance of a resting order.


## Function listenSignalWaiting

This function lets you tap into what's happening behind the scenes while your trading strategy is waiting for a signal to trigger. It provides tick data – essentially, updates on price and volume – that occur *before* a scheduled signal actually activates. Think of it as a sneak peek into the market’s movements as your strategy anticipates a potential trade.

You'll receive these "waiting" events for each signal that's pending, so there can be a lot of data flowing in, potentially one event for every tick and every waiting signal.  If you’re dealing with multiple signals, the volume of events can get quite high.

The function provides a callback to handle these waiting events, and it returns a function to unsubscribe from receiving them when you’re done.

## Function listenSignalUnique

This function lets you listen for signals generated by your trading strategy, but it's designed to avoid unnecessary repetition. It filters the signals first based on a condition you provide, and then it ensures you only receive the callback function once for each unique signal ID. You'll always get events containing signal information, and events that don't have a signal (idle events) are ignored. This is useful when you want to react to distinct trading opportunities without being bombarded by the same signal multiple times.


## Function listenSignalScheduledUnique

This function lets you keep an eye on scheduled tick results – think of it as listening for specific signals that are generated. It's designed to trigger only once for each unique signal ID, whether it's happening live or during a backtest. You provide a filter function to specify which signals you're interested in, and then a callback function that gets executed whenever a matching signal arrives. The function returns a cleanup function that you can use to unsubscribe from these signals later on.

## Function listenSignalScheduled

This function lets you keep an eye on signals that are waiting for a specific price to be reached. It’s useful when you have signals that aren't immediately triggered but are set to activate when the price hits a certain level.

You provide a function as input, and this function will be called whenever a scheduled signal is created or when subsequent ticks confirm it’s still waiting. Think of it as getting notified about signals that are patiently waiting for the right market conditions. This is particularly helpful in backtesting scenarios where you need to track signals that are being held until a target price is met.

## Function listenSignalOpenedUnique

This function lets you keep track of when new trading signals are opened, whether you're testing strategies historically (backtest) or trading live. It’s useful if you only want to react to a signal opening *once* for each unique signal. You provide a filter function to decide which signals you're interested in, and a callback function that gets executed whenever a new, unique signal opens that matches your filter. The function returns another function that you can call to unsubscribe from these signal opening notifications.

## Function listenSignalOpened

This function lets you be notified whenever a new trade is opened, whether it’s initiated directly or through a scheduled signal.  It's a way to react to the start of a trade in both live trading and backtesting scenarios. You provide a function that will be called each time a position opens, and this function will receive data about the opened tick result. The function you provide returns another function which you can use to unsubscribe from these notifications later.

## Function listenSignalOnce

This function lets you set up a listener that reacts to specific trading signals, but only once. You tell it what kind of signal you're looking for using a filter—a test that checks each incoming signal. Once a signal passes that test, a callback function you provide is executed. The really nice part? The listener automatically stops itself after it’s triggered, so you don’t have to worry about cleaning up. It’s a handy way to wait for a particular condition to arise within your trading strategy. 

It takes two main pieces of information: a filter function that determines which signals are relevant, and a callback function that handles the signal when it’s found.

## Function listenSignalNotifyUnique

This function helps you listen for signal information events, but with a smart twist – it makes sure you only receive notifications for *unique* signals. If a strategy keeps sending the same signal repeatedly, you'll only get notified once.

You provide a filter function to specify which signal events you're interested in. Then, you give it a callback function that will be executed whenever a new, unique signal is detected.

Essentially, it’s a way to avoid getting overwhelmed by duplicate signal notifications and focus on the fresh, important updates.


## Function listenSignalNotifyOnce

This function lets you set up a listener that reacts to specific signal events, but only once. You provide a filter – a test to see if an event is interesting – and a function to run when a matching event occurs. After that single execution, the listener automatically disappears, keeping your code clean and preventing unnecessary repeated actions. It's ideal for one-off reactions to signals.

It takes two parts: a filter that determines which signals you’re interested in and a callback function that will be executed once a matching signal is found. The function handles the subscription and unsubscription automatically.


## Function listenSignalNotifyFilter

This function lets you set up a persistent listener for signal information events, but with a crucial twist – you get to decide which events are actually passed on. You provide a filter function, which acts as a gatekeeper, only allowing events that meet certain criteria to proceed.  The callback function you specify then handles just those filtered events. Think of it as a streamlined version of the regular signal listener, focusing only on the data you need. The listener remains active until you explicitly unsubscribe.

## Function listenSignalNotify

This function lets you tap into notifications whenever a trading strategy shares information about an open position. Think of it as subscribing to a stream of updates. When a strategy uses `commitSignalInfo()` to send a note, you’ll receive an event containing that information.

The important thing to know is that these notifications are handled in a specific order, even if your callback function involves asynchronous operations. This ensures that everything is processed sequentially, preventing any potential conflicts. You provide a function (`fn`) that will be called each time a signal info event occurs. When you're done listening, the function will return a method you can call to unsubscribe.

## Function listenSignalLiveWaitingUnique

This function lets you listen for updates from live trading executions, but with a clever twist to prevent unnecessary notifications. It focuses specifically on the "waiting" phase – the period when an order is resting and hasn't been filled yet.

The key here is that you'll only receive a callback *once* for each individual trading signal, even if it's waiting for a long time. It ignores repeat signals, ensuring you're not bombarded with updates.

Think of it as a way to efficiently track live trades without getting overwhelmed by constant data. It's designed to work exclusively with live executions, so it won't be triggered by historical backtest data. 

You provide a filter function to decide which signals you're interested in, and a callback function that gets executed when a signal passes the filter and hasn’t been processed before. The filter is checked *before* the duplicate prevention, so it guarantees that a signal isn't missed just because it was previously processed.

## Function listenSignalLiveWaiting

This function lets you tap into live trading executions and get notified about signals that are waiting to be triggered. Think of it as a heads-up before an order actually goes through – you’ll receive updates for each tick while a signal is patiently waiting for its moment. 

It’s specifically designed for actions you want to take in real-time, like sending alerts or mirroring orders, because it only works with live executions, never during backtesting. 

Each update you receive includes details about the signal, and a theoretical profit and loss (pnl) calculation that's purely indicative since the position hasn't actually been opened yet. Be aware that this channel generates a lot of updates - one event for every tick while a signal is waiting. You simply provide a function to handle these updates whenever they arrive.

## Function listenSignalLiveUnique

This function lets you tap into live trading signals from backtest-kit, but with a special twist. It ensures you only receive notifications for *unique* signal IDs, preventing duplicate notifications. Think of it as a way to listen for new trading opportunities as they arise during a simulation, focusing on fresh signals and ignoring any that have already been processed. You can also use a filter function to narrow down the signals you receive based on specific criteria, letting you focus on the opportunities most relevant to your strategy. The callback function you provide will be triggered each time a new, unique signal is detected.


## Function listenSignalLiveScheduledUnique

This function lets you react to specific, scheduled trading signals that come from live executions. Think of it as a way to be notified only once about a particular signal, even if it's generated multiple times.

It's designed to work with live trading scenarios, not backtesting replays, ensuring you're only receiving real-time information.

The function uses a filter to determine which signals you're interested in, and a callback function that's executed for each unique signal that passes the filter.  Importantly, your filter is checked *before* any duplicate removal happens, so it always has the first chance to screen events. 

Because it only remembers signals for a single trading execution (defined by the strategy, exchange, frame, mode, and symbol), multiple strategies won't interfere with each other's signal handling.

## Function listenSignalLiveScheduled

This function lets you tap into live trading executions to get notified when a strategy has requested an entry at a specific price. Think of it as getting a heads-up that the system is about to potentially open a trade. 

It's a one-time notification - it only fires when that initial entry request is made.  Subsequent updates about that same pending trade will come through different events.

Importantly, this function only works with live trading (using `Live.run()`), not during backtesting.  This makes it perfect for things you want to happen in real-time like sending alerts or mirroring orders. 

You don’t need to check the event type, as the data you receive will be specific to a scheduled signal. The function returns a cleanup function that you should call to unsubscribe from the signal.

## Function listenSignalLiveOpenedUnique

This function lets you listen for when a trading strategy opens a new position in live trading. It ensures you only receive each opening signal once, even if the strategy generates multiple signals for the same trade.

The function works by remembering the last signal ID it processed for a specific combination of strategy, exchange, timeframe, mode, and symbol.  Any subsequent signals with the same ID are ignored.

Importantly, the filtering logic you provide is checked *before* the deduplication process, meaning it can't accidentally block a later, valid signal. This function only works with signals generated during live trading, not historical backtests.

## Function listenSignalLiveOpened

This function lets you set up a listener to be notified whenever a trade actually begins in a live trading environment. You'll get a signal when a position opens, whether it’s an immediate order or the result of a scheduled entry. The information provided includes details like the entry price and stop-loss/take-profit levels.

Crucially, this notification only happens during live trading sessions – backtesting won’t trigger it. This makes it a safe place to put code that needs to interact with the real world, like sending alerts or placing mirrored orders.

The events you receive are already categorized by action, so you don't need to check the `event.action` property before accessing the data.


## Function listenSignalLiveOnce

This function lets you temporarily tap into live trading signals generated by backtest-kit. It's great when you need to react to a specific event just once and then stop listening. 

You provide a filter – a condition that determines which signals you're interested in – and a function to execute when a matching signal arrives. After that function runs once, the subscription automatically ends, so you don’t have to worry about cleaning up.

Essentially, it's a one-time notification system for live trading events. You tell it what you're looking for, it finds it, runs your code, and then quietly stops listening.


## Function listenSignalLiveIdle

This function lets you listen for moments when your trading strategy isn't actively doing anything – it’s holding no positions and has no scheduled actions. Think of it as a way to get notified when your strategy is "idle."

It's specifically designed for live trading scenarios, meaning it only works when you're running a real-time execution. You won't receive these idle notifications during backtesting replays, which makes it a safe place to put any code that interacts with the outside world, like sending alerts or placing mirror orders.

The data you receive will contain information like the current price and the symbol being traded, but the `signal` will always be null because there is no signal being generated. You don't need to check the `action` property because the callback directly receives the idle event data.

## Function listenSignalLiveFilter

This function lets you tap into the stream of live trading signals, but with a crucial twist: you can filter them.  You provide a function (`filterFn`) that decides whether a signal should even be considered. Only signals that pass this filter are then sent to the callback function (`fn`) you provide. Importantly, the subscription to these filtered signals remains active, so you'll continue to receive matching signals as they occur, making it ideal for monitoring specific conditions or patterns. This is like having a personalized notification system for your trading signals.

## Function listenSignalLiveClosedUnique

This function lets you listen for when a live trading strategy closes a position, but it makes sure you only get notified once for each unique closing event. Think of it as a way to react to closed positions in real-time, without being bombarded with duplicate notifications if something goes wrong.

It only works with live, actively running strategies – historical backtests won't trigger these notifications. The function is smart enough to avoid duplicates even if you have multiple strategies running simultaneously; each strategy's execution is treated independently.

You provide a filter function that determines which closed positions you're interested in, and a callback function that gets executed when a matching event occurs. The filter function runs first, so it can prevent duplicate events from even being considered.

## Function listenSignalLiveClosed

This function lets you set up a listener to be notified whenever a live trade closes. It's specifically designed for trades happening in real-time, not historical backtests.

Whenever a position closes – whether it's due to a take-profit order, a stop-loss trigger, time expiration, or a manual close – this listener will fire. 

You'll get important information with each notification, including why the position closed, the exact time of the closure, and the profit and loss (P&L) realized, which already accounts for fees and slippage.

Think of it as a terminal event; once you receive a closed tick result, no further events related to that signal will come through this listener.  This makes it perfectly safe for actions like sending alerts or updating external systems with real-time trade data, since you know you're only dealing with live, current events.

## Function listenSignalLiveCancelledUnique

This function lets you react to cancelled trade signals from live trading executions, making sure you only process each signal once. It's designed to prevent duplicate notifications, acting as a safety measure against repeated emissions. You'll only receive these notifications when a resting order is dropped during a live run – backtesting won’t trigger it.

The function checks for duplicates based on details like the strategy, exchange, timeframe, trading mode, and the instrument being traded, preventing interference between different strategies. It remembers the last signal it processed, so if the same signal appears again, it's ignored.

Crucially, the filtering function you provide is evaluated *before* the duplicate check, meaning events it rejects won’t be remembered and won’t block subsequent events that might match. You provide a filter function to select the specific cancelled signals you’re interested in, and a callback function to handle those selected events.


## Function listenSignalLiveCancelled

This function lets you set up a listener to be notified when a live trade signal is cancelled before it actually becomes a trade. Think of it as getting an alert when a potential trade is dropped before any money is involved. 

You'll receive this notification when a signal is cancelled due to factors like a timeout, price moving against your entry, or a user manually cancelling it. Each cancellation event includes details like the reason for the cancellation and a unique ID for user-initiated cancellations.

Importantly, this notification only happens during live trading with `Live.run()`. It won't trigger during backtesting, making it safe to use for actions like sending notifications or mirroring orders. The information about the cancellation is delivered directly to your callback, so you don't need to check the event's action type.


## Function listenSignalLiveActiveUnique

This function lets you react to specific trading signals as they happen during live trading. It focuses on "active" ticks, which are updates that occur continuously while a position is open.

Think of it as a way to get notified only once for a particular signal – for example, to trigger an alert when a trade hits a certain profit level. 

Importantly, it only works with live executions, not historical backtests.  It’s designed to prevent multiple notifications for the same signal, even if you’re running several strategies at once. 

The function uses a filter to decide which signals to consider, and the callback you provide is only triggered once for each signal that passes the filter.  This ensures you don't miss important events and avoids being overwhelmed by repetitive notifications.

## Function listenSignalLiveActive

This function lets you hook into real-time trading activity during live executions. It provides a stream of updates for each tick while you have an open position, giving you information like profit and loss, and how close the price is to your take-profit or stop-loss levels.

Importantly, these updates are exclusively from live trades – you won't receive them during backtesting. This makes it ideal for tasks that need to react to the current market situation, like sending alerts or mirroring orders.

The data you receive is already filtered by the specific trading action, so you don’t need to add extra checks inside your callback function. It's a powerful tool for keeping a close eye on your live trades and automating reactions to changing market conditions.

## Function listenSignalLive

This function lets you tap into the live trading signals generated by backtest-kit. Think of it as setting up a listener that gets notified whenever a signal is produced during a live run. Importantly, these signals are processed one at a time, ensuring that your code handles them in the order they arrive. You provide a function that will be called with each signal event, allowing you to react to changes in real-time. This is specifically for signals coming from `Live.run()`, not historical data.

## Function listenSignalIdle

This function lets you listen for moments when your trading strategy isn't actively holding any positions. It's a way to monitor periods of inactivity, receiving notifications whenever a tick comes in and your strategy is essentially "doing nothing." Each notification provides details like the current price and information about the strategy, exchange, and data frame involved. You provide a function that will be called each time this idle state occurs, giving you a chance to react or log this information. The function returns an unsubscribe function, allowing you to stop listening later on.

## Function listenSignalFilter

This function lets you listen for specific trading signals, but with a filter. Think of it as a continuous, refined version of a one-time signal listener. You provide a function (`filterFn`) that decides which signals you’re interested in – only signals that pass this filter will trigger the next function (`fn`). The `fn` is then executed whenever a filtered signal arrives, and the listening process continues indefinitely. It’s a great way to react to only the signals that matter to your trading strategy.

## Function listenSignalEventUnique

This function helps you listen for specific signal events happening within the backtest-kit framework. Think of it as setting up a special listener that only triggers when a new signal appears.

It ensures you only get notified once for each unique signal, preventing duplicate notifications by tracking the signal’s ID. If you only want to react to, say, a signal opening but not closing, you can use a filter function to specify this. 

The filter function lets you fine-tune which events trigger your callback function. The callback function is what actually runs when a matching event occurs. Finally, the function returns a way to unsubscribe from the listener when you no longer need it.

## Function listenSignalEventOnce

This function lets you temporarily listen for specific trading signals, ensuring your code only reacts once to the event you're interested in. Think of it as setting up a temporary listener that automatically goes away after it sees what you're looking for. It's great for situations where you need to wait for a particular order to open or close, and then take action. You provide a filter to specify which signals should trigger the callback, and then a function that will be executed just once when a matching signal arrives. After that, the listener is automatically removed, preventing it from firing again.

## Function listenSignalEventFilter

This function lets you set up a listener that only reacts to specific signal events. You provide a filter function that determines which events should be processed, and a callback function that handles those selected events. Think of it as a targeted way to receive and respond to signal events within your trading strategy. The listener remains active, continuously processing matching events until you explicitly unsubscribe.

## Function listenSignalEvent

You can register a function to be notified whenever a trade signal is opened or closed during a backtest or live trading session. This notification happens when a position starts (like when a signal is generated, immediately executed, or scheduled) or ends (due to a take profit, stop loss, or time expiry). The function you provide will be called with details about the signal event, and these calls will happen in the order the events occur, even if your function does some asynchronous processing. Essentially, it's a way to keep track of what's happening with your trades as they're being executed.


## Function listenSignalClosedUnique

This function lets you monitor when trading signals have been closed, but in a way that avoids getting notified repeatedly for the same signal. You provide a filter to decide which closed signals you're interested in, and a function that will be called only once for each unique signal ID that meets your filter criteria. Think of it as a way to receive updates on signal closures without unnecessary repetition. This is useful for tracking the final outcome of trades or implementing logic that needs to react to each closed signal only once. The function returns an unsubscribe function that you can call to stop listening.

## Function listenSignalClosed

This function lets you get notified whenever a trade closes, whether it's a live trade or part of a backtest. You'll receive an event containing details about the closed position, including the profit and loss, the reason for the closure, and the exact timestamp of the closing event. Think of it as setting up an alert system for when trades finish. The function returns an unsubscribe function that you can use to stop receiving these notifications when you no longer need them.

## Function listenSignalCancelledUnique

This function lets you react to cancelled trade signals within the backtest-kit framework. Think of it as a way to be notified when a trade is cancelled, but only once for each unique signal identifier. You provide a filter function to specify which cancelled signals you're interested in, and a callback function that will be executed whenever a matching signal is cancelled.  The function returns an unsubscribe function, so you can easily stop listening when you no longer need to. This is helpful for cleaning up resources or reacting to unexpected trade cancellations.

## Function listenSignalCancelled

This function lets you be notified when a signal is cancelled before a trade actually happens, whether you're running a live strategy or a backtest. Think of it as getting a heads-up that a planned trade wasn't executed. The cancellation reason is provided, which can help you understand why the signal was dropped. You provide a function that will be called whenever a signal cancellation occurs, and this function returns another function that you can use to unsubscribe from these notifications later.

## Function listenSignalBacktestWaitingUnique

This function lets you listen for specific events during backtesting, ensuring you only receive each signal once. It’s particularly useful when dealing with resting orders that might trigger repeatedly until filled.

Think of it as a way to clean up the constant stream of "waiting" signals you get during a backtest. The function filters events based on a condition you provide, and then ensures that you only get notified the very first time that condition is met for a particular trading scenario.

This prevents duplicate notifications, which is essential when analyzing backtest results. The filtering happens before the duplicate check, so any events that don’t meet your criteria are completely ignored and won’t impact future notifications. It only operates within the context of a backtest, so it won't interfere with live trading.

## Function listenSignalBacktestWaiting

This function lets you monitor the progress of your backtest executions, specifically focusing on the moments *before* a trade actually happens. It's designed for analyzing and reporting on those waiting periods – the time between scheduling a signal and it actually triggering a trade.

You'll receive updates for each tick while a signal is "resting," meaning a potential trade is pending but not yet active. The updates include details about the signal and a theoretical profit/loss (pnl) – remember, no actual risk is involved yet because the position isn’t open.

Importantly, this information stream is exclusive to backtesting; you won't see these events in live trading environments. This keeps your analysis clean and focused on backtest data. Because the information is already filtered, you don't need to add extra checks within your callback function.


## Function listenSignalBacktestUnique

This function lets you keep an eye on the signals generated during a backtest. It's designed to give you a notification each time a new signal is produced, ensuring you only receive updates for distinct signals. You provide a filter to specify which signals you're interested in, and a function that gets executed whenever a matching signal appears. Importantly, it only works with signals created during a `Backtest.run()` execution, and it ignores signals that represent no activity.

## Function listenSignalBacktestScheduledUnique

This function lets you listen for specific signals generated during backtest runs, making sure you only receive each signal once. It's designed to prevent duplicate events, providing a clean and reliable stream of data. 

Think of it as a filter and a deduplicator combined – first, you specify a condition (`filterFn`) to decide which signals you're interested in. Then, the function ensures that even if the same signal occurs multiple times, your callback (`fn`) will only be triggered once for each unique signal.

This function only works with data from backtest simulations, not live trading. It’s a safety measure to ensure accurate and consistent results during your backtesting process, preventing any accidental repetition of signals. Because the filter happens before deduplication, a signal that doesn’t pass the filter won’t be remembered, so a later signal that does pass will still be delivered.

## Function listenSignalBacktestScheduled

This function lets you tap into events that happen during backtesting when a strategy has requested a trade at a specific price, but the market hasn't reached that price yet. Think of it as getting a notification when a trade is "on hold," waiting for the market to move.

It's specifically for backtesting scenarios – you won’t see these signals in live trading. This makes it ideal for analyzing past performance and generating reports without interference from real-time market data.

The function provides a direct signal, so you don't need to filter the event type; you can immediately access the relevant information. It only fires once for each scheduled signal, marking the beginning of the waiting period.

## Function listenSignalBacktestOpenedUnique

This function lets you listen for when a trading strategy opens a new position during a backtest. It ensures you only receive this notification once for each unique trading signal, acting as a safeguard against repeated events. 

The function operates exclusively within backtest environments, so it won't trigger during live trading. 

It identifies unique signals based on details like the strategy, exchange, timeframe, mode, and symbol, preventing interference between multiple strategies running concurrently. The provided filter function determines which events are considered before any deduplication occurs, guaranteeing that no valid signals are missed.

## Function listenSignalBacktestOpened

This function lets you be notified whenever a new trading position is opened during a backtest. Think of it as a signal that a trade has actually started.

You'll receive information about the trade, including the entry price, take profit, and stop loss levels, along with a unique identifier for the signal that triggered it.

This notification only happens during backtesting simulations, not in live trading environments. This makes it perfect for analyzing backtest results and generating reports without interference from real-time trading data.

You provide a function (the `fn` parameter) that will be called with each opened position event. The function you provide will be returned, allowing you to unsubscribe from these notifications later if needed.

## Function listenSignalBacktestOnce

This function lets you tap into the signals generated during a backtest, but only once. You provide a filter to specify which events you're interested in – for example, only events related to a specific asset or that meet a certain condition. Then, you give it a function that will be executed just once when a matching signal comes through. After that function runs, the subscription automatically ends, so you don’t have to worry about cleaning up. It’s a clean and simple way to react to a specific backtest event just a single time.


## Function listenSignalBacktestIdle

This function lets you listen for specific moments during a backtest when your trading strategy isn't actively doing anything – it's just waiting. 

Think of it as a way to track periods of inactivity. You'll get notified whenever the strategy isn't holding a position and there's nothing scheduled to happen next.

The information provided in these notifications focuses on the price, the asset being traded, and identifiers for the strategy, exchange, and the data frame. Importantly, the `signal` value will always be null, so there’s no trading signal to evaluate.

This is particularly useful for logging or monitoring a strategy's behavior during backtests, as it only receives data from backtest runs and won't be affected by live trading activity. It's a clean way to analyze your strategy’s performance without the noise of real-time data.

## Function listenSignalBacktestFilter

This function lets you selectively listen for signals generated during a backtest. You provide a filter – a test that determines which signals you're interested in – and a callback function that gets executed whenever a signal passes that filter.  Essentially, it's like setting up a targeted alert system for specific trading events within your backtest simulation. The subscription remains active, so you'll continue to receive matching signals until you explicitly unsubscribe.


## Function listenSignalBacktestClosedUnique

This function lets you listen for when backtest executions finish, but it makes sure you only get notified once for each unique trading signal. It's a safety measure to prevent multiple notifications for the same signal, which could happen in rare cases.

The function uses a filter to decide which events you want to receive, and then it makes sure you only process each distinct signal once. This means you won't get bombarded with duplicate notifications.

Importantly, this only works with backtest data – you won't receive these notifications during live trading. 

The filtering happens *before* the de-duplication, ensuring that rejected events don't block subsequent ones. Each backtest run is identified by the strategy, exchange, frame, mode, and symbol, so even if you’re running multiple strategies simultaneously, they won’t interfere with each other’s notifications.

## Function listenSignalBacktestClosed

This function lets you listen specifically for when backtest trades have closed. It's designed for analyzing backtest results – you won't receive signals from live trading here, keeping your analysis clean.

When a trade closes during a backtest, whether it's from a take profit, stop loss, time expiration, or manual closure, this function will trigger a callback. 

The callback provides details like the reason for closing, the exact timestamp, and the realized profit and loss (pnl), which already factors in fees and slippage. 

Once an event is received on this channel, no more events will come from it. This makes it ideal for reporting and thorough backtest analysis.

## Function listenSignalBacktestCancelledUnique

This function lets you listen for notifications when a backtest execution has cancelled a resting order. It ensures you only receive these notifications once for each unique signal, acting as a safety measure against potential duplicates.

Crucially, these notifications only come from backtest runs – they won't fire during live trading. 

You provide a filter function to specify which cancellation events you're interested in, and a callback function that will be executed for those events. The filtering happens before any duplicate removal, so you won't miss any relevant events. Each backtest execution uses its own unique identifier, meaning that multiple strategies running in parallel won't interfere with each other’s notifications.

## Function listenSignalBacktestCancelled

This function lets you keep an eye on backtest executions when a signal is cancelled before a trade actually happens. Think of it as a way to understand why a potential trade didn't go through – maybe the price moved unexpectedly, or the wait time simply ran out. You'll receive details about the cancellation, including the reason and a unique ID if a user manually cancelled it.

Crucially, this notification only comes from backtest simulations; it won’t appear during live trading. This makes it perfect for analyzing your backtesting results and generating reports without interference from real-world market activity.  You don't need to check the event type to access the specific cancellation details, the information is delivered directly.

## Function listenSignalBacktestActiveUnique

This function lets you listen for specific trading signals generated during backtesting. It’s designed to only trigger once per signal, making it perfect for setting up one-time alerts, like when a trade reaches a certain profit level. 

The alerts only come from backtest runs, guaranteeing they won’t interfere with live trading. 

It smartly avoids duplicate notifications; a signal is only reported once per backtest execution, even if you're running multiple strategies simultaneously. The filtering function you provide gets applied first, ensuring that only events that meet your criteria are even considered for deduplication.

## Function listenSignalBacktestActive

This function lets you tap into the real-time data stream coming from backtest simulations. Specifically, it provides updates on open positions, including metrics like profit and loss, and how close the price is to your take-profit or stop-loss levels.

Think of it as a way to monitor what's happening *inside* a backtest without the noise of actual live trading data.

It's designed for analyzing and reporting on backtest performance, sending updates for every tick while a position is active. Because it's exclusive to backtests, you won't have to worry about filtering out production data. 

You just provide a function (`fn`) that will be called with each update. The function receives an object containing the position’s details; you don't need to check the action type, as the data is already formatted.


## Function listenSignalBacktest

This function lets you tap into the flow of a backtest, receiving updates as it runs. Think of it as subscribing to notifications about what's happening during the simulation. 

The provided callback function will be called with information about each "tick" – a small step in the backtest process. Importantly, these updates are handled one at a time, ensuring a predictable order.

You’ll only get these signals when the backtest is actively running using `Backtest.run()`. The function returns a way to unsubscribe from these updates when you no longer need them.

## Function listenSignalActiveUnique

This function lets you keep an eye on when a trading strategy generates an active signal, but it only notifies you once for each unique signal. It’s useful when you need to react to a signal's initial appearance, rather than every single tick it produces while a position is open. Think of it like this: if a strategy sends signals repeatedly while a trade is running, you’ll only get notified once when the trade initially starts. 

The `filterFn` lets you specify exactly which signals you’re interested in – you can define a condition that determines whether a signal should trigger your callback. The `fn` is the function that actually gets called when a matching signal occurs. The function returns a cleanup function that you can call to unsubscribe from the signal.

## Function listenSignalActive

This function lets you listen for updates while a trading position is active. You'll receive notifications for every tick that a position is open, providing information like your current profit and loss, and the percentage reached for your take profit and stop loss levels. Be aware that this can generate a lot of events – one for each tick of each open position. If you only want to be notified once per position, consider using the `listenSignalActiveUnique` alternative. The function takes a callback function as input, which will be triggered each time an active tick event occurs.

## Function listenSignal

This function lets you set up a listener to be notified whenever your trading strategy generates a signal. Think of it as a way to react to events like when a strategy is idle, opens a position, is actively trading, or closes a position.  The system ensures these signals are handled one at a time, even if your reaction involves some asynchronous operations, preventing any unexpected conflicts. You simply provide a function that will be called whenever a signal event occurs, and this function will receive details about the event as its argument.  When you are done listening, the function returns another function that you can call to unsubscribe.

## Function listenShutdownOnce

This function lets you register a piece of code to run just once when the application is shutting down. Think of it as a single, temporary instruction that gets executed before everything closes. It's designed for situations where you only need to perform an action once during shutdown and don't want to keep listening for future shutdown events.  The function takes a callback – the code you want to execute – and returns a function you can use to unsubscribe from that single shutdown event.

## Function listenShutdown

This function lets you set up actions to perform when a backtest run is finished and the system is shutting down. Think of it as a graceful exit – it gives your code a chance to clean up resources like database connections or timers before everything ends. The function you provide will be executed once, after all the runs have completed, ensuring a clean shutdown process. If your cleanup function encounters an error, it will be logged, but it won't prevent other cleanup tasks from running. Essentially, it's a reliable way to ensure your application leaves things in a good state when it's time to stop.


## Function listenSchedulePingUnique

This function lets you listen for schedule ping events, but in a smarter way. Instead of getting bombarded with pings every tick, it only calls your function once for each unique signal that needs attention. 

You provide a filter function to decide which pings you care about, and a callback function that gets executed when a new, unique signal comes through. This is really helpful for managing resting entries and keeping your code clean by avoiding unnecessary processing of redundant signals. Essentially, it helps you focus on the important schedule ping events.

## Function listenSchedulePingOnce

This function lets you react to specific "ping" events, but only once. You provide a filter to define which pings you're interested in, and a function to run when a matching ping occurs.  The function takes care of automatically stopping the listening process after the callback runs just one time, so you don't have to worry about manually unsubscribing. It's handy when you need to perform an action based on a particular ping event, and then stop listening. Essentially, you're setting up a temporary listener that executes once and then disappears.

## Function listenSchedulePingInterval

This function lets you listen for regular "ping" signals related to scheduled trades. Think of it as a way to get notified at specific time intervals after a scheduled order is created.  It’s useful if you need to perform actions based on the passage of time relative to that initial scheduled order. The very first ping is ignored, but after that, your provided function will be called repeatedly at the frequency you specify with the `interval`. This allows you to react to the progression of time in relation to a scheduled trading event.

## Function listenSchedulePingFilter

This function allows you to listen for specific schedule ping events and react to them. You provide a filter function that determines which events you're interested in, and a callback function that gets executed when a matching event occurs.  The subscription remains active, so you’ll continue to receive events that meet your filter criteria. Think of it as a way to narrow down the schedule ping events you're processing, ensuring your callback only handles the ones you need. This is a more targeted approach than listening to all schedule ping events.

## Function listenSchedulePing

This function lets you keep an eye on scheduled signals as they wait to become active. It sends out a "ping" every minute while a signal is being monitored, giving you a regular update. You can provide a function that will be called with each ping, allowing you to build custom monitoring and tracking logic for these scheduled signals. Think of it as a way to be notified about the ongoing status of a signal waiting for its activation time. The function returns an unsubscribe function, so you can stop listening when you no longer need it.

## Function listenRiskOnce

This function lets you set up a one-time alert for specific risk rejection events within your trading system. You provide a filter – a test that determines which events you’re interested in – and a function to run when that event occurs. Once the filter matches an event and your function executes, the alert automatically disappears, preventing it from triggering again. Think of it as a way to react to a single, specific risk condition and then move on.

## Function listenRiskFilter

This function lets you set up a listener that specifically reacts to risk-related events, but only when they meet certain conditions. Think of it as a way to fine-tune what risk signals your trading system responds to. You provide a filter—a test—to determine which events are relevant, and then a function to execute when a matching event occurs. Importantly, this listener continues to deliver events that pass your filter, so you don't need to worry about re-registering it. It returns a function you can call to unsubscribe from these events.


## Function listenRisk

This function lets you tap into when your trading signals are being blocked because they violate your risk rules. Think of it as a notification system specifically for rejected trades. 

It only sends you a message when a signal is rejected – you won't be bombarded with updates about signals that *are* allowed.  The events arrive one after another, even if your callback takes a bit of time to process each one.

To make sure things are handled smoothly, it guarantees that your callback function runs one at a time, preventing any potential conflicts or unexpected behavior. You provide a function to be called whenever a risk rejection occurs, and this `listenRisk` function returns another function to unsubscribe from those risk rejection events later.

## Function listenPerformance

This function lets you keep an eye on how quickly your trading strategies are running. It's like having a performance monitor that tells you how long different parts of your code take to execute. 

You provide a function that gets called whenever a performance metric is recorded. Importantly, even if your function takes some time to process, the performance events will be handled one after another, in the order they were received, ensuring things stay organized and predictable. It also handles things so your callback doesn't run at the same time as others, preventing unexpected issues.

## Function listenPauseOnce

This function lets you react to changes in a contract's paused state, but only once. You provide a filter to specify exactly which changes you're interested in, and a function to run when a matching change happens. After that one execution, the function automatically stops listening, so you don't have to manage the subscription yourself. This is useful for things like initializing a UI element or performing a single action based on a pause state change. 

It takes two arguments: a filter function that decides if an event should be processed, and a callback function that gets executed exactly once when a matching event is detected. The filter function receives a `PauseContract` object containing details about the pause state change. The callback function also receives a `PauseContract` object.


## Function listenPauseFilter

This function lets you set up a listener that reacts specifically to pause events from contracts, but with a twist – you can filter which events trigger the response. It’s like setting up a specific alarm; only when a contract pauses and your filter conditions are met will your callback function run.  The listener stays active, so you’ll continue receiving these filtered pause events as they happen. You provide a function that determines if an event should be passed to your main callback, allowing you to focus on only the relevant pause actions.

## Function listenPause

This function lets you keep an eye on when a trading strategy is paused or resumed. It’s perfect for letting users know what’s happening – for example, displaying a notification when trading is temporarily stopped. Importantly, it handles changes to the pause state in a reliable order, even if your notification process takes some time. Think of it as a way to get notified about pause/resume events, ensuring everything happens smoothly and in sequence. You provide a function that will be called whenever the pause status changes.

## Function listenPartialProfitAvailableUnique

This function lets you keep an eye on when partial profit levels are reached in your trading backtests. It's designed to avoid sending you the same information repeatedly; you'll only receive the initial signal for each unique signal ID.

If you need to track every single profit level reached for a particular signal, you can use the alternative function `listenPartialProfitAvailable` and manage the tracking yourself. Alternatively, you can fine-tune the `filterFn` to target a specific profit level.

The `filterFn` lets you decide which profit level events you’re interested in, and the `fn` is what gets called when a relevant event occurs. This callback will receive all the details of that partial profit level event.

## Function listenPartialProfitAvailableOnce

This function lets you set up a one-time alert for when a specific profit level is reached in your trades. You provide a condition – a filter – that defines what kind of profit event you're looking for. Once that condition is met, a callback function you specify will run just once, and then the alert automatically goes away. It’s a handy way to react to a particular profit scenario without needing to continuously monitor for it. You essentially tell it, "Hey, let me know *once* this exact profit situation happens, and then I don’t need to listen anymore." 


## Function listenPartialProfitAvailableFilter

This function lets you monitor for specific partial profit levels achieved in your trades. You provide a filter—a test—that determines which profit levels you're interested in. Only those events that pass your test will trigger the callback function you also provide. The callback then executes whenever a matching partial profit level is reached, and it will continue to be triggered for each subsequent level of the same signal. Essentially, it’s a focused way to react to specific profit milestones within your backtesting framework.

## Function listenPartialProfitAvailable

This function lets you be notified whenever your trade hits a certain profit milestone, like 10%, 20%, or 30% gain.  It's a way to keep track of your progress without constantly checking.  The events are handled one at a time, even if your notification process takes some time to complete. This ensures that everything runs smoothly and in the correct order, preventing any unexpected issues. You simply provide a function that will be called whenever a partial profit level is reached.

## Function listenPartialLossAvailableUnique

This function lets you keep an eye on partial loss events, but it's designed to prevent you from getting overwhelmed by duplicates. It will notify you only once for each unique signal ID when a partial loss level is reached.

If you're interested in specific loss levels, make sure your filter function is precise to avoid missing individual events. The provided callback function will then be triggered with details about the partial loss event.


## Function listenPartialLossAvailableOnce

This function helps you react to specific moments when a partial loss level is reached, but only once. You provide a condition – a filter function – that defines when you want to be notified. Once that condition is met, a callback function you specify will run, and then the subscription automatically stops. Think of it as setting up a temporary alert for a particular loss scenario. It’s great when you need to respond to a specific situation and then don’t need to keep monitoring.

Here's a breakdown of how it works:

*   **`filterFn`**: This is the rule you set. It examines each partial loss event and decides whether it matches your criteria.
*   **`fn`**: This is what happens when your rule is met. It's the action you want to take when the specific partial loss event occurs.

## Function listenPartialLossAvailableFilter

This function lets you monitor changes in partial loss levels, but with a twist – you can specify a filter. Think of it as setting up a watch list for only the partial loss events that meet certain criteria you define. 

It’s like a refined version of the `listenPartialLossAvailable` function, as it only sends you the events that you’re truly interested in based on your provided filter.

You give it two things: a filter function (`filterFn`) that determines whether an event should be processed, and a callback function (`fn`) that gets executed whenever a matching event occurs. The subscription remains active, continuously providing updates for each new level of the matching signal. Essentially, it allows you to stay informed about specific partial loss situations without being overwhelmed by irrelevant data.

## Function listenPartialLossAvailable

This function lets you keep track of how much a contract has lost in value, specifically at key milestones like 10%, 20%, or 30% loss.  It's like setting up alerts for significant drops. The function provides a way to register a callback that will be triggered whenever a new loss level is reached. Importantly, it handles these events one at a time to ensure your code doesn't get overwhelmed, even if your callback takes some time to process. You'll receive events in the order they happen, guaranteeing a predictable flow of information.


## Function listenOrderStop

This function allows you to be notified when an order stop check has finished, specifically when it's been permanently resolved. Think of it as a way to react to situations where an order stop is definitely cancelled or has failed repeatedly.

You provide a function that will be called whenever this event happens, and it receives information about why the stop check ended – whether it was deleted or exhausted due to repeated failures. The notification happens just before the stop check is finalized.

Importantly, this only works during live trading; backtesting doesn’t perform these checks. Any errors that occur within your provided function won't interrupt the system – they'll be logged but won't affect the final outcome. It's a notification channel, not a control mechanism.


## Function listenOrderScheduleUnique

This function lets you keep an eye on when trading signals are scheduled or cancelled, but it makes sure you only process each signal once. You provide a filter to decide which events you're interested in, and a function that will be called whenever a unique signal event happens. Think of it as a way to react to the lifecycle of each trading signal without getting bombarded with duplicate notifications – it cleverly handles the deduplication for you based on the signal's ID. You can choose to only respond to "scheduled" or "cancelled" events by filtering based on the `action` property. The function returns a cleanup function that you can use to unsubscribe from these events later.

## Function listenOrderSchedule

This function lets you keep an eye on scheduled orders – those orders you’ve instructed the system to place at a specific price in the future. You'll receive notifications when a scheduled order is created, essentially when the system is waiting for the market to reach your target price. You’ll also be alerted if a scheduled order is cancelled, and you'll know the reason why, such as a timeout, price rejection, or user intervention.

Keep in mind that when a scheduled order *does* activate and actually gets placed, you won't see that event here; activation triggers a separate signal event.  This function provides a system-level view of order scheduling, mirroring what the framework itself uses, making it suitable for things like logging, notifications, or auditing.

If you’re integrating with an exchange, the recommended approach is to use the broker adapter hooks instead of directly using this listener.  The function ensures events are processed in the order they're received, even if your callback involves asynchronous operations.



It takes a function as input. This function will be called whenever a scheduled order event happens.

## Function listenOrderReject

This function lets you get notified whenever an order is definitively rejected by the exchange – meaning the system won't try to resubmit it. Think of it as a final confirmation that an order simply couldn't be filled. 

It’s designed for situations where you need to react to order rejections, such as sending alerts or triggering audit logs. The notifications are reliable and won't be missed, and any errors you might encounter while processing the rejection won't interrupt the normal flow.

You provide a function that will be called with details about the rejected order.  If your function returns a promise, the processing will happen one after another to keep things organized. This channel is exclusive to live trading, as backtesting skips the exchange interaction altogether.

## Function listenOrderFill

This function lets you set up a listener to be notified when an order is definitively filled by your broker. It’s the final confirmation that an order has actually gone through – meaning the broker has acknowledged the execution or placement on the exchange.

You'll receive notifications for new positions (when a buy or sell order is filled), scheduled resting entry orders (like limit orders placed), and exit orders.

Importantly, this isn't a gate like `listenSync`; it's a notification. Any errors you encounter within your listener function won't interrupt the process. It’s designed to be reliable for sending data to external services like webhooks or audit logs.

The function takes a callback – a function you provide – that will be called with details about the order fill. If your callback returns a promise, the processing of those fills will happen one after another.


## Function listenOrderContinue

This function lets you tap into updates about orders that are still being monitored. It's like a notification system that tells you when an order's status is confirmed to be okay, or if there was a temporary hiccup that’s being watched.

Think of it as a follow-up to an initial check – it provides information after the initial verdict, indicating whether the order is still valid or if further monitoring is needed.

Importantly, this only works during live trading, not backtesting.  Any errors you encounter within your listening function won’t disrupt the monitoring process itself. They'll be logged and handled internally, ensuring the system continues to function. If your callback returns a promise, the processing will be handled in a queue.

## Function listenMaxDrawdownUnique

This function helps you track maximum drawdowns, but it's smart about avoiding unnecessary notifications. You provide a filter function to decide which drawdowns you’re interested in, and then a function to execute when a new, unique drawdown signal is detected.  It ensures you only receive notifications for the worst drawdown of each signal – subsequent, deeper drawdowns for the same signal are ignored. This is useful for keeping your monitoring systems clean and focusing on the most significant events. Think of it as a way to get alerted only when a signal reaches its absolute worst point.

## Function listenMaxDrawdownOnce

This function lets you set up a one-time alert for specific maximum drawdown events. It's like saying, "I want to know when this specific drawdown condition happens, and then I want to do something *once*, and then I want to forget about it."  You provide a filter – a rule that determines which drawdown events you’re interested in – and a callback function that will execute when that rule is met. Once the callback runs, the subscription automatically stops, ensuring you don't get repeatedly triggered by the same drawdown. This is great for things like automatically adjusting positions after a certain drawdown threshold is reached.


## Function listenMaxDrawdownFilter

This function lets you monitor for maximum drawdown events, but with a twist – you can specify a filter. It’s like setting up a watch list, but instead of stocks, you’re watching for drawdown occurrences. Only drawdown events that meet your defined criteria (through the `filterFn`) will trigger the callback function (`fn`). Importantly, the subscription stays active, meaning you'll continue to receive updates for each subsequent drawdown that still matches your filter.

## Function listenMaxDrawdown

This function allows you to monitor and react to changes in your trading strategy's maximum drawdown. It sets up a system that alerts you whenever a new maximum drawdown is reached. The alerts are handled one at a time, even if the processing involves asynchronous operations, ensuring a consistent order. You can use this to keep track of potential risks and adjust your trading approach accordingly. To start listening, simply provide a function that will be called with the details of the new maximum drawdown.

## Function listenIdlePingOnce

This function lets you react to idle ping events – those signals indicating periods of inactivity – but only once. You provide a filter that determines which idle ping events you're interested in, and a function that gets executed when a matching event occurs. Think of it as setting up a temporary listener that fires only the first time a specific condition is met. The function returns an unsubscribe function, so you can easily stop listening when you're done.

## Function listenIdlePingInterval

This function lets you listen for signals indicating periods of inactivity within your trading execution. Think of it as a way to be notified when things are quiet. It sets up a timer; once the first "idle ping" happens, it starts sending you updates at regular intervals you define. Even if trades are happening in between, the timer keeps going and doesn't reset. You provide a function that will be called each time an idle ping event occurs, and it will receive information about that event.

## Function listenIdlePingFilter

This function lets you listen for specific idle ping events, but with extra control. You provide a filter function that decides which events you actually want to see – only those events that pass the filter will trigger the callback you define. Importantly, once you subscribe using this function, it keeps the subscription active so you continuously receive matching idle ping events. Think of it as a way to finely tune which idle ping signals your application reacts to.


## Function listenIdlePing

This function lets you listen for moments when your trading strategy isn't actively doing anything – essentially, periods of inactivity. It's designed to be used when you need to perform tasks during these quiet times, like updating a display or running a background process.

Crucially, it only triggers when there are absolutely no pending orders or positions being managed. If your strategy has orders waiting to be filled or positions open, this callback won't fire. Think of it as a notification for truly idle periods, avoiding interruptions during crucial trading activity.

You provide a function (`fn`) that will be called whenever an idle ping event occurs, and this function will receive information about the event. The function you provide will return a function that can unsubscribe from these idle ping events when you no longer need them.

## Function listenHighestProfitUnique

This function lets you keep track of when a trading strategy reaches its highest profit point, but in a way that prevents you from being overwhelmed by repeated notifications. It only sends you a notification the first time a specific signal achieves its peak profit.

You provide a filter to specify which events you're interested in, and a function that will be executed when a new signal's highest profit is detected. The system ensures you only receive one notification per signal ID, even if the profit fluctuates. This is useful for tracking key milestones without constant updates. 

To stop listening, the function returns a cleanup function that you can call to unsubscribe.

## Function listenHighestProfitOnce

This function lets you react to a specific, profitable trading opportunity and then automatically stop listening. You provide a condition – a filter – that defines what constitutes a "highest profit" event you're interested in. Once an event meets that condition, the provided callback function runs just once to handle it. After that single execution, the listener is automatically removed, so you don’t keep processing events unnecessarily. It's perfect for situations where you need to take action based on a particular profit threshold and only want to do it once.


## Function listenHighestProfitFilter

This function allows you to monitor for the highest profit opportunities, but with a specific filter. You provide a condition (`filterFn`) to determine which opportunities you're interested in.  Only those opportunities that meet your criteria will trigger the callback function (`fn`). The subscription remains active, so you'll continue to receive updates for each new peak that matches your filter, ensuring you don't miss any potential trades. Essentially, it's a focused way to track the most profitable trades based on your defined rules.


## Function listenHighestProfit

This function lets you keep an eye on when a trading strategy hits a new peak in profitability. It's like setting up a notification system that alerts you whenever a signal achieves its highest profit level. The beauty of it is that these alerts are handled one at a time, ensuring a smooth and orderly process even if your notification logic takes a little time to execute. This is great for things like recording those achievement moments or adjusting your strategy on the fly as profits climb. To use it, you simply provide a function that will be called whenever a new highest profit is reached.

## Function listenExit

The `listenExit` function lets you be notified when a critical error occurs that will halt the backtest or live trading process. Think of it as a safety net for truly unrecoverable problems in your background tasks. 

It catches errors that would normally stop the entire process, unlike `listenError` which deals with more minor, recoverable issues.

When an error happens, your provided callback function will be executed, ensuring that these critical events are handled in a controlled and sequential order, even if your callback itself involves asynchronous operations. This helps maintain stability and allows for graceful shutdown procedures when things go wrong.


## Function listenError

This function lets you set up a listener to catch errors that happen while your trading strategy is running, but aren't critical enough to stop the entire process. Think of it as a safety net for things like temporary API issues. When an error occurs, the provided function will be called to handle it, ensuring your strategy keeps running smoothly.  The errors are handled in the order they happen, even if the function you provide takes some time to complete. This approach helps prevent unexpected behavior caused by errors occurring simultaneously.

## Function listenDoneWalkerOnce

This function lets you react to when a background process finishes, but only once. Think of it as setting up a single listener that gets notified when a specific condition is met during a background task. You provide a filter to determine which completion events you're interested in, and then a function to execute when that event occurs. Once the function runs, the listener automatically disappears, ensuring it doesn't trigger again. It's helpful for single, one-off actions after a background process completes, like cleaning up resources or updating a status indicator.


## Function listenDoneWalkerFilter

This function lets you listen for when a walker finishes its work, but with a twist – you can specify a filter.  It's like setting up a notification system that only alerts you when certain completion events happen. The `filterFn` you provide acts as a sieve, letting through only the events that meet your criteria. Once set up, the listener remains active, consistently sending you those filtered completion events. You give it a function to decide which events are important and another function to do something when a relevant event occurs.

## Function listenDoneWalker

The `listenDoneWalker` function lets you monitor when background tasks initiated by a Walker have finished. It's useful for knowing when a series of operations has fully completed. 

You provide a function (`fn`) that will be called when a background task is done. This callback will receive information about the completed task.

Importantly, the callback function runs sequentially, even if it's an asynchronous operation, ensuring events are handled in the order they occur and preventing issues from running multiple callbacks at the same time. This function returns another function that you can call to unsubscribe from these completion events.

## Function listenDoneLiveOnce

This function lets you react to when a background task finishes running. You provide a way to identify which specific completion events you're interested in—essentially, a filter—and a function that will be executed when a matching event occurs.  The key thing is that this subscription is one-time only; once the function runs, it automatically cancels itself, so you don't have to worry about cleaning up. It's useful for things like ensuring a certain step in a process has completed successfully before proceeding.


## Function listenDoneLiveFilter

This function lets you continuously monitor for specific completion events – think of it as setting up a persistent watch for something happening in your trading system. You provide a filter that determines which events you're interested in, and a callback function that gets executed whenever a matching event occurs.  It's a way to react to events as they happen, and the connection remains active, so you'll keep receiving these events as long as they continue to meet your filtering criteria. This is like a refined version of a more general event listener, focusing only on events that are relevant to what you're trying to achieve.


## Function listenDoneLive

This function lets you monitor when background tasks run by Live are finished. It's useful if you need to react to the completion of those tasks in a reliable way.  The function takes a callback that gets triggered when a background task finishes. Critically, the callback will be executed one at a time, even if it's an asynchronous function itself, ensuring a predictable order of operations. To stop listening for these events, the function returns another function that you can call.

## Function listenDoneBacktestOnce

This function lets you react to when a background backtest finishes, but in a special way – it only runs your code once and then stops listening. You provide a filter – a check to see if the completed backtest is the one you're interested in – and a function that will be executed when that specific backtest finishes. Think of it as setting up a temporary alert for a particular backtest completion. After your function runs, the listener automatically goes away, preventing repeated executions.

## Function listenDoneBacktestFilter

This function lets you listen for when a backtest finishes, but with a specific filter. Think of it as setting up a special alert for backtest completions – only certain completions will trigger the alert. You provide a filter that determines which backtests you're interested in, and then a callback function that gets executed whenever a matching backtest finishes.  The subscription created by this function remains active, meaning you'll continue to receive updates for any future backtests that meet your criteria. Essentially, it’s a refined way to react to backtest results.

## Function listenDoneBacktest

This function lets you be notified when a backtest finishes running in the background. Think of it as setting up a listener that gets triggered when the backtest is done. The notification is processed one at a time, even if the code you provide to handle the notification takes some time to complete. This ensures that things happen in the right order and prevents unexpected issues caused by multiple tasks running simultaneously. You give it a function that will be called with details about the completed backtest, and it returns a function you can use to unsubscribe from these notifications later.

## Function listenCheck

The `listenCheck` function lets you monitor the status of your orders with the backtest-kit framework. It's designed to confirm if an order is still active on the exchange, particularly useful for signals that are already open or waiting for execution. 

You provide a function that will be called whenever a check event occurs – this function receives information about the order check. These events happen frequently as the backtest runs.

The system handles errors gracefully. Minor errors are tolerated, allowing the backtest to continue, but repeated errors can trigger a terminal exit. A more serious "order not found" error immediately stops the backtest. This function ensures your backtest can react reliably to changes in order status and provides a way to understand why an order might be failing.

## Function listenBudgetOnce

This function lets you set up a one-time alert for budget changes. You provide a filter—a way to specify which budget events you're interested in—and a function to run when a matching event occurs. Once that event is processed, the subscription automatically stops, so you don't have to worry about cleaning up. It's ideal for scenarios where you need to react to a specific budget event just once and then move on.

Here’s how it works:

*   You give it a test (`filterFn`) to check if an event is relevant.
*   You provide a function (`fn`) to execute when the test passes on an event.
*   The function subscribes to budget events, runs your test, and triggers your function when a match is found.
*   After your function has run once, the subscription is cancelled.

## Function listenBudget

This function lets you keep an eye on changes happening within a budget. It's like setting up a notification system to be alerted whenever something related to a budget changes, such as a reserve, release, deposit, or withdrawal.  You provide a function that gets called each time a budget event occurs, and this function receives details about the event, including the updated balance. Importantly, these events are handled in the order they happen, even if your callback function takes some time to process each one. The subscription can be cancelled by the function returned by `listenBudget`.

## Function listenBreakevenAvailableUnique

This function lets you keep an eye on when breakeven conditions are met in your trading strategy. It's designed to notify you about new situations where a breakeven point is reached, but only for unique signals – meaning you won’t get repeated notifications for the same situation. You provide a filter function to specify which events you’re interested in, and a callback function that gets executed each time a new, filtered breakeven event occurs. The function returns an unsubscribe function that you can use to stop listening for these events when you no longer need them.

## Function listenBreakevenAvailableOnce

This function lets you set up a listener that waits for a specific breakeven protection event to happen, but only reacts once. You provide a filter to define exactly what kind of event you're interested in, and a function to execute when that event occurs. Once the matching event is found and the function runs, the listener automatically stops, so you don't have to worry about cleaning up. This is really handy for situations where you need to respond to a particular breakeven condition just once. 

The `filterFn` determines if an event should be processed.
The `fn` is executed when a matching event is found.


## Function listenBreakevenAvailableFilter

This function lets you listen for events related to breakeven contracts, but with a specific filter. You provide a function (`filterFn`) that determines which events you're interested in – only events that pass this filter will trigger the next function you define (`fn`). The `fn` function is then called for each event that meets your criteria.  Importantly, this setup keeps the subscription active, so you'll continue receiving these filtered breakeven events as they occur. This is a more targeted way to monitor breakeven events compared to a broader subscription.

## Function listenBreakevenAvailable

This function lets you keep an eye on when your trades reach a breakeven point – that's when the price moves enough to cover the costs of the trade and your stop-loss is automatically adjusted to the entry price.  You provide a function that gets called whenever this happens. Importantly, the events are handled one at a time, ensuring that your code processing these events isn't interrupted, even if your function takes some time to complete. It’s like setting up a notification system that's careful and orderly.

## Function listenBeforeStartOnce

This function lets you react to specific events that happen just before a trading simulation begins, but only once. You provide a filter – a test – to determine which events you're interested in. Then, you give it a function that will run once when a matching event occurs. After that one execution, the function automatically stops listening, so you don't need to worry about manually unsubscribing. 

It’s useful for setting up initial conditions or performing one-time tasks at the very start of a backtest. 

Here's a breakdown:

*   **`filterFn`**: This defines *which* before-start events you want to respond to.
*   **`fn`**: This is the code that gets executed *when* a matching event is found.

## Function listenBeforeStartFilter

This function lets you listen for events that happen right before a trading simulation starts, but with a twist – you can filter which events trigger your response. Think of it as setting up a specific rule: only when certain conditions are met before a simulation begins will your custom action be performed. The function keeps the listener active, so it will continue to trigger your action every time the filtering condition is met during subsequent simulations. You provide a filter to define those conditions and a function to execute when those conditions are satisfied.

## Function listenBeforeStart

This function lets you hook into the moment right before a trading strategy begins running for a specific asset. It’s a way to perform actions, like fetching data or setting up initial conditions, before the strategy actually starts trading. Importantly, any actions you take within this hook will be handled one at a time, ensuring that things happen in a controlled sequence, even if your actions involve asynchronous operations. To use it, you provide a function that will be called with information about the upcoming strategy execution. When you're done listening, the function returns another function that you can use to unsubscribe.

## Function listenBacktestProgress

This function lets you keep an eye on how a backtest is running. It provides updates as the backtest progresses, allowing you to monitor its status. You give it a function that will be called whenever a progress update is available, and it handles the updates in a sequential order, even if your function takes some time to process each one. Think of it as a way to receive periodic reports during the backtesting process. To stop listening, the function returns another function that you can call to unsubscribe.

## Function listenAfterEndOnce

This function lets you react to specific trading events that happen after a contract has finished, but only once. You provide a filter to determine which events you're interested in, and then a function to execute when a matching event occurs. After that single execution, the listener automatically stops, so you don't have to worry about manually unsubscribing. 

It's useful when you need to perform a one-time action based on a particular after-end event.

The filter function checks if the event should trigger your callback.
The callback function is executed only once for the first matching event.


## Function listenAfterEndFilter

This function lets you listen for specific events that happen after a trade has finished, but with a twist – you can filter those events first.  You provide a function (`filterFn`) that decides which events you're interested in, and a callback function (`fn`) that will be executed whenever a filtered event occurs. Crucially, the subscription remains active, so you'll continue to receive these filtered events as they happen, without needing to re-subscribe. It's like setting up a persistent, targeted alert system for your trading data.

## Function listenAfterEnd

This function lets you register a callback that will be executed after a trading strategy finishes running for a specific symbol. It's designed to handle tasks that need to happen after the core trading logic is complete, like cleaning up data or generating reports. Importantly, the callback will be processed one at a time, even if it involves asynchronous operations, ensuring that things happen in a controlled sequence. To stop listening for these events, the function returns another function that you can call to unsubscribe.

## Function listenActivePingUnique

This function allows you to monitor active ping events, but with a key difference: you only receive a notification for each unique signal ID. You provide a filter function to decide which events you’re interested in, and a callback function that gets executed whenever a new, filtered signal ID appears. This is particularly useful when you want to react to a condition being met for the first time on a position and then ignore subsequent updates for that same position. Think of it as a way to avoid being bombarded with redundant signals – you only care about the initial trigger.

## Function listenActivePingOnce

This function lets you react to specific active ping events, but only once. You provide a filter – a function that checks if an event is what you’re looking for – and a callback function that will run when a matching event is found. Once the callback has executed, the subscription automatically stops, ensuring it doesn’t trigger again. This is great when you need to perform an action based on a particular ping event and then forget about it.

## Function listenActivePingInterval

This function lets you listen for active ping events related to a trading position, essentially keeping track of its activity over time. It works by checking in periodically, based on an interval you define. The very first active ping after a position opens is ignored, but then the function will consistently call your provided callback function at regular intervals starting from the time the position was opened, plus that interval. This gives you a way to monitor and react to position activity on a schedule.

## Function listenActivePingFilter

This function lets you focus on specific active ping events within your backtest. You provide a filter—a function that determines whether an event is interesting to you—and a callback function that gets executed whenever an event passes that filter.  The subscription to these events remains active, ensuring you continuously receive matching events. Think of it as setting up a persistent alert for only the active ping events that meet your criteria.

## Function listenActivePing

This function lets you keep an eye on active trading signals. It sends you updates about these signals every minute, allowing you to react to changes in their status. Think of it as a way to monitor what's happening with your signals and adjust your strategy accordingly. The updates are delivered in the order they arrive, and any processing you do within your callback function will happen one step at a time to prevent issues. You provide a function that will be called whenever a new active ping event occurs, and this function will then handle the event details.

## Function holdShutdown

The `holdShutdown` function is a way to temporarily pause the shutdown process within your backtesting environment. It's useful when parts of your system, like a UI server accessing data or a notification service still need to finish their tasks before everything can be properly closed down. You tell `holdShutdown` *why* you're holding the shutdown – this helps with logging and understanding what’s still running. The function returns a "release" that you can call to let the shutdown proceed; calling it once releases the hold, and calling it again has no effect. This ensures components can complete their work safely before the system shuts down, and allows your component to clean up before database connections are closed.

## Function hasTradeContext

This function simply tells you if the system is ready for you to perform actions related to trading. It confirms that both the execution and method contexts are active. Think of it as a quick check to ensure everything is properly initialized before you try to fetch data or interact with an exchange. If it returns `true`, you're good to go; otherwise, you might need to wait for the setup to complete.

## Function hasNoScheduledSignal

This function helps you quickly check if a trading signal is currently scheduled for a specific asset, like BTC-USDT. It returns 'true' if no signal is planned, which is handy when you're building systems that automatically create trading signals. Think of it as the opposite of checking for a scheduled signal – you can use it to make sure your signal generation process only runs when it's actually needed. The function figures out whether you’re running a backtest or a live trading session, so you don’t have to worry about that. You simply provide the symbol of the asset you're interested in, and it will tell you whether a signal is waiting.

## Function hasNoPendingSignal

This function helps you check if there's currently a pending trading signal for a specific asset, like BTC/USDT. It returns `true` if no signal is waiting – essentially the opposite of what `hasPendingSignal` would tell you. This is useful to prevent your trading logic from creating new signals when one is already in progress. The function knows whether it's running in a backtesting environment or a live trading situation, so you don't need to worry about setting that. You just provide the symbol you’re interested in, and it will tell you if there’s a pending signal.

## Function getWorkerSchema

This function lets you look up the configuration details for a specific worker within the backtest-kit framework. Think of it as a way to understand exactly how a particular worker is set up and what it's expected to do. You provide the worker's name, and it returns a structured object describing its schema – essentially a blueprint for that worker. This is helpful for debugging, understanding the system's architecture, or dynamically adjusting worker behavior. It’s a straightforward way to access the details behind each worker’s operation.


## Function getWalkerSchema

This function helps you find the blueprint, or schema, for a specific trading strategy component called a "walker." Think of walkers as individual steps in your automated trading process. 

You provide the name of the walker you're interested in, and the function returns a detailed description of how that walker is structured and what data it uses. This is useful for understanding how different parts of your backtesting system fit together and for debugging. It's like looking up the specifications for a particular tool in your toolbox.


## Function getTotalPercentHeld

This function helps you understand how much of a particular asset you're still holding in your trading position. It gives you a percentage value – 100% means you haven't closed any of the position, while 0% means it's fully closed. The cool thing is, it considers any average cost calculations (DCA) that happened when you closed the position in smaller parts. It figures out whether it's running in a backtesting environment or a live trading situation automatically. You just need to provide the symbol of the trading pair, like "BTCUSDT," and it'll return the percentage representing your remaining holding.

## Function getTimestamp

This function, `getTimestamp`, gives you the current time. It's a simple way to know what time it is within your trading strategy. During backtesting, it tells you the timestamp for the specific historical timeframe you’re analyzing. When running live, it provides the actual, real-time timestamp. Essentially, it adapts to whether you're practicing with past data or trading live.

## Function getSymbol

This function allows you to find out which asset you're currently trading within your backtest. It simply returns a promise that resolves to the symbol string, like "BTCUSDT" or "ETHUSD". Think of it as a quick way to check what you're working with during your backtesting process.

## Function getSweepSchema

This function helps you find the setup instructions for a particular trading simulation, also known as a "sweep." It’s like looking up a recipe – you give it the name of the sweep you're interested in, and it returns a detailed description of how that sweep is configured. Think of it as retrieving the blueprint for a specific backtesting scenario. You need to know the unique identifier for the sweep you want to examine.

## Function getStrategyStatus

This function lets you peek into the current status of a trading strategy. It gives you a snapshot of what’s happening behind the scenes, like any signals that are waiting to be processed or actions that haven't been fully committed yet. Think of it as a quick look at the strategy's internal workings during a backtest or live trading session. You just need to provide the trading symbol, like "BTCUSDT", and it will return detailed information about the strategy's current state. It intelligently figures out whether it’s running a backtest or a live trade, so you don't need to specify that.

## Function getStrategySchema

This function helps you understand the structure of a trading strategy that's been set up within the backtest-kit framework. It fetches a detailed description, essentially a blueprint, of a specific strategy using its unique name. Think of it as looking up the instructions for a particular trading approach. You provide the name of the strategy you're interested in, and it returns a document outlining its inputs, outputs, and overall design. This is useful for verifying strategy configurations or building tools that interact with strategies programmatically.

## Function getStrategyPaused

This function lets you check if a trading strategy is currently paused for a specific trading pair. When a strategy is paused, it won't open any new trades – the `getSignal` function won’t be called, and any requests to create new signals will be held until the strategy is resumed. However, any existing orders or signals that were already placed will continue to be managed and closed as usual. The function automatically knows whether it's running in a backtesting environment or a live trading environment. You simply provide the symbol of the trading pair you’re interested in to get the paused status.

## Function getSizingSchema

This function helps you find the specific rules and calculations used to determine how much of an asset to trade. Think of it as looking up a recipe for sizing your trades. You provide a name – a unique identifier – and it gives you back a detailed schema outlining how the sizing is handled. This schema contains all the necessary information to understand and potentially customize your trading sizing strategy.

## Function getSessionData

This function lets you access data that's saved during a backtest or live trading session. Think of it as a way to store information that needs to be remembered between candles, even if the program restarts. It’s really handy for things like caching complex calculations or keeping track of intermediate results, especially when you’re using large language models. You provide the symbol of the trading pair you're interested in, and it returns the stored data if it exists; otherwise, it returns null. The system automatically figures out whether it's running a backtest or in live mode, so you don’t have to worry about that.

## Function getScheduledSignal

This function lets you retrieve the scheduled signal that's currently in effect for a specific trading pair. Think of it as checking what the system is planning to do based on pre-set schedules. If no signal is scheduled at the moment, the function will tell you by returning null. It smartly figures out whether it's running a backtest or a live trade, so you don't need to worry about that yourself. You just need to provide the symbol of the trading pair you're interested in, like "BTCUSDT".

## Function getRuntimeInfo

This function lets you peek under the hood and find out how your trading strategy is currently running. It gives you essential details like which asset you're trading, the exchange being used, the timeframe of your data, and the strategy itself. Knowing whether you're in a backtest mode or a live trading environment is also included in this information, which can be really helpful for debugging and understanding your strategy's behavior. You can customize the type of data the function returns to match your specific needs.

## Function getRiskSchema

This function helps you fetch the details of a specific risk management setup you've defined within the backtest-kit framework. Think of it as looking up a blueprint for how risk is calculated and managed. You provide the name you gave to that risk setup, and the function returns all the information associated with it, like what factors are considered and how they're used. This lets you understand and potentially modify how risks are assessed during backtesting. Essentially, it’s a way to access the configuration of your risk management system.


## Function getRemainingCostBasis

This function helps you figure out how much of your initial investment remains for a specific trading pair, even if you've closed out some of your positions along the way. It’s especially useful if you’ve been buying into a trade gradually (like with dollar-cost averaging), as it accurately calculates the remaining cost basis considering those multiple purchase points. The function automatically adjusts based on whether you're running a backtest or a live trade, so you don’t need to worry about manual configuration. You simply provide the trading pair's symbol, and it returns the remaining cost basis as a number.

## Function getRawCandles

This function allows you to retrieve historical candle data for a specific trading pair. You can easily grab a limited number of candles, or request data spanning a particular date range. The system automatically handles date calculations when you only provide a start or end date, or just a limit. Importantly, it's designed to prevent look-ahead bias, ensuring fair and accurate backtesting results.

You specify the symbol (like "BTCUSDT"), the candle interval (ranging from 1-minute to 1-day), and optionally a limit for the number of candles. You can also define start and end dates for the data you need. Remember that the end date must always be in the past relative to the current execution context.

## Function getPositionWaitingMinutes

This function helps you understand how long a trading signal has been patiently waiting to be put into action. It tells you the number of minutes a scheduled signal has been delayed for a specific trading pair, like BTCUSDT. 

If there isn't a signal currently waiting, the function will let you know by returning null. You provide the trading symbol you're interested in to get this information.

## Function getPositionPnlPercent

This function helps you understand how much profit or loss you're currently experiencing on an open trade. It calculates the unrealized percentage profit and loss for a specific trading pair, considering factors like partial trade executions, dollar-cost averaging, slippage, and trading fees.  If you don't have an active trade open, it will let you know. It works seamlessly whether you're running a backtest or a live trade, and it automatically gets the current market price for accurate calculations. You just need to tell it the symbol of the trading pair you're interested in.

## Function getPositionPnlCost

This function helps you figure out the unrealized profit or loss on a trade that's still open. It gives you the value in dollars based on the current market price.

The calculation considers things like how much you initially invested, any partial closes you’ve made, and even potential slippage and fees. 

If there isn’t an active trade currently, the function will let you know. It automatically determines whether it's running in a backtesting or live environment and gets the current price for you, so you don't have to worry about those details. You just need to provide the symbol of the trading pair you're interested in.


## Function getPositionPartials

This function helps you understand how a trade is being closed out piece by piece. It gives you a list of all the partial profit or loss closes that have happened for a specific trading pair. 

If a trade hasn't been partially closed yet, the function returns an empty list. 

For each partial close, you'll see details like the type of close (profit or loss), the percentage of the position closed, the price it was closed at, the cost basis at that moment, and how many DCA entries were combined for that partial. 

If there’s no pending signal for the specified symbol, the function will let you know with an error.

## Function getPositionPartialOverlap

This function helps you avoid accidentally closing partial positions at the same price level repeatedly. It checks if the current market price falls within a small range around any previously executed partial close prices for a given trading pair. 

Essentially, it's designed to ensure your closing orders are spaced out enough to avoid unnecessary trades. 

You provide the symbol of the trading pair and the current price you want to evaluate. You can optionally customize the tolerance range (how close is "too close") using a ladder configuration. If no partial positions have been executed yet, or if the current price is outside any tolerance zones, it will return false.

## Function getPositionMaxDrawdownTimestamp

This function helps you understand the history of a specific trade. It tells you exactly when the position experienced its largest drawdown, essentially pinpointing the moment of its biggest loss. To use it, you simply provide the symbol of the trading pair you're interested in, like "BTCUSDT." The function returns a timestamp, which is a numerical representation of that moment in time. If there's no trading signal for that position, the function won't work and will let you know.

## Function getPositionMaxDrawdownPrice

This function helps you understand the potential risk associated with a specific trading position. It calculates the maximum drawdown, which represents the largest peak-to-trough decline experienced by the position since it was opened. Essentially, it tells you how far "in the red" the position has been at its worst point. 

You provide the trading symbol (like "BTCUSDT") to the function, and it returns a number representing that maximum drawdown price. Keep in mind that this calculation only works if there's an active trading signal associated with the position – otherwise, it will report an error.

## Function getPositionMaxDrawdownPnlPercentage

This function helps you understand the potential risk of a specific trading position. It calculates the maximum drawdown percentage of a position’s profit and loss (PnL) – essentially, how far the position’s value dipped from its peak. You provide the trading pair symbol, like "BTC-USD", and the function returns a number representing that drawdown percentage. Think of it as a way to see how much a position could have lost at its worst point. If there aren't any active trading signals for that symbol, the function will let you know it can't calculate the drawdown.

## Function getPositionMaxDrawdownPnlCost

This function helps you understand the financial impact of a trading position's biggest loss. It calculates the potential profit or loss you would have experienced at the exact moment your position hit its lowest value. You provide the trading symbol, like "BTC-USD", and it returns a number representing that cost in the quote currency (like USD). If there isn’t a signal currently associated with the position, the function will alert you to that.

## Function getPositionMaxDrawdownMinutes

This function helps you understand how far back in time your position experienced its biggest loss. It tells you, in minutes, how long ago the lowest price point occurred for a specific trading pair. A value of zero means the worst drawdown just happened. If there's no active trading signal for that pair, the function will let you know with an error. You provide the trading pair symbol, like "BTC/USDT," to get the drawdown time for that particular asset.

## Function getPositionLevels

This function helps you find out the different prices at which you’ve entered a trade using dollar-cost averaging (DCA). It gives you a list of prices, starting with the initial price when you first started the trade and including any prices you’ve added later when committing to averaging your buys. If you haven't used DCA at all, you’ll just get an array with the original entry price.  If there's no active trade signal, it will let you know by throwing an error. You need to provide the trading symbol, like 'BTCUSDT', to get the price levels for that specific trade.

## Function getPositionInvestedCount

This function, `getPositionInvestedCount`, tells you how many times you've added to a specific position using dollar-cost averaging (DCA). It’s useful for tracking your investment strategy.

The returned number represents the total number of buys for a given trading pair – 1 means you only made the initial purchase, while higher numbers indicate multiple DCA entries. 

If you try to use this function when there isn't a pending signal, it will let you know by throwing an error.  The function figures out whether it's running in a backtest or a live trading environment automatically. You just need to provide the symbol of the trading pair you’re interested in.

## Function getPositionInvestedCost

This function helps you figure out how much money you've invested in a particular trading pair, like BTC/USD. It calculates the total cost based on all the times you’ve bought into that position, considering the cost set when those buy orders were placed. If there aren't any open buy orders for that symbol, the function will let you know. It works seamlessly whether you’re running a backtest or a live trading simulation because it automatically recognizes the current environment. You just need to provide the symbol of the trading pair you're interested in.

## Function getPositionHighestProfitTimestamp

This function helps you find out exactly when a specific trading position reached its highest profit point. It looks at the history of that position for a particular trading pair, like BTC/USDT, and tells you the timestamp – essentially, the date and time – when the profit was at its peak. 

If you try to use it without a signal already set up for that trading pair, it will let you know there's a problem. You need a signal in place before you can determine the highest profit timestamp for a position.


## Function getPositionHighestProfitPrice

This function helps you understand how well a trade is performing. It tells you the highest price a long position has reached, or the lowest price a short position has reached, since it was opened. Think of it as tracking the best possible outcome for the trade so far. It starts by remembering the initial entry price and updates whenever the price moves favorably toward a potential profit target. It's a useful tool for monitoring and evaluating your trading strategy. You provide the trading symbol to use, and it returns a number representing that highest or lowest price.

## Function getPositionHighestProfitMinutes

This function helps you understand how long a trading position has been declining from its most profitable point. It calculates the number of minutes that have passed since the position reached its highest profit. Think of it as a way to gauge how far a trade has fallen from its peak—a value of zero means the trade is currently at its best possible price. It's useful for monitoring performance and potentially adjusting strategies. The function requires a valid trading symbol to operate and will report an error if no signals exist for that symbol.

## Function getPositionHighestProfitDistancePnlPercentage

This function helps you understand how far your position’s profit has peaked compared to its current performance. It calculates the difference between the highest profit percentage achieved so far and the current profit percentage, but only considers positive differences (so it won't return a negative value). Think of it as a way to see how much "upside" remains from a previous peak. To use it, you provide the trading symbol, and it will return a number representing that distance in percentage terms. If there's no trading signal currently active, the function won’t work and will let you know.

## Function getPositionHighestProfitDistancePnlCost

This function helps you understand how far your current trading position is from its best possible profit. It calculates the difference between the highest profit you could have made and what you've made so far, but only considers the positive difference – essentially, the unrealized potential.  You provide the trading symbol, like 'BTC-USDT', and it returns a number representing that distance in terms of potential profit and loss.  It's useful for assessing risk and understanding how much further a position could potentially improve. If there are no pending signals, the function will let you know it can't make the calculation.

## Function getPositionHighestProfitBreakeven

This function helps you determine if a trade could have potentially reached a breakeven point at its highest profit level. It checks if, based on the data, it was mathematically possible for the trade to break even after reaching its peak profitability. You’ll need to provide the symbol of the trading pair you’re investigating, like "BTCUSDT". Keep in mind that the function won’t work unless there’s a pending signal for that symbol – it will raise an error if no signal is found.

## Function getPositionHighestPnlPercentage

This function helps you understand how well a specific trade performed. It looks at a past trading position for a given symbol and tells you the highest profit percentage it ever achieved during its lifetime. Think of it as identifying the peak profit moment for that particular trade. If there’s no trading signal available to analyze, the function will let you know by throwing an error. You simply need to provide the trading symbol (like BTC/USD) to get this information.

## Function getPositionHighestPnlCost

This function helps you understand the financial performance of a specific trading position. It looks back at a position's history and identifies the point where the profit was at its highest. The function then tells you the cost associated with reaching that peak profit, expressed in the currency used for trading that specific symbol. If there’s no active trading signal for that symbol, the function will let you know. You just need to provide the symbol, like "BTC-USDT", and it will return the relevant cost.

## Function getPositionHighestMaxDrawdownPnlPercentage

This function helps you understand how risky a specific trade has been. It calculates the largest drop in profit percentage a position has experienced compared to its current profit. Think of it as measuring how far a trade's profit has fallen from its peak – a higher number means the trade has weathered a significant downturn. The result is expressed as a percentage, and it only works if there's an active trading signal for the specified symbol. It's a useful metric for assessing potential losses and managing risk.

## Function getPositionHighestMaxDrawdownPnlCost

This function helps you understand how much your trading position has lost compared to its lowest point. It calculates the difference between the current profit and loss (PnL) and the lowest PnL it reached during a drawdown. The result tells you the potential cost of recovering from that drawdown.  It requires a trading signal to be active for a specific symbol to work; otherwise, it will report an error. Essentially, it’s a measure of how far you are from your worst loss in the trade.

## Function getPositionEstimateMinutes

This function helps you understand how long a trade is expected to last. It tells you the initially estimated duration, in minutes, for a pending trading signal. Think of it as checking the planned lifespan of a trade before it's fully executed. 

The value it returns is based on the `minuteEstimatedTime` that was originally set when the signal was created. 

If there isn't a pending signal currently active, the function will let you know by throwing an error. You’ll need to provide the trading pair symbol, like "BTCUSDT," to check the estimate.

## Function getPositionEntryOverlap

This function helps you avoid accidentally making multiple DCA entries at roughly the same price. It checks if the current market price is close to any of your existing DCA entry levels, giving you a little wiggle room based on your configured tolerance.

Essentially, it looks at your existing DCA levels and calculates a small range around each one. If the current price falls within any of those ranges, the function returns true, signaling you shouldn't enter another DCA order. If no DCA levels are set, it returns false.

You provide the symbol of the trading pair and the current price to check. Optionally, you can customize how close the price needs to be to trigger a "close enough" warning – this is done through the `ladder` parameter, allowing you to define upper and lower tolerance percentages.

## Function getPositionEntries

This function lets you check the details of how a trade is being built up, particularly useful if you're using dollar-cost averaging (DCA). It gives you a list of the prices at which you've bought into a position, along with how much money was spent on each purchase. If you haven’t started building a position yet, or if it’s a single, straightforward buy, you’ll get a list with just one entry.  Keep in mind this function only works if there’s an active, pending signal. The function requires the trading symbol as an input, like "BTC-USDT".

## Function getPositionEffectivePrice

This function helps you figure out the average price you paid for a position, taking into account any previous trades or adjustments. It calculates a weighted average, essentially a DCA (Dollar-Cost Averaging) price, for the pending signal.

Think of it as combining the cost of each trade you've made with the price at which you bought it.

If you've closed parts of your position before, it considers the prices and amounts involved in each of those closes. If you haven't used DCA, the result will simply reflect the original opening price.

You need to provide the trading symbol (like "BTCUSDT") to use the function.  It will tell you if there's no active pending signal to calculate. The function intelligently adapts to whether you're running a backtest or a live trade.

## Function getPositionDrawdownMinutes

This function helps you understand how long a particular trade has been losing ground since its best moment. It calculates the time, in minutes, that has passed since the price reached its highest point for that trade. Think of it as a measure of how far the price has fallen from its peak – the longer the time, the further it’s dropped. The value will be zero when the trade first becomes profitable. To use it, you simply need to specify the trading symbol (like 'BTCUSDT'). It will let you know how much time has passed since the peak for that symbol.

## Function getPositionCountdownMinutes

This function helps you figure out how much time is left before a trading position expires. It calculates the time difference from when the position was initially marked as pending and compares it to an estimated expiration time. 

The result tells you the remaining minutes, and it will never be a negative number – if the estimated time has already passed, it will report zero.

If there's no pending signal available for the specified trading pair, the function will let you know with an error. You just need to provide the symbol of the trading pair you're interested in.

## Function getPositionActiveMinutes

This function helps you understand how long a particular trade has been running. It tells you the number of minutes a position has been open, giving you insights into its duration. To use it, you simply provide the symbol of the trading pair you're interested in, like "BTCUSDT."  The function returns a promise that resolves to the active minutes. If there's no ongoing trade signal for that symbol, the function will let you know by throwing an error.

## Function getPositionAccruals

This function helps you retrieve information about any dividends or staking rewards that have accumulated on a specific trading pair. It essentially pulls a history of these accruals, which are recorded when you commit a dividend. 

You'll receive a list of records, each detailing the type of accrual (whether it's cash or an asset), the amount, the price at the time it was recorded, when it happened, and any associated notes. 

If there's no ongoing signal for the pair, the function will return null. If there's a signal but no accruals, you'll get an empty list. You just need to provide the symbol of the trading pair you're interested in, like "BTC-USDT".

## Function getPendingSignal

This function lets you check if your strategy currently has a pending order waiting to be filled. It takes the trading symbol, like "BTCUSDT," as input. The function then looks for any pending signals associated with that symbol. If a pending signal exists, it returns details about it; otherwise, it tells you there's nothing pending by returning null. It figures out whether it's running a backtest or live trading automatically.

## Function getOrderBook

This function lets you retrieve the order book for a specific trading pair, like BTCUSDT. It pulls this data directly from the exchange you’re connected to. 

You can specify how many levels of the order book you want to see; if you don’t specify a depth, it will use a default value. 

The function takes into account the timing of the backtest or live trading environment, so the exchange knows when to fetch the data.

## Function getNextCandles

This function helps you get future candles for a specific trading pair and time interval. It's designed to pull data that comes *after* the current time being used in your backtest or trading strategy.

You tell it which symbol you're interested in, like "BTCUSDT," and how often the candles should be (e.g., every 1 minute, 1 hour, or 1 day).  Finally, you specify how many candles you want to retrieve. The function then uses the underlying exchange's tools to fetch those candles.

## Function getMode

This function lets you check whether your trading strategy is running in backtest mode (simulated historical data) or live mode (actual market trading). It returns a promise that resolves to either "backtest" or "live", giving you a simple way to adjust your code's behavior depending on the environment it's operating in. This is useful for things like displaying different information or enabling/disabling certain features based on whether you're testing or actively trading.

## Function getMinutesSinceLatestSignalCreated

This function helps you determine how much time has passed since the most recent trading signal was generated for a specific trading pair. It’s particularly handy if you need to implement cooldown periods, like after a stop-loss event, to prevent rapid re-entry. 

The function looks for the latest signal, regardless of whether it's still active or has been closed. It efficiently checks both your historical backtest data and your current live trading data to find this signal. If no signals are found, it will let you know with an error. The function automatically adjusts to whether you're running a backtest or a live trade. You just need to provide the symbol of the trading pair you're interested in.

## Function getMCPSchema

This function helps you access the blueprint, or schema, for a specific Model Context Protocol (MCP) within the backtest-kit framework. Think of it like looking up the defined structure of a data format. You provide the name of the MCP you're interested in, and the function returns the detailed schema associated with that name. This schema describes the expected data fields, types, and rules for that particular MCP. It's useful for validating data or understanding how different components within the system interact.

## Function getMaxDrawdownDistancePnlPercentage

This function helps you understand the risk profile of a trading strategy. It calculates the maximum drawdown distance, expressed as a percentage of the peak profit, that a position has experienced. Essentially, it tells you how far a position fell from its highest point before potentially recovering. The result represents the difference between the highest profit percentage achieved and the largest drawdown percentage, ensuring it’s never negative.  You need to specify the trading symbol (like 'BTC-USDT') to get this information for that specific asset. If no trading signals are present for the provided symbol, the function will raise an error.

## Function getMaxDrawdownDistancePnlCost

This function helps you understand how much risk your trading strategy took during a backtest. It calculates the largest difference between the highest profit you ever made and the lowest loss you experienced for a specific trading pair. 

Think of it as measuring the "distance" between your best and worst performance.  

The result will be zero or a positive number, representing the potential cost incurred if you had to manage that drawdown. If the backtest didn't generate any trading signals for the specified symbol, the function will let you know it can't calculate anything. You need to provide the trading pair symbol, like "BTC-USDT", to get the calculation.

## Function getLauncherSchema

This function helps you understand the structure of different backtesting launchers available within the framework. Think of it as a way to peek under the hood and see what configuration options are expected for a specific launcher, like a historical data downloader or a strategy execution environment. You provide the name of the launcher you're interested in, and it returns a detailed schema describing its settings. This schema acts as a blueprint, ensuring you provide the launcher with the correct information to function properly.



It's a handy tool for developers building custom launchers or wanting to validate the configurations they're using.

## Function getLatestSignal

This function helps you retrieve the most recent trading signal – whether it’s still active or has already been closed – for a specific trading pair. It’s handy if you need to implement things like cooldown periods, for instance, preventing a new trade from being placed shortly after a stop-loss trigger. The function checks both your historical backtest data and your current live trading data to find this latest signal. If there's absolutely no record of any signal for the specified trading pair, it will alert you. Importantly, it figures out whether you're in a backtesting environment or live trading mode automatically. You just need to provide the symbol of the trading pair you’re interested in.

## Function getFrameSchema

This function helps you understand the structure of a trading frame within the backtest-kit. Think of it as looking up the blueprint for a particular type of trading environment. You provide the name of the frame you're interested in, and it returns a detailed description of what that frame expects in terms of data and components. This is really useful for developers who want to build custom frames or understand how existing frames work internally. It essentially gives you the schema, or the technical definition, of a frame.

## Function getExchangeSchema

This function helps you find the specific details about a supported exchange within the backtest-kit framework. Think of it as looking up the blueprint for how trades work on a particular exchange like Coinbase Pro or Binance. You provide the name of the exchange you're interested in, and it returns a structured object containing all the important information about that exchange’s data format and trading rules. This is useful for understanding how to properly format your historical data or build strategies that interact with a specific exchange. The `exchangeName` is a unique identifier – make sure you use the correct name as registered within the framework.

## Function getDefaultConfig

This function provides a starting point for configuring your backtesting environment. It returns a large object filled with default values for various settings, like candle fetching behavior, reporting options, and signal generation parameters. Think of it as a cheat sheet – you can examine this object to understand all the possible configuration options and what their sensible defaults are. It’s a great resource when you're first setting up a backtest and want to understand all the available tuning knobs.

## Function getDefaultColumns

This function provides you with a set of pre-defined column configurations used for generating markdown reports within the backtest-kit framework. It essentially gives you a template of what columns are commonly used and how they're structured, covering areas like strategy results, performance metrics, risk events, and more. Think of it as a peek under the hood – it shows you the default layout for your reports. Examining the returned object helps you understand the possibilities for customizing your own report columns.

## Function getDate

This function, `getDate`, simply retrieves the current date. It's a handy way to know what date you're working with during your trading simulations or when running live. When you're backtesting, it will give you the date associated with the specific historical timeframe you're analyzing. Conversely, when running in a live environment, it provides the actual current date.

## Function getContext

This function lets you peek into the current environment where a method is running. It fetches a special object that holds details about things like which method is active and other relevant information. Think of it as getting a snapshot of the current situation within your backtest. You can use this to understand what's happening during the execution of your trading strategies.


## Function getConfig

This function lets you peek into the current settings used by the backtest-kit framework. It provides access to a wide range of configurable parameters that influence how backtests and trading simulations are performed. Think of it as a way to understand the inner workings and default behavior of the system. You get a read-only snapshot of these settings, ensuring you don't accidentally change them and potentially break something.

## Function getColumns

This function provides a way to see what columns are being used to generate your backtest reports. It essentially gives you a snapshot of the current column setup, letting you examine the data being displayed without accidentally changing anything. Think of it as a read-only view into how your reports are structured, offering insight into the types of data that are tracked and presented. This is useful for understanding the report's layout and the data it presents, ensuring consistency and facilitating custom report design.

## Function getClosePrice

This function helps you quickly grab the most recent closing price for a specific trading pair, like Bitcoin against USDT. You tell it which symbol you're interested in, such as "BTCUSDT", and the timeframe you want the price for, like a 1-minute or 4-hour candle.  It returns a promise that resolves to the closing price as a number. This is useful for making decisions based on the latest market data. 

You can request close prices for several timeframes, including very short intervals like 1 minute, and longer ones like a full day.

## Function getCandles

This function allows you to retrieve historical price data, known as candles, for a specific trading pair. Think of it as grabbing snapshots of the market over time.

You tell it which trading pair you're interested in, like "BTCUSDT" for Bitcoin against USDT, and how frequently you want the data, such as every minute or every hour.  

It then fetches a set number of candles – essentially a limited history of those prices – from the connected exchange. The data is pulled back from the present time.

## Function getBreakeven

This function helps you determine if a trade has reached its breakeven point, meaning it's made enough profit to cover the initial costs. It checks if the current price of a trading pair has moved enough in a profitable direction to offset fees and slippage.  You provide the symbol of the trading pair and the current price, and the function returns `true` if the breakeven has been achieved, and `false` otherwise.  The calculation considers a threshold based on percentage slippage and trading fees. It intelligently adjusts its behavior depending on whether you're running a backtest or a live trade.

## Function getBacktestTimeframe

This function lets you find out the dates that your backtest is using for a specific trading pair, like BTCUSDT. It returns a list of dates that represent the timeframe being analyzed. Think of it as checking what historical data your backtest is looking at. You just need to tell it the symbol of the trading pair you're interested in, and it will give you back the date range.

## Function getAveragePrice

This function, `getAveragePrice`, helps you figure out the average price of a trading pair, like BTCUSDT. It uses a method called Volume Weighted Average Price, or VWAP, which takes into account how much of the asset was traded at each price point.

Specifically, it looks at the last five minutes of trading data and calculates a typical price for each minute (based on the high, low, and closing prices).  Then, it combines those typical prices with the trading volume to get a weighted average.

If there's no trading volume data available, it falls back to simply calculating the average of the closing prices instead. To use it, you just need to provide the symbol of the trading pair you're interested in.

## Function getAggregatedTrades

This function lets you retrieve historical trade data for a specific trading pair, like BTCUSDT. It pulls this information directly from the exchange you're connected to. You can request all trades within a certain timeframe, or specify a maximum number of trades you want to receive. If you don't set a limit, it will gather trades going back a set number of minutes. If you do set a limit, it will fetch trades until it has enough to meet your request.

## Function getActionSchema

This function helps you find the details of a specific action within your trading strategy. Think of it as looking up the blueprint for how an action should be executed. You provide the name of the action you're interested in, and it returns a description of what that action involves, including what data it needs and what it does. It's useful when you need to understand or validate the structure of actions being used in your backtest.

## Function formatQuantity

The `formatQuantity` function helps you prepare quantity values for trading, ensuring they are formatted correctly for the specific exchange you're using. It takes a trading pair symbol, like "BTCUSDT", and the raw quantity as input. The function then applies the exchange's rules for decimal places, which is crucial for placing valid orders. This avoids potential errors caused by incorrect formatting and makes your trading operations more reliable.

## Function formatPrice

This function, `formatPrice`, helps you display prices correctly for different trading pairs. It takes the trading symbol, like "BTCUSDT," and the raw price value as input. The function then uses the exchange's specific formatting rules to ensure the price is shown with the correct number of decimal places, which is essential for accurate representation. Essentially, it handles the technicalities of price formatting so you don't have to.

## Function dumpText

This function lets you save raw text data, like logs or reports, associated with a specific trading signal. Think of it as a way to record information related to your trading decisions. It automatically figures out if you're running a backtest or a live trade and handles the details of associating the data with the correct signal for you. You just need to provide the data itself, including a description to help you understand it later.

## Function dumpTable

This function helps you display data as a nicely formatted table, specifically designed for analyzing trading results. It takes an array of objects, each representing a row in your table, and organizes them for easy viewing. The function cleverly figures out which signal to associate with this table data, whether it's a test run or a live trading scenario. It automatically identifies all the column headers based on the data itself, making sure everything is displayed clearly. 

Essentially, it’s a convenient way to present your backtest results or trading activity in a readable table format.


## Function dumpRecord

This function lets you save a record of data, essentially a snapshot of information, to be kept alongside a specific signal. Think of it as creating a labeled note associated with a particular trading signal.  It handles the details of where to save this record automatically, figuring out the signal and whether you're in a backtesting or live trading environment. You provide the record itself, a descriptive label, and a unique identifier for the record; the function takes care of the rest, ensuring it's stored correctly. This is great for creating detailed logs or storing specific data points related to your trading activity.

## Function dumpMCPStatus

This function lets you create a snapshot of your Model Context Protocol (MCP) data, which is useful for debugging and understanding what’s happening during a backtest or live trading session. It automatically figures out which signal you're working with and whether you're in backtest or live mode, so you don’t have to worry about that.

By default, it will save the MCP data as a Markdown file, including any images found within the data, and place them in specific folders.  You can also configure it to simply store the data in memory or suppress the dump entirely, providing different levels of detail and flexibility for your needs. The function takes a data transfer object (DTO) containing information like the bucket name, dump ID, messages, and a description to help organize and identify the snapshot.

## Function dumpJson

This function lets you save complex data structures, like the results of calculations or the state of your trading system, as JSON files. Think of it as a way to create snapshots of your backtest or live trading process. The function automatically handles the specifics of whether you’re running a backtest or a live trade and organizes these snapshots within a designated storage area.  It also cleverly resolves any active signals, so you don't have to manage them manually. You provide a name for the snapshot (dumpId), a description of its contents, and the JSON data itself, and the function takes care of the rest.

## Function dumpError

This function lets you record error details, associating them with a specific data bucket and a unique identifier. Think of it as creating a log entry for a problem, linking it to the context where it occurred. It automatically figures out whether you're running a backtest or a live trading session. The `dto` object you provide contains the bucket name, a dump ID, the actual error description, and a brief explanation of what went wrong. This helps with debugging and tracking issues during your trading processes.

## Function dumpAgentAnswer

This function lets you save a complete record of an agent's conversation, including all the messages exchanged. It's designed to capture a snapshot of the interaction for later review or analysis. The function automatically figures out which signal the conversation belongs to and whether you're running a backtest or a live trading session.

You provide a data object containing the bucket name, a unique identifier for the dump, the actual messages from the conversation, and a descriptive note to help you remember what the dump represents.  The function then handles the rest, saving the complete history.


## Function commitTrailingTakeCost

This function helps you update the trailing take-profit price to a specific level. It simplifies the process by automatically calculating the necessary percentage shift from the original take-profit distance. Think of it as setting a fixed take-profit target, and the system figures out how to adjust the trailing mechanism to achieve that. It handles the details of determining whether you're in a backtesting or live trading environment, and also gets the current market price to ensure the adjustment is accurate. You just provide the symbol you’re trading and the new take-profit price you want.


## Function commitTrailingTake

This function helps you fine-tune your trailing take-profit levels for open trades. It lets you adjust the distance of your take-profit order as the price moves, keeping your profit potential dynamic.

Crucially, it bases its calculations on the original take-profit distance you set when the trade began, avoiding compounding errors that can happen if you calculate based on previous adjustments. 

When you adjust the take-profit, it only makes changes that move it *closer* to your entry price, ensuring a more conservative approach - it won't make your take-profit more aggressive.

You can use it to move your take-profit closer or further away from your entry price – a negative shift brings it closer, and a positive shift moves it further out. The function automatically adapts to whether you're in backtesting or live trading mode. 

It requires the trading symbol, the percentage shift you want to apply, and the current market price.

## Function commitTrailingStopCost

This function lets you update the trailing stop-loss order to a specific price. Think of it as setting a fixed stop-loss level. It handles the complexities of converting that price into the system's internal representation, which uses a percentage shift from the original stop-loss distance. The function automatically figures out if it's running in a backtesting or live trading environment and will also get the current market price to ensure the adjustment is calculated correctly. You just need to provide the trading symbol and the new stop-loss price you want to set.

## Function commitTrailingStop

The `commitTrailingStop` function helps you fine-tune your trailing stop-loss orders. It lets you adjust the distance of your stop-loss, calculated as a percentage of the original stop-loss level you set when you first entered the trade. 

It's really important to remember that this function always works based on the original stop-loss distance, so repeated adjustments won't cause errors. If you want to tighten your stop-loss (move it closer to your entry price), use a negative percentage shift; to loosen it, use a positive percentage shift.

The function is smart about updates; it only moves the stop-loss if the new position is actually more protective of your profits.  For long positions, it will only allow the stop-loss to move upwards, and for short positions, it only allows movement downwards. 

Finally, this function automatically adapts to whether you're running a backtest or a live trade. It takes the trading symbol, the percentage adjustment you want to make, and the current market price as input.

## Function commitSignalNotify

This function lets you send informational messages about your trading strategy. Think of it as a way to leave notes for yourself or trigger external alerts without actually changing your positions. It’s great for logging important events that happen during a trade, like when an indicator reaches a certain level or you spot an unusual trading volume. 

The function automatically knows which trading pair it’s working with, what strategy and exchange are in use, and the timeframe being analyzed. It also automatically fetches the current price for the trading pair. You can add extra details to these messages with the `payload` parameter, allowing you to customize what information is sent out.

## Function commitPartialProfitCost

This function lets you automatically close a portion of your trade when you reach a certain profit level, expressed in dollar amounts. It's a simpler way to take profits compared to manually calculating percentages.

Think of it like this: if you want to lock in $150 of profit, this function will handle the calculations and execute the trade for you, automatically adjusting the percentage closed based on your initial investment.

You can also add a note to the partial close record, which is useful for tracking your reasoning behind the action. The function takes care of figuring out if it's running in a backtest or live trading environment and also gets the current price for you, so you don’t have to do that yourself. Just provide the symbol you're trading and the dollar amount you want to profit, or the cost and note details.


## Function commitPartialProfit

This function lets you partially close an open trade when the price is moving in a profitable direction, essentially moving you closer to your take profit target. You can tell it which symbol to act on and specify the percentage of the remaining position you want to close, ranging from 0 to 100.  You also have the option to add a note to the partial close record for tracking purposes. It automatically handles whether it's running in a backtesting environment or a live trading situation, so you don’t need to worry about that.

## Function commitPartialLossCost

This function lets you partially close a trade to limit losses, specifically by specifying a dollar amount you want to close. It's a shortcut – it automatically calculates the percentage of your position you need to close based on the dollar amount you provide. 

Think of it as a way to move towards your stop-loss order in a controlled manner.

It handles the details of knowing whether you're in a backtest or live trading environment and gets the current price for you. You can either provide a dollar amount to close, or include a note to record why you're closing that portion of the trade.

## Function commitPartialLoss

This function lets you close a portion of an open position, specifically when the price is moving in a direction that would trigger your stop-loss.  It’s useful for managing risk and taking profits in stages. You can specify the percentage of the remaining position you want to close, or provide additional details like a note to record why you made the partial close. The framework automatically knows whether it’s running a backtest or a live trade, so you don't need to worry about configuring that.

## Function commitDividend

This function allows you to record dividend or staking accruals for a specific trading symbol. It's designed to be used by your application logic, as the backtest-kit doesn't automatically track when these accruals should happen. Think of it as a way to tell the system, "Hey, this position just earned a dividend!"

When you record a dividend, it affects the position's profit and loss (PNL) calculations. Cash dividends add directly to the PNL, while asset dividends (like staking rewards paid in the traded asset) are valued at the current price. These accruals are permanently factored into PNL and won't be affected by leverage.

You can specify the amount and type of accrual (cash or asset) –  a positive amount credits the position, while a negative amount charges it. To reverse a previously recorded accrual, simply record it again with the opposite sign. 

The function will return false if it can’t process the dividend – for example, if the amount isn't a valid number or the accrual type is unrecognized – without causing an error.


## Function commitCreateTakeProfit

This function lets you tell backtest-kit that a take-profit order for a position has already been filled on the exchange, even if it happened outside of the framework's usual VWAP calculations. 

It's useful because exchanges can fill take-profit orders at extreme prices, like a candle's high or low, so the framework needs to know when that's happened.

The function essentially acknowledges that a position has been closed due to a take-profit order, ensuring the framework's records match reality. If there's no active position with a pending take-profit, this function does nothing.

You provide the trading symbol and optionally a payload with an ID and note for tracking purposes. The framework will handle whether it's a backtest or live execution automatically.

## Function commitCreateStopLoss

This function lets you tell backtest-kit that a stop-loss order for a position has actually been filled by the exchange. This is important because sometimes the exchange will execute a stop-loss at a price different from what the framework initially calculated, particularly when it's triggered by a high or low price point.

It essentially acknowledges that a position has been closed due to a stop-loss, even if the framework's standard stop-loss check wasn't directly triggered.

The function makes sure to work correctly whether you're in a backtesting environment or a live trading scenario. 

You can include extra information like an order ID or a note with the function call if needed, using the optional payload parameter. If there's no pending position, this function does nothing.

## Function commitCreateSignal

This function lets you manually feed signals into the backtest or live trading system. Instead of the system generating signals automatically, you can provide your own data. The signal will be processed immediately, either opening a trade at the current price if you don’t specify a target price, or scheduling a trade to open when the target price is reached.

It’s important to understand that the signal will be applied in a very specific, consistent way: during the same tick the function is called, or the next tick if it’s too late. This ensures that the position's timeline aligns properly between backtesting and live trading.

The system checks that your signal data is valid and won't interfere with other pending actions. It automatically adjusts its behavior depending on whether it’s running a backtest or a live trading session. 

You’ll need to provide the trading symbol and a Signal DTO object containing the signal details.

## Function commitClosePending

This function helps you close an existing pending order without interrupting your trading strategy's normal operation. Think of it as a way to manually cancel a pending order that's already been placed, but you still want the strategy to keep running and potentially generate new signals. It's designed to work seamlessly whether you're backtesting or live trading, handling the environment automatically. You can optionally add a note or ID to the closure for record-keeping purposes. Importantly, this won't trigger any stop flags, so your strategy will continue generating signals as usual.

## Function commitCancelScheduled

This function lets you cancel a scheduled trading signal without interrupting your strategy's overall execution. Think of it as removing a signal that was set to trigger later, but still allowing your strategy to keep running and generating new signals. It's specifically designed to clear out those waiting signals – the ones that are paused until a certain price is reached. Importantly, this doesn't impact any current orders or stop the strategy itself; it just removes the scheduled signal. The function intelligently adapts to whether you’re in a backtesting environment or a live trading setting.

You can also add a note or ID to the cancellation for record-keeping purposes using the optional payload.

## Function commitBreakeven

This function helps manage your trading positions by automatically adjusting your stop-loss order. Specifically, it moves your stop-loss to the entry price – effectively making your position risk-free – once the price has moved in your favor enough to cover the transaction costs and a small buffer.  It figures out the exact price threshold needed for this move based on predefined percentages for slippage and fees.  You don’t need to worry about whether you're in a backtesting or live trading environment, as the function handles that automatically, and it also retrieves the current price for you. You just need to provide the trading pair symbol to use it.

## Function commitAverageBuy

The `commitAverageBuy` function helps you add to a position using a dollar-cost averaging strategy. It automatically calculates the current market price and adds a new buy order to the position’s history, keeping track of the average entry price. You can specify the amount to buy as a number, or provide additional details like a note for the entry. This function handles whether you're in a backtesting or live trading environment and makes it easy to add buy orders to your trading strategy.


## Function commitActivateScheduled

This function lets you manually trigger a scheduled signal before the price actually reaches the target you set. Think of it as a way to jumpstart a trade based on your signals. It essentially sets a flag that the trading strategy will pick up on the next price update. The framework automatically knows if it's running a backtest or a live trade, so you don’t have to worry about that.

You provide the symbol of the trading pair you're working with, and optionally, you can include extra information like an ID and a note to help you keep track of why you activated the signal early.

## Function checkCandles

This function helps ensure that the data your backtesting strategy needs, specifically the historical price data (candles), is already available and ready to go. It works by quickly checking the storage system to see if the required candles are present. Instead of loading all the data, it efficiently verifies if each timestamp has a corresponding candle, making the process much faster and preventing unnecessary downloads if something is missing. The `params` object provides the information needed to perform this check.

## Function cacheCandles

This function helps make sure your trading system has the historical price data it needs. It checks if the candle data for a specific trading symbol, time interval, and date range already exists. If the data is missing, it automatically downloads it and verifies it again to ensure accuracy. This process includes a built-in retry mechanism for extra reliability, meaning it'll attempt to get the data if the initial download fails. You provide the symbol, interval, start and end dates, the exchange name, and optional callbacks to monitor the progress of the check and warm-up phases.

## Function addWorkerSchema

This function lets you tell the backtest-kit framework about a new worker. Think of a worker as a dedicated unit that handles a specific trading setup – it connects your strategy to an exchange and defines the timeframe it operates in. When you register a worker, you’re essentially saying, "Hey, I have this strategy, exchange, and timeframe combination I want to test or trade with." 

It’s important to note that the symbols (the specific assets being traded) aren’t included in the worker’s definition; they are provided when the worker actually runs. The framework then creates a separate process for each worker to handle all the symbols.

## Function addWalkerSchema

This function lets you register a "walker," which is essentially a tool for comparing how different trading strategies perform against each other. Think of it as setting up a controlled experiment where you run several strategies on the same data and then see which one comes out on top based on a chosen performance measure. You provide a configuration object that tells the walker how to run these tests and what to look for in the results. This is how you can systematically analyze and compare your strategies.

## Function addSweepSchema

This function lets you define and register sweep configurations, which are essentially automated experiments for your trading strategies. Think of it as a way to systematically test different parameter combinations within your ideas, allowing you to optimize their performance.  The sweep process runs through historical data, simulates trading with various parameters, and evaluates the results to identify the best settings.  You can specify axes for parameter variation, but if you leave them out, the framework will use default bounds for the testing. Essentially, it helps you find the sweet spot for your trading strategy’s parameters by efficiently exploring many possibilities.


## Function addStrategySchema

This function lets you tell backtest-kit about a new trading strategy you’ve created. Think of it as registering your strategy with the system so it can be used for backtesting and live trading. When you register a strategy, the framework automatically checks to make sure it's set up correctly, including that the signals it generates are valid, signals aren't being sent too often, and that the strategy's data can be saved safely even if there are unexpected problems. 

You provide the framework with a configuration object describing your strategy; this object is what `strategySchema` represents. This ensures your strategies adhere to the framework’s standards for stability and accuracy.

## Function addSizingSchema

This function lets you tell backtest-kit how you want to determine the size of your trades. You're essentially defining a sizing strategy – whether it’s based on a fixed percentage of your capital, a Kelly Criterion approach, or something tied to Average True Range (ATR).  You specify details like the risk you're comfortable taking, limits on position sizes, and even custom calculations you might want to trigger during the sizing process. This helps the framework accurately simulate your trading decisions. Think of it as plugging in your personal rules for how much to invest in each trade.

## Function addRiskSchema

This function lets you tell the backtest-kit framework about your risk management rules. Think of it as setting up guardrails for your trading strategies. 

You can use it to define limits on how many trades your strategies can hold at once, or even create more complex checks based on things like portfolio balance or how different strategies are related. 

Importantly, risk rules are shared across all strategies you're testing, which means the framework can analyze how your trading activities impact each other from a risk perspective. It's like having a central risk manager overseeing everything.

## Function addMCPSchema

This function lets you connect your trading strategy to an external system, often referred to as an MCP agent. Think of it as creating a link that allows the agent to monitor your strategy's performance and potentially send commands. 

When you register an MCP schema, the framework will share real-time status updates and position commands with the connected agent. 

The MCP provides a way for the agent to view your portfolio, and if you don't specify a custom renderer, it will default to sending basic text updates for each symbol you trade. Essentially, this function bridges your strategy to an external monitoring and control system.

## Function addLauncherSchema

This function lets you register a new launcher within the backtest-kit framework. Think of a launcher as a way to connect a specific trading strategy to a particular environment, like a backtest, paper trading, or even live trading. It essentially links things together – your strategy, the exchange you’re using, and the data frame – so they all work in sync when you start a run. You provide a configuration object that defines how this launcher should work, and the framework keeps track of it for later use.

## Function addFrameSchema

This function lets you tell backtest-kit about a new timeframe you want to use for your backtesting. Think of it as defining how your historical data will be broken down into manageable chunks. You provide a configuration object that specifies the start and end dates of your backtest, the frequency of the data (like daily, hourly, or even minute-by-minute), and a way to handle events related to those timeframes. By registering these timeframes, backtest-kit knows how to properly structure and process your data for your trading strategies.

## Function addExchangeSchema

This function lets you tell backtest-kit about a new data source for trading, like a specific cryptocurrency exchange. You provide a configuration object that outlines how to fetch historical price data, how to format prices and quantities, and how to calculate things like the VWAP (volume-weighted average price). Think of it as registering a new trading venue for your backtesting scenarios, allowing the framework to access and utilize its data. The `exchangeSchema` object holds all the essential details needed for the framework to work with that exchange.

## Function addActionSchema

This function lets you plug in custom actions to your backtest kit strategies. Think of actions as a way to react to events happening during your trading simulation – like when a signal is generated, or a trade hits a profit target. You can use these actions to do things like log those events, send notifications to a messaging service, or even trigger other custom logic.  Essentially, it's how you connect your strategy to external systems or tools for monitoring, analysis, or more complex workflows. You define how these actions behave through a configuration object, which you provide to this function.

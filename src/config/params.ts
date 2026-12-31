import type { CandleInterval } from "../interfaces/Exchange.interface";

export const GLOBAL_CONFIG = {
  /**
   * Time to wait for scheduled signal to activate (in minutes)
   * If signal does not activate within this time, it will be cancelled.
   */
  CC_SCHEDULE_AWAIT_MINUTES: 120,
  /**
   * Number of candles to use for average price calculation (VWAP)
   * Default: 5 candles (last 5 minutes when using 1m interval)
   */
  CC_AVG_PRICE_CANDLES_COUNT: 5,
  /**
   * Slippage percentage applied to entry and exit prices.
   * Simulates market impact and order book depth.
   * Applied twice (entry and exit) for realistic execution simulation.
   * Default: 0.1% per transaction
   */
  CC_PERCENT_SLIPPAGE: 0.1,
  /**
   * Fee percentage charged per transaction.
   * Applied twice (entry and exit) for total fee calculation.
   * Default: 0.1% per transaction (total 0.2%)
   */
  CC_PERCENT_FEE: 0.1,
  /**
   * Minimum TakeProfit distance from priceOpen (percentage)
   * Must be greater than (slippage + fees) to ensure profitable trades
   *
   * Calculation:
   * - Slippage effect: ~0.2% (0.1% × 2 transactions)
   * - Fees: 0.2% (0.1% × 2 transactions)
   * - Minimum profit buffer: 0.1%
   * - Total: 0.5%
   *
   * Default: 0.5% (covers all costs + minimum profit margin)
   */
  CC_MIN_TAKEPROFIT_DISTANCE_PERCENT: 0.5,
  /**
   * Minimum StopLoss distance from priceOpen (percentage)
   * Prevents signals from being immediately stopped out due to price volatility
   * Default: 0.5% (buffer to avoid instant stop loss on normal market fluctuations)
   */
  CC_MIN_STOPLOSS_DISTANCE_PERCENT: 0.5,
  /**
   * Maximum StopLoss distance from priceOpen (percentage)
   * Prevents catastrophic losses from extreme StopLoss values
   * Default: 20% (one signal cannot lose more than 20% of position)
   */
  CC_MAX_STOPLOSS_DISTANCE_PERCENT: 20,
  /**
   * Maximum signal lifetime in minutes.
   * Also used as the default when minuteEstimatedTime is not provided in ISignalDto.
   * Prevents eternal signals that block risk limits for weeks/months.
   * Use Infinity to allow signals to live indefinitely (until TP/SL or explicit close).
   * Default: 1440 minutes (1 day)
   */
  CC_MAX_SIGNAL_LIFETIME_MINUTES: 1_440,
  /**
   * Maximum time allowed for signal generation (in seconds).
   * Prevents long-running or stuck signal generation routines from blocking
   * execution or consuming resources indefinitely. If generation exceeds this
   * threshold the attempt should be aborted, logged and optionally retried.
   *
   * Default: 180 seconds (3 minutes)
   */
  CC_MAX_SIGNAL_GENERATION_SECONDS: 180,
  /**
   * Number of retries for getCandles function
   * Default: 3 retries
   */
  CC_GET_CANDLES_RETRY_COUNT: 3,
  /**
   * Delay between retries for getCandles function (in milliseconds)
   * Default: 5000 ms (5 seconds)
   */
  CC_GET_CANDLES_RETRY_DELAY_MS: 5_000,
  /**
   * Maximum number of candles to request per single API call.
   * If a request exceeds this limit, data will be fetched using pagination.
   * Also the replay window of an Infinity-hold backtest position; with a
   * frame `watchInterval` coarser than 1m the window is rounded to whole spans.
   * Default: 1000 candles per request
   */
  CC_MAX_CANDLES_PER_REQUEST: 1_000,
  /**
   * Maximum allowed deviation factor for price anomaly detection.
   * No price of a candle may be more than this factor away from its reference.
   *
   * Reasoning:
   * - Incomplete candles from Binance API typically have prices near 0 (e.g., $0.01-1)
   * - Normal BTC price ranges: $20,000-100,000
   * - Factor 1000 catches prices below $20-100 when the neighbours are at $20,000-100,000
   * - Factor 100 would be too permissive (allows $200 when the neighbours are at $20,000)
   * - Factor 10000 might be too strict for low-cap altcoins
   *
   * Example: BTC at $50,000 reference → allowed [$50, $50,000,000]
   *
   * The reference is LOCAL: the median close of the sane candles within 2
   * bars on each side of the candle, itself included (getCandleAnomalyFlags).
   * A bad tick is thousands of times off its neighbours and is caught; a
   * genuine crash moving in 10-100x steps passes bar by bar. Checked in both
   * directions (too low and too high).
   *
   * Read in two places: by the engine (validateCandles, on every candle batch
   * the exchange adapter returns — a hit throws) AND by the helpers
   * getCandlesFilled / getCandlesSampled, which apply the same rule to the raw
   * source rows to decide which candles to repair (see
   * CC_GET_CANDLES_MAX_ANOMALY_STREAK).
   */
  CC_GET_CANDLES_PRICE_ANOMALY_THRESHOLD_FACTOR: 1_000,

  /**
   * HELPER-ONLY PARAMETER. The engine itself never reads it: it is consumed
   * exclusively by the exported candle-fetcher helpers getCandlesFilled and
   * getCandlesSampled (the HOF wrappers an exchange adapter builds its
   * getCandles from), as the default of their `maxAnomalyStreak` config.
   * An adapter that does not use those helpers is unaffected.
   *
   * Maximum number of CONSECUTIVE anomalous source candles that getCandlesFilled
   * replaces with a flat fill (last known close, volume 0) before throwing.
   *
   * An anomalous candle fails the structural rules of validateCandles
   * (non-finite values, zero/negative prices, negative volume, high < low) or
   * has a price more than CC_GET_CANDLES_PRICE_ANOMALY_THRESHOLD_FACTOR times
   * away from its NEIGHBOURS (median close of the sane rows within 2 bars on
   * each side, itself included). Unlike the engine's validateCandles, the
   * reference is local, not the window median: a bad tick (Yahoo: low 0.00043
   * at price 1.07) is thousands of times off its neighbours and is repaired
   * like a gap, while a genuine crash moving in 10-100x daily steps (LUNA,
   * May 2022) passes bar by bar. A longer streak means the feed itself is
   * broken — throw rather than fabricate a flat market.
   *
   * Default for the `maxAnomalyStreak` config of getCandlesFilled /
   * getCandlesSampled; overridable per call. Set to 0 to throw on the first
   * anomalous candle.
   *
   * Default: 3
   */
  CC_GET_CANDLES_MAX_ANOMALY_STREAK: 3,

  /**
   * HELPER-ONLY PARAMETER. The engine itself never reads it: it is consumed
   * exclusively by the exported candle-fetcher helpers getCandlesFilled and
   * getCandlesSampled (the HOF wrappers an exchange adapter builds its
   * getCandles from), as the default of their `maxGapStreak` config.
   * An adapter that does not use those helpers is unaffected.
   *
   * Maximum number of CONSECUTIVE grid positions WITHOUT a sane source candle
   * (missing rows and anomalous rows alike) that getCandlesFilled fills with a
   * flat candle before throwing. Measured in candles of the requested interval
   * and counted across request boundaries (from the last sane candle before
   * the window), so a long outage cannot be laundered by many short requests.
   *
   * Tells a technical pause apart from a dead symbol: a long weekend or a few
   * days of exchange downtime on a daily feed are filled flat from the last
   * close, a delisting / suspension that lasts longer throws instead of
   * fabricating weeks of a flat market where stops never fire.
   *
   * The default is sized for DAILY feeds (one trading week). For a 1m feed set
   * it per call or globally to the longest maintenance window you accept, or
   * Infinity to disable the limit (legacy unbounded fill).
   *
   * Default for the `maxGapStreak` config of getCandlesFilled /
   * getCandlesSampled; overridable per call.
   *
   * Default: 7
   */
  CC_GET_CANDLES_MAX_GAP_STREAK: 7,

  /**
   * Controls visibility of signal notes in markdown report tables.
   * When enabled, the "Note" column will be displayed in all markdown reports
   * (backtest, live, schedule, risk, etc.)
   *
   * Default: false (notes are hidden to reduce table width and improve readability)
   */
  CC_REPORT_SHOW_SIGNAL_NOTE: false,
  /**
   * Skips writing "idle" tick events to the report .jsonl files on disk
   * (LiveReportService / BacktestReportService).
   *
   * An idle tick means "no pending and no scheduled signal" — on a quiet
   * symbol the live loop produces one such row per tick, forever, so silent
   * symbols dominate report disk usage while carrying no information beyond
   * "still alive". Enabling this flag drops ONLY the idle rows; every event
   * of an actual position lifecycle (scheduled, waiting, opened, active,
   * closed, cancelled) is still written unconditionally.
   *
   * Default: false (idle rows are written — legacy behavior)
   */
  CC_REPORT_SKIP_IDLE_EVENTS: true,
  /**
   * Minimum duration (in milliseconds) a performance metric event must have to
   * be written to the performance report .jsonl on disk (PerformanceReportService).
   *
   * The performance emitter fires on EVERY unit of work — including
   * "backtest_timeframe" (one event per processed timeframe/tick), so an idle
   * backtest floods the report with sub-millisecond rows that carry no
   * diagnostic value. The report exists for bottleneck analysis: a fast
   * operation is not a bottleneck. Rows at or above the threshold (genuinely
   * slow ticks, signal processing, run totals) are always written.
   *
   * Set to 0 to write every event (legacy behavior).
   * Set to Infinity to disable performance report writes entirely.
   *
   * Default: 300 ms (drops the per-tick noise, keeps everything slow enough to matter)
   */
  CC_REPORT_PERFORMANCE_MIN_DURATION_MS: 300,
  /**
   * Minimum interval between risk-rejection rows written to the risk report
   * .jsonl for a single rejection identity (RiskReportService).
   *
   * A risk rejection rolls back the signal-generation throttle so the open
   * retries on the NEXT tick — a deterministic strategy stuck against a risk
   * limit therefore produces the SAME rejection on every tick, flooding the
   * report with one fat row (full signal snapshot) per minute per symbol.
   * The throttle keys rows by the execution identity alone (symbol +
   * strategy + exchange + frame): the FIRST rejection is always written,
   * every further rejection for that identity — regardless of its reason —
   * is dropped until the interval elapses (measured by the EVENT timestamp,
   * so backtest replay throttles by virtual time, not wall clock). The
   * reason fields (rejectionNote / rejectionId) are still carried in each
   * written row.
   *
   * Set to 0 to write every rejection (legacy behavior).
   *
   * Default: 900000 ms (15 minutes — mirrors CC_NOTIFICATION_ORDER_CHECK_TTL)
   */
  CC_REPORT_RISK_REJECTION_TTL_MS: 900_000,
  /**
   * Minimum improvement (in PnL percent) of the peak-profit record over the
   * LAST WRITTEN one required to write a new row to the highest_profit report
   * .jsonl (HighestProfitReportService).
   *
   * A peak record updates on ANY strict VWAP improvement, so a steady
   * trending hour beats the record on nearly every candle — one row per
   * minute for the whole trend. This gate collapses that grind into a few
   * meaningful steps: the FIRST record of a signal is always written, the
   * next one only when its peak PnL improved by at least this many percent
   * over the previously written row. Internal tracking (signal._peak, the
   * crash-recovery persist and the final peak stats in the closed row) stays
   * EXACT — only the event/report channel is thinned.
   *
   * Set to 0 to write every record (legacy behavior).
   *
   * Default: 0.5 (percent PnL per written step)
   */
  CC_REPORT_HIGHEST_PROFIT_MIN_STEP_PERCENT: 0.5,
  /**
   * Minimum worsening (in PnL percent) of the max-drawdown record over the
   * LAST WRITTEN one required to write a new row to the max_drawdown report
   * .jsonl (MaxDrawdownReportService).
   *
   * Mirror of CC_REPORT_HIGHEST_PROFIT_MIN_STEP_PERCENT for the loss side: a
   * steady decline sets a new trough on nearly every candle. The FIRST
   * record of a signal is always written, the next one only when its
   * drawdown PnL worsened by at least this many percent versus the
   * previously written row. Internal tracking (signal._fall, persist,
   * final drawdown stats in the closed row) stays EXACT.
   *
   * Set to 0 to write every record (legacy behavior).
   *
   * Default: 0.5 (percent PnL per written step)
   */
  CC_REPORT_MAX_DRAWDOWN_MIN_STEP_PERCENT: 0.5,
  /**
   * Breakeven threshold percentage - minimum profit distance from entry to enable breakeven.
   * When price moves this percentage in profit direction, stop-loss can be moved to entry (breakeven).
   *
   * Calculation:
   * - Slippage effect: ~0.2% (0.1% × 2 transactions)
   * - Fees: 0.2% (0.1% × 2 transactions)
   * - Total: 0.4%
   * - Added buffer: 0.2%
   * - Overall: 0.6%
   *
   * Default: 0.2% (additional buffer above costs to ensure no loss when moving to breakeven)
   */
  CC_BREAKEVEN_THRESHOLD: 0.2,
  /**
   * Time offset in minutes for order book fetching.
   * Subtracts this amount from the current time when fetching order book data.
   * This helps get a more stable snapshot of the order book by avoiding real-time volatility.
   *
   * Default: 10 minutes
   */
  CC_ORDER_BOOK_TIME_OFFSET_MINUTES: 10,
  /**
   * Maximum depth levels for order book fetching.
   * Specifies how many price levels to fetch from both bids and asks.
   *
   * Default: 20 levels
   */
  CC_ORDER_BOOK_MAX_DEPTH_LEVELS: 1_000,

  /**
   * Maximum minutes of aggregated trades to fetch when no limit is provided.
   * If limit is not specified, the system will fetch aggregated trades for this many minutes starting from the current time minus the offset.
   * Binance requirement
   */
  CC_AGGREGATED_TRADES_MAX_MINUTES: 60,

  /**
   * Maximum number of events to keep in backtest markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_BACKTEST_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in breakeven markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_BREAKEVEN_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in heatmap markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_HEATMAP_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in highest profit markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_HIGHEST_PROFIT_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in max drawdown markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_MAX_DRAWDOWN_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of journal rows to keep in budget markdown report storage.
   * Older rows are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 rows
   */
  CC_MAX_BUDGET_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in live markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_LIVE_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in partial markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_PARTIAL_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in risk markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_RISK_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in schedule markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_SCHEDULE_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in strategy markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_STRATEGY_MARKDOWN_ROWS: 250,
  /**
   * Maximum number of events to keep in sync markdown report storage.
   * Older events are removed (FIFO) when this limit is exceeded.
   *
   * Default: 250 events
   */
  CC_MAX_SYNC_MARKDOWN_ROWS: 250,
  /**
   * Number of top strategies to include in the walker comparison table.
   *
   * Default: 10 strategies
   */
  CC_WALKER_MARKDOWN_TOP_N: 10,
  /**
   * Maximum number of performance metric events to keep in storage.
   * Older events are removed when this limit is exceeded.
   * Higher than other report event limits because performance metrics are lightweight
   * and benefit from larger sample sizes for accurate statistical analysis.
   *
   * Default: 10000 events
   */
  CC_MAX_PERFORMANCE_MARKDOWN_ROWS: 10_000,
  /**
   * Maximum number of notifications to keep in storage.
   * Older notifications are removed when this limit is exceeded.
   *
   * Default: 500 notifications
   */
  CC_MAX_NOTIFICATIONS: 500,
  /**
   * Minimum interval between `order_sync.check` notifications for a single signalId.
   * Order-ping events (syncPendingSubject) fire on every live tick, so the
   * NotificationAdapter throttles them: a signal produces at most one check
   * notification per this interval. The throttle entry is removed when the
   * signal is closed or cancelled.
   *
   * Default: 900000 ms (15 minutes)
   */
  CC_NOTIFICATION_ORDER_CHECK_TTL: 900_000,
  /**
   * Maximum number of signals to keep in storage.
   * Older signals are removed when this limit is exceeded.
   *
   * Default: 50 signals
   */
  CC_MAX_SIGNALS: 50,

  /**
   * Maximum number of log lines to keep in storage.
   * Older log lines are removed when this limit is exceeded.
   * This helps prevent unbounded log growth which can consume memory and degrade performance over time.
   *
   * Default: 1000 log lines
   */
  CC_MAX_LOG_LINES: 1_000,

  /**
   * Enables mutex locking for candle fetching to prevent concurrent fetches of the same candles.
   * This can help avoid redundant API calls and ensure data consistency when multiple processes/threads attempt to fetch candles simultaneously.
   *
   * Default: true (mutex locking enabled for candle fetching)
   */
  CC_ENABLE_CANDLE_FETCH_MUTEX: true,

  /**
   * Enables cooperative interleaving of concurrently running backtests after each candle fetch.
   *
   * Mechanism (implemented in `Candle.spinLock`):
   * - After `getNextCandles` resolves, the current backtest awaits
   *   `Promise.race([_spin.toPromise(), sleep(50)])`, where `_spin` is emitted whenever
   *   another caller acquires the candle-fetch mutex.
   * - This hands the event loop to a peer backtest waiting on the same mutex, so multiple
   *   parallel `Backtest.run` / `Walker` workloads progress in round-robin fashion instead
   *   of one monopolizing the event loop until completion.
   * - The spin is skipped entirely when `Lookup.isParallel` is `false` (single active workload —
   *   no peer to yield to) or when `CC_ENABLE_CANDLE_FETCH_MUTEX` is disabled.
   *
   * Default: true (parallel backtests are interleaved on each candle fetch boundary)
   */
  CC_ENABLE_BACKTEST_PARALLEL_SPIN: true,

  /**
   * Keeps the parallel runs of one process on the same logical time: its backtests one
   * timeframe at a time, its live runs one minute at a time.
   *
   * Mechanism (implemented in `Lockstep`, used by `BacktestLogicPrivateService.run` and
   * `LiveLogicPrivateService.run`):
   * - Backtest: every timeframe iteration (the tick and, when a signal opens, the candle replay
   *   of that signal) runs under a process-wide FIFO mutex and releases it before the next
   *   timeframe, so concurrent `Backtest.run` / `Backtest.background` workloads interleave
   *   A(t0) B(t0) A(t1) B(t1) … and never drift apart by more than one timeframe.
   * - Every iteration starts behind a time barrier: it waits until every running peer has
   *   reached its timeframe (executed up to it, or parked on it with nothing left before it).
   *   Ticks of the SAME timeframe are a tie broken by the lockstep key (the symbol first):
   *   with a shared `Budget` that order is the priority at the money — it decides who reserves
   *   first when several symbols signal in the same hour, whatever order they were launched in.
   * - A replay spans many timeframes in one iteration, so inside it `StrategyConnectionService`
   *   calls the orchestrator from its schedule / active ping callbacks (one per replayed candle)
   *   and on the last candle before every boundary the replay hands the lock off and waits until
   *   every peer has executed up to that boundary. The boundaries follow the finest timeframe
   *   step among the running backtests, so a 1h replay yields to a 15m peer every 15 minutes.
   * - Live: every tick of every live run takes the same mutex and releases it before the wait
   *   for the next candle, so the ticks of one minute run one after the other in FIFO order
   *   (A(m0) B(m0) A(m1) B(m1) …) and every tick starts behind the same time barrier. The
   *   minute of a tick is the minute the run woke up for, not the wall clock at which it got
   *   the lock: a run held behind a slow peer evaluates the candle it woke up for, the clocks
   *   of the group stay within one candle and the minutes passed meanwhile are skipped by the
   *   whole group (every run wakes on the next candle). A live tick evaluates one candle, so
   *   there is no hand-off inside it. The price: a tick that takes three minutes holds the
   *   TP / SL monitoring of every other symbol for those three minutes.
   * - A strategy that blocks inside `getSignal` or a ping handler (an LLM call, a `sleep`)
   *   therefore parks its peers at the same `when`; shared state such as `Budget` sees the
   *   symbols in time order, a write from the middle of a replay included.
   * - While the lock is held the generator still yields to its consumer, and the progress /
   *   tick listeners run under it too. The whole group therefore moves at the pace of its
   *   SLOWEST consumer or listener: a `for await` body or a `listenBacktestProgress` handler
   *   that writes to a database or a network per result slows every parallel run, not
   *   only its own. This is a slowdown, never a hang, and the no-progress warning of the
   *   peer wait does not fire for it (the slow party holds the lock, it is not outside it) —
   *   keep consumers and listeners cheap, or batch their work. A consumer that waits for
   *   ANOTHER run's progress inside the `for await` body would deadlock.
   * - Makes `CC_ENABLE_BACKTEST_PARALLEL_SPIN` redundant: `Candle.spinLock` is skipped while
   *   lockstep is on, the peers are parked on this mutex anyway.
   *
   * Contract:
   * - The flag is read when a run starts and must not change while runs are up: the lock
   *   taken under one value is released under the same one.
   * - Peers launched together through `Backtest.background` / `Live.background` (the `Launcher`
   *   loop) are waited for before the first iteration (`Lookup` lists them synchronously);
   *   `Backtest.run` / `Live.run` are NOT part of that wait and join the lockstep only once
   *   their own run has started, so a run started next to backgrounds may see them ahead of it,
   *   which the budget journal shows as overdraft on their earlier rows, never as a hang.
   * - A backtest stopped mid-replay (the dispose function of `Backtest.background`,
   *   `Backtest.stop`) finishes the open position, leaves the lock on its way out and is no
   *   longer waited for; a live run stopped (`Live.stop`, the dispose function of
   *   `Live.background`) leaves the lock at the end of its tick the same way; a run that throws
   *   or whose consumer breaks leaves the lock the same way.
   *
   * Default: true (parallel runs advance one timeframe / one minute at a time)
   */
  CC_ENABLE_LOCKSTEP: true,

  /**
   * How `Budget.reserve` / `Budget.withdraw` (and the context-free `Budget._reserve` /
   * `Budget._withdraw`) report a refusal — a reserve above the free balance, a withdrawal
   * above the held units. The `reject` row is written to the journal either way.
   *
   * - `false` (default): the call returns `false`; the strategy branches on the result
   *   (`if (!(await fund.reserve(dto))) return null;`).
   * - `true`: the call throws `BudgetRejectedError` — for code that treats a refusal as an
   *   exception path or wants it to surface out of a listener into `listenError`.
   *
   * Default: false
   */
  CC_BUDGET_THROW_ON_REJECT: false,

  /**
   * Enables DCA (Dollar-Cost Averaging) logic even if antirecord is not broken.
   * Allows to commitAverageBuy if currentPrice is not the lowest price since entry, but still lower than priceOpen.
   * This can help improve average entry price in cases where price has rebounded after entry but is still below priceOpen, without waiting for a new lower price.
   *
   * Default: false (DCA logic enabled only when antirecord is broken)
   */
  CC_ENABLE_DCA_EVERYWHERE: false,

  /**
   * Enables PPPL (Partial Profit, Partial Loss) logic even if this breaks a direction of exits
   * Allows to take partial profit or loss on a position even if it results in a mix of profit and loss exits
   * This can help lock in profits or cut losses on part of the position without waiting for a perfect exit scenario.
   *
   * Default: false (PPPL logic is only applied when it does not break the direction of exits, ensuring clearer profit/loss outcomes)
   */
  CC_ENABLE_PPPL_EVERYWHERE: false,

  /**
   * Enables long signals in strategies that are primarily designed for short signals.
   * This allows the strategy to generate and manage long signals in addition to short signals, even if the original design was focused on short trading.
   * This can help expand the strategy's applicability and take advantage of bullish market conditions, but may require additional logic to manage long signal behavior effectively.
   *
   * Default: false (long signals are only enabled in strategies that are designed for them, ensuring strategy logic is aligned with signal types)
   */
  CC_ENABLE_LONG_SIGNAL: true,

  /**
   * Enables short signals in strategies that are primarily designed for long signals.
   * This allows the strategy to generate and manage short signals in addition to long signals, even if the original design was focused on long trading.
   * This can help expand the strategy's applicability and take advantage of bearish market conditions, but may require additional logic to manage short signal behavior effectively.
   */
  CC_ENABLE_SHORT_SIGNAL: true,

  /**
   * Enables trailing logic (Trailing Take / Trailing Stop) without requiring absorption conditions.
   * Allows trailing mechanisms to be activated regardless of whether absorption has been detected.
   *
   * This can lead to earlier or more frequent trailing activation, improving reactivity to price movement,
   * but may increase sensitivity to noise and result in premature exits.
   *
   * Default: false (trailing logic is applied only when absorption conditions are met)
   */
  CC_ENABLE_TRAILING_EVERYWHERE: false,

  /**
   * Cost of entering a position (in USD).
   * This is used as a default value for calculating position size and risk management when cost data is not provided by the strategy
   * Default: $100 per position
   */
  CC_POSITION_ENTRY_COST: 100,

  /**
   * PNL multiplier (leverage) applied to pnlPercentage in toProfitLossDto.
   * Used as the default when `multiplier` is not provided in ISignalDto.
   * pnlCost follows automatically (pnlCost = pnlPercentage / 100 * pnlEntries).
   * Default: 1 (no scaling)
   */
  CC_SIGNAL_LEVERAGE_MULTIPLIER: 1,

  /**
   * Isolated-margin mode default for signals (`isolated` in ISignalDto).
   * When true (isolated margin), the position's margin is its own cost: once
   * the leveraged realizable PNL reaches -100% the position is force-closed
   * with closeReason "liquidation" at the computed liquidation price.
   * When false (cross margin), PNL may go below -100% and the position
   * keeps being monitored until TP/SL/time_expired.
   * A signal opts out of the default explicitly via `isolated: false`.
   * Default: true (isolated margin — liquidate at -100% leveraged PNL)
   */
  CC_SIGNAL_ISOLATED_MARGIN: true,

  /**
   * Maximum number of open retries after the broker gate (onOrderSync / onOrderOpenCommit)
   * rejected a signal-open. Each retry re-submits the SAME signal row with the SAME signalId
   * on the next tick, so a broker adapter that tags exchange orders with
   * clientOrderId = signalId gets idempotent placement: a retry after a LOST RESPONSE
   * (order actually filled, confirmation never arrived) resolves to "duplicate order" on
   * the exchange and reconciles into a confirmed open instead of buying twice.
   *
   * The retried row is re-validated against the current price on every consumption and is
   * dropped loudly (errorEmitter) when the price has drifted out of its TP/SL bounds or
   * when the attempts are exhausted — generation then resumes with a fresh signal.
   *
   * Set to 0 to disable: a rejected open is dropped immediately and the next tick
   * regenerates a fresh signal with a NEW id (legacy behavior).
   *
   * Default: 5 retries (1 initial attempt + up to 5 identity-stable retries)
   */
  CC_ORDER_OPEN_RETRY_ATTEMPTS: 5,

  /**
   * Number of CONSECUTIVE failed order-check pings (onOrderActiveCheck /
   * onOrderScheduleCheck returned false or threw a non-typed error) tolerated before
   * the framework acts terminally (closes the pending signal with closeReason "closed"
   * / cancels the scheduled signal with reason "user").
   *
   * While attempts remain, a failed ping is treated as TRANSIENT (network blip,
   * exchange blocked) — the order is assumed still open and monitoring continues; the
   * next ping carries the incremented `attempt`. A successful ping resets the counter
   * to 0. Throwing OrderDeletedError acts terminally IMMEDIATELY, bypassing the
   * counter — it is the adapter's confirmed "order not found by id".
   *
   * Set to 0 to disable tolerance: any failed ping is terminal on the spot
   * (legacy behavior).
   *
   * Default: 5 consecutive failures tolerated
   */
  CC_ORDER_CHECK_RETRY_ATTEMPTS: 5,

  /**
   * Number of CONSECUTIVE close-gate rejections (onOrderSync signal-close /
   * onOrderCloseCommit returned false or threw a non-typed error) tolerated before
   * the framework FORCE-CLOSES its position state without broker confirmation.
   *
   * While attempts remain, a rejected close keeps the position open and retries on
   * the next tick/candle (the next gate call carries the incremented `attempt`); a
   * confirmed close resets the counter. On exhaustion the engine closes the position
   * with the ORIGINAL closeReason, emits a loud error (errorEmitter) and the standard
   * signal-close lifecycle event — the adapter/operator must reconcile the real
   * exchange position. Rationale: an eternally rejected close blocks the risk slot
   * and floods logs forever (a stuck spot-short rejection burned 492 log lines in 2h).
   * Throwing OrderRejectedError ("no counterparty, retrying is pointless")
   * force-closes IMMEDIATELY, bypassing the counter.
   *
   * Set to 0 to disable the cap: a rejected close retries forever (legacy behavior).
   *
   * Default: 5 consecutive rejections tolerated
   */
  CC_ORDER_CLOSE_RETRY_ATTEMPTS: 5,

  /**
   * Candle intervals warmed into the cache before a backtest.
   * Read by Launcher.run when the launcher caches (see CC_LAUNCHER_CANDLE_CACHE_DEFAULT),
   * by the parent of Worker.run when the worker caches (see CC_WORKER_CANDLE_CACHE_DEFAULT)
   * and by the CLI `--backtest` / `--walker` pre-cache when `--cacheInterval` is not given;
   * an explicit `--cacheInterval` overrides it for that run, for the launcher too.
   * Set it via setConfig in the project's config files to warm more intervals globally.
   *
   * Default: ["1m"] (the backtest reads 1m candles; higher intervals are warmed only on request)
   */
  CC_CANDLE_CACHE_INTERVAL_LIST: <CandleInterval[]>["1m"],

  /**
   * Candle cache warm-up default for launchers (`cache` in ILauncherBacktestArgs).
   * When true, Launcher.run downloads the candles of every CC_CANDLE_CACHE_INTERVAL_LIST
   * interval for every symbol of the launcher over the frame window BEFORE starting the
   * backtest instances, so the run itself never hits the exchange for data.
   * A launcher opts out of the default explicitly via `cache: false`; the CLI
   * `--noCache` flag skips the warm-up over both the schema and this default.
   * Only backtest launchers read it — paper and live runs do not use frames.
   *
   * Default: true (warm the cache; the launcher runs in the caller's own process,
   * so the cwd-relative candle store is the very one the backtest reads from)
   */
  CC_LAUNCHER_CANDLE_CACHE_DEFAULT: true,

  /**
   * Candle cache warm-up default for workers (`cache` in IWorkerBacktestArgs).
   * When true, the PARENT of Worker.run downloads the CC_CANDLE_CACHE_INTERVAL_LIST candles over the frame
   * window before forking (a manual docker-compose shard warms its own cache
   * instead, having no parent); downloads of all run calls are serialized by a
   * global mutex and NO child starts until every queued download completes.
   * A worker opts out of the default explicitly via `cache: false`.
   *
   * Unlike the launcher default this is OFF: the candle store is cwd-relative
   * and every worker child runs in its own `./job/<pool>` directory, so a
   * parent-warmed cache is invisible to the children unless the exchange
   * adapter reads candles from a cwd-independent source (a database, an
   * absolute path). Turn it on once that holds.
   *
   * Default: false (no warm-up — children would not see the parent's files)
   */
  CC_WORKER_CANDLE_CACHE_DEFAULT: false,
};

export const DEFAULT_CONFIG = Object.freeze({...GLOBAL_CONFIG});

/**
 * Type for global configuration object.
 */
export type GlobalConfig = typeof GLOBAL_CONFIG;

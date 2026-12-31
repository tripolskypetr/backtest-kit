import {
  IPublicSignalRow,
  IStrategyTickResultClosed,
  IStrategyTickResultOpened,
  StrategyName,
  CommitPayload,
  ISignalDto, IPendingSignalDto,
  StrategyStatus,
  IDividendDto, IPartialDto, IPartialCostDto, IAverageBuyDto,
} from "../interfaces/Strategy.interface";
import backtest from "../lib";
import { exitEmitter, errorEmitter, doneLiveSubject, backgroundSettledSubject } from "../config/emitters";
import { GLOBAL_CONFIG } from "../config/params";
import {
  errorData,
  getErrorMessage,
  memoize,
  not,
  randomString,
  singlerun,
  trycatch,
} from "functools-kit";
import { Columns } from "../lib/services/markdown/LiveMarkdownService";
import { ExchangeName } from "../interfaces/Exchange.interface";
import { slPriceToPercentShift } from "../math/slPriceToPercentShift";
import { tpPriceToPercentShift } from "../math/tpPriceToPercentShift";
import { slPercentShiftToPrice } from "../math/slPercentShiftToPrice";
import { tpPercentShiftToPrice } from "../math/tpPercentShiftToPrice";
import { percentToCloseCost } from "../math/percentToCloseCost";
import { investedCostToPercent } from "../math/investedCostToPercent";
import { breakevenNewStopLossPrice } from "../math/breakevenNewStopLossPrice";
import { breakevenNewTakeProfitPrice } from "../math/breakevenNewTakeProfitPrice";
import { Broker } from "./Broker";
import {
  IPositionOverlapLadder,
  POSITION_OVERLAP_LADDER_DEFAULT,
} from "../config/ladder";
import { SignalNotificationPayload } from "../lib/services/helpers/NotificationHelperService";
import { Lookup } from "./Lookup";

const LIVE_METHOD_NAME_RUN = "LiveUtils.run";
const LIVE_METHOD_NAME_BACKGROUND = "LiveUtils.background";
const LIVE_METHOD_NAME_STOP = "LiveUtils.stop";
const LIVE_METHOD_NAME_GET_REPORT = "LiveUtils.getReport";
const LIVE_METHOD_NAME_GET_DATA = "LiveUtils.getData";
const LIVE_METHOD_NAME_DUMP = "LiveUtils.dump";
const LIVE_METHOD_NAME_TASK = "LiveUtils.task";
const LIVE_METHOD_NAME_GET_STATUS = "LiveUtils.getStatus";
const LIVE_METHOD_NAME_GET_PENDING_SIGNAL = "LiveUtils.getPendingSignal";
const LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD =
  "LiveUtils.getTotalPercentHeld";
const LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS = "LiveUtils.getRemainingCostBasis";
const LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL = "LiveUtils.getScheduledSignal";
const LIVE_METHOD_NAME_GET_BREAKEVEN = "LiveUtils.getBreakeven";
const LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE =
  "LiveUtils.getPositionEffectivePrice";
const LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT =
  "LiveUtils.getPositionInvestedCount";
const LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST =
  "LiveUtils.getPositionInvestedCost";
const LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT =
  "LiveUtils.getPositionPnlPercent";
const LIVE_METHOD_NAME_GET_POSITION_PNL_COST = "LiveUtils.getPositionPnlCost";
const LIVE_METHOD_NAME_GET_POSITION_LEVELS = "LiveUtils.getPositionLevels";
const LIVE_METHOD_NAME_GET_POSITION_PARTIALS = "LiveUtils.getPositionPartials";
const LIVE_METHOD_NAME_GET_POSITION_ENTRIES = "LiveUtils.getPositionEntries";
const LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES = "LiveUtils.getPositionEstimateMinutes";
const LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES = "LiveUtils.getPositionCountdownMinutes";
const LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES = "LiveUtils.getPositionActiveMinutes";
const LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES = "LiveUtils.getPositionWaitingMinutes";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE = "LiveUtils.getPositionHighestProfitPrice";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP = "LiveUtils.getPositionHighestProfitTimestamp";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE = "LiveUtils.getPositionHighestPnlPercentage";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST = "LiveUtils.getPositionHighestPnlCost";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN = "LiveUtils.getPositionHighestProfitBreakeven";
const LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES = "LiveUtils.getPositionDrawdownMinutes";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES = "LiveUtils.getPositionHighestProfitMinutes";
const LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES = "LiveUtils.getPositionMaxDrawdownMinutes";
const LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE = "LiveUtils.getPositionMaxDrawdownPrice";
const LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP = "LiveUtils.getPositionMaxDrawdownTimestamp";
const LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE = "LiveUtils.getPositionMaxDrawdownPnlPercentage";
const LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST = "LiveUtils.getPositionMaxDrawdownPnlCost";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE = "LiveUtils.getPositionHighestProfitDistancePnlPercentage";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST = "LiveUtils.getPositionHighestProfitDistancePnlCost";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE = "LiveUtils.getPositionHighestMaxDrawdownPnlPercentage";
const LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST = "LiveUtils.getPositionHighestMaxDrawdownPnlCost";
const LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE = "LiveUtils.getMaxDrawdownDistancePnlPercentage";
const LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST = "LiveUtils.getMaxDrawdownDistancePnlCost";
const LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP = "LiveUtils.getPositionEntryOverlap";
const LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP = "LiveUtils.getPositionPartialOverlap";
const LIVE_METHOD_NAME_BREAKEVEN = "Live.commitBreakeven";
const LIVE_METHOD_NAME_CANCEL_SCHEDULED = "Live.cancelScheduled";
const LIVE_METHOD_NAME_CLOSE_PENDING = "Live.closePending";
const LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL = "Live.commitCreateSignal";
const LIVE_METHOD_NAME_SET_PENDING_SIGNAL = "Live.setPendingSignal";
const LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT = "Live.commitCreateTakeProfit";
const LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS = "Live.commitCreateStopLoss";
const LIVE_METHOD_NAME_GET_STRATEGY_STATUS = "Live.getStrategyStatus";
const LIVE_METHOD_NAME_GET_PAUSED = "Live.getPaused";
const LIVE_METHOD_NAME_SET_PAUSED = "Live.setPaused";
const LIVE_METHOD_NAME_PARTIAL_PROFIT = "LiveUtils.commitPartialProfit";
const LIVE_METHOD_NAME_PARTIAL_LOSS = "LiveUtils.commitPartialLoss";
const LIVE_METHOD_NAME_PARTIAL_PROFIT_COST =
  "LiveUtils.commitPartialProfitCost";
const LIVE_METHOD_NAME_PARTIAL_LOSS_COST = "LiveUtils.commitPartialLossCost";
const LIVE_METHOD_NAME_TRAILING_STOP = "LiveUtils.commitTrailingStop";
const LIVE_METHOD_NAME_TRAILING_PROFIT = "LiveUtils.commitTrailingTake";
const LIVE_METHOD_NAME_TRAILING_STOP_COST = "LiveUtils.commitTrailingStopCost";
const LIVE_METHOD_NAME_TRAILING_PROFIT_COST =
  "LiveUtils.commitTrailingTakeCost";
const LIVE_METHOD_NAME_ACTIVATE_SCHEDULED = "Live.commitActivateScheduled";
const LIVE_METHOD_NAME_AVERAGE_BUY = "Live.commitAverageBuy";
const LIVE_METHOD_NAME_DIVIDEND = "Live.commitDividend";
const LIVE_METHOD_NAME_GET_POSITION_ACCRUALS = "Live.getPositionAccruals";
const LIVE_METHOD_NAME_SIGNAL_NOTIFY = "Live.commitSignalNotify";
const LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL =
  "LiveUtils.hasNoPendingSignal";
const LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL =
  "LiveUtils.hasNoScheduledSignal";

/**
 * Resolves the execution time of a live run from TimeMetaService: the
 * timestamp of the last processed tick (waits for the first tick if none was
 * processed yet). Sourced from the execution context, never read from the
 * wall clock directly.
 */
const GET_LIVE_WHEN_FN = async (
  symbol: string,
  context: {
    strategyName: StrategyName;
    exchangeName: ExchangeName;
  }
): Promise<Date> =>
  new Date(
    await backtest.timeMetaService.getTimestamp(
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      false
    )
  );

/**
 * Emits the done event of a live run: at the end of its task, or from the dispose
 * function of `Live.background` once nothing keeps the run alive. Notification-only:
 * a throwing `listenDoneLive` listener is logged and handed to the error channel,
 * never propagated — from the end of the task it would reach `exitEmitter` and end
 * the process, from the dispose function's promise chain it would be an unhandled
 * rejection.
 */
const EMIT_DONE_FN = trycatch(
  async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<void> => {
    await doneLiveSubject.next({
      exchangeName: context.exchangeName,
      strategyName: context.strategyName,
      frameName: "",
      backtest: false,
      symbol,
      when: await GET_LIVE_WHEN_FN(symbol, context),
    });
  },
  {
    fallback: (error, symbol, context) => {
      const message = "Live EMIT_DONE_FN thrown";
      const payload = {
        symbol,
        context,
        error: errorData(error),
        message: getErrorMessage(error),
      };
      backtest.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
  }
);

/**
 * Internal task function that runs live trading and handles completion.
 * Consumes live trading results and updates instance state flags.
 *
 * @param symbol - Trading pair symbol
 * @param context - Execution context with strategy and exchange names
 * @param self - LiveInstance reference for state management
 * @returns Promise that resolves when live trading completes
 *
 * @internal
 */
const INSTANCE_TASK_FN = async (
  symbol: string,
  context: {
    strategyName: StrategyName;
    exchangeName: ExchangeName;
  },
  self: LiveInstance,
) => {
  {
    self._isStopped = false;
    self._isDone = false;
  }
  Lookup.addActivity({
    symbol,
    context,
    backtest: false,
  })
  try {
    for await (const signal of self.run(symbol, context)) {
      // a stopped run ends on the close of its position or on the cancel of its resting entry
      if ((signal?.action === "closed" || signal?.action === "cancelled") && self._isStopped) {
        break;
      }
    }
  } finally {
    Lookup.removeActivity({
      symbol,
      context,
      backtest: false,
    })
  }
  if (!self._isDone) {
    await EMIT_DONE_FN(symbol, context);
  }
  self._isDone = true;
};

/**
 * Instance class for live trading operations on a specific symbol-strategy pair.
 *
 * Provides isolated live trading execution and reporting for a single symbol-strategy combination.
 * Each instance maintains its own state and context.
 *
 * @example
 * ```typescript
 * const instance = new LiveInstance("BTCUSDT", "my-strategy");
 *
 * for await (const result of instance.run("BTCUSDT", {
 *   strategyName: "my-strategy",
 *   exchangeName: "my-exchange"
 * })) {
 *   if (result.action === "closed") {
 *     console.log("Signal closed, PNL:", result.pnl.pnlPercentage);
 *   }
 * }
 * ```
 */
export class LiveInstance {
  /** A randomly generated string. */
  readonly id = randomString();

  /** Internal flag indicating if live trading was stopped manually */
  _isStopped = false;

  /** Internal flag indicating if live trading task completed */
  _isDone = false;

  /**
   * Creates a new LiveInstance for a specific symbol-strategy pair.
   *
   * @param symbol - Trading pair symbol (e.g., "BTCUSDT")
   * @param strategyName - Strategy name for this live trading instance
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
  ) {}

  /**
   * Internal singlerun task that executes the live trading.
   * Ensures only one live trading run per instance using singlerun wrapper.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategy and exchange names
   * @returns Promise that resolves when live trading completes
   *
   * @internal
   */
  private task = singlerun(
    async (
      symbol: string,
      context: {
        strategyName: StrategyName;
        exchangeName: ExchangeName;
      },
    ) => {
      backtest.loggerService.info(LIVE_METHOD_NAME_TASK, {
        symbol,
        context,
      });
      return await INSTANCE_TASK_FN(symbol, context, this);
    },
  );

  /**
   * Gets the current status of this live trading instance.
   *
   * @returns Promise resolving to status object with symbol, strategyName, and task status
   *
   * @example
   * ```typescript
   * const instance = new LiveInstance("BTCUSDT", "my-strategy");
   * const status = await instance.getStatus();
   * console.log(status.status); // "idle", "running", or "done"
   * ```
   */
  public getStatus = async () => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_STATUS);
    return {
      id: this.id,
      symbol: this.symbol,
      strategyName: this.strategyName,
      exchangeName: this.exchangeName,
      status: this.task.getStatus(),
    };
  };

  /**
   * Runs live trading for a symbol with context propagation.
   *
   * Infinite async generator with crash recovery support.
   * Process can crash and restart - state will be recovered from disk.
   *
   * @param symbol - Trading pair symbol (e.g., "BTCUSDT")
   * @param context - Execution context with strategy and exchange names
   * @returns Infinite async generator yielding opened and closed signals
   */
  public run = (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_RUN, {
      symbol,
      context,
    });

    {
      backtest.backtestMarkdownService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.liveMarkdownService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.scheduleMarkdownService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.performanceMarkdownService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.partialMarkdownService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.riskMarkdownService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
    }

    {
      backtest.strategyCoreService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.timeMetaService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
      backtest.priceMetaService.clear({
        symbol,
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
        backtest: false,
      });
    }

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskGlobalService.clear({
          riskName,
          exchangeName: context.exchangeName,
          frameName: "",
          backtest: false,
        });
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskGlobalService.clear({
            riskName,
            exchangeName: context.exchangeName,
            frameName: "",
            backtest: false,
          }),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionCoreService.clear({
            actionName,
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
            backtest: false,
          }),
        );
    }

    return backtest.liveCommandService.run(symbol, context);
  };

  /**
   * Runs live trading in background without yielding results.
   *
   * Consumes all live trading results internally without exposing them.
   * Infinite loop - will run until process is stopped or crashes.
   * Useful for running live trading for side effects only (callbacks, persistence).
   *
   * @param symbol - Trading pair symbol (e.g., "BTCUSDT")
   * @param context - Execution context with strategy and exchange names
   * @returns Cancellation closure
   *
   * @example
   * ```typescript
   * const instance = new LiveInstance();
   * const cancel = instance.background("BTCUSDT", {
   *   strategyName: "my-strategy",
   *   exchangeName: "my-exchange"
   * });
   * ```
   */
  public background = (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_BACKGROUND, {
      symbol,
      context,
    });
    const currentStatus = this.task.getStatus();
    {
      if (currentStatus === "pending") {
        throw new Error(
          `Live.background is already running for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
        );
      }
      if (currentStatus === "rejected") {
        throw new Error(
          `Live.background has failed for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
        );
      }
    }
    this.task(symbol, context)
      .catch((error) => exitEmitter.next(new Error(getErrorMessage(error))))
      // the task has settled, its done event is out and list() reports it: the trigger of shutdown()
      .finally(() => backgroundSettledSubject.next().catch(() => void 0));
    return () => {
      backtest.strategyCoreService.stopStrategy(false, symbol, {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      });
      Promise.all([
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
        backtest.strategyCoreService.hasScheduledSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      ])
        .then(async ([pendingSignal, scheduledSignal]) => {
          // a position or a resting entry (each counting its deferred changes) keeps the run
          // alive: the loop emits done once the last of them is closed or cancelled
          if (pendingSignal || scheduledSignal) {
            return;
          }
          if (!this._isDone) {
            await EMIT_DONE_FN(symbol, context);
          }
          this._isDone = true;
        })
        .catch((error) => {
          // the chain runs after the dispose function returned: a throw here would be an unhandled rejection
          const message = "Live.background dispose thrown";
          const payload = {
            symbol,
            context,
            error: errorData(error),
            message: getErrorMessage(error),
          };
          backtest.loggerService.warn(message, payload);
          console.warn(message, payload);
          errorEmitter.next(error);
        });
      this._isStopped = true;
    };
  };
}

/**
 * Utility class for live trading operations.
 *
 * Provides simplified access to liveCommandService.run() with logging.
 * Exported as singleton instance for convenient usage.
 *
 * Features:
 * - Infinite async generator (never completes)
 * - Crash recovery via persisted state
 * - Real-time progression with Date.now()
 *
 * @example
 * ```typescript
 * import { Live } from "./classes/Live";
 *
 * // Infinite loop - use Ctrl+C to stop
 * for await (const result of Live.run("BTCUSDT", {
 *   strategyName: "my-strategy",
 *   exchangeName: "my-exchange",
 *   frameName: ""
 * })) {
 *   if (result.action === "opened") {
 *     console.log("Signal opened:", result.signal);
 *   } else if (result.action === "closed") {
 *     console.log("PNL:", result.pnl.pnlPercentage);
 *   }
 * }
 * ```
 */
export class LiveUtils {
  /**
   * Memoized function to get or create LiveInstance for a symbol-strategy pair.
   * Each symbol-strategy combination gets its own isolated instance.
   */
  private _getInstance = memoize(
    ([symbol, strategyName, exchangeName]) =>
      `${symbol}:${strategyName}:${exchangeName}`,
    (symbol: string, strategyName: StrategyName, exchangeName: ExchangeName) =>
      new LiveInstance(symbol, strategyName, exchangeName),
  );

  /**
   * Runs live trading for a symbol with context propagation.
   *
   * Infinite async generator with crash recovery support.
   * Process can crash and restart - state will be recovered from disk.
   *
   * @param symbol - Trading pair symbol (e.g., "BTCUSDT")
   * @param context - Execution context with strategy and exchange names
   * @returns Infinite async generator yielding opened and closed signals
   */
  public run = (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ) => {
    {
      backtest.strategyValidationService.validate(
        context.strategyName,
        LIVE_METHOD_NAME_RUN,
      );
      backtest.exchangeValidationService.validate(
        context.exchangeName,
        LIVE_METHOD_NAME_RUN,
      );
    }

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(riskName, LIVE_METHOD_NAME_RUN);
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_RUN,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_RUN,
          ),
        );
    }

    const instance = this._getInstance(
      symbol,
      context.strategyName,
      context.exchangeName,
    );
    return instance.run(symbol, context);
  };

  /**
   * Runs live trading in background without yielding results.
   *
   * Consumes all live trading results internally without exposing them.
   * Infinite loop - will run until process is stopped or crashes.
   * Useful for running live trading for side effects only (callbacks, persistence).
   *
   * @param symbol - Trading pair symbol (e.g., "BTCUSDT")
   * @param context - Execution context with strategy and exchange names
   * @returns Cancellation closure
   *
   * @example
   * ```typescript
   * // Run live trading silently in background, only callbacks will fire
   * // This will run forever until Ctrl+C
   * await Live.background("BTCUSDT", {
   *   strategyName: "my-strategy",
   *   exchangeName: "my-exchange"
   * });
   * ```
   */
  public background = (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ) => {
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_BACKGROUND,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_BACKGROUND,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_BACKGROUND,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_BACKGROUND,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_BACKGROUND,
          ),
        );
    }

    const instance = this._getInstance(
      symbol,
      context.strategyName,
      context.exchangeName,
    );
    return instance.background(symbol, context);
  };

  /**
   * Retrieves the currently active pending signal for the strategy.
   * If no active signal exists, returns null.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Name of strategy to get pending signal for
   * @returns Promise resolving to pending signal or null
   *
   * @example
   * ```typescript
   * const pending = await Live.getPendingSignal("BTCUSDT", "my-strategy");
   * if (pending) {
   *   console.log("Active signal:", pending.id);
   * }
   * ```
   */
  public getPendingSignal = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<IPublicSignalRow | null>  => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_PENDING_SIGNAL, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_PENDING_SIGNAL,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_PENDING_SIGNAL,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_PENDING_SIGNAL,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_PENDING_SIGNAL,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_PENDING_SIGNAL,
          ),
        );
    }

    return await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the still-held share of the position as a percentage.
   * 100 = nothing has been closed (full position), 0 = fully closed.
   * Correctly accounts for DCA entries between partial closes.
   *
   * @param symbol - Trading pair symbol
   * @param context - Context with strategyName and exchangeName
   * @returns Promise<number> - held percentage (0–100)
   *
   * @example
   * ```typescript
   * const heldPct = await Live.getTotalPercentHeld("BTCUSDT", { strategyName, exchangeName });
   * console.log(`Holding ${heldPct}% of position`);
   * ```
   */
  public getTotalPercentHeld = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_TOTAL_PERCENT_HELD,
          ),
        );
    }

    return await backtest.strategyCoreService.getTotalPercentHeld(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the remaining cost basis in dollars after partial closes.
   * Correctly accounts for DCA entries between partial closes.
   *
   * @param symbol - Trading pair symbol
   * @param context - Context with strategyName and exchangeName
   * @returns Promise<number> - remaining cost basis in dollars
   *
   * @example
   * ```typescript
   * const remaining = await Live.getRemainingCostBasis("BTCUSDT", { strategyName, exchangeName });
   * console.log(`Remaining cost basis: $${remaining}`);
   * ```
   */
  public getRemainingCostBasis = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_REMAINING_COST_BASIS,
          ),
        );
    }

    return await backtest.strategyCoreService.getRemainingCostBasis(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Retrieves the currently active scheduled signal for the strategy.
   * If no scheduled signal exists, returns null.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Name of strategy to get scheduled signal for
   * @returns Promise resolving to scheduled signal or null
   *
   * @example
   * ```typescript
   * const scheduled = await Live.getScheduledSignal("BTCUSDT", "my-strategy");
   * if (scheduled) {
   *   console.log("Scheduled signal:", scheduled.id);
   * }
   * ```
   */
  public getScheduledSignal = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_SCHEDULED_SIGNAL,
          ),
        );
    }

    return await backtest.strategyCoreService.getScheduledSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns true if there is NO active pending signal for the given symbol.
   *
   * Inverse of strategyCoreService.hasPendingSignal. Use to guard signal generation logic.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if no pending signal exists, false if one does
   *
   * @example
   * ```typescript
   * if (await Live.hasNoPendingSignal("BTCUSDT", { strategyName, exchangeName })) {
   *   // safe to open a new position
   * }
   * ```
   */
  public hasNoPendingSignal = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_HAS_NO_PENDING_SIGNAL,
          ),
        );
    }

    return await not(
      backtest.strategyCoreService.hasPendingSignal(false, symbol, {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      }),
    );
  };

  /**
   * Returns true if there is NO active scheduled signal for the given symbol.
   *
   * Inverse of strategyCoreService.hasScheduledSignal. Use to guard signal generation logic.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if no scheduled signal exists, false if one does
   *
   * @example
   * ```typescript
   * if (await Live.hasNoScheduledSignal("BTCUSDT", { strategyName, exchangeName })) {
   *   // safe to schedule a new signal
   * }
   * ```
   */
  public hasNoScheduledSignal = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_HAS_NO_SCHEDULED_SIGNAL,
          ),
        );
    }

    return await not(
      backtest.strategyCoreService.hasScheduledSignal(false, symbol, {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      }),
    );
  };

  /**
   * Checks if breakeven threshold has been reached for the current pending signal.
   *
   * Uses the same formula as BREAKEVEN_FN to determine if price has moved far enough
   * to cover transaction costs (slippage + fees) and allow breakeven to be set.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price to check against threshold
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if breakeven threshold reached, false otherwise
   *
   * @example
   * ```typescript
   * const canBreakeven = await Live.getBreakeven("BTCUSDT", 100.5, {
   *   strategyName: "my-strategy",
   *   exchangeName: "binance"
   * });
   * if (canBreakeven) {
   *   console.log("Breakeven threshold reached");
   *   await Live.breakeven("BTCUSDT", 100.5, context);
   * }
   * ```
   */
  public getBreakeven = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_BREAKEVEN, {
      symbol,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_BREAKEVEN,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_BREAKEVEN,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_BREAKEVEN,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_BREAKEVEN,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_BREAKEVEN,
          ),
        );
    }

    return await backtest.strategyCoreService.getBreakeven(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the effective (weighted average) entry price for the current pending signal.
   *
   * Accounts for all DCA entries via commitAverageBuy.
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Effective entry price
   */
  public getPositionEffectivePrice = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<number> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_AVERAGE_PRICE,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      )
    ) {
      throw new Error(
        `Live.getPositionEffectivePrice no pending signal for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
      );
    }

    return await backtest.strategyCoreService.getPositionEffectivePrice(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the total number of base-asset units currently held in the position.
   *
   * Includes units from all DCA entries. Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Total units held
   */
  public getPositionInvestedCount = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<number> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_INVESTED_COUNT,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      )
    ) {
      throw new Error(
        `Live.getPositionInvestedCount no pending signal for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
      );
    }

    return await backtest.strategyCoreService.getPositionInvestedCount(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the total dollar cost invested in the current position.
   *
   * Sum of all entry costs across DCA entries. Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Total invested cost in quote currency
   */
  public getPositionInvestedCost = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<number> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_INVESTED_COST,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      )
    ) {
      throw new Error(
        `Live.getPositionInvestedCost no pending signal for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
      );
    }

    return await backtest.strategyCoreService.getPositionInvestedCost(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the current unrealized PnL as a percentage of the invested cost.
   *
   * Calculated relative to the effective (weighted average) entry price.
   * Positive for profit, negative for loss. Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price
   * @param context - Execution context with strategyName and exchangeName
   * @returns PnL percentage
   * @throws If no pending signal exists
   */
  public getPositionPnlPercent = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<number> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT, {
      symbol,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_PNL_PERCENT,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      )
    ) {
      throw new Error(
        `Live.getPositionPnlPercent no pending signal for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
      );
    }

    return await backtest.strategyCoreService.getPositionPnlPercent(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the current unrealized PnL in quote currency (dollar amount).
   *
   * Calculated as (currentPrice - effectiveEntry) * units for LONG,
   * reversed for SHORT. Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price
   * @param context - Execution context with strategyName and exchangeName
   * @returns PnL in quote currency
   */
  public getPositionPnlCost = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<number> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_PNL_COST, {
      symbol,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_PNL_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_PNL_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_PNL_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_PNL_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_PNL_COST,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      )
    ) {
      throw new Error(
        `Live.getPositionPnlCost no pending signal for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
      );
    }

    return await backtest.strategyCoreService.getPositionPnlCost(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the list of DCA entry prices for the current pending signal.
   *
   * The first element is always the original priceOpen (initial entry).
   * Each subsequent element is a price added by commitAverageBuy().
   * Throws if no pending signal exists.
   * Returns a single-element array [priceOpen] if no DCA entries were made.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Array of entry prices
   */
  public getPositionLevels = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<number[]> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_LEVELS, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_LEVELS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_LEVELS,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_LEVELS,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_LEVELS,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_LEVELS,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.hasPendingSignal(false, symbol, {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        }),
      )
    ) {
      throw new Error(
        `Live.getPositionLevels no pending signal for symbol=${symbol} strategyName=${context.strategyName} exchangeName=${context.exchangeName}`,
      );
    }

    return await backtest.strategyCoreService.getPositionLevels(false, symbol, {
      strategyName: context.strategyName,
      exchangeName: context.exchangeName,
      frameName: "",
    });
  };

  /**
   * Returns the list of partial close events for the current pending signal.
   *
   * Each element represents a partial profit or loss close executed via
   * commitPartialProfit / commitPartialLoss (or their Cost variants).
   * Throws if no pending signal exists.
   * Returns an empty array if no partials were executed yet.
   *
   * Each entry contains:
   * - `type` — "profit" or "loss"
   * - `percent` — percentage of position closed at this partial
   * - `currentPrice` — execution price of the partial close
   * - `costBasisAtClose` — accounting cost basis at the moment of this partial
   * - `entryCountAtClose` — number of DCA entries accumulated at this partial
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Array of partial close records
   */
  public getPositionPartials = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_PARTIALS, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_PARTIALS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_PARTIALS,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_PARTIALS,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_PARTIALS,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_PARTIALS,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionPartials(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the list of DCA entry prices and costs for the current pending signal.
   *
   * Each element represents a single position entry — the initial open or a subsequent
   * DCA entry added via commitAverageBuy.
   *
   * Throws if no pending signal exists.
   * Returns a single-element array if no DCA entries were made.
   *
   * Each entry contains:
   * - `price` — execution price of this entry
   * - `cost` — dollar cost allocated to this entry (e.g. 100 for $100)
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Array of entry records
   */
  public getPositionEntries = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_ENTRIES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_ENTRIES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_ENTRIES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_ENTRIES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_ENTRIES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_ENTRIES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionEntries(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the original estimated duration for the current pending signal.
   *
   * Reflects `minuteEstimatedTime` as set in the signal DTO — the maximum
   * number of minutes the position is expected to be active before `time_expired`.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Estimated duration in minutes
   */
  public getPositionEstimateMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_ESTIMATE_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionEstimateMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the remaining time before the position expires, clamped to zero.
   *
   * Computes elapsed minutes since `pendingAt` and subtracts from `minuteEstimatedTime`.
   * Returns 0 once the estimate is exceeded (never negative).
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Remaining minutes (≥ 0)
   */
  public getPositionCountdownMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_COUNTDOWN_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionCountdownMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the number of minutes the position has been active since it opened.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Active minutes (≥ 0)
   */
  public getPositionActiveMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_ACTIVE_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionActiveMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the number of minutes the scheduled signal has been waiting for activation.
   *
   * Returns null if no scheduled signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Waiting minutes (≥ 0), or null if no scheduled signal
   */
  public getPositionWaitingMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_WAITING_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionWaitingMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the best price reached in the profit direction during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns price or null if no active position
   */
  public getPositionHighestProfitPrice = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_PRICE,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestProfitPrice(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the timestamp when the best profit price was recorded during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns timestamp in milliseconds or null if no active position
   */
  public getPositionHighestProfitTimestamp = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_TIMESTAMP,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestProfitTimestamp(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the PnL percentage at the moment the best profit price was recorded during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns PnL percentage or null if no active position
   */
  public getPositionHighestPnlPercentage = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_PERCENTAGE,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestPnlPercentage(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the PnL cost (in quote currency) at the moment the best profit price was recorded during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns PnL cost or null if no active position
   */
  public getPositionHighestPnlCost = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PNL_COST,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestPnlCost(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns whether breakeven was mathematically reachable at the highest profit price.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns true if breakeven was reachable at peak, false otherwise
   */
  public getPositionHighestProfitBreakeven = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_BREAKEVEN,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestProfitBreakeven(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the number of minutes elapsed since the highest profit price was recorded.
   *
   * Measures how long the position has been pulling back from its peak profit level.
   * Zero when called at the exact moment the peak was set.
   * Grows continuously as price moves away from the peak without setting a new record.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Drawdown duration in minutes
   */
  public getPositionDrawdownMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_DRAWDOWN_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionDrawdownMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the number of minutes elapsed since the highest profit price was recorded.
   *
   * Alias for getPositionDrawdownMinutes — measures how long the position has been
   * pulling back from its peak profit level.
   * Zero when called at the exact moment the peak was set.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Minutes since last profit peak
   */
  public getPositionHighestProfitMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestProfitMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the number of minutes elapsed since the worst loss price was recorded.
   *
   * Measures how long ago the deepest drawdown point occurred.
   * Zero when called at the exact moment the trough was set.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Minutes since last drawdown trough
   */
  public getPositionMaxDrawdownMinutes = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_MINUTES,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionMaxDrawdownMinutes(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the worst price reached in the loss direction during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns price or null if no active position
   */
  public getPositionMaxDrawdownPrice = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PRICE,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionMaxDrawdownPrice(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the timestamp when the worst loss price was recorded during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns timestamp in milliseconds or null if no active position
   */
  public getPositionMaxDrawdownTimestamp = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_TIMESTAMP,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionMaxDrawdownTimestamp(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the PnL percentage at the moment the worst loss price was recorded during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns PnL percentage or null if no active position
   */
  public getPositionMaxDrawdownPnlPercentage = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_PERCENTAGE,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionMaxDrawdownPnlPercentage(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the PnL cost (in quote currency) at the moment the worst loss price was recorded during this position's life.
   *
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns PnL cost or null if no active position
   */
  public getPositionMaxDrawdownPnlCost = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_MAX_DRAWDOWN_PNL_COST,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionMaxDrawdownPnlCost(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the distance in PnL percentage between the current price and the highest profit peak.
   *
   * Computed as: max(0, peakPnlPercentage - currentPnlPercentage).
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns drawdown distance in PnL% (≥ 0) or null if no active position
   */
  public getPositionHighestProfitDistancePnlPercentage = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_PERCENTAGE,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestProfitDistancePnlPercentage(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the distance in PnL cost between the current price and the highest profit peak.
   *
   * Computed as: max(0, peakPnlCost - currentPnlCost).
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns drawdown distance in PnL cost (≥ 0) or null if no active position
   */
  public getPositionHighestProfitDistancePnlCost = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_PROFIT_DISTANCE_PNL_COST,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestProfitDistancePnlCost(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the distance in PnL percentage between the current price and the worst drawdown trough.
   *
   * Computed as: max(0, currentPnlPercentage - fallPnlPercentage).
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns recovery distance in PnL% (≥ 0) or null if no active position
   */
  public getPositionHighestMaxDrawdownPnlPercentage = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_PERCENTAGE,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestMaxDrawdownPnlPercentage(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the distance in PnL cost between the current price and the worst drawdown trough.
   *
   * Computed as: max(0, currentPnlCost - fallPnlCost).
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns recovery distance in PnL cost (≥ 0) or null if no active position
   */
  public getPositionHighestMaxDrawdownPnlCost = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_HIGHEST_MAX_DRAWDOWN_PNL_COST,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionHighestMaxDrawdownPnlCost(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the peak-to-trough PnL percentage distance between the position's highest profit and deepest drawdown.
   *
   * Computed as: max(0, peakPnlPercentage - fallPnlPercentage).
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns peak-to-trough PnL percentage distance (≥ 0) or null if no active position
   */
  public getMaxDrawdownDistancePnlPercentage = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_PERCENTAGE,
          ),
        );
    }

    return await backtest.strategyCoreService.getMaxDrawdownDistancePnlPercentage(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the peak-to-trough PnL cost distance between the position's highest profit and deepest drawdown.
   *
   * Computed as: max(0, peakPnlCost - fallPnlCost).
   * Throws if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns peak-to-trough PnL cost distance (≥ 0) or null if no active position
   */
  public getMaxDrawdownDistancePnlCost = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_MAX_DRAWDOWN_DISTANCE_PNL_COST,
          ),
        );
    }

    return await backtest.strategyCoreService.getMaxDrawdownDistancePnlCost(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Checks whether the current price falls within the tolerance zone of any existing DCA entry level.
   * Use this to prevent duplicate DCA entries at the same price area.
   *
   * Returns true if currentPrice is within [level - lowerStep, level + upperStep] for any level,
   * where step = level * percent / 100.
   * Returns false if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Price to check against existing DCA levels
   * @param context - Execution context with strategyName and exchangeName
   * @param ladder - Tolerance zone config; percentages in 0–100 format (default: 1.5% up and down)
   * @returns true if price overlaps an existing entry level (DCA not recommended)
   */
  public getPositionEntryOverlap = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
    ladder: IPositionOverlapLadder = POSITION_OVERLAP_LADDER_DEFAULT,
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP, {
      symbol,
      currentPrice,
      context,
      ladder,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_ENTRY_OVERLAP,
          ),
        );
    }

    const levels = await backtest.strategyCoreService.getPositionLevels(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!levels) {
      return false;
    }
    return levels.some((level) => {
      const upperStep = (level * ladder.upperPercent) / 100;
      const lowerStep = (level * ladder.lowerPercent) / 100;
      return currentPrice >= level - lowerStep && currentPrice <= level + upperStep;
    });
  };

  /**
   * Checks whether the current price falls within the tolerance zone of any existing partial close price.
   * Use this to prevent duplicate partial closes at the same price area.
   *
   * Returns true if currentPrice is within [partial.currentPrice - lowerStep, partial.currentPrice + upperStep]
   * for any partial, where step = partial.currentPrice * percent / 100.
   * Returns false if no pending signal exists or no partials have been executed yet.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Price to check against existing partial close prices
   * @param context - Execution context with strategyName and exchangeName
   * @param ladder - Tolerance zone config; percentages in 0–100 format (default: 1.5% up and down)
   * @returns true if price overlaps an existing partial price (partial not recommended)
   */
  public getPositionPartialOverlap = async (
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
    ladder: IPositionOverlapLadder = POSITION_OVERLAP_LADDER_DEFAULT,
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP, {
      symbol,
      currentPrice,
      context,
      ladder,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_PARTIAL_OVERLAP,
          ),
        );
    }

    const partials = await backtest.strategyCoreService.getPositionPartials(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!partials) {
      return false;
    }
    return partials.some((partial) => {
      const upperStep = (partial.currentPrice * ladder.upperPercent) / 100;
      const lowerStep = (partial.currentPrice * ladder.lowerPercent) / 100;
      return currentPrice >= partial.currentPrice - lowerStep && currentPrice <= partial.currentPrice + upperStep;
    });
  };

  /**
   * Stops the strategy from generating new signals.
   *
   * Sets internal flag to prevent strategy from opening new signals.
   * Current active signal (if any) will complete normally.
   * Live trading will stop at the next safe point (idle/closed state).
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy name to stop
   * @returns Promise that resolves when stop flag is set
   *
   * @example
   * ```typescript
   * // Stop live trading gracefully
   * await Live.stop("BTCUSDT", "my-strategy");
   * ```
   */
  public stop = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_STOP, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_STOP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_STOP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_STOP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_STOP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_STOP,
          ),
        );
    }

    await backtest.strategyCoreService.stopStrategy(false, symbol, {
      strategyName: context.strategyName,
      exchangeName: context.exchangeName,
      frameName: "",
    });
  };

  /**
   * Cancels the scheduled signal without stopping the strategy.
   *
   * Clears the scheduled signal (waiting for priceOpen activation).
   * Does NOT affect active pending signals or strategy operation.
   * Does NOT set stop flag - strategy can continue generating new signals.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy name
   * @param context - Execution context with exchangeName and frameName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when scheduled signal is cancelled
   *
   * @example
   * ```typescript
   * // Cancel scheduled signal in live trading with custom ID
   * await Live.commitCancel("BTCUSDT", "my-strategy", {
   *   exchangeName: "binance",
   *   frameName: "",
   *   strategyName: "my-strategy"
   * }, { id: "manual-cancel-001" });
   * ```
   */
  public commitCancelScheduled = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    payload: Partial<CommitPayload> = {},
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_CANCEL_SCHEDULED, {
      symbol,
      context,
      payload,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_CANCEL_SCHEDULED,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_CANCEL_SCHEDULED,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_CANCEL_SCHEDULED,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_CANCEL_SCHEDULED,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_CANCEL_SCHEDULED,
          ),
        );
    }

    await backtest.strategyCoreService.cancelScheduled(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      payload,
    );
  };

  /**
   * Closes the pending signal without stopping the strategy.
   *
   * Clears the pending signal (active position).
   * Does NOT affect scheduled signals or strategy operation.
   * Does NOT set stop flag - strategy can continue generating new signals.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when pending signal is closed
   *
   * @example
   * ```typescript
   * // Close pending signal with custom ID
   * await Live.commitClose("BTCUSDT", {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * }, { id: "manual-close-001" });
   * ```
   */
  public commitClosePending = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    payload: Partial<CommitPayload> = {},
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_CLOSE_PENDING, {
      symbol,
      context,
      payload,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_CLOSE_PENDING,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_CLOSE_PENDING,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_CLOSE_PENDING,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_CLOSE_PENDING,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_CLOSE_PENDING,
          ),
        );
    }

    await backtest.strategyCoreService.closePending(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      payload,
    );
  };

  /**
   * Queues a user-supplied signal DTO to be consumed by the next live tick instead of
   * params.getSignal.
   *
   * priceOpen decides the outcome via the existing pipeline: omitted → opens immediately at the
   * current price; provided → opens immediately if already reached, otherwise registers a
   * scheduled signal. Validated, and rejected if a signal or deferred action is already in flight.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @param dto - Signal DTO to open (priceOpen optional)
   * @returns Promise that resolves when the DTO is queued
   */
  public commitCreateSignal = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    dto: ISignalDto,
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_COMMIT_CREATE_SIGNAL,
          ),
        );
    }

    await backtest.strategyCoreService.createSignal(
      false,
      symbol,
      dto,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Registers a position that is ALREADY open on the exchange as the strategy's pending
   * signal, with an explicit context — for callers outside any execution context (listeners,
   * cron handlers, external scripts). The in-context form is the exported `setPendingSignal`
   * function. Never scheduled, no open gate; throws before anything is written when
   * `priceOpen` is missing, when a signal or a deferred action is in flight, or when the
   * current price already sits beyond the stop or the take-profit. `id` is optional and
   * generated when absent.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @param dto - Signal DTO to open (priceOpen optional)
   * @returns Promise that resolves when the DTO is queued
   */
  public setPendingSignal = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    dto: IPendingSignalDto,
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_SET_PENDING_SIGNAL, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_SET_PENDING_SIGNAL,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_SET_PENDING_SIGNAL,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_SET_PENDING_SIGNAL,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_SET_PENDING_SIGNAL,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_SET_PENDING_SIGNAL,
          ),
        );
    }

    await backtest.strategyCoreService.setPendingSignal(
      false,
      symbol,
      dto,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Reports that the pending position's take-profit order was actually filled on the exchange
   * (e.g. by candle high/low), forcing a close that bypasses the framework's VWAP-based TP check.
   *
   * The exchange and the strategy are parallel states: the framework evaluates SL/liquidation by closed-candle touch and TP by VWAP,
   * but the real order may fill on high/low. The close is deferred and emitted with closeReason
   * "take_profit" on the next live tick. No-op if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when the take-profit fill is queued
   */
  public commitCreateTakeProfit = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    payload: Partial<CommitPayload> = {},
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT, {
      symbol,
      context,
      payload,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_COMMIT_CREATE_TAKE_PROFIT,
          ),
        );
    }

    await backtest.strategyCoreService.createTakeProfit(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      payload,
    );
  };

  /**
   * Reports that the pending position's stop-loss order was actually filled on the exchange
   * (e.g. by candle high/low), forcing a close that bypasses the framework's touch-based SL check (closed-candle granularity).
   *
   * The exchange and the strategy are parallel states: the framework evaluates SL/liquidation by closed-candle touch and TP by VWAP,
   * but the real order may fill on high/low. The close is deferred and emitted with closeReason
   * "stop_loss" on the next live tick. No-op if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when the stop-loss fill is queued
   */
  public commitCreateStopLoss = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    payload: Partial<CommitPayload> = {},
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS, {
      symbol,
      context,
      payload,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_COMMIT_CREATE_STOP_LOSS,
          ),
        );
    }

    await backtest.strategyCoreService.createStopLoss(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      payload,
    );
  };

  /**
   * Returns the in-memory deferred strategy-state snapshot for the current live iteration.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise resolving to the current StrategyStatus snapshot
   */
  public getStrategyStatus = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<StrategyStatus> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_STRATEGY_STATUS, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_STRATEGY_STATUS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_STRATEGY_STATUS,
    );
    return await backtest.strategyCoreService.getStatus(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Returns the paused state of the strategy.
   *
   * While paused the strategy opens nothing new: getSignal is not called and a
   * queued createSignal DTO is held until resume. Existing pending/scheduled
   * signals keep being monitored and close normally.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise resolving to true if strategy is paused, false otherwise
   */
  public getPaused = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_PAUSED, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_PAUSED,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_PAUSED,
    );
    return await backtest.strategyCoreService.getPaused(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Pauses or resumes new position opening for the strategy.
   *
   * While paused getSignal is NOT called and a queued createSignal DTO is NOT
   * consumed (it stays queued and drains after resume); existing signals keep
   * being monitored and close normally. The flag is persisted and survives
   * restarts and signal transitions until an explicit setPaused(false). When
   * the flag actually flips, a PauseContract event is emitted (see listenPause)
   * for notification generation.
   *
   * @param symbol - Trading pair symbol
   * @param paused - New paused state
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise that resolves when the flag is set and persisted
   *
   * @example
   * ```typescript
   * // Suspend automatic generation; open position keeps closing normally
   * await Live.setPaused("BTCUSDT", true, {
   *   strategyName: "my-strategy",
   *   exchangeName: "binance",
   * });
   * ```
   */
  public setPaused = async (
    symbol: string,
    paused: boolean,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_SET_PAUSED, {
      symbol,
      paused,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_SET_PAUSED,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_SET_PAUSED,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_SET_PAUSED,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_SET_PAUSED,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_SET_PAUSED,
          ),
        );
    }

    await backtest.strategyCoreService.setPaused(
      false,
      symbol,
      paused,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Executes partial close at profit level (moving toward TP).
   *
   * Closes a percentage of the active pending position at profit.
   * Price must be moving toward take profit (in profit direction).
   *
   * @param symbol - Trading pair symbol
   * @param dto - Percentage of the REMAINING position to close (0-100) as a number, or { percent, note } to store a note on the partial row
   * @param currentPrice - Current market price for this partial close
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if partial close executed, false if skipped
   *
   * @throws Error if currentPrice is not in profit direction:
   *   - LONG: currentPrice must be > priceOpen
   *   - SHORT: currentPrice must be < priceOpen
   *
   * @example
   * ```typescript
   * // Close 30% of LONG position at profit
   * const success = await Live.commitPartialProfit("BTCUSDT", 30, 45000, {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * });
   * if (success) {
   *   console.log('Partial profit executed');
   * }
   * ```
   */
  public commitPartialProfit = async (
    symbol: string,
    dto: number | IPartialDto,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    const { percent: percentToClose, note } = typeof dto === "number" ? { percent: dto, note: undefined } : dto;
    backtest.loggerService.info(LIVE_METHOD_NAME_PARTIAL_PROFIT, {
      symbol,
      percentToClose,
      note,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_PARTIAL_PROFIT,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_PARTIAL_PROFIT,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_PARTIAL_PROFIT,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_PARTIAL_PROFIT,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_PARTIAL_PROFIT,
          ),
        );
    }

    // percentToClose is applied to the REMAINING cost basis (see PARTIAL_*_FN in
    // ClientStrategy), so dollar conversion and the broker-facing cost are
    // derived from the remaining basis — total invested under-closed after
    // the first partial
    const remainingCost =
      await backtest.strategyCoreService.getRemainingCostBasis(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (remainingCost === null) {
      return false;
    }
    const signalForProfit = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signalForProfit) {
      return false;
    }
    if (
      await not(
        backtest.strategyCoreService.validatePartialProfit(
          false,
          symbol,
          percentToClose,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitPartialProfit({
      symbol,
      signalId: signalForProfit.id,
      percentToClose,
      cost: percentToCloseCost(percentToClose, remainingCost),
      currentPrice,
      position: signalForProfit.position,
      priceTakeProfit: signalForProfit.priceTakeProfit,
      priceStopLoss: signalForProfit.priceStopLoss,
      context: {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.partialProfit(
      false,
      symbol,
      percentToClose,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      note,
    );
  };

  /**
   * Executes partial close at loss level (moving toward SL).
   *
   * Closes a percentage of the active pending position at loss.
   * Price must be moving toward stop loss (in loss direction).
   *
   * @param symbol - Trading pair symbol
   * @param dto - Percentage of the REMAINING position to close (0-100) as a number, or { percent, note } to store a note on the partial row
   * @param currentPrice - Current market price for this partial close
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if partial close executed, false if skipped
   *
   * @throws Error if currentPrice is not in loss direction:
   *   - LONG: currentPrice must be < priceOpen
   *   - SHORT: currentPrice must be > priceOpen
   *
   * @example
   * ```typescript
   * // Close 40% of LONG position at loss
   * const success = await Live.commitPartialLoss("BTCUSDT", 40, 38000, {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * });
   * if (success) {
   *   console.log('Partial loss executed');
   * }
   * ```
   */
  public commitPartialLoss = async (
    symbol: string,
    dto: number | IPartialDto,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    const { percent: percentToClose, note } = typeof dto === "number" ? { percent: dto, note: undefined } : dto;
    backtest.loggerService.info(LIVE_METHOD_NAME_PARTIAL_LOSS, {
      symbol,
      percentToClose,
      note,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_PARTIAL_LOSS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_PARTIAL_LOSS,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_PARTIAL_LOSS,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_PARTIAL_LOSS,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_PARTIAL_LOSS,
          ),
        );
    }

    // percentToClose is applied to the REMAINING cost basis (see PARTIAL_*_FN in
    // ClientStrategy), so dollar conversion and the broker-facing cost are
    // derived from the remaining basis — total invested under-closed after
    // the first partial
    const remainingCost =
      await backtest.strategyCoreService.getRemainingCostBasis(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (remainingCost === null) {
      return false;
    }
    const signalForLoss = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signalForLoss) {
      return false;
    }
    if (
      await not(
        backtest.strategyCoreService.validatePartialLoss(
          false,
          symbol,
          percentToClose,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitPartialLoss({
      symbol,
      signalId: signalForLoss.id,
      percentToClose,
      cost: percentToCloseCost(percentToClose, remainingCost),
      currentPrice,
      position: signalForLoss.position,
      priceTakeProfit: signalForLoss.priceTakeProfit,
      priceStopLoss: signalForLoss.priceStopLoss,
      context: {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.partialLoss(
      false,
      symbol,
      percentToClose,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      note,
    );
  };

  /**
   * Executes partial close at profit level by absolute dollar amount (moving toward TP).
   *
   * Convenience wrapper around commitPartialProfit that converts a dollar amount
   * to a percentage of the invested position cost automatically.
   * Price must be moving toward take profit (in profit direction).
   *
   * @param symbol - Trading pair symbol
   * @param dto - Dollar value of position to close as a number (e.g. 150 closes $150 worth), or { cost, note } to store a note on the partial row
   * @param currentPrice - Current market price for this partial close
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if partial close executed, false if skipped or no position
   *
   * @throws Error if currentPrice is not in profit direction:
   *   - LONG: currentPrice must be > priceOpen
   *   - SHORT: currentPrice must be < priceOpen
   *
   * @example
   * ```typescript
   * // Close $150 of a $300 position (50%) at profit
   * const success = await Live.commitPartialProfitCost("BTCUSDT", 150, 45000, {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * });
   * if (success) {
   *   console.log('Partial profit executed');
   * }
   * ```
   */
  public commitPartialProfitCost = async (
    symbol: string,
    dto: number | IPartialCostDto,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<boolean> => {
    const { cost: dollarAmount, note } = typeof dto === "number" ? { cost: dto, note: undefined } : dto;
    backtest.loggerService.info(LIVE_METHOD_NAME_PARTIAL_PROFIT_COST, {
      symbol,
      dollarAmount,
      note,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_PARTIAL_PROFIT_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_PARTIAL_PROFIT_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_PARTIAL_PROFIT_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_PARTIAL_PROFIT_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_PARTIAL_PROFIT_COST,
          ),
        );
    }

    // percentToClose is applied to the REMAINING cost basis (see PARTIAL_*_FN in
    // ClientStrategy), so dollar conversion and the broker-facing cost are
    // derived from the remaining basis — total invested under-closed after
    // the first partial
    const remainingCost =
      await backtest.strategyCoreService.getRemainingCostBasis(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (remainingCost === null) {
      return false;
    }
    const signalForProfitCost = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signalForProfitCost) {
      return false;
    }
    const percentToClose = investedCostToPercent(dollarAmount, remainingCost);
    if (
      await not(
        backtest.strategyCoreService.validatePartialProfit(
          false,
          symbol,
          percentToClose,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitPartialProfit({
      symbol,
      signalId: signalForProfitCost.id,
      percentToClose,
      cost: dollarAmount,
      currentPrice,
      position: signalForProfitCost.position,
      priceTakeProfit: signalForProfitCost.priceTakeProfit,
      priceStopLoss: signalForProfitCost.priceStopLoss,
      context: {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.partialProfit(
      false,
      symbol,
      percentToClose,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      note,
    );
  };

  /**
   * Executes partial close at loss level by absolute dollar amount (moving toward SL).
   *
   * Convenience wrapper around commitPartialLoss that converts a dollar amount
   * to a percentage of the invested position cost automatically.
   * Price must be moving toward stop loss (in loss direction).
   *
   * @param symbol - Trading pair symbol
   * @param dto - Dollar value of position to close as a number (e.g. 100 closes $100 worth), or { cost, note } to store a note on the partial row
   * @param currentPrice - Current market price for this partial close
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if partial close executed, false if skipped or no position
   *
   * @throws Error if currentPrice is not in loss direction:
   *   - LONG: currentPrice must be < priceOpen
   *   - SHORT: currentPrice must be > priceOpen
   *
   * @example
   * ```typescript
   * // Close $100 of a $300 position (~33%) at loss
   * const success = await Live.commitPartialLossCost("BTCUSDT", 100, 38000, {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * });
   * if (success) {
   *   console.log('Partial loss executed');
   * }
   * ```
   */
  public commitPartialLossCost = async (
    symbol: string,
    dto: number | IPartialCostDto,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName },
  ): Promise<boolean> => {
    const { cost: dollarAmount, note } = typeof dto === "number" ? { cost: dto, note: undefined } : dto;
    backtest.loggerService.info(LIVE_METHOD_NAME_PARTIAL_LOSS_COST, {
      symbol,
      dollarAmount,
      note,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_PARTIAL_LOSS_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_PARTIAL_LOSS_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_PARTIAL_LOSS_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_PARTIAL_LOSS_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_PARTIAL_LOSS_COST,
          ),
        );
    }

    // percentToClose is applied to the REMAINING cost basis (see PARTIAL_*_FN in
    // ClientStrategy), so dollar conversion and the broker-facing cost are
    // derived from the remaining basis — total invested under-closed after
    // the first partial
    const remainingCost =
      await backtest.strategyCoreService.getRemainingCostBasis(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (remainingCost === null) {
      return false;
    }
    const signalForLossCost = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signalForLossCost) {
      return false;
    }
    const percentToClose = investedCostToPercent(dollarAmount, remainingCost);
    if (
      await not(
        backtest.strategyCoreService.validatePartialLoss(
          false,
          symbol,
          percentToClose,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitPartialLoss({
      symbol,
      signalId: signalForLossCost.id,
      percentToClose,
      cost: dollarAmount,
      currentPrice,
      position: signalForLossCost.position,
      priceTakeProfit: signalForLossCost.priceTakeProfit,
      priceStopLoss: signalForLossCost.priceStopLoss,
      context: {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.partialLoss(
      false,
      symbol,
      percentToClose,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      note,
    );
  };

  /**
   * Adjusts the trailing stop-loss distance for an active pending signal.
   *
   * CRITICAL: Always calculates from ORIGINAL SL, not from current trailing SL.
   * This prevents error accumulation on repeated calls.
   * Larger percentShift ABSORBS smaller one (updates only towards better protection).
   *
   * Updates the stop-loss distance by a percentage adjustment relative to the ORIGINAL SL distance.
   * Negative percentShift tightens the SL (reduces distance, moves closer to entry).
   * Positive percentShift loosens the SL (increases distance, moves away from entry).
   *
   * Absorption behavior:
   * - First call: sets trailing SL unconditionally
   * - Subsequent calls: updates only if new SL is BETTER (protects more profit)
   * - For LONG: only accepts HIGHER SL (never moves down, closer to entry wins)
   * - For SHORT: only accepts LOWER SL (never moves up, closer to entry wins)
   *
   * @param symbol - Trading pair symbol
   * @param percentShift - Percentage adjustment to ORIGINAL SL distance (-100 to 100)
   * @param currentPrice - Current market price to check for intrusion
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if trailing SL was set/updated, false if rejected (absorption/intrusion/conflict)
   *
   * @example
   * ```typescript
   * // LONG: entry=100, originalSL=90, distance=10%, currentPrice=102
   *
   * // First call: tighten by 5%
   * const success1 = await Live.commitTrailingStop("BTCUSDT", -5, 102, {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * });
   * // success1 = true, newDistance = 10% - 5% = 5%, newSL = 95
   *
   * // Second call: try weaker protection (smaller percentShift)
   * const success2 = await Live.commitTrailingStop("BTCUSDT", -3, 102, context);
   * // success2 = false (SKIPPED: newSL=97 < 95, worse protection, larger % absorbs smaller)
   *
   * // Third call: stronger protection (larger percentShift)
   * const success3 = await Live.commitTrailingStop("BTCUSDT", -7, 102, context);
   * // success3 = true (ACCEPTED: newDistance = 10% - 7% = 3%, newSL = 97 > 95, better protection)
   * ```
   */
  public commitTrailingStop = async (
    symbol: string,
    percentShift: number,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_TRAILING_STOP, {
      symbol,
      percentShift,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_TRAILING_STOP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_TRAILING_STOP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_TRAILING_STOP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_TRAILING_STOP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_TRAILING_STOP,
          ),
        );
    }

    const signal = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signal) {
      return false;
    }
    const effectivePriceOpen =
      await backtest.strategyCoreService.getPositionEffectivePrice(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (effectivePriceOpen === null) {
      return false;
    }
    if (
      await not(
        backtest.strategyCoreService.validateTrailingStop(
          false,
          symbol,
          percentShift,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitTrailingStop({
      symbol,
      signalId: signal.id,
      percentShift,
      currentPrice,
      // ClientStrategy applies percentShift relative to the ORIGINAL stop-loss,
      // so the broker-facing price must be derived from it too
      // (signal.priceStopLoss is the effective, possibly trailing, level)
      newStopLossPrice: slPercentShiftToPrice(
        percentShift,
        signal.originalPriceStopLoss ?? signal.priceStopLoss,
        effectivePriceOpen,
        signal.position,
      ),
      takeProfitPrice: signal.priceTakeProfit,
      position: signal.position,
      context,
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.trailingStop(
      false,
      symbol,
      percentShift,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Adjusts the trailing take-profit distance for an active pending signal.
   *
   * CRITICAL: Always calculates from ORIGINAL TP, not from current trailing TP.
   * This prevents error accumulation on repeated calls.
   * Larger percentShift ABSORBS smaller one (updates only towards more conservative TP).
   *
   * Updates the take-profit distance by a percentage adjustment relative to the ORIGINAL TP distance.
   * Negative percentShift brings TP closer to entry (more conservative).
   * Positive percentShift moves TP further from entry (more aggressive).
   *
   * Absorption behavior:
   * - First call: sets trailing TP unconditionally
   * - Subsequent calls: updates only if new TP is MORE CONSERVATIVE (closer to entry)
   * - For LONG: only accepts LOWER TP (never moves up, closer to entry wins)
   * - For SHORT: only accepts HIGHER TP (never moves down, closer to entry wins)
   *
   * @param symbol - Trading pair symbol
   * @param percentShift - Percentage adjustment to ORIGINAL TP distance (-100 to 100)
   * @param currentPrice - Current market price to check for intrusion
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if trailing TP was set/updated, false if rejected (absorption/intrusion/conflict)
   *
   * @example
   * ```typescript
   * // LONG: entry=100, originalTP=110, distance=10%, currentPrice=102
   *
   * // First call: bring TP closer by 3%
   * const success1 = await Live.commitTrailingTake("BTCUSDT", -3, 102, {
   *   exchangeName: "binance",
   *   strategyName: "my-strategy"
   * });
   * // success1 = true, newDistance = 10% - 3% = 7%, newTP = 107
   *
   * // Second call: try to move TP further (less conservative)
   * const success2 = await Live.commitTrailingTake("BTCUSDT", 2, 102, context);
   * // success2 = false (SKIPPED: newTP=112 > 107, less conservative, larger % absorbs smaller)
   *
   * // Third call: even more conservative
   * const success3 = await Live.commitTrailingTake("BTCUSDT", -5, 102, context);
   * // success3 = true (ACCEPTED: newDistance = 10% - 5% = 5%, newTP = 105 < 107, more conservative)
   * ```
   */
  public commitTrailingTake = async (
    symbol: string,
    percentShift: number,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_TRAILING_PROFIT, {
      symbol,
      percentShift,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_TRAILING_PROFIT,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_TRAILING_PROFIT,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_TRAILING_PROFIT,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_TRAILING_PROFIT,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_TRAILING_PROFIT,
          ),
        );
    }

    const signal = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signal) {
      return false;
    }
    const effectivePriceOpen =
      await backtest.strategyCoreService.getPositionEffectivePrice(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (effectivePriceOpen === null) {
      return false;
    }
    if (
      await not(
        backtest.strategyCoreService.validateTrailingTake(
          false,
          symbol,
          percentShift,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitTrailingTake({
      symbol,
      signalId: signal.id,
      percentShift,
      currentPrice,
      // ClientStrategy applies percentShift relative to the ORIGINAL take-profit,
      // so the broker-facing price must be derived from it too
      // (signal.priceTakeProfit is the effective, possibly trailing, level)
      newTakeProfitPrice: tpPercentShiftToPrice(
        percentShift,
        signal.originalPriceTakeProfit ?? signal.priceTakeProfit,
        effectivePriceOpen,
        signal.position,
      ),
      takeProfitPrice: signal.priceTakeProfit,
      position: signal.position,
      context,
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.trailingTake(
      false,
      symbol,
      percentShift,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Adjusts the trailing stop-loss to an absolute price level.
   *
   * Convenience wrapper around commitTrailingStop that converts an absolute
   * stop-loss price to a percentShift relative to the ORIGINAL SL distance.
   *
   * @param symbol - Trading pair symbol
   * @param newStopLossPrice - Desired absolute stop-loss price
   * @param currentPrice - Current market price to check for intrusion
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if trailing SL was set/updated, false if rejected
   */
  public commitTrailingStopCost = async (
    symbol: string,
    newStopLossPrice: number,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_TRAILING_STOP_COST, {
      symbol,
      newStopLossPrice,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_TRAILING_STOP_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_TRAILING_STOP_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_TRAILING_STOP_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_TRAILING_STOP_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_TRAILING_STOP_COST,
          ),
        );
    }

    const signal = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signal) {
      return false;
    }
    const effectivePriceOpen =
      await backtest.strategyCoreService.getPositionEffectivePrice(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (effectivePriceOpen === null) {
      return false;
    }
    const percentShift = slPriceToPercentShift(
      newStopLossPrice,
      signal.originalPriceStopLoss ?? signal.priceStopLoss,
      effectivePriceOpen,
      signal.position,
    );
    if (
      await not(
        backtest.strategyCoreService.validateTrailingStop(
          false,
          symbol,
          percentShift,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitTrailingStop({
      symbol,
      signalId: signal.id,
      percentShift,
      currentPrice,
      newStopLossPrice,
      takeProfitPrice: signal.priceTakeProfit,
      position: signal.position,
      context,
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.trailingStop(
      false,
      symbol,
      percentShift,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Adjusts the trailing take-profit to an absolute price level.
   *
   * Convenience wrapper around commitTrailingTake that converts an absolute
   * take-profit price to a percentShift relative to the ORIGINAL TP distance.
   *
   * @param symbol - Trading pair symbol
   * @param newTakeProfitPrice - Desired absolute take-profit price
   * @param currentPrice - Current market price to check for intrusion
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if trailing TP was set/updated, false if rejected
   */
  public commitTrailingTakeCost = async (
    symbol: string,
    newTakeProfitPrice: number,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_TRAILING_PROFIT_COST, {
      symbol,
      newTakeProfitPrice,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_TRAILING_PROFIT_COST,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_TRAILING_PROFIT_COST,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_TRAILING_PROFIT_COST,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_TRAILING_PROFIT_COST,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_TRAILING_PROFIT_COST,
          ),
        );
    }

    const signal = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signal) {
      return false;
    }
    const effectivePriceOpen =
      await backtest.strategyCoreService.getPositionEffectivePrice(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (effectivePriceOpen === null) {
      return false;
    }
    const percentShift = tpPriceToPercentShift(
      newTakeProfitPrice,
      signal.originalPriceTakeProfit ?? signal.priceTakeProfit,
      effectivePriceOpen,
      signal.position,
    );
    if (
      await not(
        backtest.strategyCoreService.validateTrailingTake(
          false,
          symbol,
          percentShift,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitTrailingTake({
      symbol,
      signalId: signal.id,
      percentShift,
      currentPrice,
      newTakeProfitPrice,
      takeProfitPrice: signal.priceTakeProfit,
      position: signal.position,
      context,
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.trailingTake(
      false,
      symbol,
      percentShift,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Moves stop-loss to breakeven when price reaches threshold.
   *
   * Moves SL to entry price (zero-risk position) when current price has moved
   * far enough in profit direction. Threshold is calculated as: (CC_PERCENT_SLIPPAGE + CC_PERCENT_FEE) * 2
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price to check threshold
   * @param context - Strategy context with strategyName and exchangeName
   * @returns Promise<boolean> - true if breakeven was set, false otherwise
   *
   * @example
   * ```typescript
   * const moved = await Live.commitBreakeven(
   *   "BTCUSDT",
   *   112,
   *   { strategyName: "my-strategy", exchangeName: "binance" }
   * );
   * console.log(moved); // true (SL moved to entry price)
   * ```
   */
  public commitBreakeven = async (
    symbol: string,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_BREAKEVEN, {
      symbol,
      currentPrice,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_BREAKEVEN,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_BREAKEVEN,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_BREAKEVEN,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_BREAKEVEN,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_BREAKEVEN,
          ),
        );
    }

    const signal = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signal) {
      return false;
    }
    const effectivePriceOpen =
      await backtest.strategyCoreService.getPositionEffectivePrice(
        false,
        symbol,
        {
          strategyName: context.strategyName,
          exchangeName: context.exchangeName,
          frameName: "",
        },
      );
    if (effectivePriceOpen === null) {
      return false;
    }
    if (
      await not(
        backtest.strategyCoreService.validateBreakeven(
          false,
          symbol,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    await Broker.commitBreakeven({
      symbol,
      signalId: signal.id,
      currentPrice,
      newStopLossPrice: breakevenNewStopLossPrice(effectivePriceOpen),
      newTakeProfitPrice: breakevenNewTakeProfitPrice(signal.priceTakeProfit, signal._trailingPriceTakeProfit),
      position: signal.position,
      context: {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.breakeven(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Activates a scheduled signal early without waiting for price to reach priceOpen.
   *
   * Sets the activation flag on the scheduled signal. The actual activation
   * happens on the next tick() when strategy detects the flag.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName and exchangeName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when activation flag is set
   *
   * @example
   * ```typescript
   * // Activate scheduled signal early with custom ID
   * await Live.commitActivateScheduled("BTCUSDT", {
   *   strategyName: "my-strategy",
   *   exchangeName: "binance"
   * }, { id: "manual-activate-001" });
   * ```
   */
  public commitActivateScheduled = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    payload: Partial<CommitPayload> = {},
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_ACTIVATE_SCHEDULED, {
      symbol,
      context,
      payload,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_ACTIVATE_SCHEDULED,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_ACTIVATE_SCHEDULED,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_ACTIVATE_SCHEDULED,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_ACTIVATE_SCHEDULED,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_ACTIVATE_SCHEDULED,
          ),
        );
    }

    await backtest.strategyCoreService.activateScheduled(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      payload,
    );
  };

  /**
   * Adds a new DCA entry to the active pending signal.
   *
   * Adds a new averaging entry at currentPrice to the position's entry history.
   * Updates effectivePriceOpen (mean of all entries) and emits average-buy commit event.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - New entry price to add to the averaging history
   * @param context - Execution context with strategyName and exchangeName
   * @returns Promise<boolean> - true if entry added, false if rejected
   *
   * @example
   * ```typescript
   * // Add DCA entry at current price
   * const success = await Live.commitAverageBuy("BTCUSDT", 42000, {
   *   strategyName: "my-strategy",
   *   exchangeName: "binance"
   * });
   * if (success) {
   *   console.log('DCA entry added');
   * }
   * ```
   */
  public commitAverageBuy = async (
    symbol: string,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    dto: number | IAverageBuyDto = GLOBAL_CONFIG.CC_POSITION_ENTRY_COST,
  ): Promise<boolean> => {
    const { cost = GLOBAL_CONFIG.CC_POSITION_ENTRY_COST, note } = typeof dto === "number" ? { cost: dto, note: undefined } : dto;
    backtest.loggerService.info(LIVE_METHOD_NAME_AVERAGE_BUY, {
      symbol,
      currentPrice,
      cost,
      note,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_AVERAGE_BUY,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_AVERAGE_BUY,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_AVERAGE_BUY,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_AVERAGE_BUY,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_AVERAGE_BUY,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.validateAverageBuy(
          false,
          symbol,
          currentPrice,
          {
            strategyName: context.strategyName,
            exchangeName: context.exchangeName,
            frameName: "",
          },
        ),
      )
    ) {
      return false;
    }
    const signalForAvgBuy = await backtest.strategyCoreService.getPendingSignal(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
    if (!signalForAvgBuy) {
      return false;
    }
    await Broker.commitAverageBuy({
      symbol,
      signalId: signalForAvgBuy.id,
      currentPrice,
      cost,
      position: signalForAvgBuy.position,
      priceTakeProfit: signalForAvgBuy.priceTakeProfit,
      priceStopLoss: signalForAvgBuy.priceStopLoss,
      context: {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      when: new Date(
        await backtest.timeMetaService.getTimestamp(
          symbol,
          { strategyName: context.strategyName, exchangeName: context.exchangeName, frameName: "" },
          false,
        ),
      ),
      backtest: false,
    });
    return await backtest.strategyCoreService.averageBuy(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      cost,
      note,
    );
  };

  /**
   * Records a dividend / staking accrual on the open position (see commitDividend).
   * A negative amount records a charge. Context-free variant: the strategy,
   * exchange and risk/action registrations are validated explicitly. Returns
   * false when no pending signal exists or the DTO is invalid.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price recorded with the commit event
   * @param context - Execution context
   * @param dto - Accrual: signed amount, type ("cash" default | "asset"), optional note
   * @returns Promise resolving to true when the accrual was recorded
   */
  public commitDividend = async (
    symbol: string,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    dto: IDividendDto,
  ): Promise<boolean> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_DIVIDEND, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_DIVIDEND,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_DIVIDEND,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_DIVIDEND,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_DIVIDEND,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_DIVIDEND,
          ),
        );
    }

    if (
      await not(
        backtest.strategyCoreService.validateDividend(
          false,
          symbol,
          dto,
          {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
        ),
      )
    ) {
      return false;
    }
    return await backtest.strategyCoreService.dividend(
      false,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      dto,
    );
  };

  /**
   * Returns the dividend / staking accruals recorded on the current pending signal
   * (see getPositionAccruals). Returns null if no pending signal exists.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context
   * @returns Accrual list or null
   */
  public getPositionAccruals = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_POSITION_ACCRUALS, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_POSITION_ACCRUALS,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_POSITION_ACCRUALS,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_POSITION_ACCRUALS,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_POSITION_ACCRUALS,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_POSITION_ACCRUALS,
          ),
        );
    }

    return await backtest.strategyCoreService.getPositionAccruals(
      false,
      symbol,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
    );
  };

  /**
   * Emits a `signal.info` notification for the currently active pending signal.
   *
   * @param symbol - Trading pair symbol
   * @param currentPrice - Market price at the time of the call
   * @param context - Execution context with strategyName and exchangeName
   * @param payload - Optional notification fields (notificationNote, notificationId)
   *
   * @throws {Error} If no active pending signal exists for the given symbol
   *
   * @example
   * ```typescript
   * await Live.commitSignalNotify("BTCUSDT", 42000, {
   *   strategyName: "my-strategy",
   *   exchangeName: "binance",
   * }, { notificationNote: "RSI crossed 70" });
   * ```
   */
  public commitSignalNotify = async (
    symbol: string,
    currentPrice: number,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    payload: Partial<SignalNotificationPayload> = {},
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_SIGNAL_NOTIFY, {
      symbol,
      currentPrice,
      context,
    });
    await backtest.notificationHelperService.commitSignalNotify(
      payload,
      symbol,
      currentPrice,
      {
        strategyName: context.strategyName,
        exchangeName: context.exchangeName,
        frameName: "",
      },
      false,
    );
  };

  /**
   * Gets statistical data from all live trading events for a symbol-strategy pair.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy name to get data for
   * @param context - Execution context with exchangeName and frameName
   * @returns Promise resolving to statistical data object
   *
   * @example
   * ```typescript
   * const stats = await Live.getData("BTCUSDT", "my-strategy", {
   *   exchangeName: "binance",
   *   frameName: "",
   *   strategyName: "my-strategy"
   * });
   * console.log(stats.sharpeRatio, stats.winRate);
   * ```
   */
  public getData = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
  ) => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_DATA, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_DATA,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_DATA,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_DATA,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_DATA,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_DATA,
          ),
        );
    }

    return await backtest.liveMarkdownService.getData(
      symbol,
      context.strategyName,
      context.exchangeName,
      "",
      false,
    );
  };

  /**
   * Generates markdown report with all events for a symbol-strategy pair.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy name to generate report for
   * @param context - Execution context with exchangeName and frameName
   * @param columns - Optional columns configuration for the report
   * @returns Promise resolving to markdown formatted report string
   *
   * @example
   * ```typescript
   * const markdown = await Live.getReport("BTCUSDT", "my-strategy", {
   *   exchangeName: "binance",
   *   frameName: "",
   *   strategyName: "my-strategy"
   * });
   * console.log(markdown);
   * ```
   */
  public getReport = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    columns?: Columns[],
  ): Promise<string> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_GET_REPORT, {
      symbol,
      context,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_GET_REPORT,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_GET_REPORT,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_GET_REPORT,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_GET_REPORT,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_GET_REPORT,
          ),
        );
    }

    return await backtest.liveMarkdownService.getReport(
      symbol,
      context.strategyName,
      context.exchangeName,
      "",
      false,
      columns,
    );
  };

  /**
   * Saves strategy report to disk.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy name to save report for
   * @param context - Execution context with exchangeName and frameName
   * @param path - Optional directory path to save report (default: "./dump/live")
   * @param columns - Optional columns configuration for the report
   *
   * @example
   * ```typescript
   * // Save to default path: ./dump/live/my-strategy.md
   * await Live.dump("BTCUSDT", "my-strategy", {
   *   exchangeName: "binance",
   *   frameName: "",
   *   strategyName: "my-strategy"
   * });
   *
   * // Save to custom path: ./custom/path/my-strategy.md
   * await Live.dump("BTCUSDT", "my-strategy", {
   *   exchangeName: "binance",
   *   frameName: "",
   *   strategyName: "my-strategy"
   * }, "./custom/path");
   * ```
   */
  public dump = async (
    symbol: string,
    context: {
      strategyName: StrategyName;
      exchangeName: ExchangeName;
    },
    path?: string,
    columns?: Columns[],
  ): Promise<void> => {
    backtest.loggerService.info(LIVE_METHOD_NAME_DUMP, {
      symbol,
      context,
      path,
    });
    backtest.strategyValidationService.validate(
      context.strategyName,
      LIVE_METHOD_NAME_DUMP,
    );
    backtest.exchangeValidationService.validate(
      context.exchangeName,
      LIVE_METHOD_NAME_DUMP,
    );

    {
      const { riskName, riskList, actions } =
        backtest.strategySchemaService.get(context.strategyName);
      riskName &&
        backtest.riskValidationService.validate(
          riskName,
          LIVE_METHOD_NAME_DUMP,
        );
      riskList &&
        riskList.forEach((riskName) =>
          backtest.riskValidationService.validate(
            riskName,
            LIVE_METHOD_NAME_DUMP,
          ),
        );
      actions &&
        actions.forEach((actionName) =>
          backtest.actionValidationService.validate(
            actionName,
            LIVE_METHOD_NAME_DUMP,
          ),
        );
    }

    await backtest.liveMarkdownService.dump(
      symbol,
      context.strategyName,
      context.exchangeName,
      "",
      false,
      path,
      columns,
    );
  };

  /**
   * Lists all active live trading instances with their current status.
   *
   * @returns Promise resolving to array of status objects for all instances
   *
   * @example
   * ```typescript
   * const statusList = await Live.list();
   * statusList.forEach(status => {
   *   console.log(`${status.symbol} - ${status.strategyName}: ${status.status}`);
   * });
   * ```
   */
  public list = async () => {
    const instanceList = this._getInstance.values();
    return await Promise.all(
      instanceList.map((instance) => instance.getStatus()),
    );
  };
}

/**
 * Singleton instance of LiveUtils for convenient live trading operations.
 *
 * @example
 * ```typescript
 * import { Live } from "./classes/Live";
 *
 * for await (const result of Live.run("BTCUSDT", {
 *   strategyName: "my-strategy",
 *   exchangeName: "my-exchange",
 * })) {
 *   console.log("Result:", result.action);
 * }
 * ```
 */
export const Live = new LiveUtils();

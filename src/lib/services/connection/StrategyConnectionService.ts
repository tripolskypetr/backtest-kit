import { inject } from "../../core/di";
import { TLoggerService } from "../base/LoggerService";
import TYPES from "../../core/types";
import ExecutionContextService, { TExecutionContextService } from "../context/ExecutionContextService";
import { ExchangeName, ICandleData } from "../../../interfaces/Exchange.interface";
import { memoize, trycatch, errorData, getErrorMessage } from "functools-kit";
import ClientStrategy from "../../../client/ClientStrategy";
import {
  ISignalRow,
  IScheduledSignalRow,
  IStrategyBacktestResult,
  IStrategyTickResult,
  StrategyName,
  IStrategy,
  IStrategyTickResultClosed,
  IStrategyTickResultCancelled,
  IStrategyTickResultActive,
  IPublicSignalRow,
  CommitPayload,
  StrategyStatus,
  ISignalDto,
  IPendingSignalDto,
  StrategyCancelReason,
  StrategyCloseReason,
  IStrategyTickResultOpened,
  IStrategyTickResultWaiting,
  IDividendDto,
} from "../../../interfaces/Strategy.interface";
import StrategySchemaService from "../schema/StrategySchemaService";
import FrameSchemaService from "../schema/FrameSchemaService";
import ExchangeConnectionService from "./ExchangeConnectionService";
import BacktestLogicPrivateService from "../logic/private/BacktestLogicPrivateService";
import {
  signalEmitter,
  signalBacktestEmitter,
  signalLiveEmitter,
  schedulePingSubject,
  scheduleEventSubject,
  signalEventSubject,
  activePingSubject,
  errorEmitter,
  strategyCommitSubject,
  syncSubject,
  syncPendingSubject,
  orderFillSubject,
  orderRejectSubject,
  orderContinueSubject,
  orderStopSubject,
  backtestScheduleOpenSubject,
  highestProfitSubject,
  maxDrawdownSubject,
  pauseSubject,
  idlePingSubject,
} from "../../../config/emitters";
import { StrategyCommitContract } from "../../../contract/StrategyCommit.contract";
import { IRisk, RiskName } from "../../../interfaces/Risk.interface";
import RiskConnectionService from "./RiskConnectionService";
import { PartialConnectionService } from "./PartialConnectionService";
import { BreakevenConnectionService } from "./BreakevenConnectionService";
import { MergeRisk } from "../../../classes/MergeRisk";
import { TMethodContextService } from "../context/MethodContextService";
import { FrameName } from "../../../interfaces/Frame.interface";
import ActionCoreService from "../core/ActionCoreService";
import beginTime from "../../../utils/beginTime";
import OrderSyncContract from "../../../contract/OrderSync.contract";
import OrderFillContract from "../../../contract/OrderFill.contract";
import OrderRejectContract from "../../../contract/OrderReject.contract";
import OrderCheckContract from "../../../contract/OrderCheck.contract";
import OrderContinueContract from "../../../contract/OrderContinue.contract";
import OrderStopContract from "../../../contract/OrderStop.contract";
import OrderRejectedError from "../../../error/OrderRejectedError";
import OrderDeletedError from "../../../error/OrderDeletedError";
import { BROKER_ORDER_VERDICT, type IBrokerOrderVerdict } from "../../../interfaces/Broker.interface";
import ScheduleEventContract from "../../../contract/ScheduleEvent.contract";
import SignalEventContract from "../../../contract/SignalEvent.contract";
import TimeMetaService from "../meta/TimeMetaService";
import PriceMetaService from "../meta/PriceMetaService";

/** Default interval for strategies that do not specify one */
const STRATEGY_DEFAULT_INTERVAL = "1m";

/** If not specified strategy will not open positions until createSignal is called manually */
const STRATEGY_DEFAULT_SIGNAL = () => null;

/**
 * Builds the broker-confirmed OrderFillContract from the sync gate event.
 *
 * Explicit field mapping on purpose: the fill contract is INDEPENDENT from the sync
 * contract — the sync event is a pre-verdict REQUEST (fires on every attempt, before
 * the broker adapter runs) and must not leak as-is into the fill channel, which
 * carries "the exchange really executed/placed this order" semantics.
 */
const TO_ORDER_FILL_FN = (event: OrderSyncContract): OrderFillContract => {
  const base = {
    type: event.type,
    symbol: event.symbol,
    strategyName: event.strategyName,
    exchangeName: event.exchangeName,
    frameName: event.frameName,
    backtest: event.backtest,
    signalId: event.signalId,
    timestamp: event.timestamp,
    when: new Date(event.timestamp),
    signal: event.signal,
    attempt: event.attempt,
    currentPrice: event.currentPrice,
    pnl: event.pnl,
    peakProfit: event.peakProfit,
    maxDrawdown: event.maxDrawdown,
    position: event.position,
    priceOpen: event.priceOpen,
    priceTakeProfit: event.priceTakeProfit,
    priceStopLoss: event.priceStopLoss,
    originalPriceTakeProfit: event.originalPriceTakeProfit,
    originalPriceStopLoss: event.originalPriceStopLoss,
    originalPriceOpen: event.originalPriceOpen,
    scheduledAt: event.scheduledAt,
    pendingAt: event.pendingAt,
    totalEntries: event.totalEntries,
    totalPartials: event.totalPartials,
  };
  if (event.action === "signal-open") {
    return { ...base, action: "signal-open", cost: event.cost, scheduled: event.scheduled };
  }
  return { ...base, action: "signal-close", closeReason: event.closeReason };
};

/**
 * Builds the terminal OrderRejectContract from the sync gate event and the caught
 * OrderRejectedError. Same explicit-mapping rationale as TO_ORDER_FILL_FN: the
 * reject contract is independent from the pre-verdict sync contract.
 */
const TO_ORDER_REJECT_FN = (event: OrderSyncContract, message: string): OrderRejectContract => {
  const base = {
    type: event.type,
    symbol: event.symbol,
    strategyName: event.strategyName,
    exchangeName: event.exchangeName,
    frameName: event.frameName,
    backtest: event.backtest,
    signalId: event.signalId,
    timestamp: event.timestamp,
    when: new Date(event.timestamp),
    signal: event.signal,
    attempt: event.attempt,
    currentPrice: event.currentPrice,
    pnl: event.pnl,
    peakProfit: event.peakProfit,
    maxDrawdown: event.maxDrawdown,
    position: event.position,
    priceOpen: event.priceOpen,
    priceTakeProfit: event.priceTakeProfit,
    priceStopLoss: event.priceStopLoss,
    originalPriceTakeProfit: event.originalPriceTakeProfit,
    originalPriceStopLoss: event.originalPriceStopLoss,
    originalPriceOpen: event.originalPriceOpen,
    scheduledAt: event.scheduledAt,
    pendingAt: event.pendingAt,
    totalEntries: event.totalEntries,
    totalPartials: event.totalPartials,
    message,
  };
  if (event.action === "signal-open") {
    return { ...base, action: "signal-open", cost: event.cost, scheduled: event.scheduled };
  }
  return { ...base, action: "signal-close", closeReason: event.closeReason };
};

/**
 * Emits the terminal order rejection event (post-verdict orderRejectSubject).
 * Notification-only channel: the trycatch fallback swallows a throwing listener
 * so it can never affect the already-resolved "rejected" verdict of the gate.
 */
const CALL_ORDER_REJECT_EMIT_FN = trycatch(
  async (
    _self: StrategyConnectionService,
    event: OrderSyncContract,
    message: string
  ): Promise<void> => {
    if (event.backtest) {
      return;
    }
    await orderRejectSubject.next(TO_ORDER_REJECT_FN(event, message));
  },
  {
    fallback: (error, self) => {
      const message = "StrategyConnectionService CALL_ORDER_REJECT_EMIT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
  }
);

/**
 * Emits the broker-confirmed order fill event (post-verdict orderFillSubject).
 * Notification-only channel: the trycatch fallback swallows a throwing listener
 * so it can never flip the already-earned "confirmed" verdict of the gate.
 */
const CALL_ORDER_FILL_EMIT_FN = trycatch(
  async (
    _self: StrategyConnectionService,
    event: OrderSyncContract
  ): Promise<void> => {
    if (event.backtest) {
      return;
    }
    await orderFillSubject.next(TO_ORDER_FILL_FN(event));
  },
  {
    fallback: (error, self) => {
      const message = "StrategyConnectionService CALL_ORDER_FILL_EMIT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
  }
);

/**
 * If syncSubject listener or any registered action throws, it means the signal was not properly synchronized
 * to the exchange (e.g. limit order failed to fill).
 * A non-typed throw resolves to the "transient" verdict: ClientStrategy skips the open/close and
 * retries on the next tick (bounded by CC_ORDER_OPEN_RETRY_ATTEMPTS / CC_ORDER_CLOSE_RETRY_ATTEMPTS).
 * A thrown OrderRejectedError is a TERMINAL business rejection ("no counterparty, retrying is
 * pointless") — resolved to the "rejected" verdict, so ClientStrategy skips the retry loop
 * entirely (drops the open / force-closes immediately).
 *
 * Once BOTH `syncSubject.next` (the Broker adapter runs through this subscription)
 * and the action channel complete without throwing, the order is broker-CONFIRMED —
 * the post-verdict orderFillSubject fires with the standalone OrderFillContract
 * (via CALL_ORDER_FILL_EMIT_FN, so fill listeners cannot affect the verdict).
 */
const CREATE_SYNC_FN = (
  self: StrategyConnectionService,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
  frameName: FrameName,
  backtest: boolean
) => trycatch(
  async (event: OrderSyncContract): Promise<IBrokerOrderVerdict> => {
    if (event.backtest) {
      return { __type__: BROKER_ORDER_VERDICT, reason: "confirmed" };
    }
    try {
      await syncSubject.next(event);
      await self.actionCoreService.orderSync(backtest, event, { strategyName, exchangeName, frameName });
    } catch (error) {
      if (OrderRejectedError.isOrderRejectedError(error as object)) {
        const message = "StrategyConnectionService CREATE_SYNC_FN: OrderRejectedError — terminal business rejection, retry skipped";
        const payload = {
          error: errorData(error),
          message: getErrorMessage(error),
          signalId: event.signalId,
          action: event.action,
          type: event.type,
        };
        self.loggerService.warn(message, payload);
        console.error(message, payload);
        errorEmitter.next(error as Error);
        // Post-verdict terminal-rejection notification (counterpart of the
        // confirmed-branch CALL_ORDER_FILL_EMIT_FN below)
        await CALL_ORDER_REJECT_EMIT_FN(self, event, getErrorMessage(error));
        return { __type__: BROKER_ORDER_VERDICT, reason: "rejected", error };
      }
      throw error;
    }
    await CALL_ORDER_FILL_EMIT_FN(self, event);
    return { __type__: BROKER_ORDER_VERDICT, reason: "confirmed" };
  }, {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_SYNC_FN thrown. Broker rejected order request";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.error(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: <IBrokerOrderVerdict>{ __type__: BROKER_ORDER_VERDICT, reason: "transient" },
  }
);

/**
 * If the syncPendingSubject listener or any registered action throws, the order-check FAILED.
 * Fires for both monitored states, discriminated by event.type: "active" — the order backing the
 * open position; "schedule" — the resting entry order of a scheduled signal.
 * A non-typed throw resolves to the "transient" verdict — tolerated by ClientStrategy up to
 * CC_ORDER_CHECK_RETRY_ATTEMPTS consecutive times before acting terminally (close "closed" /
 * cancel "user"). A thrown OrderDeletedError is the adapter's CONFIRMED "order not found by id"
 * — resolved to the "deleted" verdict, terminal immediately, bypassing the tolerance counter.
 * Skipped in backtest — there is no live exchange.
 */
const CREATE_SYNC_PENDING_FN = (
  self: StrategyConnectionService,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
  frameName: FrameName,
  backtest: boolean
) => trycatch(
  async (event: OrderCheckContract): Promise<IBrokerOrderVerdict> => {
    if (event.backtest) {
      return { __type__: BROKER_ORDER_VERDICT, reason: "confirmed" };
    }
    try {
      await syncPendingSubject.next(event);
      await self.actionCoreService.orderCheck(backtest, event, { strategyName, exchangeName, frameName });
    } catch (error) {
      if (OrderDeletedError.isOrderDeletedError(error as object)) {
        const message = "StrategyConnectionService CREATE_SYNC_PENDING_FN: OrderDeletedError — confirmed order-not-found, acting terminally";
        const payload = {
          error: errorData(error),
          message: getErrorMessage(error),
          signalId: event.signalId,
          type: event.type,
        };
        self.loggerService.warn(message, payload);
        console.error(message, payload);
        errorEmitter.next(error as Error);
        return { __type__: BROKER_ORDER_VERDICT, reason: "deleted", error };
      }
      throw error;
    }
    return { __type__: BROKER_ORDER_VERDICT, reason: "confirmed" };
  }, {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_SYNC_PENDING_FN thrown. Order check failed (transient unless attempts exhausted)";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.error(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: <IBrokerOrderVerdict>{ __type__: BROKER_ORDER_VERDICT, reason: "transient" },
  }
);

/**
 * Emits signal tick results with correct execution context timestamp.
 * Wraps emitter calls in ExecutionContextService.runInContext to preserve
 * the temporal context from the tick's createdAt timestamp.
 */
const CALL_SIGNAL_EMIT_FN = trycatch(
  beginTime(async (
    self: StrategyConnectionService,
    tick: IStrategyTickResult | IStrategyBacktestResult,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    isBacktest: boolean,
    symbol: string
  ): Promise<void> => {
    await ExecutionContextService.runInContext(async () => {
      if (isBacktest) {
        await signalBacktestEmitter.next(tick);
        await self.actionCoreService.signalBacktest(isBacktest, tick, context);
      }
      if (!isBacktest) {
        await signalLiveEmitter.next(tick);
        await self.actionCoreService.signalLive(isBacktest, tick, context);
      }
      await signalEmitter.next(tick);
      await self.actionCoreService.signal(isBacktest, tick, context);
    }, {
      when: new Date(tick.createdAt),
      symbol: symbol,
      backtest: isBacktest,
    });
  }),
  {
    fallback: (error, self) => {
      const message = "StrategyConnectionService CALL_SIGNAL_EMIT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
  }
);

/**
 * Mapping of RiskName to IRisk instances.
 * Used for constructing merged risks.
 */
type RiskMap = Record<RiskName, IRisk>;

/**
 * No-operation IRisk implementation.
 * Always allows signals and performs no actions.
 */
const NOOP_RISK: IRisk = {
  checkSignal: () => Promise.resolve(true),
  checkSignalAndReserve: () => Promise.resolve(true),
  addSignal: () => Promise.resolve(),
  removeSignal: () => Promise.resolve(),
};

/**
 * Determines the appropriate IRisk instance based on provided riskName and riskList.
 * @param dto - Object containing riskName and riskList
 * @param backtest - Whether running in backtest mode
 * @param exchangeName - Exchange name for risk isolation
 * @param frameName - Frame name for risk isolation
 * @param self - Reference to StrategyConnectionService instance
 * @returns Configured IRisk instance (single or merged)
 */
const GET_RISK_FN = (
  dto: {
    riskName: RiskName;
    riskList: RiskName[];
  },
  backtest: boolean,
  exchangeName: ExchangeName,
  frameName: FrameName,
  self: StrategyConnectionService
) => {
  const hasRiskName = !!dto.riskName;
  const hasRiskList = !!dto.riskList?.length;

  // Нет ни riskName, ни riskList
  if (!hasRiskName && !hasRiskList) {
    return NOOP_RISK;
  }

  // Есть только riskName (без riskList)
  if (hasRiskName && !hasRiskList) {
    return self.riskConnectionService.getRisk(dto.riskName, exchangeName, frameName, backtest);
  }

  // Есть только riskList (без riskName)
  if (!hasRiskName && hasRiskList) {
    return new MergeRisk(
      dto.riskList.reduce<RiskMap>((acc, riskName) => {
        acc[riskName] = self.riskConnectionService.getRisk(riskName, exchangeName, frameName, backtest);
        return acc;
      }, {})
    );
  }

  // Есть и riskName, и riskList - объединяем (riskName в начало)
  return new MergeRisk({
    [dto.riskName]: self.riskConnectionService.getRisk(dto.riskName, exchangeName, frameName, backtest),
    ...dto.riskList.reduce<RiskMap>((acc, riskName) => {
      if (riskName === dto.riskName) {
        return acc;
      }
      acc[riskName] = self.riskConnectionService.getRisk(riskName, exchangeName, frameName, backtest);
      return acc;
    }, {})
  });
};

/**
 * Creates a unique key for memoizing ClientStrategy instances.
 * Key format: "symbol:strategyName:exchangeName:frameName:backtest" or "symbol:strategyName:exchangeName:live"
 * @param symbol - Trading pair symbol
 * @param strategyName - Name of the strategy
 * @param exchangeName - Exchange name
 * @param frameName - Frame name (empty string for live)
 * @param backtest - Whether running in backtest mode
 * @returns Unique string key for memoization
 */
const CREATE_KEY_FN = (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
  frameName: FrameName,
  backtest: boolean
): string => {
  const parts = [symbol, strategyName, exchangeName];
  if (frameName) parts.push(frameName);
  parts.push(backtest ? "backtest" : "live");
  return parts.join(":");
};

/**
 * Runs an emission inside an execution context dated with the event's own minute, so a
 * listener reads that minute as "now" (the time meta inside a context, the candle facade,
 * the stamp of a command it issues for any strategy): inside a replay the ambient context
 * carries the start of the candle window, not the candle. Same pattern as CALL_SIGNAL_EMIT_FN.
 */
const IN_EVENT_CONTEXT_FN = async (symbol: string, timestamp: number, backtest: boolean, fn: () => Promise<void>): Promise<void> => {
  await ExecutionContextService.runInContext(fn, {
    backtest,
    symbol,
    when: new Date(timestamp),
  });
};

/**
 * Creates a callback function for emitting schedule ping events to pingSubject.
 *
 * Called by ClientStrategy when a scheduled signal is being monitored every minute.
 * Emits PingContract event to all subscribers and calls ActionCoreService.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for schedule ping events
 */
const CREATE_COMMIT_SCHEDULE_PING_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    data: IScheduledSignalRow,
    currentPrice: number,
    backtest: boolean,
    timestamp: number
  ): Promise<void> => {
    const event = {
      symbol,
      strategyName,
      exchangeName,
      frameName: data.frameName,
      currentPrice,
      data,
      backtest,
      timestamp,
      when: new Date(timestamp),
    };
    {
      await self.priceMetaService.next(symbol, currentPrice, { strategyName, exchangeName, frameName: data.frameName }, backtest);
      await self.timeMetaService.next(symbol, timestamp, { strategyName, exchangeName, frameName: data.frameName }, backtest);
    }
    // CC_ENABLE_LOCKSTEP: a replayed candle on or past a timeframe boundary is where a parallel
    // backtest hands the lock off, BEFORE this candle's listeners run (see BacktestLogicPrivateService.handoff)
    if (backtest) {
      await self.backtestLogicPrivateService.handoff(symbol, timestamp, { strategyName, exchangeName, frameName: data.frameName });
    }
    await IN_EVENT_CONTEXT_FN(symbol, timestamp, backtest, async () => {
      await schedulePingSubject.next(event);
      await self.actionCoreService.pingScheduled(backtest, event, { strategyName, exchangeName, frameName: data.frameName });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_SCHEDULE_PING_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting scheduled signal lifecycle events to scheduleEventSubject.
 *
 * Called by ClientStrategy when a scheduled signal is created (action "scheduled") or cancelled
 * before activation (action "cancelled": timeout / price_reject / user). The scheduled -> active
 * transition is intentionally NOT reported here.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for scheduled signal lifecycle events
 */
const CREATE_COMMIT_SCHEDULE_EVENT_FN = (self: StrategyConnectionService) => trycatch(
  async (
    action: "scheduled" | "cancelled",
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    data: IPublicSignalRow,
    currentPrice: number,
    backtest: boolean,
    timestamp: number,
    reason?: StrategyCancelReason
  ): Promise<void> => {
    const event: ScheduleEventContract = {
      action,
      symbol,
      strategyName,
      exchangeName,
      frameName: data.frameName,
      data,
      reason,
      currentPrice,
      backtest,
      timestamp,
      when: new Date(timestamp),
    };
    await IN_EVENT_CONTEXT_FN(symbol, timestamp, backtest, async () => {
      await scheduleEventSubject.next(event);
      await self.actionCoreService.scheduleEvent(backtest, event, { strategyName, exchangeName, frameName: data.frameName });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_SCHEDULE_EVENT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting pending signal lifecycle events to signalEventSubject.
 *
 * Called by ClientStrategy when a pending position is opened (action "opened") or closed
 * (action "closed" with a closeReason).
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for pending signal lifecycle events
 */
const CREATE_COMMIT_SIGNAL_EVENT_FN = (self: StrategyConnectionService) => trycatch(
  async (
    action: "opened" | "closed",
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    data: IPublicSignalRow,
    currentPrice: number,
    backtest: boolean,
    timestamp: number,
    closeReason?: StrategyCloseReason
  ): Promise<void> => {
    const event: SignalEventContract = {
      action,
      symbol,
      strategyName,
      exchangeName,
      frameName: data.frameName,
      data,
      closeReason,
      currentPrice,
      backtest,
      timestamp,
      when: new Date(timestamp),
    };
    await IN_EVENT_CONTEXT_FN(symbol, timestamp, backtest, async () => {
      await signalEventSubject.next(event);
      await self.actionCoreService.pendingEvent(backtest, event, { strategyName, exchangeName, frameName: data.frameName });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_SIGNAL_EVENT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting idle ping events.
 *
 * Called by ClientStrategy when no active or scheduled signals are present.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for idle ping events
 */
const CREATE_COMMIT_IDLE_PING_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    currentPrice: number,
    backtest: boolean,
    timestamp: number
  ): Promise<void> => {
    const frameName = self.methodContextService.context.frameName;
    const event = {
      symbol,
      strategyName,
      exchangeName,
      frameName,
      currentPrice,
      backtest,
      timestamp,
      when: new Date(timestamp),
    };
    {
      await self.priceMetaService.next(symbol, currentPrice, { strategyName, exchangeName, frameName: frameName }, backtest);
      await self.timeMetaService.next(symbol, timestamp, { strategyName, exchangeName, frameName: frameName }, backtest);
    }
    await IN_EVENT_CONTEXT_FN(symbol, timestamp, backtest, async () => {
      await idlePingSubject.next(event);
      await self.actionCoreService.pingIdle(backtest, event, { strategyName, exchangeName, frameName });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_IDLE_PING_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates the lockstep hand-off callback of the backtest candle loops.
 *
 * Called by ClientStrategy right before it executes an exchange-forced event
 * (stop / liquidation / take-profit / time expiry / scheduled activation / stop
 * reject / wait timeout) on a candle inside a watch span. The pings hand the
 * lock off at the span end; a forced event inside the span must not write
 * before the parallel backtests have reached the last boundary that candle
 * crossed, so it hands off itself. A live tick evaluates one candle and the
 * live lockstep takes its lock per tick in LiveLogicPrivateService, so there
 * is nothing to hand off inside it: no-op.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for the hand-off
 */
const CREATE_COMMIT_HANDOFF_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    timestamp: number,
    backtest: boolean
  ): Promise<void> => {
    if (!backtest) {
      return;
    }
    await self.backtestLogicPrivateService.handoff(symbol, timestamp, { strategyName, exchangeName, frameName });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_HANDOFF_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates the time feed callback: ClientStrategy reports the clock of the backtest as the
 * replay advances (every evaluated candle, the drains at the head of a window, the frame-end
 * replay) and the time meta takes it, so the code outside any execution context — the
 * consumer of Backtest.run, the public commands — reads the minute of the result just
 * received as "now". No-op in live: the tick wrapper feeds the time meta there.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for the time feed
 */
const CREATE_COMMIT_TIME_FEED_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    timestamp: number,
    backtest: boolean
  ): Promise<void> => {
    if (!backtest) {
      return;
    }
    await self.timeMetaService.next(symbol, timestamp, { strategyName, exchangeName, frameName }, backtest);
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_TIME_FEED_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting active ping events.
 *
 * Called by ClientStrategy when an active pending signal is being monitored every minute.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for active ping events
 */
const CREATE_COMMIT_ACTIVE_PING_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    data: IPublicSignalRow,
    currentPrice: number,
    backtest: boolean,
    timestamp: number
  ): Promise<void> => {
    const event = {
      symbol,
      strategyName,
      exchangeName,
      frameName: data.frameName,
      currentPrice,
      data,
      backtest,
      timestamp,
      when: new Date(timestamp),
    };
    {
      await self.priceMetaService.next(symbol, currentPrice, { strategyName, exchangeName, frameName: data.frameName }, backtest);
      await self.timeMetaService.next(symbol, timestamp, { strategyName, exchangeName, frameName: data.frameName }, backtest);
    }
    // CC_ENABLE_LOCKSTEP: a replayed candle on or past a timeframe boundary is where a parallel
    // backtest hands the lock off, BEFORE this candle's listeners run (see BacktestLogicPrivateService.handoff)
    if (backtest) {
      await self.backtestLogicPrivateService.handoff(symbol, timestamp, { strategyName, exchangeName, frameName: data.frameName });
    }
    await IN_EVENT_CONTEXT_FN(symbol, timestamp, backtest, async () => {
      await activePingSubject.next(event);
      await self.actionCoreService.pingActive(backtest, event, { strategyName, exchangeName, frameName: data.frameName });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_ACTIVE_PING_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting init events.
 *
 * Called by ClientStrategy when it has finished initialization.
 * Calls ActionCoreService to notify all registered actions.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for init events
 */
const CREATE_COMMIT_INIT_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    backtest: boolean
  ): Promise<void> => {
    await self.actionCoreService.initFn(backtest, symbol, { strategyName, exchangeName, frameName });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_INIT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting commit events to strategyCommitSubject.
 *
 * Called by ClientStrategy when strategy management actions are executed
 * (partialProfit, partialLoss, trailingStop, trailingTake, breakeven, cancelScheduled, closePending).
 * Emits StrategyCommitContract event to all subscribers.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for commit events
 */
const CREATE_COMMIT_FN = (self: StrategyConnectionService) => trycatch(
  async (event: StrategyCommitContract): Promise<void> => {
    await IN_EVENT_CONTEXT_FN(event.symbol, event.timestamp, event.backtest, async () => {
      await strategyCommitSubject.next(event);
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting highest profit updates to highestProfitSubject.
 * Called by ClientStrategy when the highest profit for an open position is updated.
 * Emits HighestProfitContract event to all subscribers with the current price and timestamp.
 * Used for real-time profit tracking and management logic based on profit levels.
 * 
 * @param self - Reference to StrategyConnectionService instance
 * @param strategyName - Name of the strategy
 * @param exchangeName - Name of the exchange
 * @param frameName - Name of the frame
 * @param isBacktest - Flag indicating if the operation is for backtesting
 * @returns Callback function for highest profit updates
 */
const CREATE_HIGHEST_PROFIT_FN = (self: StrategyConnectionService, strategyName: StrategyName, exchangeName: ExchangeName, frameName: FrameName, isBacktest: boolean) => trycatch(
  async (signal: IPublicSignalRow, currentPrice: number, timestamp: number) => {
    await IN_EVENT_CONTEXT_FN(signal.symbol, timestamp, isBacktest, async () => {
      await highestProfitSubject.next({
        symbol: signal.symbol,
        signal,
        currentPrice,
        timestamp,
        when: new Date(timestamp),
        strategyName,
        exchangeName,
        frameName,
        backtest: isBacktest,
      });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_HIGHEST_PROFIT_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting max drawdown updates to maxDrawdownSubject.
 * Called by ClientStrategy when the maximum drawdown for an open position is updated.
 * Emits MaxDrawdownContract event to all subscribers with the current price and timestamp.
 * Used for real-time risk tracking and management logic based on drawdown levels.
 * @param self - Reference to StrategyConnectionService instance
 * @param strategyName - Name of the strategy
 * @param exchangeName - Name of the exchange
 * @param frameName - Name of the frame
 * @param isBacktest - Flag indicating if the operation is for backtesting
 * @return Callback function for max drawdown updates
 */
const CREATE_MAX_DRAWDOWN_FN = (self: StrategyConnectionService, strategyName: StrategyName, exchangeName: ExchangeName, frameName: FrameName, isBacktest: boolean) => trycatch(
  async (signal: IPublicSignalRow, currentPrice: number, timestamp: number) => {
    await IN_EVENT_CONTEXT_FN(signal.symbol, timestamp, isBacktest, async () => {
      await maxDrawdownSubject.next({
        symbol: signal.symbol,
        signal,
        currentPrice,
        timestamp,
        when: new Date(timestamp),
        strategyName,
        exchangeName,
        frameName,
        backtest: isBacktest,
      });
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_MAX_DRAWDOWN_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function for emitting pause state changes to pauseSubject.
 * Called by ClientStrategy.setPaused when the pause flag actually flips.
 * Emits PauseContract event to all subscribers with the new state and timestamp.
 * Subscribe to pauseSubject to generate user-facing notifications about the
 * pause/resume of automatic trading.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @param strategyName - Name of the strategy
 * @param exchangeName - Name of the exchange
 * @param frameName - Name of the frame
 * @param isBacktest - Flag indicating if the operation is for backtesting
 * @returns Callback function for pause state changes
 */
const CREATE_PAUSE_FN = (self: StrategyConnectionService, strategyName: StrategyName, exchangeName: ExchangeName, frameName: FrameName, isBacktest: boolean) => trycatch(
  async (symbol: string, paused: boolean, timestamp: number) => {
    await ExecutionContextService.runInContext(async () => {
      await pauseSubject.next({
        symbol,
        paused,
        timestamp,
        when: new Date(timestamp),
        strategyName,
        exchangeName,
        frameName,
        backtest: isBacktest,
      });
    }, {
      backtest: isBacktest,
      symbol: symbol,
      when: new Date(timestamp),
    });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_PAUSE_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function forwarding the post-verdict order-check CONTINUE
 * decision to orderContinueSubject. Called by ClientStrategy on every live tick
 * when the check resolved NON-terminally (confirmed / tolerated transient failure).
 * The event already carries the full identity (symbol/strategy/exchange/frame),
 * built by ClientStrategy — forwarded as-is, mirroring CREATE_COMMIT_FN.
 * Notification-only channel: a throwing listener is swallowed here and can never
 * affect the already-made monitoring decision.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for order-check CONTINUE events
 */
const CREATE_ORDER_CONTINUE_FN = (self: StrategyConnectionService) => trycatch(
  async (event: OrderContinueContract) => {
    if (event.backtest) {
      return;
    }
    await orderContinueSubject.next(event);
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_ORDER_CONTINUE_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function forwarding the post-verdict order-check STOP
 * decision to orderStopSubject. Called by ClientStrategy exactly once per
 * monitored signal when the check resolved TERMINALLY ("deleted" / "exhausted"),
 * right before the teardown. Forwarded as-is (identity already in the event).
 * Notification-only channel: a throwing listener is swallowed here and can never
 * affect the terminal decision.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for order-check STOP events
 */
const CREATE_ORDER_STOP_FN = (self: StrategyConnectionService) => trycatch(
  async (event: OrderStopContract) => {
    if (event.backtest) {
      return;
    }
    await orderStopSubject.next(event);
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_ORDER_STOP_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function forwarding backtest scheduled-signal activations
 * to backtestScheduleOpenSubject. Called by ClientStrategy when a scheduled
 * signal activates inside the backtest candle loop, carrying the "opened" tick
 * result. Notification-only channel: a throwing listener is swallowed here.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for backtest schedule-open events
 */
const CREATE_BACKTEST_SCHEDULE_OPEN_FN = (self: StrategyConnectionService) => trycatch(
  async (event: IStrategyTickResultOpened) => {
    await backtestScheduleOpenSubject.next(event);
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_BACKTEST_SCHEDULE_OPEN_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Creates a callback function forwarding intermediate backtest tick results
 * ("waiting" / "active", one per processed candle) into the CANONICAL emission
 * path CALL_SIGNAL_EMIT_FN — the same route live tick results take
 * (signalBacktestEmitter + signalEmitter + registered actions, inside the
 * execution context of the result's createdAt). Called by ClientStrategy from
 * the backtest candle loops to emulate live per-tick emission, so backtest
 * reports carry the same event stream as live. Notification-only:
 * CALL_SIGNAL_EMIT_FN swallows listener exceptions via its own trycatch.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for intermediate backtest tick results
 */
const CREATE_BACKTEST_TICK_FN = (self: StrategyConnectionService) =>
  async (event: IStrategyTickResultWaiting | IStrategyTickResultActive): Promise<void> => {
    await CALL_SIGNAL_EMIT_FN(
      self,
      event,
      {
        strategyName: event.strategyName,
        exchangeName: event.exchangeName,
        frameName: event.frameName,
      },
      true,
      event.symbol
    );
  };

/**
 * Creates a callback function for emitting dispose events.
 *
 * Called by ClientStrategy when it is being disposed.
 * Calls ActionCoreService to notify all registered actions.
 *
 * @param self - Reference to StrategyConnectionService instance
 * @returns Callback function for dispose events
 */
const CREATE_COMMIT_DISPOSE_FN = (self: StrategyConnectionService) => trycatch(
  async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    backtest: boolean
  ): Promise<void> => {
    await self.actionCoreService.dispose(backtest, symbol, { strategyName, exchangeName, frameName });
  },
  {
    fallback: (error) => {
      const message = "StrategyConnectionService CREATE_COMMIT_DISPOSE_FN thrown";
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
    },
    defaultValue: null,
  }
);

/**
 * Type definition for strategy methods.
 * Maps all keys of IStrategy to any type.
 * Used for dynamic method routing in StrategyConnectionService.
 */
type TStrategy = {
  [key in keyof IStrategy]: any;
};

/**
 * Connection service routing strategy operations to correct ClientStrategy instance.
 *
 * Routes all IStrategy method calls to the appropriate strategy implementation
 * based on symbol-strategy pairs. Uses memoization to cache
 * ClientStrategy instances for performance.
 *
 * Key features:
 * - Automatic strategy routing via symbol-strategy pairs
 * - Memoized ClientStrategy instances by symbol:strategyName
 * - Ensures initialization with waitForInit() before operations
 * - Handles both tick() (live) and backtest() operations
 *
 * @example
 * ```typescript
 * // Used internally by framework
 * const result = await strategyConnectionService.tick(symbol, strategyName);
 * // Routes to correct strategy instance for symbol-strategy pair
 * ```
 */
export class StrategyConnectionService implements TStrategy {
  public readonly loggerService = inject<TLoggerService>(TYPES.loggerService);
  public readonly executionContextService = inject<TExecutionContextService>(
    TYPES.executionContextService
  );
  public readonly methodContextService = inject<TMethodContextService>(TYPES.methodContextService);
  public readonly frameSchemaService = inject<FrameSchemaService>(TYPES.frameSchemaService);
  public readonly strategySchemaService = inject<StrategySchemaService>(
    TYPES.strategySchemaService
  );
  public readonly riskConnectionService = inject<RiskConnectionService>(
    TYPES.riskConnectionService
  );
  public readonly exchangeConnectionService = inject<ExchangeConnectionService>(
    TYPES.exchangeConnectionService
  );
  public readonly partialConnectionService = inject<PartialConnectionService>(
    TYPES.partialConnectionService
  );
  public readonly breakevenConnectionService = inject<BreakevenConnectionService>(
    TYPES.breakevenConnectionService
  );
  public readonly actionCoreService = inject<ActionCoreService>(
    TYPES.actionCoreService
  );
  public readonly timeMetaService = inject<TimeMetaService>(TYPES.timeMetaService);
  public readonly priceMetaService = inject<PriceMetaService>(TYPES.priceMetaService);
  /** The backtest orchestrator: the lockstep lock hand-off inside a candle replay (a di-kit cycle, resolved lazily) */
  public readonly backtestLogicPrivateService = inject<BacktestLogicPrivateService>(TYPES.backtestLogicPrivateService);

  /**
   * Retrieves memoized ClientStrategy instance for given symbol-strategy pair with exchange and frame isolation.
   *
   * Creates ClientStrategy on first call, returns cached instance on subsequent calls.
   * Cache key includes exchangeName and frameName for proper isolation.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Name of registered strategy schema
   * @param exchangeName - Exchange name
   * @param frameName - Frame name (empty string for live)
   * @param backtest - Whether running in backtest mode
   * @returns Configured ClientStrategy instance
   */
  private getStrategy = memoize(
    ([symbol, strategyName, exchangeName, frameName, backtest]) =>
      CREATE_KEY_FN(symbol, strategyName, exchangeName, frameName, backtest),
    (symbol: string, strategyName: StrategyName, exchangeName: ExchangeName, frameName: FrameName, backtest: boolean) => {
      const {
        riskName = "",
        riskList = [],
        getSignal = STRATEGY_DEFAULT_SIGNAL,
        interval = STRATEGY_DEFAULT_INTERVAL,
        callbacks,
      } = this.strategySchemaService.get(strategyName);
      return new ClientStrategy({
        symbol,
        interval,
        exchangeName,
        frameName,
        // the frame's watch stride drives the backtest candle loops; live has no frame and evaluates every candle
        watchInterval: backtest && frameName ? this.frameSchemaService.getWatchInterval(frameName) : "1m",
        backtest,
        execution: this.executionContextService,
        method: this.methodContextService,
        logger: this.loggerService,
        partial: this.partialConnectionService,
        breakeven: this.breakevenConnectionService,
        exchange: this.exchangeConnectionService,
        risk: GET_RISK_FN(
          {
            riskName,
            riskList,
          },
          backtest,
          exchangeName,
          frameName,
          this
        ),
        riskName,
        strategyName,
        getSignal,
        callbacks,
        onInit: CREATE_COMMIT_INIT_FN(this),
        onSchedulePing: CREATE_COMMIT_SCHEDULE_PING_FN(this),
        onScheduleEvent: CREATE_COMMIT_SCHEDULE_EVENT_FN(this),
        onSignalEvent: CREATE_COMMIT_SIGNAL_EVENT_FN(this),
        onActivePing: CREATE_COMMIT_ACTIVE_PING_FN(this),
        onHandoff: CREATE_COMMIT_HANDOFF_FN(this),
        onTimeFeed: CREATE_COMMIT_TIME_FEED_FN(this),
        onIdlePing: CREATE_COMMIT_IDLE_PING_FN(this),
        onDispose: CREATE_COMMIT_DISPOSE_FN(this),
        onCommit: CREATE_COMMIT_FN(this),
        onOrderSync: CREATE_SYNC_FN(this, strategyName, exchangeName, frameName, backtest),
        onOrderCheck: CREATE_SYNC_PENDING_FN(this, strategyName, exchangeName, frameName, backtest),
        onOrderContinue: CREATE_ORDER_CONTINUE_FN(this),
        onOrderStop: CREATE_ORDER_STOP_FN(this),
        onBacktestScheduleOpen: CREATE_BACKTEST_SCHEDULE_OPEN_FN(this),
        onBacktestTick: CREATE_BACKTEST_TICK_FN(this),
        onHighestProfit: CREATE_HIGHEST_PROFIT_FN(this, strategyName, exchangeName, frameName, backtest),
        onMaxDrawdown: CREATE_MAX_DRAWDOWN_FN(this, strategyName, exchangeName, frameName, backtest),
        onPause: CREATE_PAUSE_FN(this, strategyName, exchangeName, frameName, backtest),
      });
    }
  );

  /**
   * Retrieves the currently active pending signal for the strategy.
   * If no active signal exists, returns null.
   * Used internally for monitoring TP/SL and time expiration.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   *
   * @returns Promise resolving to pending signal or null
   */
  public getPendingSignal = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<IPublicSignalRow | null> => {
    this.loggerService.log("strategyConnectionService getPendingSignal", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPendingSignal(symbol, currentPrice);
  };

  /**
   * Returns the still-held share of the position as a percentage.
   * 100 = nothing has been closed (full position), 0 = fully closed.
   * Correctly accounts for DCA entries between partial closes.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<number> - held percentage (0–100)
   */
  public getTotalPercentHeld = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getTotalPercentHeld", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getTotalPercentHeld(symbol);
  };

  /**
   * Returns the remaining cost basis in dollars after partial closes.
   * Correctly accounts for DCA entries between partial closes.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<number> - remaining cost basis in dollars
   */
  public getRemainingCostBasis = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getRemainingCostBasis", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getRemainingCostBasis(symbol);
  };

  /**
   * Returns the effective (DCA-averaged) entry price for the current pending signal.
   *
   * This is the harmonic mean of all _entry prices, which is the correct
   * cost-basis price used in all PNL calculations.
   * With no DCA entries, equals the original priceOpen.
   *
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to effective entry price or null
   */
  public getPositionEffectivePrice = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionEffectivePrice", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionEffectivePrice(symbol);
  };

  /**
   * Returns the number of DCA entries made for the current pending signal.
   *
   * 1 = original entry only (no DCA).
   * Increases by 1 with each successful commitAverageBuy().
   *
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to entry count or null
   */
  public getPositionInvestedCount = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionInvestedCount", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionInvestedCount(symbol);
  };

  /**
   * Returns the total invested cost basis in dollars for the current pending signal.
   *
   * Equal to entryCount × $100 (COST_BASIS_PER_ENTRY).
   * 1 entry = $100, 2 entries = $200, etc.
   *
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to total invested cost in dollars or null
   */
  public getPositionInvestedCost = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionInvestedCost", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionInvestedCost(symbol);
  };

  /**
   * Returns the unrealized PNL percentage for the current pending signal at currentPrice.
   *
   * Accounts for partial closes, DCA entries, slippage and fees
   * (delegates to toProfitLossDto).
   *
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to pnlPercentage or null
   */
  public getPositionPnlPercent = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionPnlPercent", {
      symbol,
      currentPrice,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionPnlPercent(symbol, currentPrice);
  };

  /**
   * Returns the unrealized PNL in dollars for the current pending signal at currentPrice.
   *
   * Calculated as: pnlPercentage / 100 × totalInvestedCost
   * Accounts for partial closes, DCA entries, slippage and fees.
   *
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to pnl in dollars or null
   */
  public getPositionPnlCost = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionPnlCost", {
      symbol,
      currentPrice,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionPnlCost(symbol, currentPrice);
  };

  /**
   * Returns the list of DCA entry prices for the current pending signal.
   *
   * The first element is always the original priceOpen (initial entry).
   * Each subsequent element is a price added by commitAverageBuy().
   *
   * Returns null if no pending signal exists.
   * Returns a single-element array [priceOpen] if no DCA entries were made.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to array of entry prices or null
   *
   * @example
   * ```typescript
   * // No DCA: [43000]
   * // One DCA: [43000, 42000]
   * // Two DCA: [43000, 42000, 41500]
   * ```
   */
  public getPositionLevels = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number[] | null> => {
    this.loggerService.log("strategyConnectionService getPositionLevels", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionLevels(symbol);
  };

  /**
   * Returns the list of partial closes for the current pending signal.
   *
   * Each entry records a partial profit or loss close event with its type,
   * percent closed, price at close, cost basis snapshot, and entry count at close.
   *
   * Returns null if no pending signal exists.
   * Returns an empty array if no partial closes have been executed.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to array of partial close records or null
   */
  public getPositionPartials = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ) => {
    this.loggerService.log("strategyConnectionService getPositionPartials", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionPartials(symbol);
  };

  /**
   * Returns the list of DCA entry prices and costs for the current pending signal.
   *
   * Each entry records the price and cost of a single position entry.
   * The first element is always the original priceOpen (initial entry).
   * Each subsequent element is an entry added by averageBuy().
   *
   * Returns null if no pending signal exists.
   * Returns a single-element array [{ price: priceOpen, cost }] if no DCA entries were made.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to array of entry records or null
   *
   * @example
   * ```typescript
   * // No DCA: [{ price: 43000, cost: 100 }]
   * // One DCA: [{ price: 43000, cost: 100 }, { price: 42000, cost: 100 }]
   * ```
   */
  public getPositionEntries = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ) => {
    this.loggerService.log("strategyConnectionService getPositionEntries", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionEntries(symbol, timestamp);
  };

  /**
   * Retrieves the currently active scheduled signal for the strategy.
   * If no scheduled signal exists, returns null.
   * Used internally for monitoring scheduled signal activation.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   *
   * @returns Promise resolving to scheduled signal or null
   */
  public getScheduledSignal = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<IScheduledSignalRow | null> => {
    this.loggerService.log("strategyConnectionService getScheduledSignal", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getScheduledSignal(symbol, currentPrice);
  };

  /**
   * Checks if breakeven threshold has been reached for the current pending signal.
   *
   * Uses the same formula as BREAKEVEN_FN to determine if price has moved far enough
   * to cover transaction costs and allow breakeven to be set.
   *
   * Delegates to ClientStrategy.getBreakeven() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price to check against threshold
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if breakeven threshold reached, false otherwise
   *
   * @example
   * ```typescript
   * // Check if breakeven is available for LONG position (entry=100, threshold=0.4%)
   * const canBreakeven = await strategyConnectionService.getBreakeven(
   *   false,
   *   "BTCUSDT", 
   *   100.5,
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" }
   * );
   * // Returns true (price >= 100.4)
   *
   * if (canBreakeven) {
   *   await strategyConnectionService.breakeven(false, "BTCUSDT", 100.5, context);
   * }
   * ```
   */
  public getBreakeven = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService getBreakeven", {
      symbol,
      context,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getBreakeven(symbol, currentPrice);
  };

  /**
   * Retrieves the stopped state of the strategy.
   *
   * Delegates to the underlying strategy instance to check if it has been
   * marked as stopped and should cease operation.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to true if strategy is stopped, false otherwise
   */
  public getStopped = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService getStopped", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getStopped(symbol);
  };

  /**
   * Retrieves the paused state of the strategy.
   *
   * Delegates to ClientStrategy.getPaused(). Synchronous in-memory read;
   * works out of the async-hooks execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to true if strategy is paused, false otherwise
   */
  public getPaused = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService getPaused", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPaused(symbol);
  };

  /**
   * Pauses or resumes the strategy's own signal generation.
   *
   * Resolves current timestamp via timeMetaService and delegates to
   * ClientStrategy.setPaused(). While paused getSignal is not called and a
   * queued createSignal DTO is held; existing signals keep being monitored and
   * close normally. The flag is persisted and survives restarts and signal
   * transitions until an explicit setPaused(false). When the flag actually
   * flips, the onPause callback emits a PauseContract to pauseSubject for
   * notification generation. Works out of the async-hooks execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param paused - New paused state
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise that resolves when the flag is set (and persisted in live mode)
   */
  public setPaused = async (
    backtest: boolean,
    symbol: string,
    paused: boolean,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService setPaused", {
      symbol,
      context,
      paused,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    await strategy.setPaused(symbol, paused, timestamp);
  };

  /**
   * Executes live trading tick for current strategy.
   *
   * Waits for strategy initialization before processing tick.
   * Evaluates current market conditions and returns signal state.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to tick result (idle, opened, active, closed)
   */
  public tick = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<IStrategyTickResult> => {
    const backtest = this.executionContextService.context.backtest;
    this.loggerService.log("strategyConnectionService tick", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.waitForInit();
    if (!this.timeMetaService.hasTimestamp(symbol, context, backtest)) {
      const timestamp = this.executionContextService.context.when.getTime();
      await this.timeMetaService.next(symbol, timestamp, context, backtest);
    }
    const tick = await strategy.tick(symbol, context.strategyName);
    {
      await this.priceMetaService.next(symbol, tick.currentPrice, context, backtest);
      await this.timeMetaService.next(symbol, tick.createdAt, context, backtest);
    }
    {
      await CALL_SIGNAL_EMIT_FN(this, tick, context, backtest, symbol);
    }
    return tick;
  };

  /**
   * Executes backtest for current strategy with provided candles.
   *
   * Waits for strategy initialization before processing candles.
   * Evaluates strategy signals against historical data.
   *
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @param candles - Array of historical candle data to backtest
   * @returns Promise resolving to backtest result (signal or idle)
   */
  public backtest = async (
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    candles: ICandleData[],
    frameEndTime: number,
  ): Promise<IStrategyTickResultClosed | IStrategyTickResultCancelled | IStrategyTickResultActive> => {
    const backtest = this.executionContextService.context.backtest;
    this.loggerService.log("strategyConnectionService backtest", {
      symbol,
      context,
      candleCount: candles.length,
      frameEndTime,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.waitForInit();
    const tick = await strategy.backtest(symbol, context.strategyName, candles, frameEndTime);
    {
      // Промежуточные "active" эмитятся ПО-КАНДЛОВО из свечного цикла через
      // onBacktestTick (CREATE_BACKTEST_TICK_FN) — chunk-финальный "active"
      // (Infinity-хвост) здесь продублировал бы последнюю свечу тем же
      // createdAt. Оркестратор чанк-цикла читает возвращаемое значение,
      // а не эмиттер, так что пропуск эмиссии его не затрагивает.
      if (tick.action !== "active") {
        await CALL_SIGNAL_EMIT_FN(this, tick, context, backtest, symbol);
      }
    }
    return tick;
  };

  /**
   * Stops the specified strategy from generating new signals.
   *
   * Delegates to ClientStrategy.stopStrategy() which sets internal flag to prevent
   * getSignal from being called on subsequent ticks.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param ctx - Context with strategyName, exchangeName, frameName
   * @returns Promise that resolves when stop flag is set
   */
  public stopStrategy = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService stopStrategy", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.stopStrategy(symbol, backtest);
  };

  /**
   * The earliest backtest minute a queued open command was issued at, or null (see ClientStrategy.getQueuedOpenAt).
   */
  public getQueuedOpenAt = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<number | null> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getQueuedOpenAt();
  }

  /**
   * Checks if there is an active pending signal for the strategy.
   * Delegates to ClientStrategy.hasPendingSignal() which checks if there is an active position
   * that has not been fully closed.
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to true if there is an active pending signal, false otherwise
   */
  public hasPendingSignal = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService hasPendingSignal", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.hasPendingSignal(symbol);
  }

  /**
   * Checks if there is an active scheduled signal for the strategy.
   * Delegates to ClientStrategy.hasScheduledSignal() which checks if there is a waiting position signal
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to true if there is a waiting scheduled signal, false otherwise
   */
  public hasScheduledSignal = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService hasScheduledSignal", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.hasScheduledSignal(symbol);
  }

  /**
   * Returns the original estimated duration for the current pending signal.
   *
   * Delegates to ClientStrategy.getPositionEstimateMinutes().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to estimated duration in minutes or null
   */
  public getPositionEstimateMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionEstimateMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionEstimateMinutes(symbol);
  };

  /**
   * Returns the remaining time before the position expires, clamped to zero.
   *
   * Resolves current timestamp via timeMetaService and delegates to
   * ClientStrategy.getPositionCountdownMinutes().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to remaining minutes (≥ 0) or null
   */
  public getPositionCountdownMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionCountdownMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionCountdownMinutes(symbol, timestamp);
  };

  /**
   * Returns the number of minutes the position has been active since it opened.
   *
   * Delegates to ClientStrategy.getPositionActiveMinutes().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to active minutes (≥ 0) or null
   */
  public getPositionActiveMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionActiveMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionActiveMinutes(symbol, timestamp);
  };

  /**
   * Returns the number of minutes the scheduled signal has been waiting for activation.
   *
   * Delegates to ClientStrategy.getPositionWaitingMinutes().
   * Returns null if no scheduled signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to waiting minutes (≥ 0) or null
   */
  public getPositionWaitingMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionWaitingMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionWaitingMinutes(symbol, timestamp);
  };

  /**
   * Returns the best price reached in the profit direction during this position's life.
   *
   * Delegates to ClientStrategy.getPositionHighestProfitPrice().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to price or null
   */
  public getPositionHighestProfitPrice = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestProfitPrice", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionHighestProfitPrice(symbol);
  };

  /**
   * Returns the timestamp when the best profit price was recorded during this position's life.
   *
   * Delegates to ClientStrategy.getPositionHighestProfitTimestamp().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to timestamp in milliseconds or null
   */
  public getPositionHighestProfitTimestamp = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestProfitTimestamp", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionHighestProfitTimestamp(symbol);
  };

  /**
   * Returns the PnL percentage at the moment the best profit price was recorded during this position's life.
   *
   * Delegates to ClientStrategy.getPositionHighestPnlPercentage().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to PnL percentage or null
   */
  public getPositionHighestPnlPercentage = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestPnlPercentage", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionHighestPnlPercentage(symbol);
  };

  /**
   * Returns the PnL cost (in quote currency) at the moment the best profit price was recorded during this position's life.
   *
   * Delegates to ClientStrategy.getPositionHighestPnlCost().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to PnL cost or null
   */
  public getPositionHighestPnlCost = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestPnlCost", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionHighestPnlCost(symbol);
  };

  /**
   * Returns whether breakeven was mathematically reachable at the highest profit price.
   *
   * Delegates to ClientStrategy.getPositionHighestProfitBreakeven().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to true if breakeven was reachable at peak, false otherwise, or null
   */
  public getPositionHighestProfitBreakeven = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<boolean | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestProfitBreakeven", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionHighestProfitBreakeven(symbol);
  };

  /**
   * Returns the number of minutes elapsed since the highest profit price was recorded.
   *
   * Resolves current timestamp via timeMetaService and delegates to
   * ClientStrategy.getPositionDrawdownMinutes().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to drawdown duration in minutes or null
   */
  public getPositionDrawdownMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionDrawdownMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionDrawdownMinutes(symbol, timestamp);
  };

  /**
   * Returns the number of minutes elapsed since the highest profit price was recorded.
   *
   * Alias for getPositionDrawdownMinutes — measures how long the position has been
   * pulling back from its peak profit level.
   *
   * Resolves current timestamp via timeMetaService and delegates to
   * ClientStrategy.getPositionHighestProfitMinutes().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to minutes since last profit peak or null
   */
  public getPositionHighestProfitMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestProfitMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionHighestProfitMinutes(symbol, timestamp);
  };

  /**
   * Returns the number of minutes elapsed since the worst loss price was recorded.
   *
   * Measures how long ago the deepest drawdown point occurred.
   * Zero when called at the exact moment the trough was set.
   *
   * Resolves current timestamp via timeMetaService and delegates to
   * ClientStrategy.getPositionMaxDrawdownMinutes().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to minutes since last drawdown trough or null
   */
  public getPositionMaxDrawdownMinutes = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionMaxDrawdownMinutes", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.getPositionMaxDrawdownMinutes(symbol, timestamp);
  };

  /**
   * Returns the worst price reached in the loss direction during this position's life.
   *
   * Delegates to ClientStrategy.getPositionMaxDrawdownPrice().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to price or null
   */
  public getPositionMaxDrawdownPrice = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionMaxDrawdownPrice", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionMaxDrawdownPrice(symbol);
  };

  /**
   * Returns the timestamp when the worst loss price was recorded during this position's life.
   *
   * Delegates to ClientStrategy.getPositionMaxDrawdownTimestamp().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to timestamp in milliseconds or null
   */
  public getPositionMaxDrawdownTimestamp = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionMaxDrawdownTimestamp", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionMaxDrawdownTimestamp(symbol);
  };

  /**
   * Returns the PnL percentage at the moment the worst loss price was recorded during this position's life.
   *
   * Delegates to ClientStrategy.getPositionMaxDrawdownPnlPercentage().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to PnL percentage or null
   */
  public getPositionMaxDrawdownPnlPercentage = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionMaxDrawdownPnlPercentage", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionMaxDrawdownPnlPercentage(symbol);
  };

  /**
   * Returns the PnL cost (in quote currency) at the moment the worst loss price was recorded during this position's life.
   *
   * Delegates to ClientStrategy.getPositionMaxDrawdownPnlCost().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to PnL cost or null
   */
  public getPositionMaxDrawdownPnlCost = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionMaxDrawdownPnlCost", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionMaxDrawdownPnlCost(symbol);
  };

  /**
   * Returns the distance in PnL percentage between the current price and the highest profit peak.
   *
   * Resolves current price via priceMetaService and delegates to
   * ClientStrategy.getPositionHighestProfitDistancePnlPercentage().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to drawdown distance in PnL% (≥ 0) or null
   */
  public getPositionHighestProfitDistancePnlPercentage = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestProfitDistancePnlPercentage", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    return await strategy.getPositionHighestProfitDistancePnlPercentage(symbol, currentPrice);
  };

  /**
   * Returns the distance in PnL cost between the current price and the highest profit peak.
   *
   * Resolves current price via priceMetaService and delegates to
   * ClientStrategy.getPositionHighestProfitDistancePnlCost().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to drawdown distance in PnL cost (≥ 0) or null
   */
  public getPositionHighestProfitDistancePnlCost = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestProfitDistancePnlCost", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    return await strategy.getPositionHighestProfitDistancePnlCost(symbol, currentPrice);
  };

  /**
   * Returns the distance in PnL percentage between the current price and the worst drawdown trough.
   *
   * Resolves current price via priceMetaService and delegates to
   * ClientStrategy.getPositionHighestMaxDrawdownPnlPercentage().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to recovery distance in PnL% (≥ 0) or null
   */
  public getPositionHighestMaxDrawdownPnlPercentage = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestMaxDrawdownPnlPercentage", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    return await strategy.getPositionHighestMaxDrawdownPnlPercentage(symbol, currentPrice);
  };

  /**
   * Returns the distance in PnL cost between the current price and the worst drawdown trough.
   *
   * Resolves current price via priceMetaService and delegates to
   * ClientStrategy.getPositionHighestMaxDrawdownPnlCost().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to recovery distance in PnL cost (≥ 0) or null
   */
  public getPositionHighestMaxDrawdownPnlCost = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getPositionHighestMaxDrawdownPnlCost", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    return await strategy.getPositionHighestMaxDrawdownPnlCost(symbol, currentPrice);
  };

  /**
   * Returns the peak-to-trough PnL percentage distance between the position's highest profit and deepest drawdown.
   *
   * Resolves current price via priceMetaService and delegates to
   * ClientStrategy.getMaxDrawdownDistancePnlPercentage().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to peak-to-trough PnL percentage distance (≥ 0) or null
   */
  public getMaxDrawdownDistancePnlPercentage = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getMaxDrawdownDistancePnlPercentage", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    return await strategy.getMaxDrawdownDistancePnlPercentage(symbol, currentPrice);
  };

  /**
   * Returns the peak-to-trough PnL cost distance between the position's highest profit and deepest drawdown.
   *
   * Resolves current price via priceMetaService and delegates to
   * ClientStrategy.getMaxDrawdownDistancePnlCost().
   * Returns null if no pending signal exists.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise resolving to peak-to-trough PnL cost distance (≥ 0) or null
   */
  public getMaxDrawdownDistancePnlCost = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<number | null> => {
    this.loggerService.log("strategyConnectionService getMaxDrawdownDistancePnlCost", {
      symbol,
      context,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    return await strategy.getMaxDrawdownDistancePnlCost(symbol, currentPrice);
  };

  /**
   * Disposes the ClientStrategy instance for the given context.
   *
   * Calls dispose callback, then removes strategy from cache.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   */
  public dispose = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService dispose", {
      symbol,
      context,
      backtest,
    });
    await this.clear({ symbol, ...context, backtest });
  };

  /**
   * Clears the memoized ClientStrategy instance from cache.
   *
   * If payload is provided, disposes the specific strategy instance.
   * If no payload is provided, clears all strategy instances.
   *
   * @param payload - Optional payload with symbol, context and backtest flag (clears all if not provided)
   */
  public clear = async (
    payload?: {
      symbol: string;
      strategyName: StrategyName;
      exchangeName: ExchangeName;
      frameName: FrameName;
      backtest: boolean;
    }
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService clear", {
      payload,
    });
    if (!payload) {
      const strategies = this.getStrategy.values();
      this.getStrategy.clear();
      // Dispose all strategies
      for (const strategy of strategies) {
        await strategy.dispose();
      }
      return;
    }
    const key = CREATE_KEY_FN(payload.symbol, payload.strategyName, payload.exchangeName, payload.frameName, payload.backtest);
    if (!this.getStrategy.has(key)) {
      return;
    }
    const strategy = this.getStrategy(payload.symbol, payload.strategyName, payload.exchangeName, payload.frameName, payload.backtest);
    this.getStrategy.clear(key);
    // Call dispose on strategy instance
    await strategy.dispose();
  };

  /**
   * Cancels the scheduled signal for the specified strategy.
   *
   * Delegates to ClientStrategy.cancelScheduled() which clears the scheduled signal
   * without stopping the strategy or affecting pending signals.
   *
   * Note: Cancelled event will be emitted on next tick() call when strategy
   * detects the scheduled signal was cancelled.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param ctx - Context with strategyName, exchangeName, frameName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when scheduled signal is cancelled
   */
  public cancelScheduled = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    payload: Partial<CommitPayload> = {}
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService cancelScheduled", {
      symbol,
      context,
      payload,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.cancelScheduled(symbol, backtest, payload);
  };

  /**
   * Closes the pending signal without stopping the strategy.
   *
   * Clears the pending signal (active position).
   * Does NOT affect scheduled signals or strategy operation.
   * Does NOT set stop flag - strategy can continue generating new signals.
   *
   * Note: Closed event will be emitted on next tick() call when strategy
   * detects the pending signal was closed.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Context with strategyName, exchangeName, frameName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when pending signal is closed
   */
  public closePending = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    payload: Partial<CommitPayload> = {}
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService closePending", {
      symbol,
      context,
      payload,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.closePending(symbol, backtest, payload);
  };

  /**
   * Queues a user-supplied signal DTO to be consumed by the next tick instead of getSignal.
   *
   * Delegates to ClientStrategy.createSignal(). Validated and rejected if a signal/deferred
   * action is already in flight. Works out of the async-hooks execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param dto - Signal DTO to open
   * @param context - Context with strategyName, exchangeName, frameName
   * @returns Promise that resolves when the DTO is queued
   */
  public createSignal = async (
    backtest: boolean,
    symbol: string,
    dto: ISignalDto,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService createSignal", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    await strategy.createSignal(symbol, currentPrice, dto, timestamp, backtest);
  };

  /**
   * Registers a position that is ALREADY open on the exchange as the pending signal of the
   * strategy — the public `setPendingSignal`. Resolves the current price and the logical time
   * of the adoption and delegates to ClientStrategy.adoptPendingSignal(), which builds the
   * ISignalRow from the IPendingSignalDto (system defaults, context names, the adoption time
   * as pendingAt), validates it against the current price BEFORE writing (a price beyond the
   * stop or the take-profit throws) and never calls the open gate: the order already exists
   * on the exchange under `dto.id`. Never scheduled.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param dto - The open position: mandatory priceOpen (the fill price), id optional (the order id, generated if absent)
   * @param context - Context with strategyName, exchangeName, frameName
   * @returns Promise that resolves when the position is registered
   * @throws Error when the DTO lacks priceOpen, when something is in flight, or when
   *   the current price already sits beyond a level
   */
  public setPendingSignal = async (
    backtest: boolean,
    symbol: string,
    dto: IPendingSignalDto,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService setPendingSignal", {
      symbol,
      context,
      backtest,
      signalId: dto?.id,
      priceOpen: dto?.priceOpen,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const currentPrice = await this.priceMetaService.getCurrentPrice(symbol, context, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    await strategy.adoptPendingSignal(dto, currentPrice, timestamp, backtest);
  };
  /**
   * Reports that the pending position's take-profit order was actually filled on the exchange
   * (e.g. by candle high/low), forcing a close that bypasses the framework's VWAP-based TP check.
   *
   * Delegates to ClientStrategy.createTakeProfit(). The close is deferred and emitted with
   * closeReason "take_profit" on the next tick()/backtest(). Works out of the execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Context with strategyName, exchangeName, frameName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when the take-profit fill is queued
   */
  public createTakeProfit = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    payload: Partial<CommitPayload> = {}
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService createTakeProfit", {
      symbol,
      context,
      payload,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.createTakeProfit(symbol, backtest, payload);
  };

  /**
   * Reports that the pending position's stop-loss order was actually filled on the exchange
   * (e.g. by candle high/low), forcing a close that bypasses the framework's touch-based SL check (closed-candle granularity).
   *
   * Delegates to ClientStrategy.createStopLoss(). The close is deferred and emitted with
   * closeReason "stop_loss" on the next tick()/backtest(). Works out of the execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Context with strategyName, exchangeName, frameName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when the stop-loss fill is queued
   */
  public createStopLoss = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    payload: Partial<CommitPayload> = {}
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService createStopLoss", {
      symbol,
      context,
      payload,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    await strategy.createStopLoss(symbol, backtest, payload);
  };

  /**
   * Returns the in-memory deferred strategy-state snapshot for this iteration.
   *
   * Delegates to ClientStrategy.getStatus(). Synchronous in-memory read; works out of context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Context with strategyName, exchangeName, frameName
   * @returns Promise resolving to the current StrategyData snapshot
   */
  public getStatus = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ): Promise<StrategyStatus> => {
    this.loggerService.log("strategyConnectionService getStatus", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getStatus(symbol);
  };

  /**
   * Checks whether `partialProfit` would succeed without executing it.
   * Delegates to `ClientStrategy.validatePartialProfit()` — no throws, pure boolean result.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param percentToClose - Percentage of position to check (0-100]
   * @param currentPrice - Current market price to validate against
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if `partialProfit` would execute, false otherwise
   */
  public validatePartialProfit = async (
    backtest: boolean,
    symbol: string,
    percentToClose: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validatePartialProfit(symbol, percentToClose, currentPrice);
  };

  /**
   * Executes partial close at profit level (moving toward TP).
   *
   * Closes a percentage of the pending position at the current price, recording it as a "profit" type partial.
   * The partial close is tracked in `_partial` array for weighted PNL calculation when position fully closes.
   *
   * Delegates to ClientStrategy.partialProfit() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @param percentToClose - Percentage of position to close (0-100, absolute value)
   * @param currentPrice - Current market price for this partial close
   * @returns Promise<boolean> - true if partial close executed, false if skipped
   *
   * @example
   * ```typescript
   * // Close 30% of position at profit
   * const success = await strategyConnectionService.partialProfit(
   *   false,
   *   "BTCUSDT",
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" },
   *   30,
   *   45000
   * );
   * if (success) {
   *   console.log('Partial profit executed');
   * }
   * ```
   */
  public partialProfit = async (
    backtest: boolean,
    symbol: string,
    percentToClose: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    note?: string,
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService partialProfit", {
      symbol,
      context,
      percentToClose,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.partialProfit(symbol, percentToClose, currentPrice, backtest, timestamp, note);
  };

  /**
   * Checks whether `partialLoss` would succeed without executing it.
   * Delegates to `ClientStrategy.validatePartialLoss()` — no throws, pure boolean result.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param percentToClose - Percentage of position to check (0-100]
   * @param currentPrice - Current market price to validate against
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if `partialLoss` would execute, false otherwise
   */
  public validatePartialLoss = async (
    backtest: boolean,
    symbol: string,
    percentToClose: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validatePartialLoss(symbol, percentToClose, currentPrice);
  };

  /**
   * Executes partial close at loss level (moving toward SL).
   *
   * Closes a percentage of the pending position at the current price, recording it as a "loss" type partial.
   * The partial close is tracked in `_partial` array for weighted PNL calculation when position fully closes.
   *
   * Delegates to ClientStrategy.partialLoss() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @param percentToClose - Percentage of position to close (0-100, absolute value)
   * @param currentPrice - Current market price for this partial close
   * @returns Promise<boolean> - true if partial close executed, false if skipped
   *
   * @example
   * ```typescript
   * // Close 40% of position at loss
   * const success = await strategyConnectionService.partialLoss(
   *   false,
   *   "BTCUSDT",
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" },
   *   40,
   *   38000
   * );
   * if (success) {
   *   console.log('Partial loss executed');
   * }
   * ```
   */
  public partialLoss = async (
    backtest: boolean,
    symbol: string,
    percentToClose: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    note?: string,
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService partialLoss", {
      symbol,
      context,
      percentToClose,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.partialLoss(symbol, percentToClose, currentPrice, backtest, timestamp, note);
  };

  /**
   * Checks whether `trailingStop` would succeed without executing it.
   * Delegates to `ClientStrategy.validateTrailingStop()` — no throws, pure boolean result.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param percentShift - Percentage shift of ORIGINAL SL distance [-100, 100], excluding 0
   * @param currentPrice - Current market price to validate against
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if `trailingStop` would execute, false otherwise
   */
  public validateTrailingStop = async (
    backtest: boolean,
    symbol: string,
    percentShift: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validateTrailingStop(symbol, percentShift, currentPrice);
  };

  /**
   * Adjusts the trailing stop-loss distance for an active pending signal.
   *
   * Updates the stop-loss distance by a percentage adjustment relative to the original SL distance.
   * Positive percentShift tightens the SL (reduces distance), negative percentShift loosens it.
   *
   * Delegates to ClientStrategy.trailingStop() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param percentShift - Percentage adjustment to SL distance (-100 to 100)
   * @param currentPrice - Current market price to check for intrusion
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise that resolves when trailing SL is updated
   *
   * @example
   * ```typescript
   * // LONG: entry=100, originalSL=90, distance=10%, currentPrice=102
   * // Tighten stop by 50%: newSL = 100 - 5% = 95
   * await strategyConnectionService.trailingStop(
   *   false,
   *   "BTCUSDT",
   *   -50,
   *   102,
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" }
   * );
   * ```
   */
  public trailingStop = async (
    backtest: boolean,
    symbol: string,
    percentShift: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService trailingStop", {
      symbol,
      context,
      percentShift,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.trailingStop(symbol, percentShift, currentPrice, backtest, timestamp);
  };

  /**
   * Checks whether `trailingTake` would succeed without executing it.
   * Delegates to `ClientStrategy.validateTrailingTake()` — no throws, pure boolean result.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param percentShift - Percentage adjustment to ORIGINAL TP distance [-100, 100], excluding 0
   * @param currentPrice - Current market price to validate against
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if `trailingTake` would execute, false otherwise
   */
  public validateTrailingTake = async (
    backtest: boolean,
    symbol: string,
    percentShift: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validateTrailingTake(symbol, percentShift, currentPrice);
  };

  /**
   * Adjusts the trailing take-profit distance for an active pending signal.
   *
   * Updates the take-profit distance by a percentage adjustment relative to the original TP distance.
   * Negative percentShift brings TP closer to entry, positive percentShift moves it further.
   *
   * Delegates to ClientStrategy.trailingTake() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param percentShift - Percentage adjustment to TP distance (-100 to 100)
   * @param currentPrice - Current market price to check for intrusion
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise that resolves when trailing TP is updated
   *
   * @example
   * ```typescript
   * // LONG: entry=100, originalTP=110, distance=10%, currentPrice=102
   * // Move TP further by 50%: newTP = 100 + 15% = 115
   * await strategyConnectionService.trailingTake(
   *   false,
   *   "BTCUSDT",
   *   50,
   *   102,
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" }
   * );
   * ```
   */
  public trailingTake = async (
    backtest: boolean,
    symbol: string,
    percentShift: number,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService trailingTake", {
      symbol,
      context,
      percentShift,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.trailingTake(symbol, percentShift, currentPrice, backtest, timestamp);
  };

  /**
   * Checks whether `breakeven` would succeed without executing it.
   * Delegates to `ClientStrategy.validateBreakeven()` — no throws, pure boolean result.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price to validate against
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if `breakeven` would execute, false otherwise
   */
  public validateBreakeven = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validateBreakeven(symbol, currentPrice);
  };

  /**
   * Delegates to ClientStrategy.breakeven() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - Current market price to check threshold
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if breakeven was set, false otherwise
   *
   * @example
   * ```typescript
   * // LONG: entry=100, slippage=0.1%, fee=0.1%, threshold=0.4%
   * // Try to move SL to breakeven when price >= 100.4
   * const moved = await strategyConnectionService.breakeven(
   *   false,
   *   "BTCUSDT",
   *   100.5,
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" }
   * );
   * console.log(moved); // true (SL moved to 100)
   * ```
   */
  public breakeven = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService breakeven", {
      symbol,
      context,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.breakeven(symbol, currentPrice, backtest, timestamp);
  };

  /**
   * Activates a scheduled signal early without waiting for price to reach priceOpen.
   *
   * Delegates to ClientStrategy.activateScheduled() which sets _activatedSignal flag.
   * The actual activation happens on next tick() when strategy detects the flag.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @param payload - Optional commit payload with id and note
   * @returns Promise that resolves when activation flag is set
   *
   * @example
   * ```typescript
   * // Activate scheduled signal early
   * await strategyConnectionService.activateScheduled(
   *   false,
   *   "BTCUSDT",
   *   { strategyName: "my-strategy", exchangeName: "binance", frameName: "" },
   *   { id: "manual-activation" }
   * );
   * ```
   */
  public activateScheduled = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    payload: Partial<CommitPayload> = {}
  ): Promise<void> => {
    this.loggerService.log("strategyConnectionService activateScheduled", {
      symbol,
      context,
      backtest,
      payload,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.activateScheduled(symbol, backtest, payload);
  };

  /**
   * Checks whether `averageBuy` would succeed without executing it.
   * Delegates to `ClientStrategy.validateAverageBuy()` — no throws, pure boolean result.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - New entry price to validate
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if `averageBuy` would execute, false otherwise
   */
  public validateAverageBuy = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validateAverageBuy(symbol, currentPrice);
  };

  /**
   * Adds a new DCA entry to the active pending signal.
   *
   * Delegates to ClientStrategy.averageBuy() with current execution context.
   *
   * @param backtest - Whether running in backtest mode
   * @param symbol - Trading pair symbol
   * @param currentPrice - New entry price to add to the averaging history
   * @param context - Execution context with strategyName, exchangeName, frameName
   * @returns Promise<boolean> - true if entry added, false if rejected
   */
  public averageBuy = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    cost: number,
    note?: string,
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService averageBuy", {
      symbol,
      context,
      currentPrice,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.averageBuy(symbol, currentPrice, backtest, timestamp, cost, note);
  };

  /**
   * Checks whether dividend would succeed without executing it.
   * Delegates to ClientStrategy.validateDividend() — no throws, pure boolean result.
   */
  public validateDividend = async (
    backtest: boolean,
    symbol: string,
    dto: IDividendDto,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
  ): Promise<boolean> => {
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.validateDividend(symbol, dto);
  };

  /**
   * Records a dividend / staking accrual (signed amount) on the active pending signal.
   * Delegates to ClientStrategy.dividend() with the current execution-context timestamp.
   */
  public dividend = async (
    backtest: boolean,
    symbol: string,
    currentPrice: number,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName },
    dto: IDividendDto,
  ): Promise<boolean> => {
    this.loggerService.log("strategyConnectionService dividend", {
      symbol,
      context,
      currentPrice,
      dto,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    const timestamp = await this.timeMetaService.getTimestamp(symbol, context, backtest);
    return await strategy.dividend(symbol, currentPrice, backtest, timestamp, dto);
  };

  /**
   * Returns the dividend / staking accruals recorded on the current pending signal.
   * Returns null if no pending signal exists.
   */
  public getPositionAccruals = async (
    backtest: boolean,
    symbol: string,
    context: { strategyName: StrategyName; exchangeName: ExchangeName; frameName: FrameName }
  ) => {
    this.loggerService.log("strategyConnectionService getPositionAccruals", {
      symbol,
      context,
      backtest,
    });
    const strategy = this.getStrategy(symbol, context.strategyName, context.exchangeName, context.frameName, backtest);
    return await strategy.getPositionAccruals(symbol);
  };
}

export default StrategyConnectionService;

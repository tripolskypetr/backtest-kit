import { inject } from "../../../core/di";
import { TLoggerService } from "../../base/LoggerService";
import TYPES from "../../../core/types";
import StrategyCoreService from "../../core/StrategyCoreService";
import { errorData, getErrorMessage, sleep } from "functools-kit";
import { waitForCandle } from "../../../../utils/waitForCandle";
import { performanceEmitter, errorEmitter } from "../../../../config/emitters";
import { GLOBAL_CONFIG } from "../../../../config/params";
import { TMethodContextService } from "../../context/MethodContextService";
import {
  IStrategyTickResult,
  IStrategyTickResultClosed,
  IStrategyTickResultOpened,
  IStrategyTickResultCancelled,
} from "../../../../interfaces/Strategy.interface";
import { alignToInterval } from "../../../../utils/alignToInterval";
import { Lockstep } from "../../../../classes/Lockstep";
import { Lookup } from "../../../../classes/Lookup";

const KILL_SYMBOL = Symbol.for("backtest-kit-kill");

const LOCKSTEP_SOURCE = "LiveLogicPrivateService run";
const LOCKSTEP_BARRIER_SOURCE = "LiveLogicPrivateService barrier";

/** The candle of the live loop: one minute, the step of its lockstep */
const CANDLE_MS = 60_000;

/** Memo key of a running live run's lockstep cursor */
const CREATE_LOCKSTEP_KEY_FN = (symbol: string, context: { strategyName: string; exchangeName: string; frameName: string }) =>
  `${symbol}:${context.strategyName}:${context.exchangeName}:${context.frameName}`;

/**
 * Where a running live run stands with respect to the lockstep lock: the
 * logical minute it is executing (`clock`: the minute of the tick it is
 * running) and, while it waits, where it is parked: the minute `at` its next
 * tick is for — on the start barrier of that minute inside the lock, or asleep
 * until that candle outside it (`sleeping`). Either way its tick at `at` has
 * NOT happened yet and everything before `at` HAS. A live tick evaluates one
 * candle, so unlike a backtest replay there is no hand-off inside an iteration
 * and no boundary to track. `turn` counts the lock turns the run has taken: a
 * turn that leaves `clock` as it was (the first tick, run at the minute the
 * cursor was created with; the re-tick of a close minute) is progress all the
 * same, and the counter is what makes it visible to the waits. Updated by
 * `run()`, read by the waits of every running live run.
 */
type TLockstepCursor = {
  clock: number;
  parked: { at: number } | null;
  /** Asleep on a timer, not on the lock — the join wait before the first tick, the wait for the next candle between ticks: peers wait for it by the same timer */
  sleeping: boolean;
  /** Lock turns taken by the run: bumped on every acquire of the lockstep lock in `run()` */
  turn: number;
};

/** Lockstep cursor of every live run currently inside `run()`, by symbol and context (process-wide, like the lock itself) */
const LOCKSTEP_CURSORS = new Map<string, TLockstepCursor>();

/** One macrotask between join rounds and between the beats of a wait on a sleeping peer */
const LOCKSTEP_JOIN_DELAY = 50;
/** Join rounds (30 s) after which a join still waiting for launched peers without a cursor says so, and again every such period; it keeps waiting */
const LOCKSTEP_JOIN_REPORT_ROUNDS = 600;

/**
 * Lets the peers launched in the same synchronous loop (`Launcher`, several
 * `Live.background` in a row) register before the first tick runs.
 *
 * `Lookup.addActivity` is synchronous in `Live.background`, but the lockstep
 * cursor appears only after the first awaits of the run (the before-start
 * price fetch of LiveLogicPublicService), so a symbol whose exchange answers
 * first would see an empty registry and tick ahead alone, and its peers would
 * then join from the past. The first tick therefore starts after a macrotask,
 * and the wait repeats every LOCKSTEP_JOIN_DELAY while a launched live
 * activity has no cursor yet: the peers are blocked on I/O, which a lock spin
 * on microtasks would never let through. The wait has no budget: a launched
 * peer whose start is still running (its before-start price fetched from a
 * real exchange, queued behind the candle-fetch mutex with the fetches of its
 * peers) is alive and is waited for however long it takes; a start that dies
 * removes its activity (the `finally` of `Live`) and is no longer waited for.
 * Every LOCKSTEP_JOIN_REPORT_ROUNDS a join still waiting says so (logger +
 * console) with the peers it waits for, so a start hung forever is visible
 * instead of a silent stall.
 */
const JOIN_PEERS_FN = async (self: LiveLogicPrivateService, symbol: string): Promise<void> => {
  const pending = () =>
    Lookup.listActivity()
      .filter((activity) => !activity.backtest)
      .filter((activity) => !LOCKSTEP_CURSORS.has(CREATE_LOCKSTEP_KEY_FN(activity.symbol, { ...activity.context, frameName: activity.context.frameName ?? "" })));
  for (let round = 1; ; round++) {
    await sleep(LOCKSTEP_JOIN_DELAY);
    const stuck = pending();
    if (stuck.length === 0) {
      return;
    }
    if (round % LOCKSTEP_JOIN_REPORT_ROUNDS === 0) {
      const message = "liveLogicPrivateService lockstep join: launched peers still have no cursor, waiting for them";
      const payload = { symbol, waitedMs: LOCKSTEP_JOIN_DELAY * round, peers: stuck.map((activity) => activity.symbol) };
      self.loggerService.warn(message, payload);
      console.warn(message, payload);
    }
  }
};

/**
 * Parks the caller on the start barrier of the minute `at` and spins the
 * lockstep lock until every other running live run has caught up. A peer has
 * caught up when it is executing at or past `at` (`clock >= at`) or when it is
 * parked somewhere it has nothing left to do before `at`: parked past `at`
 * counts (on its barrier or asleep until a later candle); a peer about to tick
 * `at` itself — parked on `at`, or not yet inside its first tick while `at` is
 * its first minute (the cursor is born with that clock) — is a tie broken by
 * the lockstep key, the symbol first: the smaller key goes first, the larger
 * one waits until the smaller has left the barrier (its clock is then on
 * `at`), so the arrival order of the rows of one minute is the same whatever
 * timer fired first. One spin gives every peer one iteration and a peer may
 * lag several minutes behind, so the spin repeats; it stops early when a round
 * moved no lagging peer (a peer blocked outside the orchestrator), rather than
 * spinning forever. A peer has moved when its clock, its parking or its turn
 * count changed: a turn that leaves the clock as it was (the first tick, the
 * re-tick of a close minute) is one lock turn, and giving up on it would let
 * this caller tick `at` before that peer's tick at `at`. A lagging peer that
 * is asleep on a timer (the join wait, the wait for the next candle) is not
 * blocked, it only holds no lock: such a round sleeps one beat instead of
 * giving up, for as long as the peer sleeps — the candle clock wakes it within
 * the minute, a launched start is alive or gone, never stuck. Giving up is
 * logged (loggerService.warn + console.warn) with the lagging peers: in a
 * healthy run it never happens — every await of a tick, the yield included,
 * sits under the lock and every sleep is flagged — so a hit means a peer is
 * dying (its cursor goes away once its error handling is done) or has been
 * left outside the lock by a code change, and the clocks will drift by what
 * this caller writes before that peer returns.
 */
const WAIT_FOR_PEERS_FN = async (
  self: LiveLogicPrivateService,
  cursor: TLockstepCursor,
  at: number,
): Promise<void> => {
  cursor.parked = { at };
  const keyOf = (target: TLockstepCursor) => Array.from(LOCKSTEP_CURSORS.entries()).find(([, peer]) => peer === target)?.[0] ?? "";
  const key = keyOf(cursor);
  // a tie on `at`: the smaller lockstep key goes first
  const winsTie = (peer: TLockstepCursor): boolean => keyOf(peer) > key;
  const caughtUp = (peer: TLockstepCursor): boolean => {
    // a peer about to tick `at`: parked on `at` (on its barrier or asleep until that candle), or not yet
    // inside its first tick while `at` is its first minute (its clock is born on it). Checked before the
    // clock shortcut: on the first minute the clock already equals `at` although the tick has not
    // happened. Its tick is a tie with this caller's tick: the smaller key goes first, whatever order
    // the timers woke the peers in.
    const aboutToTick = (peer.parked !== null && peer.parked.at === at) || (peer.turn === 0 && peer.clock === at);
    if (aboutToTick) {
      return winsTie(peer);
    }
    if (peer.clock >= at) {
      return true;
    }
    if (!peer.parked) {
      return false;
    }
    // parked past `at` (its next tick is for a later minute): everything before `at` is behind it
    return peer.parked.at > at;
  };
  const lagging = () => Array.from(LOCKSTEP_CURSORS.values()).filter((peer) => peer !== cursor && !caughtUp(peer));
  const describe = (peer: TLockstepCursor) => `${peer.clock}/${peer.parked ? peer.parked.at : "-"}/${peer.sleeping}/${peer.turn}`;
  const snapshot = () => lagging().map(describe).join(",");
  let before = snapshot();
  while (lagging().length > 0) {
    await Lockstep.spinLock(LOCKSTEP_BARRIER_SOURCE);
    const after = snapshot();
    if (lagging().length > 0 && after === before) {
      if (lagging().some((peer) => peer.sleeping)) {
        await sleep(LOCKSTEP_JOIN_DELAY);
        continue;
      }
      {
        const message = "liveLogicPrivateService lockstep gave up waiting for peers that make no progress";
        const payload = {
          live: keyOf(cursor),
          at: new Date(at).toISOString(),
          lagging: lagging().map((peer) => ({
            live: keyOf(peer),
            clock: new Date(peer.clock).toISOString(),
            parked: peer.parked ? new Date(peer.parked.at).toISOString() : null,
            sleeping: peer.sleeping,
            turn: peer.turn,
          })),
        };
        self.loggerService.warn(message, payload);
        console.warn(message, payload);
      }
      break;
    }
    before = after;
  }
  cursor.parked = null;
  cursor.clock = at;
};

/**
 * The wait for the next candle between two ticks: the run holds no lock while
 * it waits. For the waits of its peers it is parked on the minute it wakes up
 * for (the candle after the current one): everything before that minute is
 * behind it, its tick on it has not happened yet. `sleeping` tells the waits it
 * wakes by a timer, not by the lock (see WAIT_FOR_PEERS_FN). Both are cleared
 * on wake, before the next iteration takes the lock.
 */
const WAIT_FOR_CANDLE_FN = async (cursor: TLockstepCursor): Promise<void> => {
  cursor.parked = { at: alignToInterval(new Date(), "1m").getTime() + CANDLE_MS };
  cursor.sleeping = true;
  try {
    await waitForCandle("1m");
  } finally {
    cursor.sleeping = false;
    cursor.parked = null;
  }
};

/**
 * Reports a listener failure on an orchestrator-side emitter (performance).
 * The emit runs inside the tick loop under the lock; a listener that throws
 * must neither kill the live run nor leave the lock held, so the failure is
 * logged and handed to the error channel, like the fallbacks of the connection
 * services do.
 */
const EMIT_FAILED_FN = (self: LiveLogicPrivateService, emitter: string, symbol: string, error: unknown): void => {
  const message = `liveLogicPrivateService ${emitter} listener thrown`;
  const payload = {
    symbol,
    error: errorData(error),
    message: getErrorMessage(error),
  };
  self.loggerService.warn(message, payload);
  console.warn(message, payload);
  errorEmitter.next(error instanceof Error ? error : new Error(getErrorMessage(error)));
};

const CHECK_STOPPED_FN = async (
  self: LiveLogicPrivateService,
  symbol: string,
  logMessage: string,
  meta: object
): Promise<boolean> => {
  const stopped = await self.strategyCoreService.getStopped(false, symbol, {
    strategyName: self.methodContextService.context.strategyName,
    exchangeName: self.methodContextService.context.exchangeName,
    frameName: self.methodContextService.context.frameName,
  });
  if (stopped) {
    self.loggerService.info(`liveLogicPrivateService stopped by user request (${logMessage})`, {
      symbol,
      ...meta,
    });
  }
  return stopped;
};

/**
 * Wraps `strategyCoreService.tick` with error capture: a failed tick (a
 * throwing getCandles, a network timeout) is reported through the error
 * channel and retried on the next candle — `null` tells the loop to wait for it.
 */
const TICK_FN = async (
  self: LiveLogicPrivateService,
  symbol: string,
  when: Date
): Promise<IStrategyTickResult | null> => {
  try {
    return await self.strategyCoreService.tick(symbol, when, false, {
      strategyName: self.methodContextService.context.strategyName,
      exchangeName: self.methodContextService.context.exchangeName,
      frameName: self.methodContextService.context.frameName,
    });
  } catch (error) {
    console.warn(
      `liveLogicPrivateService tick failed when=${when.toISOString()} symbol=${symbol} strategyName=${
        self.methodContextService.context.strategyName
      } exchangeName=${self.methodContextService.context.exchangeName}`
    );
    self.loggerService.warn(
      "liveLogicPrivateService tick failed, retrying after sleep",
      {
        symbol,
        when: when.toISOString(),
        error: errorData(error),
        message: getErrorMessage(error),
      }
    );
    await errorEmitter.next(error);
    return null;
  }
};

const EMIT_TICK_PERFORMANCE_FN = async (
  self: LiveLogicPrivateService,
  symbol: string,
  tickStartTime: number,
  previousEventTimestamp: number | null,
  when: Date
): Promise<number> => {
  const tickEndTime = performance.now();
  const currentTimestamp = Date.now();
  try {
    await performanceEmitter.next({
      timestamp: currentTimestamp,
      previousTimestamp: previousEventTimestamp,
      when,
      metricType: "live_tick",
      duration: tickEndTime - tickStartTime,
      strategyName: self.methodContextService.context.strategyName,
      exchangeName: self.methodContextService.context.exchangeName,
      frameName: self.methodContextService.context.frameName,
      symbol,
      backtest: false,
    });
  } catch (error) {
    EMIT_FAILED_FN(self, "performanceEmitter", symbol, error);
  }
  return currentTimestamp;
};

/**
 * Private service for live trading orchestration using async generators.
 *
 * Flow:
 * 1. Infinite while(true) loop for continuous monitoring
 * 2. Create real-time date with new Date()
 * 3. Call tick() to check signal status
 * 4. Yield opened/closed results (skip idle/active)
 * 5. Wait for the next candle between iterations
 *
 * Features:
 * - Crash recovery via ClientStrategy.waitForInit()
 * - Real-time progression with new Date()
 * - Memory efficient streaming
 * - Never completes (infinite generator)
 *
 * With `CC_ENABLE_LOCKSTEP` every tick runs under the process-wide `Lockstep` mutex
 * behind a time barrier, so the live runs of one process advance one minute
 * at a time instead of each on its own timer.
 */
export class LiveLogicPrivateService {
  readonly loggerService = inject<TLoggerService>(TYPES.loggerService);
  readonly strategyCoreService = inject<StrategyCoreService>(
    TYPES.strategyCoreService
  );
  readonly methodContextService = inject<TMethodContextService>(
    TYPES.methodContextService
  );

  /**
   * Runs live trading for a symbol, streaming results as async generator.
   *
   * Infinite generator that yields opened and closed signals.
   * Process can crash and restart - state will be recovered from disk.
   *
   * @param symbol - Trading pair symbol (e.g., "BTCUSDT")
   * @yields Opened and closed signal results
   *
   * @example
   * ```typescript
   * for await (const result of liveLogic.run("BTCUSDT")) {
   *   if (result.action === "opened") {
   *     console.log("New signal:", result.signal.id);
   *   }
   *   if (result.action === "closed") {
   *     console.log("PNL:", result.pnl.pnlPercentage);
   *   }
   *   // Infinite loop - will never complete
   * }
   * ```
   */
  public async *run(symbol: string) {
    this.loggerService.log("liveLogicPrivateService run", {
      symbol,
    });

    let previousEventTimestamp: number | null = null;

    // Lockstep cursor of this run: the barrier waits of every running live peer read it
    const lockstepKey = CREATE_LOCKSTEP_KEY_FN(symbol, this.methodContextService.context);
    const cursor: TLockstepCursor = { clock: alignToInterval(new Date(), "1m").getTime(), parked: null, sleeping: true, turn: 0 };
    LOCKSTEP_CURSORS.set(lockstepKey, cursor);
    if (GLOBAL_CONFIG.CC_ENABLE_LOCKSTEP) {
      await JOIN_PEERS_FN(this, symbol);
    }
    cursor.sleeping = false;

    try {
      while (true) {
        // The minute of this iteration: the candle the run woke up for. Fixed BEFORE the lock: a
        // run held behind a slow peer ticks the minute it woke up for, not the wall clock at which
        // it got the lock, so the clocks of the group stay within one candle (the minutes passed
        // meanwhile are skipped by the whole group — every run wakes on the next candle).
        const when = alignToInterval(new Date(), "1m");
        // One tick per turn across the live runs of the process (CC_ENABLE_LOCKSTEP): the lock spans
        // the tick, its emits and the yield, and is released in the finally before the wait for
        // the next candle.
        await Lockstep.acquireLock(LOCKSTEP_SOURCE);
        // a lock turn: progress for the waits even when this iteration leaves the clock as it was
        cursor.turn += 1;
        // the iteration ends in the wait for the next candle unless it re-ticks the minute of a close
        let wait = true;
        try {
          const tickStartTime = performance.now();
          // time barrier: no tick starts before every running peer has reached its minute
          if (GLOBAL_CONFIG.CC_ENABLE_LOCKSTEP) {
            await WAIT_FOR_PEERS_FN(this, cursor, when.getTime());
          }
          cursor.clock = when.getTime();

          if (globalThis[KILL_SYMBOL]) {
            this.loggerService.info(
              "liveLogicPrivateService stopped by kill flag",
              {
                symbol,
              }
            );
            break;
          }

          const result = await TICK_FN(this, symbol, when);
          // a failed tick is retried on the next candle: fall through to the wait below
          if (result !== null) {
            this.loggerService.info("liveLogicPrivateService tick result", {
              symbol,
              action: result.action,
            });

            previousEventTimestamp = await EMIT_TICK_PERFORMANCE_FN(this, symbol, tickStartTime, previousEventTimestamp, when);

            // Check if strategy should stop when idle (no active signal)
            if (result.action === "idle" && await CHECK_STOPPED_FN(this, symbol, "idle state", { when: when.toISOString() })) {
              break;
            }

            // active / scheduled / waiting / idle: nothing to yield, wait for the next candle
            if (result.action === "opened" || result.action === "closed" || result.action === "cancelled") {
              // Yield opened, closed, cancelled results
              yield result as IStrategyTickResultClosed | IStrategyTickResultOpened | IStrategyTickResultCancelled;

              // Check if strategy should stop after signal is closed
              if (result.action === "closed" && await CHECK_STOPPED_FN(this, symbol, "after signal closed", { signalId: result.signal.id })) {
                break;
              }

              // The tick that closed or cancelled leaves the strategy idle at this very minute: run
              // the idle step now (the backtest ticks the entry step of the close minute too) instead
              // of waiting for the next candle.
              if (result.action === "closed" || result.action === "cancelled") {
                wait = false;
              }
            }
          }
        } finally {
          await Lockstep.releaseLock(LOCKSTEP_SOURCE);
        }

        if (wait) {
          await WAIT_FOR_CANDLE_FN(cursor);
        }
      }
    } finally {
      LOCKSTEP_CURSORS.delete(lockstepKey);
    }
  }
}

export default LiveLogicPrivateService;

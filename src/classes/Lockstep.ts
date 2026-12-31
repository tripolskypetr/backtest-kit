import LoggerService from "../lib/services/base/LoggerService";
import { GLOBAL_CONFIG } from "../config/params";
import { Lock } from "./Lock";

const METHOD_NAME_ACQUIRE_LOCK = "LockstepUtils.acquireLock";
const METHOD_NAME_RELEASE_LOCK = "LockstepUtils.releaseLock";
const METHOD_NAME_SPIN_LOCK = "LockstepUtils.spinLock";

/** Logger service injected as DI singleton */
const LOGGER_SERVICE = new LoggerService();

/**
 * Process-wide mutex that keeps the parallel runs of one process on the same
 * logical time.
 *
 * `BacktestLogicPrivateService.run` takes the lock for every timeframe
 * iteration (the tick and, when a signal opens, the whole candle replay of
 * that signal) and releases it before moving to the next timeframe. The lock
 * queue is FIFO, so with two or more `Backtest.run` / `Backtest.background`
 * workloads the iterations interleave A(t0) B(t0) A(t1) B(t1) …: a strategy
 * that blocks inside `getSignal` (an LLM call, a `sleep`) parks every peer at
 * the same `when` instead of letting them run ahead by hours of logical time.
 * `LiveLogicPrivateService.run` takes the same lock for every tick and
 * releases it before the wait for the next candle, so the live runs of the
 * process tick one minute at a time in the same FIFO order.
 *
 * Inside a candle replay the iteration keeps the lock for many timeframes, so
 * `BacktestLogicPrivateService.handoff` calls {@link spinLock} on the last
 * candle before every timeframe boundary: the lock is released and taken
 * again, and the FIFO queue runs every waiting peer up to that boundary first.
 * The time barriers of both orchestrators spin it the same way while they
 * wait for a lagging peer.
 *
 * The lock is held while the generator yields and while the progress / tick
 * listeners run, so the group moves at the pace of its slowest consumer or
 * listener (a slowdown, not a hang): keep them cheap.
 *
 * All three operations are no-ops when `CC_ENABLE_LOCKSTEP` is `false`. The
 * flag is read at every call, so it must not change while runs are up: an
 * acquire under `true` released under `false` would leave the mutex held.
 *
 * @example
 * ```typescript
 * await Lockstep.acquireLock("BacktestLogicPrivateService run");
 * try {
 *   // one timeframe of one backtest; inside a replay, at a timeframe boundary:
 *   await Lockstep.spinLock("BacktestLogicPrivateService handoff");
 * } finally {
 *   await Lockstep.releaseLock("BacktestLogicPrivateService run");
 * }
 * ```
 */
export class LockstepUtils {
  /** Underlying mutex serializing iterations across concurrent runs. */
  private _lock = new Lock();

  /**
   * Acquires the lockstep mutex if `CC_ENABLE_LOCKSTEP` is enabled.
   * Parks the caller until the peer holding the current iteration releases it.
   *
   * @param source - Caller identifier for logging.
   */
  public acquireLock = async (source: string) => {
    LOGGER_SERVICE.info(METHOD_NAME_ACQUIRE_LOCK, {
      source,
    });
    if (!GLOBAL_CONFIG.CC_ENABLE_LOCKSTEP) {
      return;
    }
    await this._lock.acquireLock();
  };

  /**
   * Releases the lockstep mutex if `CC_ENABLE_LOCKSTEP` is enabled.
   * Must be called after {@link acquireLock}, typically in a `finally` block.
   *
   * @param source - Caller identifier for logging.
   */
  public releaseLock = async (source: string) => {
    LOGGER_SERVICE.info(METHOD_NAME_RELEASE_LOCK, {
      source,
    });
    if (!GLOBAL_CONFIG.CC_ENABLE_LOCKSTEP) {
      return;
    }
    return await this._lock.releaseLock();
  };

  /**
   * Hands the lockstep mutex off to the waiting peers and takes it back:
   * release, then a fresh FIFO acquire, so every run parked on the lock
   * runs its iteration before the caller continues. Must be called while the
   * caller holds the lock (inside a candle replay, see
   * `BacktestLogicPrivateService.handoff`; inside the time barriers of both
   * orchestrators).
   *
   * @param source - Caller identifier for logging.
   */
  public spinLock = async (source: string) => {
    LOGGER_SERVICE.info(METHOD_NAME_SPIN_LOCK, {
      source,
    });
    if (!GLOBAL_CONFIG.CC_ENABLE_LOCKSTEP) {
      return;
    }
    await this._lock.releaseLock();
    await this._lock.acquireLock();
  };
}

/**
 * Process-wide singleton instance of {@link LockstepUtils}.
 * Imported by `BacktestLogicPrivateService` (one timeframe at a time across parallel backtests)
 * and `LiveLogicPrivateService` (one minute at a time across the live runs of the process).
 */
export const Lockstep = new LockstepUtils();

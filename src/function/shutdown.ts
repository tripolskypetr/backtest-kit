import { queued, singleshot, Subject } from "functools-kit";
import { backgroundSettledSubject, shutdownEmitter } from "../config/emitters";
import backtest from "../lib";
import { Backtest } from "../classes/Backtest";
import { Live } from "../classes/Live";
import { Walker } from "../classes/Walker";

const SHUTDOWN_METHOD_NAME = "shutdown.shutdown";
const WAIT_FOR_DONE_METHOD_NAME = "shutdown.waitForDone";
const HOLD_SHUTDOWN_METHOD_NAME = "shutdown.holdShutdown";

/**
 * Components that still need the process after the runs — a UI server that reads candles and
 * reports from the database, a notifier — hold the shutdown here (see `holdShutdown`); the emit
 * waits until the set is empty.
 */
const SHUTDOWN_HOLDS = new Set<symbol>();

/** Emits when a hold is released: the moment to re-check whether the shutdown may fire */
const holdReleasedSubject = new Subject<void>();

/**
 * Whether the runs of this process are over: at least one Backtest / Live / Walker instance exists
 * and none of them is still `pending`. An empty list means nothing has been launched yet (the CLI
 * calls `shutdown()` at startup, before the Launcher starts its symbols), not that everything is done.
 */
const DONE_FN = async (): Promise<boolean> => {
  const runs = [
    ...await Backtest.list(),
    ...await Live.list(),
    ...await Walker.list(),
  ];
  if (!runs.length) {
    return false;
  }
  return runs.every((run) => run.status !== "pending");
};

/**
 * Resolves once `check` holds: now, or after one of the `triggers` has emitted and the check holds
 * again. The subscriptions are dropped on the first success; a late emit after it is ignored.
 */
const WAIT_FOR_FN = async (check: () => Promise<boolean>, triggers: Subject<void>[]): Promise<void> => {
  if (await check()) {
    return;
  }
  await new Promise<void>((resolve) => {
    let pending = true;
    const unsubscribe = triggers.map((trigger) => trigger.subscribe(queued(async () => {
      if (!pending || !(await check())) {
        return;
      }
      pending = false;
      unsubscribe.forEach((un) => un());
      resolve();
    })));
  });
};

/**
 * The runs are over: every started run has settled. The check runs now and again on every settled
 * background task (`backgroundSettledSubject`): the done events come from inside the tasks, while
 * `list()` still reports them `pending`, and a run stopped through `Backtest.stop` / `Live.stop`
 * sends its done event early, from the stop closure, with the task still inside its loop — so the
 * settlement of the task, not its done event, is what tells that it is over.
 */
const WAIT_FOR_DONE_FN = () => WAIT_FOR_FN(DONE_FN, [backgroundSettledSubject]);

/** Emits `shutdownEmitter` once the runs are over and nobody holds the shutdown */
const DO_SHUTDOWN_FN = singleshot(async () => {
  await WAIT_FOR_FN(
    async () => SHUTDOWN_HOLDS.size === 0 && await DONE_FN(),
    [backgroundSettledSubject, holdReleasedSubject],
  );
  await shutdownEmitter.next();
});

/**
 * Resolves once every started run (Backtest / Live / Walker background) has settled: the runs of
 * this process are over. Called before the launch it waits for the first run to start, then for
 * every run to settle; called after them it resolves at once. Holds (`holdShutdown`) do not delay
 * it — this is the moment to report "finished" even when the process goes on serving.
 *
 * @example
 * ```typescript
 * waitForDone().then(() => console.log("Backtest trading finished"));
 * Launcher.run();
 * ```
 */
export function waitForDone(): Promise<void> {
    backtest.loggerService.log(WAIT_FOR_DONE_METHOD_NAME);
    return WAIT_FOR_DONE_FN();
}

/**
 * Keeps `shutdown()` from emitting while a component still needs what the shutdown would release:
 * a UI server that reads candles from the database after the runs, a notifier still delivering.
 * Returns the release; calling it twice counts once. The shutdown fires when the runs are over
 * and every hold has been released, so the holder's own teardown (closing the server) comes first
 * and the database clients close after it.
 *
 * @param reason - What holds the shutdown, for the logs
 * @returns Release function
 *
 * @example
 * ```typescript
 * const release = holdShutdown("ui server");
 * const server = serve(host, port);
 * process.once("SIGINT", () => { server.close(); release(); });
 * ```
 */
export function holdShutdown(reason: string): () => void {
    backtest.loggerService.log(HOLD_SHUTDOWN_METHOD_NAME, { reason });
    const token = Symbol(reason);
    SHUTDOWN_HOLDS.add(token);
    return () => {
        if (!SHUTDOWN_HOLDS.delete(token)) {
            return;
        }
        holdReleasedSubject.next().catch(() => void 0);
    };
}

/**
 * Ends the process's runs gracefully: once every started run (Backtest / Live / Walker background)
 * has settled and every hold (`holdShutdown`) has been released, `shutdownEmitter` fires exactly
 * once, so that every component that holds something closes it — the core ends its report and log
 * streams, the database packages close their Mongo / Postgres / Redis clients — and the event loop
 * drains: Node exits on its own, no `process.exit`.
 *
 * Call it once, at any time: before the launch (the CLI does, at startup — the emit then waits for
 * the first run to start and for every run to settle), during the runs, or after them (the emit is
 * immediate). A graceful SIGINT handler stops the runs and lets this call finish them: a stopped run
 * settles and the emit follows. Returns a promise resolved after the emit, for callers that want to
 * await the teardown. Subscribe with `listenShutdown` / `listenShutdownOnce`.
 *
 * @example
 * ```typescript
 * listenShutdownOnce(async () => { await mongoose.disconnect(); });
 * shutdown();
 * Launcher.run();
 * ```
 */
export function shutdown(): Promise<void> {
    backtest.loggerService.log(SHUTDOWN_METHOD_NAME);
    return DO_SHUTDOWN_FN();
}

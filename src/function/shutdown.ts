import { queued, singleshot } from "functools-kit";
import { backgroundSettledSubject, shutdownEmitter } from "../config/emitters";
import backtest from "../lib";
import { Backtest } from "../classes/Backtest";
import { Live } from "../classes/Live";
import { Walker } from "../classes/Walker";

const SHUTDOWN_METHOD_NAME = "shutdown.shutdown";

/**
 * Whether the runs of this process are over: at least one Backtest / Live / Walker instance exists
 * and none of them is still `pending`. An empty list means nothing has been launched yet (the CLI
 * calls `shutdown()` at startup, before the Launcher starts its symbols), not that everything is done.
 */
const SETTLED_FN = async (): Promise<boolean> => {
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
 * Emits `shutdownEmitter` once the runs are over. The check runs now and again on every settled
 * background task (`backgroundSettledSubject`): the done events come from inside the tasks, while
 * `list()` still reports them `pending`, and a run stopped through `Backtest.stop` / `Live.stop`
 * sends its done event early, from the stop closure, with the task still inside its loop — so the
 * settlement of the task, not its done event, is what tells that it is over.
 */
const DO_SHUTDOWN_FN = singleshot(async () => {
  if (!(await SETTLED_FN())) {
    await new Promise<void>((resolve) => {
      let pending = true;
      const unsubscribe = backgroundSettledSubject.subscribe(queued(async () => {
        if (!pending || !(await SETTLED_FN())) {
          return;
        }
        pending = false;
        unsubscribe();
        resolve();
      }));
    });
  }
  await shutdownEmitter.next();
});

/**
 * Ends the process's runs gracefully: once every started run (Backtest / Live / Walker background)
 * has settled, `shutdownEmitter` fires exactly once, so that every component that holds something
 * closes it — the core ends its report and log streams, the database packages close their Mongo /
 * Postgres / Redis clients — and the event loop drains: Node exits on its own, no `process.exit`.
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

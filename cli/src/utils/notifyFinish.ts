import { listenDoneBacktest, listenDoneLive, listenDoneWalker, listenShutdownOnce, shutdown } from "backtest-kit";
import { singleshot } from "functools-kit";

const FINISHED_LABEL = {
    backtest: "Backtest trading",
    live: "Live trading",
    walker: "Walker comparison",
} as const;

/**
 * Reports the end of the runs and starts the teardown.
 *
 * "… finished" is printed once, when every run of the process has settled (the shutdown of
 * backtest-kit), not on the first done event of one symbol; the kinds of runs that finished are
 * remembered from their done events. `shutdown()` is called right away: it waits for the runs to
 * start and to settle, then every component closes what it holds — report and log streams, the
 * database clients of the satellite packages — and the event loop drains, so the process exits on
 * its own. A SIGINT is handled by the mode's graceful handler: it stops the runs, and this same
 * shutdown follows once they have settled.
 */
export const notifyFinish = singleshot(() => {
    const kinds = new Set<keyof typeof FINISHED_LABEL>();
    const unsubscribe = [
        listenDoneBacktest(() => void kinds.add("backtest")),
        listenDoneLive(() => void kinds.add("live")),
        listenDoneWalker(() => void kinds.add("walker")),
    ];
    listenShutdownOnce(() => {
        for (const kind of kinds) {
            console.log(`${FINISHED_LABEL[kind]} finished`);
        }
        unsubscribe.forEach((un) => un());
    });
    shutdown();
});

export default notifyFinish;

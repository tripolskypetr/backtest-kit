import { listenDoneBacktest, listenDoneLive, listenDoneWalker, shutdown, waitForDone } from "backtest-kit";
import { singleshot } from "functools-kit";

const FINISHED_LABEL = {
    backtest: "Backtest trading",
    live: "Live trading",
    walker: "Walker comparison",
} as const;

/**
 * Reports the end of the runs and starts the teardown.
 *
 * "… finished" is printed once, when every run of the process has settled (`waitForDone`), not on
 * the first done event of one symbol; the kinds of runs that finished are remembered from their
 * done events. `shutdown()` is called right away: it waits for the runs to start and to settle and
 * for every hold to be released — the frontend and telegram providers hold it while they serve, since
 * the UI reads candles and reports from the database — then every component closes what it holds
 * (report and log streams, the database clients of the satellite packages) and the event loop
 * drains, so the process exits on its own. A SIGINT is handled by the mode's graceful handler: it
 * stops the runs and disables the providers, and this same shutdown follows.
 */
export const notifyFinish = singleshot(() => {
    const kinds = new Set<keyof typeof FINISHED_LABEL>();
    const unsubscribe = [
        listenDoneBacktest(() => void kinds.add("backtest")),
        listenDoneLive(() => void kinds.add("live")),
        listenDoneWalker(() => void kinds.add("walker")),
    ];
    waitForDone().then(() => {
        for (const kind of kinds) {
            console.log(`${FINISHED_LABEL[kind]} finished`);
        }
        unsubscribe.forEach((un) => un());
    });
    shutdown();
});

export default notifyFinish;

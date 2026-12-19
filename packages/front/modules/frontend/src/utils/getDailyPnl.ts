import { dayjs } from "react-declarative";
import { IStorageSignalRow } from "backtest-kit";

import IDailyPnl from "../model/DailyPnl.model";

type IClosedSignalRow = Extract<IStorageSignalRow, { status: "closed" }>;

/**
 * Close moment of a closed row. Storage stamps `closeTimestamp` on close; rows
 * persisted by older code or other adapters may lack it, then the last update
 * is the close moment.
 */
const GET_CLOSE_TIMESTAMP_FN = (row: IClosedSignalRow): number =>
    row.closeTimestamp || row.updatedAt;

/**
 * Groups the closed positions by the local calendar day of their close moment
 * and sums the realized PNL (`pnl.pnlCost`) per day. Open, scheduled and
 * cancelled rows carry no realized result and are skipped. The result is
 * sorted by day with a running cumulative total.
 *
 * @param signals - Storage rows of one mode (backtest or live)
 * @returns One point per trading day, ascending
 */
export const getDailyPnl = (signals: IStorageSignalRow[]): IDailyPnl[] => {
    const days = new Map<number, IDailyPnl>();
    for (const signal of signals) {
        if (signal.status !== "closed") {
            continue;
        }
        const stamp = dayjs(GET_CLOSE_TIMESTAMP_FN(signal)).startOf("day").valueOf();
        const day = days.get(stamp) || {
            stamp,
            pnl: 0,
            cumulative: 0,
            count: 0,
            wins: 0,
            losses: 0,
        };
        const pnlCost = signal.pnl.pnlCost;
        day.pnl += pnlCost;
        day.count += 1;
        if (pnlCost > 0) {
            day.wins += 1;
        } else if (pnlCost < 0) {
            day.losses += 1;
        }
        days.set(stamp, day);
    }
    const result = Array.from(days.values()).sort((a, b) => a.stamp - b.stamp);
    let cumulative = 0;
    for (const day of result) {
        cumulative += day.pnl;
        day.cumulative = cumulative;
    }
    return result;
};

export default getDailyPnl;

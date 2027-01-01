import type { IStorageSignalRow } from "backtest-kit";
import dayjs from "dayjs";

import type { IDailyTrades } from "../../../model/DailyTrades.model";
import type { ITradePerfomance } from "../../../model/TradePerfomance.model";
import type { IRevenueCount } from "../../../model/RevenueCount.model";

type ClosedSignal = Extract<IStorageSignalRow, { status: "closed" }>;

const DAY_MS = 86_400_000;

export const closedRows = (rows: IStorageSignalRow[]): ClosedSignal[] =>
    rows.filter((row): row is ClosedSignal => row.status === "closed");

/** Close moment of a closed row (older rows may lack closeTimestamp) */
const closedAt = (row: ClosedSignal) => row.closeTimestamp || row.updatedAt;

/** Won = positive realized PNL, failed = the rest */
export const getTradePerformance = (closed: ClosedSignal[]): ITradePerfomance => ({
    total: closed.length,
    resolvedCount: closed.filter((row) => row.pnl.pnlPercentage > 0).length,
    rejectedCount: closed.filter((row) => row.pnl.pnlPercentage <= 0).length,
});

/** Closed positions per local day of their close, split into won / lost */
export const getDailyTrades = (closed: ClosedSignal[]): IDailyTrades[] => {
    const map = new Map<number, IDailyTrades>();
    for (const row of closed) {
        const stamp = dayjs(closedAt(row)).startOf("day").valueOf();
        const day = map.get(stamp) || { stamp, count: 0, resolved: 0, rejected: 0 };
        day.count += 1;
        if (row.pnl.pnlPercentage > 0) {
            day.resolved += 1;
        } else {
            day.rejected += 1;
        }
        map.set(stamp, day);
    }
    return Array.from(map.values()).sort((a, b) => a.stamp - b.stamp);
};

export interface ISymbolSuccessRate {
    symbol: string;
    /** Closed with a positive realized PNL */
    won: number;
    /** Closed at zero or a loss */
    lost: number;
    /** Closes by the take-profit / stop-loss levels (a strategy may close by other reasons) */
    takeProfit: number;
    stopLoss: number;
    total: number;
}

/** Won / lost closes per symbol by realized PNL, plus the take-profit / stop-loss close counts */
export const getSuccessRates = (closed: ClosedSignal[]): ISymbolSuccessRate[] => {
    const map = new Map<string, ISymbolSuccessRate>();
    for (const row of closed) {
        const entry = map.get(row.symbol) || { symbol: row.symbol, won: 0, lost: 0, takeProfit: 0, stopLoss: 0, total: 0 };
        entry.total += 1;
        if (row.pnl.pnlPercentage > 0) {
            entry.won += 1;
        } else {
            entry.lost += 1;
        }
        if (row.closeReason === "take_profit") {
            entry.takeProfit += 1;
        }
        if (row.closeReason === "stop_loss") {
            entry.stopLoss += 1;
        }
        map.set(row.symbol, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
};

/**
 * Realized PNL of today / yesterday / 7 days / 31 days. `anchor` is the
 * logical "now": the runtime `when` for live, the latest close for backtest,
 * so a backtest reads relative to the end of its run.
 */
export const getRevenueCount = (closed: ClosedSignal[], anchor: number | null): IRevenueCount => {
    const latest = closed.reduce((acm, row) => Math.max(acm, closedAt(row)), 0);
    const now = anchor ?? latest;
    const todayStart = dayjs(now).startOf("day").valueOf();
    const yesterdayStart = todayStart - DAY_MS;
    const sevenDaysStart = todayStart - 7 * DAY_MS;
    const thirtyOneDaysStart = todayStart - 31 * DAY_MS;

    const today = closed.filter((row) => closedAt(row) >= todayStart);
    const yesterday = closed.filter((row) => closedAt(row) >= yesterdayStart && closedAt(row) < todayStart);
    const sevenDays = closed.filter((row) => closedAt(row) >= sevenDaysStart);
    const thirtyOneDays = closed.filter((row) => closedAt(row) >= thirtyOneDaysStart);
    const sum = (rows: ClosedSignal[]) => rows.reduce((acm, row) => acm + row.pnl.pnlCost, 0);

    return {
        symbol: "",
        todayRevenue: sum(today),
        yesterdayRevenue: sum(yesterday),
        sevenDaysRevenue: sum(sevenDays),
        thirtyOneDaysRevenue: sum(thirtyOneDays),
        todayCount: today.length,
        yesterdayCount: yesterday.length,
        sevenDaysCount: sevenDays.length,
        thirtyOneDaysCount: thirtyOneDays.length,
    };
};

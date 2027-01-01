import type { IStorageSignalRow } from "backtest-kit";

/** Minutes between the open and the close (or the last update) of a row */
export const getMinutesInPosition = (item: IStorageSignalRow): number => {
    const openedAt = item.pendingAt || item.scheduledAt;
    // Storage stamps closeTimestamp on close; rows persisted by older code or
    // other adapters may lack it — the last update is the close moment then
    const closedAt = item.status === "closed" && item.closeTimestamp ? item.closeTimestamp : item.updatedAt;
    return Math.max(0, Math.round((closedAt - openedAt) / 60_000));
};

/** `take_profit` → `take profit` for the "Closed by" chip */
export const humanizeReason = (reason: string | null | undefined): string =>
    reason ? reason.replace(/_/g, " ") : "";

export const getPnl = (item: IStorageSignalRow) => (item.status === "closed" ? item.pnl : null);

export const getCloseReason = (item: IStorageSignalRow) => (item.status === "closed" ? item.closeReason : null);

/** Newest first: by the moment the position opened */
export const sortNewestFirst = (rows: IStorageSignalRow[]) =>
    [...rows].sort((a, b) => (b.pendingAt || b.scheduledAt) - (a.pendingAt || a.scheduledAt));

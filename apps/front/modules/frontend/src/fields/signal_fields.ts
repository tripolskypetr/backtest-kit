// Signal state tab of the signal details modal, grouped as the mockup: General information, Timestamps, Prices, Result
import type { IStorageSignalRow } from "backtest-kit";

import type { FieldDescriptor } from "./types";
import { t } from "../i18n";
import { formatDateTime, formatMoney, formatPercent, formatPrice } from "../utils/format";
import formatMinutes from "../utils/formatMinutes";
import { humanizeReason } from "../pages/view/overview/signalRow";

type Row = IStorageSignalRow;

const isClosed = (row: Row): row is Extract<Row, { status: "closed" }> => row.status === "closed";

const STATUS_LABEL: Record<Row["status"], string> = {
    opened: "Opened",
    scheduled: "Scheduled",
    closed: "Closed",
    cancelled: "Cancelled",
};

/** Minutes between activation and the close (or the last update while open) */
const minutesInPosition = (row: Row): number | null => {
    const since = row.pendingAt;
    const till = (isClosed(row) ? row.closeTimestamp : 0) || row.updatedAt;
    if (!since || !till) {
        return null;
    }
    return Math.max(0, Math.round((till - since) / 60_000));
};

/** `closeNote` / `cancelNote` live on the row but not on every member of the status union */
const noteOf = (row: Row, key: "closeNote" | "cancelNote"): string | undefined => {
    const value = (row as Partial<Record<typeof key, unknown>>)[key];
    return typeof value === "string" && value ? value : undefined;
};

/** `+1.20% at 45 181,99 $` of a peak / drawdown record */
const extremum = (pnl: Row["peakProfit"] | undefined): string =>
    pnl?.priceClose ? `${formatPercent(pnl.pnlPercentage)} ${t("at")} ${formatPrice(pnl.priceClose)}` : "—";

export const signal_fields: FieldDescriptor<Row>[] = [
    {
        type: "group",
        title: t("General information"),
        fields: [
            { type: "text", name: "symbol", title: t("Symbol"), copy: true },
            { type: "text", name: "position", title: t("Position"), compute: (row) => row.position.toUpperCase() },
            { type: "text", name: "status", title: t("Status"), compute: (row) => t(STATUS_LABEL[row.status] || row.status) },
            { type: "text", name: "exchangeName", title: t("Exchange") },
            { type: "text", name: "strategyName", title: t("Strategy") },
            { type: "text", name: "frameName", title: t("Frame") },
            { type: "text", name: "minuteEstimatedTime", title: t("Estimated time"), compute: (row) => (row.minuteEstimatedTime ? `${formatMinutes(row.minuteEstimatedTime)} (${row.minuteEstimatedTime} ${t("min")})` : "—") },
            { type: "text", name: "multiplier", title: t("Multiplier"), compute: (row) => (row.multiplier != null ? String(row.multiplier) : "—") },
            { type: "text", name: "scheduled", title: t("Scheduled"), compute: (row) => (row.scheduledAt ? t("yes") : t("no")) },
            { type: "text", name: "id", title: t("Signal ID"), copy: true },
            { type: "text", name: "priority", title: t("Priority"), compute: (row) => (row.priority != null ? String(row.priority) : "—") },
        ],
    },
    {
        type: "group",
        title: t("Timestamps"),
        fields: [
            { type: "text", name: "createdAt", title: t("Created"), compute: (row) => formatDateTime(row.createdAt) },
            { type: "text", name: "updatedAt", title: t("Updated"), compute: (row) => formatDateTime(row.updatedAt) },
            { type: "text", name: "scheduledAt", title: t("Scheduled at"), compute: (row) => formatDateTime(row.scheduledAt), isVisible: (row) => !!row.scheduledAt },
            { type: "text", name: "pendingAt", title: t("Pending at"), compute: (row) => formatDateTime(row.pendingAt), isVisible: (row) => !!row.pendingAt },
            { type: "text", name: "closeTimestamp", title: t("Closed at"), compute: (row) => (isClosed(row) ? formatDateTime(row.closeTimestamp) : "—"), isVisible: isClosed },
            { type: "text", name: "minutesInPosition", title: t("In position"), compute: (row) => { const minutes = minutesInPosition(row); return minutes == null ? "—" : formatMinutes(minutes); }, isVisible: (row) => !!row.pendingAt },
        ],
    },
    {
        type: "group",
        title: t("Prices"),
        fields: [
            { type: "text", name: "priceOpen", title: t("Entry"), compute: (row) => formatPrice(row.priceOpen) },
            { type: "text", name: "priceTakeProfit", title: t("Take profit"), compute: (row) => formatPrice(row.priceTakeProfit) },
            { type: "text", name: "priceStopLoss", title: t("Stop loss"), compute: (row) => formatPrice(row.priceStopLoss) },
            { type: "text", name: "originalPriceOpen", title: t("Original entry"), compute: (row) => formatPrice(row.originalPriceOpen) },
            { type: "text", name: "originalPriceTakeProfit", title: t("Original take profit"), compute: (row) => formatPrice(row.originalPriceTakeProfit) },
            { type: "text", name: "originalPriceStopLoss", title: t("Original stop loss"), compute: (row) => formatPrice(row.originalPriceStopLoss) },
            { type: "text", name: "pnl.priceClose", title: t("Close price"), compute: (row) => (isClosed(row) ? formatPrice(row.pnl.priceClose) : "—"), isVisible: isClosed },
        ],
    },
    {
        type: "group",
        title: t("Result"),
        fields: [
            { type: "text", name: "pnl.pnlPercentage", title: t("PNL %"), compute: (row) => (isClosed(row) ? formatPercent(row.pnl.pnlPercentage) : "—"), isVisible: isClosed },
            { type: "text", name: "pnl.pnlCost", title: t("PNL $"), compute: (row) => (isClosed(row) ? formatMoney(row.pnl.pnlCost) : "—"), isVisible: isClosed },
            { type: "text", name: "closeReason", title: t("Close reason"), compute: (row) => (isClosed(row) ? humanizeReason(row.closeReason) : "—"), isVisible: isClosed },
            { type: "text", name: "cost", title: t("Cost"), compute: (row) => formatPrice(row.cost) },
            { type: "text", name: "pnl.pnlEntries", title: t("PNL entries"), compute: (row) => (isClosed(row) ? formatPrice(row.pnl.pnlEntries) : "—"), isVisible: isClosed },
            { type: "text", name: "totalEntries", title: t("Total entries"), compute: (row) => String(row.totalEntries ?? 0) },
            { type: "text", name: "totalPartials", title: t("Total partials"), compute: (row) => String(row.totalPartials ?? 0) },
            { type: "text", name: "partialExecuted", title: t("Partial executed"), compute: (row) => `${row.partialExecuted ?? 0}%` },
            { type: "text", name: "peakProfit", title: t("Peak profit"), compute: (row) => extremum(row.peakProfit), isVisible: (row) => !!row.peakProfit?.priceClose },
            { type: "text", name: "maxDrawdown", title: t("Max drawdown"), compute: (row) => extremum(row.maxDrawdown), isVisible: (row) => !!row.maxDrawdown?.priceClose },
        ],
    },
    // Strategy notes are markdown: the one written at the entry, then the one of the close or the cancel
    { type: "group", title: t("Note"), isVisible: (row) => !!row.note, fields: [{ type: "markdown", compute: (row) => row.note }] },
    { type: "group", title: t("Close note"), isVisible: (row) => !!noteOf(row, "closeNote"), fields: [{ type: "markdown", compute: (row) => noteOf(row, "closeNote") }] },
    { type: "group", title: t("Cancel note"), isVisible: (row) => !!noteOf(row, "cancelNote"), fields: [{ type: "markdown", compute: (row) => noteOf(row, "cancelNote") }] },
    { type: "history" },
];

export default signal_fields;

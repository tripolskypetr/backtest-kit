// Converted from the field schema of the previous UI (assets/signal_cancelled_fields.tsx)
import type { FieldDescriptor } from "./types";
import { t } from "../i18n";
import { formatPrice, formatMoney, formatPercent } from "../utils/format";
import dayjs from "dayjs";
import getPriceScale from "../utils/getPriceScale";
import ioc from "../lib";

export const signal_cancelled_fields: FieldDescriptor<any>[] = [
    { type: "group", title: t("General information"), fields: [
            { type: "text", name: "symbol", title: t("Symbol"), compute: (obj) => obj.symbol || t("Not specified") },
            { type: "text", name: "exchangeName", title: t("Exchange"), compute: (obj) => obj.exchangeName || t("Not specified") },
            { type: "text", name: "strategyName", title: t("Strategy"), compute: (obj) => obj.strategyName || t("Not specified") },
            { type: "text", name: "position", title: t("Position"), compute: (obj) => {
                            if (obj.position === "long") return "LONG";
                            if (obj.position === "short") return "SHORT";
                            return t("Not specified");
                        } },
            { type: "text", name: "backtest", title: t("Mode"), compute: (obj) => (obj.backtest ? t("Backtest") : t("Live")) },
            { type: "text", name: "signalId", title: t("Signal ID"), compute: (obj) => obj.signalId || t("Not specified"), isVisible: (obj) => !!obj.signalId, action: (obj) => obj.signalId && ioc.modalService.pickSignal(obj.signalId), link: true, mono: true, copy: true },
        ] },
    { type: "group", title: t("Timestamps"), fields: [
            { type: "text", name: "timestamp", title: t("Event time"), compute: (obj) =>
                            obj.timestamp
                                ? dayjs(obj.timestamp).format("DD/MM/YYYY HH:mm:ss")
                                : "" },
            { type: "text", name: "createdAt", title: t("Created"), compute: (obj) =>
                            obj.createdAt
                                ? dayjs(obj.createdAt).format("DD/MM/YYYY HH:mm:ss")
                                : "" },
            { type: "text", name: "scheduledAt", title: t("Scheduled at"), compute: (obj) =>
                            obj.scheduledAt
                                ? dayjs(obj.scheduledAt).format("DD/MM/YYYY HH:mm:ss")
                                : "", isVisible: (obj) => !!obj.scheduledAt },
            { type: "text", name: "pendingAt", title: t("Pending at"), compute: (obj) =>
                            obj.pendingAt
                                ? dayjs(obj.pendingAt).format("DD/MM/YYYY HH:mm:ss")
                                : "", isVisible: (obj) => !!obj.pendingAt },
        ] },
    { type: "group", title: t("Prices"), fields: [
            { type: "text", name: "priceOpen", title: t("Entry"), compute: (obj) =>
                            !!obj.priceOpen
                                ? formatPrice(obj.priceOpen)
                                : t("Not specified") },
            { type: "text", name: "currentPrice", title: t("Market price"), compute: (obj) =>
                            !!obj.currentPrice
                                ? formatPrice(obj.currentPrice)
                                : t("Not specified"), isVisible: (obj) => !!obj.currentPrice },
            { type: "text", name: "cost", title: t("Cost"), compute: (obj) =>
                            !!obj.cost
                                ? formatPrice(obj.cost)
                                : t("Not specified"), isVisible: (obj) => !!obj.cost },
            { type: "text", name: "multiplier", title: t("Multiplier"), compute: (obj) =>
                            obj.multiplier != null
                                ? `${obj.multiplier}x`
                                : t("Not specified"), isVisible: (obj) => obj.multiplier != null },
            { type: "text", name: "priceTakeProfit", title: t("Take profit"), compute: (obj) =>
                            !!obj.priceTakeProfit
                                ? formatPrice(obj.priceTakeProfit)
                                : t("Not specified"), isVisible: (obj) => !!obj.priceTakeProfit },
            { type: "text", name: "priceStopLoss", title: t("Stop loss"), compute: (obj) =>
                            !!obj.priceStopLoss
                                ? formatPrice(obj.priceStopLoss)
                                : t("Not specified"), isVisible: (obj) => !!obj.priceStopLoss },
            { type: "text", name: "originalPriceTakeProfit", title: t("Original take profit"), compute: (obj) =>
                            !!obj.originalPriceTakeProfit
                                ? formatPrice(obj.originalPriceTakeProfit)
                                : t("Not specified"), isVisible: (obj) => !!obj.originalPriceTakeProfit },
            { type: "text", name: "originalPriceStopLoss", title: t("Original stop loss"), compute: (obj) =>
                            !!obj.originalPriceStopLoss
                                ? formatPrice(obj.originalPriceStopLoss)
                                : t("Not specified"), isVisible: (obj) => !!obj.originalPriceStopLoss },
            { type: "text", name: "originalPriceOpen", title: t("Original entry"), compute: (obj) =>
                            !!obj.originalPriceOpen
                                ? formatPrice(obj.originalPriceOpen)
                                : t("Not specified"), isVisible: (obj) => !!obj.originalPriceOpen && obj.originalPriceOpen !== obj.priceOpen },
            { type: "text", name: "totalEntries", title: t("Total entries"), compute: (obj) =>
                            !!obj.totalEntries
                                ? String(obj.totalEntries)
                                : t("Not specified"), isVisible: (obj) => !!obj.totalEntries && obj.totalEntries > 1 },
            { type: "text", name: "totalPartials", title: t("Total partials"), compute: (obj) => String(obj.totalPartials), isVisible: (obj) => !!obj.totalPartials && obj.totalPartials > 0 },
        ] },
    { type: "group", title: t("PNL details"), isVisible: (obj) => !!obj.pnlPriceClose, fields: [
            { type: "text", name: "pnlPercentage", title: t("PNL %"), compute: (obj) => {
                            const pnl = obj.pnlPercentage;
                            if (pnl == null) return t("N/A");
                            return formatPercent(pnl, 2);
                        } },
            { type: "text", name: "pnlCost", title: t("PNL $"), compute: (obj) => {
                            const v = obj.pnlCost;
                            if (v == null) return t("N/A");
                            return formatMoney(v, getPriceScale(v));
                        } },
            { type: "text", name: "pnlEntries", title: t("Invested"), compute: (obj) =>
                            !!obj.pnlEntries
                                ? formatPrice(obj.pnlEntries)
                                : t("N/A") },
            { type: "text", name: "pnlPriceOpen", title: t("PNL entry"), compute: (obj) =>
                            !!obj.pnlPriceOpen
                                ? formatPrice(obj.pnlPriceOpen)
                                : t("N/A") },
            { type: "text", name: "pnlPriceClose", title: t("PNL exit"), compute: (obj) =>
                            !!obj.pnlPriceClose
                                ? formatPrice(obj.pnlPriceClose)
                                : t("N/A") },
        ] },
    { type: "group", title: t("Cancellation details"), fields: [
            { type: "text", name: "cancelReason", title: t("Cancel reason"), compute: (obj) => obj.cancelReason || t("Not specified") },
            { type: "text", name: "cancelId", title: t("Cancel ID"), compute: (obj) => obj.cancelId || t("Not specified"), isVisible: (obj) => !!obj.cancelId, mono: true, copy: true },
        ] },
    { type: "group", title: t("Note"), isVisible: (obj) => !!obj.note, fields: [
            { type: "markdown", compute: (obj) => obj.note },
        ] },
    { type: "history" },
];

export default signal_cancelled_fields;

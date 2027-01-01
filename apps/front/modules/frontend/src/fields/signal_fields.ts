// Converted from the field schema of the previous UI (assets/signal_fields.tsx)
import type { FieldDescriptor } from "./types";
import { t } from "../i18n";
import dayjs from "dayjs";
import getPriceScale from "../utils/getPriceScale";
import formatMinutes from "../utils/formatMinutes";

export const signal_fields: FieldDescriptor<any>[] = [
    { type: "group", title: t("General Information"), fields: [
            { type: "text", name: "symbol", title: t("Symbol"), compute: (obj) => obj.symbol || t("Not specified") },
            { type: "text", name: "position", title: t("Position"), compute: (obj) => {
                            if (obj.position === "long") return "LONG";
                            if (obj.position === "short") return "SHORT";
                            return t("Not specified");
                        } },
            { type: "text", name: "status", title: t("Status"), compute: (obj) => {
                            const statusMap: Record<string, string> = {
                                opened: t("Opened"),
                                scheduled: t("Scheduled"),
                                closed: t("Closed"),
                                cancelled: t("Cancelled"),
                            };
                            return (
                                statusMap[obj.status] || obj.status || t("Unknown")
                            );
                        } },
            { type: "text", name: "exchangeName", title: t("Exchange"), compute: (obj) => obj.exchangeName || t("Not specified") },
            { type: "text", name: "strategyName", title: t("Strategy"), compute: (obj) => obj.strategyName || t("Not specified") },
            { type: "text", name: "minuteEstimatedTime", title: t("Estimated Time"), compute: (obj) =>
                            obj.minuteEstimatedTime
                                ? formatMinutes(obj.minuteEstimatedTime)
                                : t("Not specified") },
            { type: "text", name: "id", title: t("Signal ID"), compute: (obj) => obj.id || t("Not specified") },
        ] },
    { type: "group", title: t("Timestamps"), fields: [
            { type: "text", name: "createdAt", title: t("Created"), compute: (obj) =>
                            obj.createdAt
                                ? dayjs(obj.createdAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "" },
            { type: "text", name: "updatedAt", title: t("Updated"), compute: (obj) =>
                            obj.updatedAt
                                ? dayjs(obj.updatedAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "" },
            { type: "text", name: "scheduledAt", title: t("Scheduled"), compute: (obj) =>
                            obj.scheduledAt
                                ? dayjs(obj.scheduledAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "", isVisible: (obj) => !!obj.scheduledAt },
            { type: "text", name: "pendingAt", title: t("Activated"), compute: (obj) =>
                            obj.pendingAt
                                ? dayjs(obj.pendingAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : t("N/A"), isVisible: (obj) => !!obj.pendingAt },
            { type: "text", name: "minutesInPosition", title: t("In position"), compute: (obj) => {
                            const sinceAt = obj.pendingAt;
                            const tillAt =
                                obj.closeTimestamp ||
                                obj.updatedAt ||
                                obj.timestamp;
                            if (!sinceAt || !tillAt) {
                                return t("N/A");
                            }
                            return formatMinutes(
                                Math.max(
                                    0,
                                    Math.round((tillAt - sinceAt) / 60_000),
                                ),
                            );
                        }, isVisible: (obj) => !!obj.pendingAt },
        ] },
    { type: "group", title: t("Price Levels"), fields: [
            { type: "text", name: "priceOpen", title: t("Entry Price"), compute: (obj) =>
                            obj.priceOpen
                                ? `${obj.priceOpen.toFixed(getPriceScale(obj.priceOpen))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "priceTakeProfit", title: t("Take Profit"), compute: (obj) =>
                            obj.priceTakeProfit
                                ? `${obj.priceTakeProfit.toFixed(getPriceScale(obj.priceTakeProfit))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "priceStopLoss", title: t("Stop Loss"), compute: (obj) =>
                            obj.priceStopLoss
                                ? `${obj.priceStopLoss.toFixed(getPriceScale(obj.priceStopLoss))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "originalPriceTakeProfit", title: t("Original TP"), compute: (obj) =>
                            obj.originalPriceTakeProfit
                                ? `${obj.originalPriceTakeProfit.toFixed(getPriceScale(obj.originalPriceTakeProfit))}${t("$")}`
                                : "", isVisible: (obj) =>
                            !!obj.originalPriceTakeProfit &&
                            obj.originalPriceTakeProfit !== obj.priceTakeProfit },
            { type: "text", name: "originalPriceStopLoss", title: t("Original SL"), compute: (obj) =>
                            obj.originalPriceStopLoss
                                ? `${obj.originalPriceStopLoss.toFixed(getPriceScale(obj.originalPriceStopLoss))}${t("$")}`
                                : "", isVisible: (obj) =>
                            !!obj.originalPriceStopLoss &&
                            obj.originalPriceStopLoss !== obj.priceStopLoss },
            { type: "text", name: "originalPriceOpen", title: t("Original Entry"), compute: (obj) =>
                            !!obj.originalPriceOpen
                                ? `${obj.originalPriceOpen.toFixed(getPriceScale(obj.originalPriceOpen))}${t("$")}`
                                : t("Not specified"), isVisible: (obj) =>
                            !!obj.originalPriceOpen &&
                            obj.originalPriceOpen !== obj.priceOpen },
            { type: "text", name: "totalEntries", title: t("Total Entries"), compute: (obj) =>
                            !!obj.totalEntries
                                ? String(obj.totalEntries)
                                : t("Not specified"), isVisible: (obj) =>
                            !!obj.totalEntries && obj.totalEntries > 1 },
            { type: "text", name: "partialExecuted", title: t("Partial Closed"), compute: (obj) =>
                            `${obj.partialExecuted?.toFixed(2) || 0}%`, isVisible: (obj) => obj.partialExecuted > 0 },
            { type: "text", name: "totalPartials", title: t("Total Closes"), compute: (obj) => String(obj.totalPartials), isVisible: (obj) =>
                            !!obj.totalPartials && obj.totalPartials > 0 },
            { type: "text", name: "cost", title: t("Cost"), compute: (obj) =>
                            !!obj.cost
                                ? `${obj.cost.toFixed(getPriceScale(obj.cost))}${t("$")}`
                                : t("Not specified"), isVisible: (obj) => !!obj.cost },
            { type: "text", name: "multiplier", title: t("Multiplier"), compute: (obj) =>
                            obj.multiplier != null
                                ? `${obj.multiplier}x`
                                : t("Not specified"), isVisible: (obj) => obj.multiplier != null },
        ] },
    { type: "group", title: t("Result (PNL)"), isVisible: (data) => data.status === "closed" && data.pnl, fields: [
            { type: "text", name: "pnl.pnlPercentage", title: t("PNL %"), compute: (obj) => {
                            const pnl = obj.pnl?.pnlPercentage;
                            if (pnl == null) return t("N/A");
                            const sign = pnl >= 0 ? "+" : "";
                            return `${sign}${pnl.toFixed(2)}%`;
                        } },
            { type: "text", name: "pnl.priceOpen", title: t("Entry Price (w/ fees)"), compute: (obj) =>
                            obj.pnl?.priceOpen
                                ? `${obj.pnl.priceOpen.toFixed(getPriceScale(obj.pnl.priceOpen))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "pnl.priceClose", title: t("Exit Price"), compute: (obj) =>
                            obj.pnl?.priceClose
                                ? `${obj.pnl.priceClose.toFixed(getPriceScale(obj.pnl.priceClose))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "pnl.pnlCost", title: t("PNL ($)"), compute: (obj) => {
                            const v = obj.pnl?.pnlCost;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(getPriceScale(v))}${t("$")}`;
                        } },
            { type: "text", name: "pnl.pnlEntries", title: t("Invested"), compute: (obj) =>
                            !!obj.pnl?.pnlEntries
                                ? `${obj.pnl.pnlEntries.toFixed(getPriceScale(obj.pnl.pnlEntries))}${t("$")}`
                                : t("N/A") },
        ] },
    { type: "group", title: t("Peak Profit"), isVisible: (obj) => !!obj.peakProfit?.priceClose, fields: [
            { type: "text", name: "peakProfit.pnlPercentage", title: t("Peak Profit %"), compute: (obj) => {
                            const v = obj.peakProfit?.pnlPercentage;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(2)}%`;
                        } },
            { type: "text", name: "peakProfit.pnlCost", title: t("Peak Profit ($)"), compute: (obj) => {
                            const v = obj.peakProfit?.pnlCost;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(getPriceScale(v))}${t("$")}`;
                        } },
            { type: "text", name: "peakProfit.priceOpen", title: t("Entry Price"), compute: (obj) =>
                            obj.peakProfit?.priceOpen
                                ? `${obj.peakProfit.priceOpen.toFixed(getPriceScale(obj.peakProfit.priceOpen))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "peakProfit.priceClose", title: t("Peak Price"), compute: (obj) =>
                            obj.peakProfit?.priceClose
                                ? `${obj.peakProfit.priceClose.toFixed(getPriceScale(obj.peakProfit.priceClose))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "peakProfit.pnlEntries", title: t("Invested"), compute: (obj) =>
                            obj.peakProfit?.pnlEntries
                                ? `${obj.peakProfit.pnlEntries.toFixed(getPriceScale(obj.peakProfit.pnlEntries))}${t("$")}`
                                : t("N/A") },
        ] },
    { type: "group", title: t("Max Drawdown"), isVisible: (obj) => !!obj.maxDrawdown?.priceClose, fields: [
            { type: "text", name: "maxDrawdown.pnlPercentage", title: t("Max Drawdown %"), compute: (obj) => {
                            const v = obj.maxDrawdown?.pnlPercentage;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(2)}%`;
                        } },
            { type: "text", name: "maxDrawdown.pnlCost", title: t("Max Drawdown ($)"), compute: (obj) => {
                            const v = obj.maxDrawdown?.pnlCost;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(getPriceScale(v))}${t("$")}`;
                        } },
            { type: "text", name: "maxDrawdown.priceOpen", title: t("Entry Price"), compute: (obj) =>
                            obj.maxDrawdown?.priceOpen
                                ? `${obj.maxDrawdown.priceOpen.toFixed(getPriceScale(obj.maxDrawdown.priceOpen))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "maxDrawdown.priceClose", title: t("Drawdown Price"), compute: (obj) =>
                            obj.maxDrawdown?.priceClose
                                ? `${obj.maxDrawdown.priceClose.toFixed(getPriceScale(obj.maxDrawdown.priceClose))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "maxDrawdown.pnlEntries", title: t("Invested"), compute: (obj) =>
                            obj.maxDrawdown?.pnlEntries
                                ? `${obj.maxDrawdown.pnlEntries.toFixed(getPriceScale(obj.maxDrawdown.pnlEntries))}${t("$")}`
                                : t("N/A") },
        ] },
    { type: "group", title: t("Note"), isVisible: (data) => !!data.note, fields: [
            { type: "markdown", compute: (obj) => obj.note },
        ] },
    { type: "history" },
];

export default signal_fields;

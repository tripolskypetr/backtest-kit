// Converted from the field schema of the previous UI (assets/order_stop_fields.tsx)
import type { FieldDescriptor } from "./types";
import { t } from "../i18n";
import dayjs from "dayjs";
import getPriceScale from "../utils/getPriceScale";
import formatMinutes from "../utils/formatMinutes";
import ioc from "../lib";

export const order_stop_fields: FieldDescriptor<any>[] = [
    { type: "group", title: t("General Information"), fields: [
            { type: "text", name: "symbol", title: t("Symbol"), compute: (obj) => obj.symbol || t("Not specified") },
            { type: "text", name: "exchangeName", title: t("Exchange"), compute: (obj) => obj.exchangeName || t("Not specified") },
            { type: "text", name: "strategyName", title: t("Strategy"), compute: (obj) => obj.strategyName || t("Not specified") },
            { type: "text", name: "backtest", title: t("Mode"), compute: (obj) => (obj.backtest ? t("Backtest") : t("Live")) },
            { type: "text", name: "orderType", title: t("Order Type"), compute: (obj) =>
                            obj.orderType === "schedule"
                                ? t("Schedule (order placed)")
                                : t("Active (order filled)"), isVisible: (obj) => !!obj.orderType },
            { type: "text", name: "currentPrice", title: t("Current Price"), compute: (obj) =>
                            !!obj.currentPrice
                                ? `${obj.currentPrice.toFixed(getPriceScale(obj.currentPrice))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "reason", title: t("Stop Reason"), compute: (obj) =>
                            obj.reason === "deleted"
                                ? t("Deleted (order not found)")
                                : t("Exhausted (check attempts spent)"), isVisible: (obj) => !!obj.reason },
            { type: "text", name: "attempt", title: t("Attempt"), compute: (obj) => `${obj.attempt}`, isVisible: (obj) => obj.attempt != null },
            { type: "text", name: "signalId", title: t("Signal ID"), compute: (obj) => obj.signalId || t("Not specified"), isVisible: (obj) => !!obj.signalId, action: (obj) => obj.signalId && ioc.modalService.pickSignal(obj.signalId), link: true, mono: true, copy: true },
        ] },
    { type: "group", title: t("Check Details"), fields: [
            { type: "text", name: "position", title: t("Position"), compute: (obj) => {
                            if (obj.position === "long") return "LONG";
                            if (obj.position === "short") return "SHORT";
                            return t("Not specified");
                        } },
            { type: "text", name: "priceOpen", title: t("Entry Price"), compute: (obj) =>
                            !!obj.priceOpen
                                ? `${obj.priceOpen.toFixed(getPriceScale(obj.priceOpen))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "cost", title: t("Cost"), compute: (obj) =>
                            !!obj.cost
                                ? `${obj.cost.toFixed(getPriceScale(obj.cost))}${t("$")}`
                                : t("Not specified"), isVisible: (obj) => !!obj.cost },
            { type: "text", name: "multiplier", title: t("Multiplier"), compute: (obj) =>
                            obj.multiplier != null
                                ? `${obj.multiplier}x`
                                : t("Not specified"), isVisible: (obj) => obj.multiplier != null },
            { type: "text", name: "priceTakeProfit", title: t("Take Profit"), compute: (obj) =>
                            !!obj.priceTakeProfit
                                ? `${obj.priceTakeProfit.toFixed(getPriceScale(obj.priceTakeProfit))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "priceStopLoss", title: t("Stop Loss"), compute: (obj) =>
                            !!obj.priceStopLoss
                                ? `${obj.priceStopLoss.toFixed(getPriceScale(obj.priceStopLoss))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "originalPriceTakeProfit", title: t("Original Take Profit"), compute: (obj) =>
                            !!obj.originalPriceTakeProfit
                                ? `${obj.originalPriceTakeProfit.toFixed(getPriceScale(obj.originalPriceTakeProfit))}${t("$")}`
                                : t("Not specified"), isVisible: (obj) =>
                            !!obj.originalPriceTakeProfit &&
                            obj.originalPriceTakeProfit !== obj.priceTakeProfit },
            { type: "text", name: "originalPriceStopLoss", title: t("Original Stop Loss"), compute: (obj) =>
                            !!obj.originalPriceStopLoss
                                ? `${obj.originalPriceStopLoss.toFixed(getPriceScale(obj.originalPriceStopLoss))}${t("$")}`
                                : t("Not specified"), isVisible: (obj) =>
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
                                : t("Not specified"), isVisible: (obj) => !!obj.totalEntries && obj.totalEntries > 1 },
            { type: "text", name: "totalPartials", title: t("Total Closes"), compute: (obj) => String(obj.totalPartials), isVisible: (obj) => !!obj.totalPartials && obj.totalPartials > 0 },
        ] },
    { type: "group", title: t("Timestamps"), fields: [
            { type: "text", name: "timestamp", title: t("Checked At"), compute: (obj) =>
                            obj.timestamp
                                ? dayjs(obj.timestamp).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "" },
            { type: "text", name: "createdAt", title: t("Created"), compute: (obj) =>
                            obj.createdAt
                                ? dayjs(obj.createdAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "" },
            { type: "text", name: "scheduledAt", title: t("Scheduled At"), compute: (obj) =>
                            obj.scheduledAt
                                ? dayjs(obj.scheduledAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "", isVisible: (obj) => !!obj.scheduledAt },
            { type: "text", name: "pendingAt", title: t("Pending At"), compute: (obj) =>
                            obj.pendingAt
                                ? dayjs(obj.pendingAt).format(
                                      "DD/MM/YYYY HH:mm:ss",
                                  )
                                : "", isVisible: (obj) => !!obj.pendingAt },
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
    { type: "group", title: t("PNL Details"), isVisible: (obj) => !!obj.pnlPriceOpen, fields: [
            { type: "text", name: "pnlPercentage", title: t("PNL %"), compute: (obj) => {
                            const pnl = obj.pnlPercentage;
                            if (pnl == null) return t("N/A");
                            const sign = pnl >= 0 ? "+" : "";
                            return `${sign}${pnl.toFixed(2)}%`;
                        } },
            { type: "text", name: "pnlCost", title: t("PNL ($)"), compute: (obj) => {
                            const v = obj.pnlCost;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(getPriceScale(v))}${t("$")}`;
                        } },
            { type: "text", name: "pnlEntries", title: t("Invested"), compute: (obj) =>
                            !!obj.pnlEntries
                                ? `${obj.pnlEntries.toFixed(getPriceScale(obj.pnlEntries))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "pnlPriceOpen", title: t("PNL Entry Price"), compute: (obj) =>
                            !!obj.pnlPriceOpen
                                ? `${obj.pnlPriceOpen.toFixed(getPriceScale(obj.pnlPriceOpen))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "pnlPriceClose", title: t("PNL Exit Price"), compute: (obj) =>
                            !!obj.pnlPriceClose
                                ? `${obj.pnlPriceClose.toFixed(getPriceScale(obj.pnlPriceClose))}${t("$")}`
                                : t("N/A") },
        ] },
    { type: "group", title: t("Peak Profit"), isVisible: (obj) => !!obj.peakProfitPriceClose, fields: [
            { type: "text", name: "peakProfitPercentage", title: t("Peak Profit %"), compute: (obj) => {
                            const v = obj.peakProfitPercentage;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(2)}%`;
                        } },
            { type: "text", name: "peakProfitCost", title: t("Peak Profit ($)"), compute: (obj) => {
                            const v = obj.peakProfitCost;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(getPriceScale(v))}${t("$")}`;
                        } },
            { type: "text", name: "peakProfitPriceOpen", title: t("Entry Price"), compute: (obj) =>
                            obj.peakProfitPriceOpen
                                ? `${obj.peakProfitPriceOpen.toFixed(getPriceScale(obj.peakProfitPriceOpen))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "peakProfitPriceClose", title: t("Peak Price"), compute: (obj) =>
                            obj.peakProfitPriceClose
                                ? `${obj.peakProfitPriceClose.toFixed(getPriceScale(obj.peakProfitPriceClose))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "peakProfitEntries", title: t("Invested"), compute: (obj) =>
                            obj.peakProfitEntries
                                ? `${obj.peakProfitEntries.toFixed(getPriceScale(obj.peakProfitEntries))}${t("$")}`
                                : t("N/A") },
        ] },
    { type: "group", title: t("Max Drawdown"), isVisible: (obj) => !!obj.maxDrawdownPriceClose, fields: [
            { type: "text", name: "maxDrawdownPercentage", title: t("Max Drawdown %"), compute: (obj) => {
                            const v = obj.maxDrawdownPercentage;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(2)}%`;
                        } },
            { type: "text", name: "maxDrawdownCost", title: t("Max Drawdown ($)"), compute: (obj) => {
                            const v = obj.maxDrawdownCost;
                            if (v == null) return t("N/A");
                            const sign = v >= 0 ? "+" : "";
                            return `${sign}${v.toFixed(getPriceScale(v))}${t("$")}`;
                        } },
            { type: "text", name: "maxDrawdownPriceOpen", title: t("Entry Price"), compute: (obj) =>
                            obj.maxDrawdownPriceOpen
                                ? `${obj.maxDrawdownPriceOpen.toFixed(getPriceScale(obj.maxDrawdownPriceOpen))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "maxDrawdownPriceClose", title: t("Drawdown Price"), compute: (obj) =>
                            obj.maxDrawdownPriceClose
                                ? `${obj.maxDrawdownPriceClose.toFixed(getPriceScale(obj.maxDrawdownPriceClose))}${t("$")}`
                                : t("N/A") },
            { type: "text", name: "maxDrawdownEntries", title: t("Invested"), compute: (obj) =>
                            obj.maxDrawdownEntries
                                ? `${obj.maxDrawdownEntries.toFixed(getPriceScale(obj.maxDrawdownEntries))}${t("$")}`
                                : t("N/A") },
        ] },
    { type: "group", title: t("Note"), isVisible: (obj) => !!obj.note, fields: [
            { type: "markdown", compute: (obj) => obj.note },
        ] },
    { type: "history" },
];

export default order_stop_fields;

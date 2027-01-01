// Converted from the field schema of the previous UI (assets/risk_fields.tsx)
import type { FieldDescriptor } from "./types";
import { t } from "../i18n";
import dayjs from "dayjs";
import getPriceScale from "../utils/getPriceScale";
import formatMinutes from "../utils/formatMinutes";

export const risk_fields: FieldDescriptor<any>[] = [
    { type: "group", title: t("General Information"), fields: [
            { type: "text", name: "symbol", title: t("Symbol"), compute: (obj) => obj.symbol || t("Not specified") },
            { type: "text", name: "exchangeName", title: t("Exchange"), compute: (obj) => obj.exchangeName || t("Not specified") },
            { type: "text", name: "strategyName", title: t("Strategy"), compute: (obj) => obj.strategyName || t("Not specified") },
            { type: "text", name: "backtest", title: t("Mode"), compute: (obj) => (obj.backtest ? t("Backtest") : t("Live")) },
            { type: "text", name: "currentPrice", title: t("Current Price"), compute: (obj) =>
                            !!obj.currentPrice
                                ? `${obj.currentPrice.toFixed(getPriceScale(obj.currentPrice))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "activePositionCount", title: t("Active Positions"), compute: (obj) =>
                            obj.activePositionCount?.toString() ?? "0" },
        ] },
    { type: "group", title: t("Timestamps"), fields: [
            { type: "text", name: "timestamp", title: t("Rejected At"), compute: (obj) =>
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
        ] },
    { type: "group", title: t("Rejection Details"), fields: [
            { type: "text", name: "rejectionNote", title: "" },
        ] },
    { type: "group", title: t("Signal Details"), fields: [
            { type: "text", name: "position", title: t("Position"), compute: (obj) => {
                            if (obj.position === "long") return "LONG";
                            if (obj.position === "short") return "SHORT";
                            return t("Not specified");
                        } },
            { type: "text", name: "priceOpen", title: t("Entry Price"), compute: (obj) =>
                            !!obj.priceOpen
                                ? `${obj.priceOpen.toFixed(getPriceScale(obj.priceOpen))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "priceTakeProfit", title: t("Take Profit"), compute: (obj) =>
                            !!obj.priceTakeProfit
                                ? `${obj.priceTakeProfit.toFixed(getPriceScale(obj.priceTakeProfit))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "priceStopLoss", title: t("Stop Loss"), compute: (obj) =>
                            !!obj.priceStopLoss
                                ? `${obj.priceStopLoss.toFixed(getPriceScale(obj.priceStopLoss))}${t("$")}`
                                : t("Not specified") },
            { type: "text", name: "minuteEstimatedTime", title: t("Estimated Time"), compute: (obj) =>
                            obj.minuteEstimatedTime
                                ? formatMinutes(obj.minuteEstimatedTime)
                                : t("Not specified"), isVisible: (obj) => !!obj.minuteEstimatedTime },
            { type: "text", name: "multiplier", title: t("Multiplier"), compute: (obj) =>
                            obj.multiplier != null
                                ? `${obj.multiplier}x`
                                : t("Not specified"), isVisible: (obj) => obj.multiplier != null },
            { type: "text", name: "rejectionId", title: t("Rejection ID"), compute: (obj) => obj.rejectionId || t("Not specified"), isVisible: (obj) => !!obj.rejectionId, mono: true, copy: true },
            { type: "text", name: "signalId", title: t("Signal ID"), compute: (obj) => obj.signalId || t("Not specified"), isVisible: (obj) => !!obj.signalId, mono: true, copy: true },
        ] },
    { type: "group", title: t("Signal Note"), isVisible: (obj) => !!obj.signalNote, fields: [
            { type: "markdown", compute: (obj) => obj.signalNote },
        ] },
];

export default risk_fields;

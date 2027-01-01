// Converted from the field schema of the previous UI (assets/strategy_pause_fields.tsx)
import type { FieldDescriptor } from "./types";
import { t } from "../i18n";
import dayjs from "dayjs";

export const strategy_pause_fields: FieldDescriptor<any>[] = [
    { type: "group", title: t("General Information"), fields: [
            { type: "text", name: "symbol", title: t("Symbol"), compute: (obj) => obj.symbol || t("Not specified") },
            { type: "text", name: "exchangeName", title: t("Exchange"), compute: (obj) => obj.exchangeName || t("Not specified") },
            { type: "text", name: "strategyName", title: t("Strategy"), compute: (obj) => obj.strategyName || t("Not specified") },
            { type: "text", name: "frameName", title: t("Frame"), compute: (obj) => obj.frameName || t("Not specified"), isVisible: (obj) => !!obj.frameName },
            { type: "text", name: "backtest", title: t("Mode"), compute: (obj) => (obj.backtest ? t("Backtest") : t("Live")) },
            { type: "text", name: "paused", title: t("State"), compute: (obj) => (obj.paused ? t("Paused") : t("Resumed")) },
        ] },
    { type: "group", title: t("Timestamps"), fields: [
            { type: "text", name: "timestamp", title: t("Changed At"), compute: (obj) =>
                            obj.timestamp
                                ? dayjs(obj.timestamp).format("DD/MM/YYYY HH:mm:ss")
                                : "" },
            { type: "text", name: "createdAt", title: t("Created"), compute: (obj) =>
                            obj.createdAt
                                ? dayjs(obj.createdAt).format("DD/MM/YYYY HH:mm:ss")
                                : "" },
        ] },
];

export default strategy_pause_fields;

import type { NotificationModel } from "backtest-kit";
import dayjs from "dayjs";

import { t } from "../../i18n";
import { ChevronRightIcon } from "../../app/icons";
import { Chip, positionTone } from "../common/Chip";
import { formatNumber, formatPercent } from "../../utils/format";
import {
    getNotificationColor,
    getNotificationFacts,
    getNotificationIcon,
    getNotificationLabel,
    getNotificationPosition,
    getNotificationStrategy,
    getNotificationTimestamp,
} from "./notificationMeta";

interface INotificationCardProps {
    item: NotificationModel;
    onClick: (item: NotificationModel) => void;
}

const Fact = ({ label, value, tone }: { label: string; value: string; tone?: "profit" | "loss" }) => (
    <>
        <span style={{ color: "var(--text-3)" }}>{label}</span>{" "}
        <span className={`mono${tone ? ` tone-${tone}` : ""}`} style={tone ? { fontWeight: 600 } : undefined}>{value}</span>
    </>
);

/** Card of the Notifications page: icon tile, label + symbol / strategy / side chips, time, price facts */
export const NotificationCard = ({ item, onClick }: INotificationCardProps) => {
    const timestamp = getNotificationTimestamp(item);
    const strategy = getNotificationStrategy(item);
    const position = getNotificationPosition(item);
    const facts = getNotificationFacts(item);
    const symbol = "symbol" in item && typeof item.symbol === "string" ? item.symbol : null;
    return (
        <button
            type="button"
            className="card"
            onClick={() => onClick(item)}
            style={{ display: "flex", gap: 14, padding: "14px 16px", color: "var(--text)", alignItems: "flex-start", textAlign: "left", cursor: "pointer", fontFamily: "inherit", width: "100%" }}
        >
            <span style={{ width: 36, height: 36, borderRadius: 9, background: "var(--raised)", color: getNotificationColor(item), display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "0 0 36px" }}>
                {getNotificationIcon(item)}
            </span>
            <span style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{getNotificationLabel(item)}</span>
                    {symbol && <span className="mono" style={{ padding: "2px 7px", borderRadius: 5, background: "var(--raised)", color: "var(--text)", fontSize: 11, fontWeight: 600 }}>{symbol}</span>}
                    {strategy && <span className="mono" style={{ padding: "2px 7px", borderRadius: 5, background: "var(--raised)", color: "var(--text-2)", fontSize: 11 }}>{strategy}</span>}
                    {position && <Chip tone={positionTone(position)} mono>{position.toUpperCase()}</Chip>}
                    <span style={{ flex: 1 }} />
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)", whiteSpace: "nowrap" }}>
                        {timestamp ? dayjs(timestamp).format("DD.MM.YYYY HH:mm") : "—"}
                    </span>
                </span>
                <span style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5 }}>
                    {facts.entry != null && <span><Fact label={t("Entry")} value={formatNumber(facts.entry)} /></span>}
                    {facts.takeProfit != null && <span><Fact label={t("TP")} value={formatNumber(facts.takeProfit)} /></span>}
                    {facts.stopLoss != null && <span><Fact label={t("SL")} value={formatNumber(facts.stopLoss)} /></span>}
                    {facts.price != null && <span><Fact label={t("Price")} value={formatNumber(facts.price)} /></span>}
                    {facts.pnl != null && <span><Fact label={t("PNL")} value={formatPercent(facts.pnl)} tone={facts.pnl < 0 ? "loss" : "profit"} /></span>}
                </span>
            </span>
            <span style={{ color: "var(--text-4)", display: "inline-flex", alignItems: "center", height: 36 }}>
                <ChevronRightIcon />
            </span>
        </button>
    );
};

export default NotificationCard;

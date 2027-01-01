import type { ReactNode } from "react";
import type { NotificationModel } from "backtest-kit";
import dayjs from "dayjs";

import { t } from "../../i18n";
import { formatDuration } from "../../utils/formatMinutes";
import { useIsMobile } from "../../app/useIsMobile";
import { Chip, positionTone } from "../common/Chip";
import { formatMoney, formatNumber, formatPercent } from "../../utils/format";
import {
    getNotificationColor,
    getNotificationIcon,
    getNotificationPosition,
    getNotificationTimestamp,
    getNotificationTitle,
} from "./notificationMeta";

interface ISignalNotificationCardProps {
    item: NotificationModel;
    onClick: (item: NotificationModel) => void;
}

const record = (item: NotificationModel) => item as unknown as Record<string, unknown>;

const numberOf = (item: NotificationModel, key: string): number | null => {
    const value = record(item)[key];
    return typeof value === "number" ? value : null;
};

const stringOf = (item: NotificationModel, key: string): string | null => {
    const value = record(item)[key];
    return typeof value === "string" && value ? value : null;
};

const MutedChip = ({ children }: { children: ReactNode }) => (
    <span className="mono" style={{ padding: "2px 7px", borderRadius: 5, background: "var(--raised)", color: "var(--text-2)", fontSize: 11 }}>
        {children}
    </span>
);

/** One fact of the grid: label above, value below */
const Cell = ({ label, value, tone }: { label: string; value: string | null; tone?: "profit" | "loss" }) =>
    value === null ? null : (
        <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ color: "var(--text-3)", fontSize: 11.5, whiteSpace: "nowrap" }}>{label}</span>
            <span className={`mono${tone ? ` tone-${tone}` : ""}`} style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{value}</span>
        </span>
    );

const price = (value: number | null) => (value === null ? null : formatNumber(value));
const percent = (value: number | null) => (value === null ? null : formatPercent(value));
const invested = (value: number | null) => (value === null ? null : formatMoney(value, 2, false));
const plain = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));

/**
 * Card of the signal's Notifications tab: icon tile, title, type / side / reason / duration / cost chips,
 * time, then the price, PNL, peak and drawdown facts the event carries
 */
export const SignalNotificationCard = ({ item, onClick }: ISignalNotificationCardProps) => {
    const isMobile = useIsMobile();
    const timestamp = getNotificationTimestamp(item);
    const position = getNotificationPosition(item);
    const closeReason = stringOf(item, "closeReason");
    const cancelReason = stringOf(item, "cancelReason");
    const duration = numberOf(item, "duration");
    const cost = numberOf(item, "cost");
    const pnl = numberOf(item, "pnlPercentage");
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
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{getNotificationTitle(item)}</span>
                    <span className="mono" style={{ padding: "2px 7px", borderRadius: 5, background: "var(--raised)", color: "var(--text)", fontSize: 11, fontWeight: 600 }}>{item.type}</span>
                    {position && <Chip tone={positionTone(position)} mono>{position.toUpperCase()}</Chip>}
                    {closeReason && <MutedChip>{closeReason}</MutedChip>}
                    {cancelReason && <MutedChip>{cancelReason}</MutedChip>}
                    {duration !== null && <MutedChip>{t("duration")} {formatDuration(duration)}</MutedChip>}
                    {cost !== null && <MutedChip>{t("cost")} {plain(cost)} $</MutedChip>}
                    <span style={{ flex: 1 }} />
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)", whiteSpace: "nowrap" }}>
                        {timestamp ? dayjs(timestamp).format("DD.MM.YYYY HH:mm") : "—"}
                    </span>
                </span>
                <span style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? "108px" : "min(150px, 100%)"}, 1fr))`, gap: "10px 16px" }}>
                    <Cell label={t("Current")} value={price(numberOf(item, "currentPrice"))} />
                    <Cell label={t("Take profit")} value={price(numberOf(item, "priceTakeProfit"))} />
                    <Cell label={t("Stop loss")} value={price(numberOf(item, "priceStopLoss"))} />
                    <Cell label={t("PnL entry")} value={price(numberOf(item, "pnlPriceOpen"))} />
                    <Cell label={t("PnL exit")} value={price(numberOf(item, "pnlPriceClose"))} />
                    <Cell label={t("PnL")} value={percent(pnl)} tone={pnl === null ? undefined : pnl < 0 ? "loss" : "profit"} />
                    <Cell label={t("Invested")} value={invested(numberOf(item, "pnlEntries"))} />
                    <Cell label={t("Peak entry")} value={price(numberOf(item, "peakProfitPriceOpen"))} />
                    <Cell label={t("Peak exit")} value={price(numberOf(item, "peakProfitPriceClose"))} />
                    <Cell label={t("Peak")} value={percent(numberOf(item, "peakProfitPercentage"))} />
                    <Cell label={t("Drawdown entry")} value={price(numberOf(item, "maxDrawdownPriceOpen"))} />
                    <Cell label={t("Drawdown exit")} value={price(numberOf(item, "maxDrawdownPriceClose"))} />
                    <Cell label={t("Drawdown")} value={percent(numberOf(item, "maxDrawdownPercentage"))} />
                </span>
            </span>
        </button>
    );
};

export default SignalNotificationCard;

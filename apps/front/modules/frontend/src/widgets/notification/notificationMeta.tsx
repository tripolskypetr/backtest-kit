import type { ReactNode } from "react";
import type { NotificationModel } from "backtest-kit";

import { t } from "../../i18n";
import getPriceScale from "../../utils/getPriceScale";
import { formatPercent } from "../../utils/format";
import {
    ArrowDownIcon,
    ArrowUpIcon,
    BellIcon,
    ClockIcon,
    CloseIcon,
    ExitIcon,
    DollarIcon,
    InfoIcon,
    PauseIcon,
    PlayIcon,
    RepeatIcon,
    TrendIcon,
    WarningIcon,
} from "../../app/icons";

export type NotificationTone = "profit" | "loss" | "long" | "warn" | "accent" | "muted";

const TONE_COLOR: Record<NotificationTone, string> = {
    profit: "var(--profit)",
    loss: "var(--loss)",
    long: "var(--long)",
    warn: "var(--warn)",
    accent: "var(--accent)",
    muted: "var(--text-2)",
};

const pnl = (value: number | null | undefined) => (value != null ? formatPercent(value) : t("N/A"));

/** Colour of the notification icon tile */
export const getNotificationTone = (item: NotificationModel): NotificationTone => {
    switch (item.type) {
        case "signal.opened":
        case "partial_profit.available":
        case "partial_profit.commit":
        case "activate_scheduled.commit":
        case "dividend.commit":
        case "order_continue.check":
            return "profit";
        case "signal.closed":
            return item.pnlPercentage != null && item.pnlPercentage < 0 ? "loss" : "profit";
        case "signal.scheduled":
        case "average_buy.commit":
        case "error.info":
        case "error.validation":
        case "strategy.pause":
            return "warn";
        case "signal.cancelled":
        case "partial_loss.available":
        case "partial_loss.commit":
        case "order_reject.open":
        case "order_reject.close":
        case "order_stop.check":
        case "risk.rejection":
        case "error.critical":
            return "loss";
        case "breakeven.available":
        case "breakeven.commit":
        case "order_sync.close":
        case "order_sync.check":
        case "order_fill.close":
            return "long";
        case "order_sync.open":
        case "order_fill.open":
            return item.orderType === "schedule" ? "warn" : "profit";
        case "trailing_stop.commit":
        case "trailing_take.commit":
        case "signal.info":
            return "accent";
        case "cancel_scheduled.commit":
        case "close_pending.commit":
        default:
            return "muted";
    }
};

export const getNotificationColor = (item: NotificationModel): string => TONE_COLOR[getNotificationTone(item)];

export const getNotificationIcon = (item: NotificationModel): ReactNode => {
    switch (item.type) {
        case "signal.opened":
            return <TrendIcon />;
        case "signal.closed":
        case "order_sync.close":
        case "order_fill.close":
        case "close_pending.commit":
            return <ExitIcon />;
        case "signal.cancelled":
        case "order_stop.check":
            return <CloseIcon />;
        case "signal.scheduled":
            return <ClockIcon />;
        case "partial_profit.available":
        case "partial_profit.commit":
            return <ArrowUpIcon />;
        case "partial_loss.available":
        case "partial_loss.commit":
        case "average_buy.commit":
            return <ArrowDownIcon />;
        case "breakeven.available":
        case "breakeven.commit":
        case "order_sync.check":
        case "order_continue.check":
            return <RepeatIcon />;
        case "activate_scheduled.commit":
            return <PlayIcon />;
        case "dividend.commit":
            return <DollarIcon />;
        case "trailing_stop.commit":
        case "trailing_take.commit":
            return <TrendIcon />;
        case "order_sync.open":
        case "order_fill.open":
            return item.orderType === "schedule" ? <ClockIcon /> : <PlayIcon />;
        case "order_reject.open":
        case "order_reject.close":
        case "risk.rejection":
        case "error.info":
        case "error.validation":
        case "error.critical":
            return <WarningIcon />;
        case "cancel_scheduled.commit":
            return <BellIcon />;
        case "signal.info":
            return <InfoIcon />;
        case "strategy.pause":
            return item.paused ? <PauseIcon /> : <PlayIcon />;
        default:
            return <WarningIcon />;
    }
};

/** One-line title of a notification (popover, Notifications page, modal subtitle) */
export const getNotificationTitle = (item: NotificationModel): string => {
    switch (item.type) {
        case "signal.opened":
            return `${t("Opened")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "signal.closed":
            return `${t("Closed")} ${item.position.toUpperCase()} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "signal.scheduled":
            return `${t("Scheduled")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "signal.cancelled":
            return `${t("Cancelled")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "partial_profit.available":
            return `${t("Partial profit available")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "partial_profit.commit":
            return `${t("Profit fixed")} ${item.percentToClose}% ${item.symbol}`;
        case "partial_loss.available":
            return `${t("Partial loss available")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "partial_loss.commit":
            return `${t("Loss fixed")} ${item.percentToClose}% ${item.symbol}`;
        case "breakeven.available":
            return `${t("Breakeven available")} ${item.symbol}`;
        case "breakeven.commit":
            return `${t("Breakeven set")} ${item.symbol}`;
        case "activate_scheduled.commit":
            return `${t("Activated")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "average_buy.commit":
            return `${t("Average buy")} ${item.symbol}`;
        case "dividend.commit":
            return `${t("Dividend")} ${
                item.accrualType === "asset" ? item.amount : `${item.amount.toFixed(getPriceScale(item.amount))}${t("$")}`
            } ${item.symbol}`;
        case "trailing_stop.commit":
            return `${t("Trailing stop")} ${item.symbol}`;
        case "trailing_take.commit":
            return `${t("Trailing take")} ${item.symbol}`;
        case "order_sync.open":
            return `${t(item.orderType === "schedule" ? "Order sync placed" : "Order sync open")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "order_sync.close":
            return `${t("Order sync close")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "order_sync.check":
            return `${t("Order sync check")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "order_fill.open":
            return `${t("Order open fill")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "order_fill.close":
            return `${t("Order close fill")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "order_reject.open":
            return `${t("Order open rejected")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "order_reject.close":
            return `${t("Order close rejected")} ${item.symbol}`;
        case "order_continue.check":
            return `${t("Order continue")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "order_stop.check":
            return `${t("Order stop")} ${item.symbol}`;
        case "cancel_scheduled.commit":
            return `${t("Cancel scheduled")} ${item.symbol}`;
        case "close_pending.commit":
            return `${t("Close pending")} ${item.symbol}`;
        case "risk.rejection":
            return `${t("Rejected")} ${item.position.toUpperCase()} ${item.symbol}`;
        case "error.info":
            return `${t("Error")}: ${item.message}`;
        case "error.validation":
            return `${t("Validation")}: ${item.message}`;
        case "error.critical":
            return `${t("Critical")}: ${item.message}`;
        case "signal.info":
            return `${t("Signal info")} ${item.symbol} (${pnl(item.pnlPercentage)})`;
        case "strategy.pause":
            return `${t(item.paused ? "Trading paused" : "Trading resumed")} ${item.symbol}`;
        default:
            return `${t("Unknown")} ${(item as { type: string }).type}`;
    }
};

/** Short human label of a type for chips and filters */
export const getNotificationTypeLabel = (type: NotificationModel["type"]): string => {
    switch (type) {
        case "signal.opened":
            return t("Signal opened");
        case "signal.closed":
            return t("Signal closed");
        case "signal.scheduled":
            return t("Signal scheduled");
        case "signal.cancelled":
            return t("Signal cancelled");
        case "partial_profit.available":
            return t("Partial profit available");
        case "partial_profit.commit":
            return t("Partial profit commit");
        case "partial_loss.available":
            return t("Partial loss available");
        case "partial_loss.commit":
            return t("Partial loss commit");
        case "breakeven.available":
            return t("Breakeven available");
        case "breakeven.commit":
            return t("Breakeven commit");
        case "activate_scheduled.commit":
            return t("Activated scheduled");
        case "average_buy.commit":
            return t("Average buy");
        case "dividend.commit":
            return t("Dividend");
        case "trailing_stop.commit":
            return t("Trailing stop");
        case "trailing_take.commit":
            return t("Trailing take");
        case "order_sync.open":
            return t("Order Sync Open");
        case "order_sync.close":
            return t("Order sync close");
        case "order_sync.check":
            return t("Order sync check");
        case "order_fill.open":
            return t("Order open fill");
        case "order_fill.close":
            return t("Order close fill");
        case "order_reject.open":
            return t("Order open rejected");
        case "order_reject.close":
            return t("Order close rejected");
        case "order_continue.check":
            return t("Order continue");
        case "order_stop.check":
            return t("Order stop");
        case "cancel_scheduled.commit":
            return t("Cancel scheduled");
        case "close_pending.commit":
            return t("Close pending");
        case "risk.rejection":
            return t("Risk rejection");
        case "error.info":
            return t("Info error");
        case "error.validation":
            return t("Validation error");
        case "error.critical":
            return t("Critical error");
        case "signal.info":
            return t("Signal info");
        case "strategy.pause":
            return t("Strategy pause");
        default:
            return String(type);
    }
};

/** "Signals" tab of the bell: signal and order events only */
export const isSignalNotification = (item: NotificationModel) =>
    item.type.startsWith("signal.") ||
    item.type.startsWith("order_sync.") ||
    item.type.startsWith("order_fill.") ||
    item.type.startsWith("order_reject.") ||
    item.type.startsWith("order_continue.") ||
    item.type.startsWith("order_stop.");

/** Events carry the dataset they belong to; events without the flag (errors, pauses) show in both */
export const isOfDataset = (item: NotificationModel, mode: "backtest" | "live"): boolean =>
    "backtest" in item && typeof item.backtest === "boolean" ? item.backtest === (mode === "backtest") : true;

export const getNotificationTimestamp = (item: NotificationModel): number | null =>
    "timestamp" in item && typeof item.timestamp === "number" ? item.timestamp : null;

export const getNotificationStrategy = (item: NotificationModel): string | null =>
    "strategyName" in item && typeof item.strategyName === "string" ? item.strategyName : null;

/** Card title of the Notifications page: the event without symbol and side */
export const getNotificationLabel = (item: NotificationModel): string => {
    switch (item.type) {
        case "strategy.pause":
            return t(item.paused ? "Trading paused" : "Trading resumed");
        case "order_sync.open":
            return t(item.orderType === "schedule" ? "Order sync placed" : "Order sync open");
        case "order_fill.open":
            return t("Order open fill");
        case "error.info":
        case "error.validation":
        case "error.critical":
            return `${getNotificationTypeLabel(item.type)}: ${item.message}`;
        default:
            return getNotificationTypeLabel(item.type);
    }
};

export type NotificationGroup = "all" | "opened" | "closed" | "scheduled" | "partials" | "risk" | "other";

/** Filter chips of the Notifications page */
export const NOTIFICATION_GROUPS: { key: NotificationGroup; label: string }[] = [
    { key: "all", label: "All" },
    { key: "opened", label: "Opened" },
    { key: "closed", label: "Closed" },
    { key: "scheduled", label: "Scheduled" },
    { key: "partials", label: "Partials" },
    { key: "risk", label: "Risk" },
    { key: "other", label: "Other" },
];

export const getNotificationGroup = (item: NotificationModel): Exclude<NotificationGroup, "all"> => {
    switch (item.type) {
        case "signal.opened":
            return "opened";
        case "signal.closed":
            return "closed";
        case "signal.scheduled":
            return "scheduled";
        case "partial_profit.available":
        case "partial_profit.commit":
        case "partial_loss.available":
        case "partial_loss.commit":
            return "partials";
        case "risk.rejection":
            return "risk";
        default:
            return "other";
    }
};

const numberField = (item: NotificationModel, key: string): number | null => {
    const value = (item as unknown as Record<string, unknown>)[key];
    return typeof value === "number" ? value : null;
};

/** Price facts shown under a notification card when the event carries them */
export const getNotificationFacts = (item: NotificationModel) => ({
    entry: numberField(item, "priceOpen"),
    takeProfit: numberField(item, "priceTakeProfit"),
    stopLoss: numberField(item, "priceStopLoss"),
    price: numberField(item, "currentPrice"),
    pnl: numberField(item, "pnlPercentage"),
});

export const getNotificationPosition = (item: NotificationModel): string | null =>
    "position" in item && typeof item.position === "string" ? item.position : null;

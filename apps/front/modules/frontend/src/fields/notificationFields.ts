import type { NotificationModel } from "backtest-kit";

import type { FieldDescriptor } from "./types";
import { t } from "../i18n";

import signal_opened_fields from "./signal_opened_fields";
import signal_closed_fields from "./signal_closed_fields";
import signal_scheduled_fields from "./signal_scheduled_fields";
import signal_cancelled_fields from "./signal_cancelled_fields";
import signal_notify_fields from "./signal_notify_fields";
import partial_profit_available_fields from "./partial_profit_available_fields";
import partial_profit_commit_fields from "./partial_profit_commit_fields";
import partial_loss_available_fields from "./partial_loss_available_fields";
import partial_loss_commit_fields from "./partial_loss_commit_fields";
import breakeven_available_fields from "./breakeven_available_fields";
import breakeven_commit_fields from "./breakeven_commit_fields";
import average_buy_commit_fields from "./average_buy_commit_fields";
import dividend_commit_fields from "./dividend_commit_fields";
import activate_scheduled_fields from "./activate_scheduled_fields";
import trailing_stop_fields from "./trailing_stop_fields";
import trailing_take_fields from "./trailing_take_fields";
import cancel_scheduled_commit_fields from "./cancel_scheduled_commit_fields";
import close_pending_commit_fields from "./close_pending_commit_fields";
import order_sync_open_fields from "./order_sync_open_fields";
import order_sync_close_fields from "./order_sync_close_fields";
import order_sync_check_fields from "./order_sync_check_fields";
import order_continue_fields from "./order_continue_fields";
import order_stop_fields from "./order_stop_fields";
import order_fill_open_fields from "./order_fill_open_fields";
import order_fill_close_fields from "./order_fill_close_fields";
import order_reject_open_fields from "./order_reject_open_fields";
import order_reject_close_fields from "./order_reject_close_fields";
import risk_fields from "./risk_fields";
import strategy_pause_fields from "./strategy_pause_fields";

type NotificationType = NotificationModel["type"];

interface INotificationView {
    /** Modal title */
    title: string;
    /** Label of the first tab */
    tab: string;
    fields: FieldDescriptor<any>[];
}

/** Error notifications carry only a message */
const error_fields: FieldDescriptor<any>[] = [
    {
        type: "group",
        title: t("General information"),
        fields: [
            { type: "text", name: "type", title: t("Type") },
            { type: "text", name: "message", title: t("Message") },
            { type: "text", name: "timestamp", title: t("Event Time"), compute: (obj) => (obj.timestamp ? new Date(obj.timestamp).toLocaleString() : "") },
        ],
    },
];

/** Field schema and titles of every notification type (the old `use*View` hooks) */
export const NOTIFICATION_VIEWS: Record<NotificationType, INotificationView> = {
    "signal.opened": { title: t("Signal opened details"), tab: t("Signal opened"), fields: signal_opened_fields },
    "signal.closed": { title: t("Signal closed details"), tab: t("Signal closed"), fields: signal_closed_fields },
    "signal.scheduled": { title: t("Signal scheduled details"), tab: t("Signal scheduled"), fields: signal_scheduled_fields },
    "signal.cancelled": { title: t("Signal cancelled details"), tab: t("Signal cancelled"), fields: signal_cancelled_fields },
    "signal.info": { title: t("Signal info details"), tab: t("Signal info"), fields: signal_notify_fields },
    "partial_profit.available": { title: t("Partial profit available details"), tab: t("Partial profit available"), fields: partial_profit_available_fields },
    "partial_profit.commit": { title: t("Partial profit commit details"), tab: t("Partial profit commit"), fields: partial_profit_commit_fields },
    "partial_loss.available": { title: t("Partial loss available details"), tab: t("Partial loss available"), fields: partial_loss_available_fields },
    "partial_loss.commit": { title: t("Partial loss commit details"), tab: t("Partial loss commit"), fields: partial_loss_commit_fields },
    "breakeven.available": { title: t("Breakeven available details"), tab: t("Breakeven available"), fields: breakeven_available_fields },
    "breakeven.commit": { title: t("Breakeven commit details"), tab: t("Breakeven commit"), fields: breakeven_commit_fields },
    "average_buy.commit": { title: t("Average buy details"), tab: t("Average buy"), fields: average_buy_commit_fields },
    "dividend.commit": { title: t("Dividend details"), tab: t("Dividend"), fields: dividend_commit_fields },
    "activate_scheduled.commit": { title: t("Activated scheduled details"), tab: t("Activated scheduled"), fields: activate_scheduled_fields },
    "trailing_stop.commit": { title: t("Trailing stop details"), tab: t("Trailing stop"), fields: trailing_stop_fields },
    "trailing_take.commit": { title: t("Trailing take details"), tab: t("Trailing take"), fields: trailing_take_fields },
    "cancel_scheduled.commit": { title: t("Cancel scheduled details"), tab: t("Cancel scheduled"), fields: cancel_scheduled_commit_fields },
    "close_pending.commit": { title: t("Close pending details"), tab: t("Close pending"), fields: close_pending_commit_fields },
    "order_sync.open": { title: t("Order sync open details"), tab: t("Order sync open"), fields: order_sync_open_fields },
    "order_sync.close": { title: t("Order sync close details"), tab: t("Order sync close"), fields: order_sync_close_fields },
    "order_sync.check": { title: t("Order sync check details"), tab: t("Order sync check"), fields: order_sync_check_fields },
    "order_continue.check": { title: t("Order continue details"), tab: t("Order continue"), fields: order_continue_fields },
    "order_stop.check": { title: t("Order stop details"), tab: t("Order stop"), fields: order_stop_fields },
    "order_fill.open": { title: t("Order open fill details"), tab: t("Order open fill"), fields: order_fill_open_fields },
    "order_fill.close": { title: t("Order close fill details"), tab: t("Order close fill"), fields: order_fill_close_fields },
    "order_reject.open": { title: t("Order open rejected details"), tab: t("Order open rejected"), fields: order_reject_open_fields },
    "order_reject.close": { title: t("Order close rejected details"), tab: t("Order close rejected"), fields: order_reject_close_fields },
    "risk.rejection": { title: t("Risk rejection details"), tab: t("Risk rejection"), fields: risk_fields },
    "strategy.pause": { title: t("Strategy pause details"), tab: t("Strategy pause"), fields: strategy_pause_fields },
    "error.info": { title: t("Info error details"), tab: t("Info error"), fields: error_fields },
    "error.validation": { title: t("Validation error details"), tab: t("Validation error"), fields: error_fields },
    "error.critical": { title: t("Critical error details"), tab: t("Critical error"), fields: error_fields },
};

export const notificationViewOf = (type: string): INotificationView =>
    NOTIFICATION_VIEWS[type as NotificationType] || { title: t("Notification details"), tab: t("Details"), fields: error_fields };

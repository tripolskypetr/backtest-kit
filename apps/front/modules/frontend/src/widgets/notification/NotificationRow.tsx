import type { NotificationModel } from "backtest-kit";
import dayjs from "dayjs";

import { ChevronRightIcon } from "../../app/icons";
import {
    getNotificationColor,
    getNotificationIcon,
    getNotificationStrategy,
    getNotificationTimestamp,
    getNotificationTitle,
} from "./notificationMeta";

interface INotificationRowProps {
    item: NotificationModel;
    onClick: (item: NotificationModel) => void;
}

/** One row of the bell popover / sheet: icon tile, title, `HH:mm DD.MM.YYYY · strategy`, chevron */
export const NotificationRow = ({ item, onClick }: INotificationRowProps) => {
    const timestamp = getNotificationTimestamp(item);
    const strategy = getNotificationStrategy(item);
    return (
        <button
            type="button"
            onClick={() => onClick(item)}
            style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 14px",
                minHeight: 56,
                width: "100%",
                textAlign: "left",
                background: "transparent",
                border: 0,
                borderBottom: "1px solid var(--border-row)",
                color: "var(--text)",
                cursor: "pointer",
                fontFamily: "inherit",
            }}
        >
            <span
                style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: "var(--raised)",
                    color: getNotificationColor(item),
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flex: "0 0 34px",
                }}
            >
                {getNotificationIcon(item)}
            </span>
            <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {getNotificationTitle(item)}
                </span>
                <span className="mono" style={{ fontSize: 11.5, color: "var(--text-3)" }}>
                    {timestamp ? dayjs(timestamp).format("HH:mm DD.MM.YYYY") : "—"}
                    {strategy ? ` · ${strategy}` : ""}
                </span>
            </span>
            <span style={{ color: "var(--text-4)", display: "inline-flex" }}>
                <ChevronRightIcon />
            </span>
        </button>
    );
};

export default NotificationRow;

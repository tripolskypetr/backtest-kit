import { useEffect, useState } from "react";
import type { NotificationModel } from "backtest-kit";

import ioc from "../lib";
import { t } from "../i18n";
import { useAsync } from "../hooks/useAsync";
import { useIsMobile } from "./useIsMobile";
import { CloseIcon, ListIcon, RefreshIcon, TrendIcon } from "./icons";
import { IconButton } from "../widgets/common/IconButton";
import { Spinner } from "../widgets/common/Spinner";
import { Empty } from "../widgets/common/Empty";
import { ErrorView } from "../widgets/common/ErrorView";
import { NotificationRow } from "../widgets/notification/NotificationRow";
import { isOfDataset, isSignalNotification } from "../widgets/notification/notificationMeta";
import { VirtualList } from "../widgets/common/VirtualList";
import { useMode } from "./useMode";

interface INotificationsOverlayProps {
    open: boolean;
    onClose: () => void;
}

type Tab = "all" | "signals";

const PANEL_STYLE: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    background: "var(--panel-2)",
    border: "1px solid var(--border-3)",
    boxShadow: "0 24px 80px rgba(0, 0, 0, 0.6)",
    overflow: "hidden",
};

/**
 * The bell: `view/notification_list` as a 420px popover under the header on
 * desktop and a bottom sheet on mobile. A row opens the notification details
 * modal; "All notifications" leads to the page.
 */
export const NotificationsOverlay = ({ open, onClose }: INotificationsOverlayProps) => {
    const isMobile = useIsMobile();
    const mode = useMode();
    const [tab, setTab] = useState<Tab>("all");
    const { data, loading, error, reload } = useAsync<NotificationModel[]>(
        () => (open ? ioc.notificationViewService.getList() : Promise.resolve([])),
        [open],
    );

    useEffect(() => {
        if (!open) {
            setTab("all");
        }
    }, [open]);

    useEffect(() => {
        if (!open) {
            return;
        }
        const handler = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [open, onClose]);

    if (!open) {
        return null;
    }

    const items = (data || []).filter((item) => isOfDataset(item, mode) && (tab === "all" || isSignalNotification(item)));

    const handlePick = (item: NotificationModel) => {
        onClose();
        ioc.modalService.pickNotification(item.id);
    };

    const handleAll = () => {
        onClose();
        ioc.routerService.push("/notifications");
    };

    const list = items.length ? (
        <VirtualList items={items} itemKey={(item) => item.id} estimateSize={60} renderItem={(item) => <NotificationRow item={item} onClick={handlePick} />} />
    ) : (
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column" }}>
            {loading && !data?.length && <Spinner fill />}
            {error && (
                <div style={{ padding: 14 }}>
                    <ErrorView error={error} onRetry={() => void reload()} />
                </div>
            )}
            {!loading && !error && <Empty>{t("No notifications")}</Empty>}
        </div>
    );

    if (isMobile) {
        return (
            <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", zIndex: 60 }} onClick={onClose}>
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={t("Notifications")}
                    onClick={(event) => event.stopPropagation()}
                    style={{
                        ...PANEL_STYLE,
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        top: 120,
                        borderBottom: 0,
                        borderRadius: "18px 18px 0 0",
                        boxShadow: "0 -16px 60px rgba(0, 0, 0, 0.55)",
                    }}
                >
                    <div style={{ display: "flex", justifyContent: "center", paddingTop: 8 }}>
                        <span style={{ width: 40, height: 4, borderRadius: 2, background: "var(--border-3)" }} />
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px 8px 16px", borderBottom: "1px solid var(--border)" }}>
                        <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>{t("Notifications")}</span>
                        <IconButton label={t("Close")} ghost onClick={onClose}>
                            <CloseIcon />
                        </IconButton>
                    </div>
                    {list}
                    <div style={{ display: "flex", gap: 8, padding: "12px 16px 20px", borderTop: "1px solid var(--border)" }}>
                        <button className="btn" type="button" style={{ flex: 1, justifyContent: "center" }} onClick={handleAll}>
                            {t("Open all notifications")}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", zIndex: 60 }} onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={t("Notifications")}
                onClick={(event) => event.stopPropagation()}
                style={{
                    ...PANEL_STYLE,
                    position: "absolute",
                    top: 66,
                    right: 24,
                    width: 420,
                    maxHeight: "calc(100vh - 90px)",
                    borderRadius: 14,
                }}
            >
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px 0", borderBottom: "1px solid var(--border)" }}>
                    <span style={{ fontSize: 14, fontWeight: 700, paddingBottom: 12 }}>{t("Notifications")}</span>
                    <span style={{ flex: 1 }} />
                    <div role="tablist" style={{ display: "flex", gap: 12 }}>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "all"}
                            className={`tab${tab === "all" ? " on" : ""}`}
                            style={{ padding: "0 6px" }}
                            onClick={() => setTab("all")}
                        >
                            <ListIcon />
                            {t("All")}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "signals"}
                            className={`tab${tab === "signals" ? " on" : ""}`}
                            style={{ padding: "0 6px" }}
                            onClick={() => setTab("signals")}
                        >
                            <TrendIcon />
                            {t("Signals")}
                        </button>
                    </div>
                </div>
                {list}
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderTop: "1px solid var(--border)" }}>
                    <button className="btn" type="button" style={{ flex: 1, justifyContent: "center" }} onClick={handleAll}>
                        {t("All notifications")}
                    </button>
                    <IconButton label={t("Refresh")} onClick={() => void reload()}>
                        <RefreshIcon />
                    </IconButton>
                    <IconButton label={t("Close")} onClick={onClose}>
                        <CloseIcon />
                    </IconButton>
                </div>
            </div>
        </div>
    );
};

export default NotificationsOverlay;

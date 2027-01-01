import { useEffect, useMemo, useRef, useState } from "react";
import type { NotificationModel } from "backtest-kit";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { RefreshIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { NotificationCard } from "../../widgets/notification/NotificationCard";
import { NOTIFICATION_GROUPS, getNotificationGroup, type NotificationGroup } from "../../widgets/notification/notificationMeta";

/** Cards rendered per scroll step */
const PAGE = 20;

/** Notifications: `notification_list` filtered by event type on the client, infinite scroll */
export const NotificationPage = () => {
    usePageCrumbs(t("Notifications"), [t("Main"), t("Notifications")]);
    const isMobile = useIsMobile();
    const { data, loading, error, reload } = useAsync<NotificationModel[]>(() => ioc.notificationViewService.getList());
    const [group, setGroup] = useState<NotificationGroup>("all");
    const [limit, setLimit] = useState(PAGE);
    const sentinelRef = useRef<HTMLDivElement>(null);

    const counts = useMemo(() => {
        const result: Record<NotificationGroup, number> = { all: 0, opened: 0, closed: 0, scheduled: 0, partials: 0, risk: 0, other: 0 };
        for (const item of data || []) {
            result.all += 1;
            result[getNotificationGroup(item)] += 1;
        }
        return result;
    }, [data]);

    const items = useMemo(
        () => (data || []).filter((item) => group === "all" || getNotificationGroup(item) === group),
        [data, group],
    );

    useEffect(() => {
        setLimit(PAGE);
    }, [group, data]);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel || limit >= items.length) {
            return;
        }
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setLimit((value) => Math.min(items.length, value + PAGE));
            }
        });
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [limit, items.length]);

    const visible = items.slice(0, limit);

    const chipStyle = (active: boolean) =>
        active ? { background: "var(--raised)", borderColor: "var(--border-3)", color: "#fff" } : undefined;

    const chips = NOTIFICATION_GROUPS.map((entry) => (
        <button key={entry.key} className="btn" type="button" style={chipStyle(group === entry.key)} onClick={() => setGroup(entry.key)}>
            {t(entry.label)}
            <span className="mono" style={{ color: "var(--text-2)", fontSize: 12 }}>{counts[entry.key]}</span>
        </button>
    ));

    return (
        <div className="page">
            <TabbedPageHead
                title={t("Notifications")}
                subtitle={t("Every event of the signal lifecycle: opens, closes, schedules, partials, risk, dividends")}
                tabs={null}
                actions={
                    <button className="btn p" type="button" onClick={() => void reload()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                        <RefreshIcon />
                        {t("Refresh")}
                    </button>
                }
            />
            {isMobile ? (
                <div className="chips">{chips}</div>
            ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="k" style={{ marginRight: 4 }}>{t("Type")}</span>
                    {chips}
                </div>
            )}
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && (
                <>
                    <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? 8 : 10 }}>
                        {visible.map((item) => (
                            <NotificationCard key={item.id} item={item} onClick={(entry) => ioc.modalService.pickNotification(entry.id)} />
                        ))}
                        {!items.length && <Empty>{t("No notifications")}</Empty>}
                    </div>
                    {items.length > 0 && (
                        <div ref={sentinelRef} style={{ display: "flex", justifyContent: "center", padding: isMobile ? "4px 0" : "4px 0 8px" }}>
                            <span style={{ fontSize: 12.5, color: "var(--text-3)" }}>
                                {limit < items.length ? `${t("Scroll to load more")} · ` : ""}
                                {visible.length} {t("of")} {items.length}
                            </span>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default NotificationPage;

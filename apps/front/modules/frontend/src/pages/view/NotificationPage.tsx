import { useMemo, useState } from "react";
import type { NotificationModel } from "backtest-kit";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { useMode } from "../../app/useMode";
import { RefreshIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { usePagedList } from "../../hooks/usePagedList";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { VirtualList } from "../../widgets/common/VirtualList";
import { NotificationCard } from "../../widgets/notification/NotificationCard";
import { NOTIFICATION_GROUPS, getNotificationGroup, isOfDataset, type NotificationGroup } from "../../widgets/notification/notificationMeta";

/** Rows revealed per page */
const PAGE = 50;

/** Notifications of the header dataset: `notification_list`, type filter, offset pages in a windowed list */
export const NotificationPage = () => {
    usePageCrumbs(t("Notifications"), [t("Main"), t("Notifications")]);
    const isMobile = useIsMobile();
    const mode = useMode();
    const { data, loading, error, reload } = useAsync<NotificationModel[]>(() => ioc.notificationViewService.getList());
    const [group, setGroup] = useState<NotificationGroup>("all");

    const dataset = useMemo(() => (data || []).filter((item) => isOfDataset(item, mode)), [data, mode]);

    const counts = useMemo(() => {
        const result: Record<NotificationGroup, number> = { all: 0, opened: 0, closed: 0, scheduled: 0, partials: 0, risk: 0, other: 0 };
        for (const item of dataset) {
            result.all += 1;
            result[getNotificationGroup(item)] += 1;
        }
        return result;
    }, [dataset]);

    const filtered = useMemo(
        () => dataset.filter((item) => group === "all" || getNotificationGroup(item) === group),
        [dataset, group],
    );

    const { items, total, hasMore, more } = usePagedList(filtered, PAGE);

    const handleRefresh = () => reload();

    const chipStyle = (active: boolean) =>
        active ? { background: "var(--raised)", borderColor: "var(--border-3)", color: "#fff" } : undefined;

    const chips = NOTIFICATION_GROUPS.map((entry) => (
        <button key={entry.key} className="btn" type="button" style={chipStyle(group === entry.key)} onClick={() => setGroup(entry.key)}>
            {t(entry.label)}
            <span className="mono" style={{ color: "var(--text-2)", fontSize: 12 }}>{counts[entry.key]}</span>
        </button>
    ));

    const footer = total > 0 && (
        <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 4px" }}>
            <span style={{ fontSize: 12.5, color: "var(--text-3)" }}>
                {hasMore ? `${t("Scroll to load more")} · ` : ""}
                {items.length} {t("of")} {total}
            </span>
        </div>
    );

    return (
        <div className="page page-fixed">
            <TabbedPageHead
                title={t("Notifications")}
                subtitle={t("Every event of the signal lifecycle: opens, closes, schedules, partials, risk, dividends")}
                tabs={null}
                actions={
                    <button className="btn p" type="button" onClick={() => void handleRefresh()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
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
            {data && !filtered.length && <Empty>{t("No notifications")}</Empty>}
            {data && filtered.length > 0 && (
                <VirtualList
                    items={items}
                    itemKey={(item) => item.id}
                    estimateSize={isMobile ? 150 : 96}
                    gap={isMobile ? 8 : 10}
                    hasMore={hasMore}
                    onEndReached={more}
                    footer={footer}
                    renderItem={(item) => <NotificationCard item={item} onClick={(entry) => ioc.modalService.pickNotification(entry.id)} />}
                />
            )}
        </div>
    );
};

export default NotificationPage;

import { useEffect, useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { DownloadIcon, PrintIcon, RefreshIcon, SlidersIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { useRuntimeInfo } from "../../hooks/useRuntimeInfo";
import { useSymbolMap } from "../../hooks/useSymbolMap";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { IconButton } from "../../widgets/common/IconButton";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { downloadJson } from "../../utils/download";
import { downloadMarkdown } from "../../utils/downloadMarkdown";
import type { IStatusRow } from "../../model/StatusRow.model";
import type { StatusModel } from "../../model/Status.model";
import { StatusList, type IStatusEntry } from "./status/StatusList";
import { StatusDetail } from "./status/StatusDetail";
import { ControlView } from "./status/ControlView";
import { statusMarkdown } from "./status/statusMarkdown";

/**
 * Pending Status: `status_list` grouped by strategy on the left, `status_one`
 * of the selected signal on the right; `/status/:id/control` opens the
 * operator panel of that signal.
 */
export const StatusPage = () => {
    const { id } = useParams();
    const { pathname } = useLocation();
    const isMobile = useIsMobile();
    const isControl = pathname.endsWith("/control");
    const { data: symbolMap } = useSymbolMap();
    const { data: runtime } = useRuntimeInfo();
    // Only the empty-state wording depends on the engine mode: a backtest writes no pending positions.
    // Manual control itself follows the data, like the original UI: any listed position can be controlled.
    const liveEngine = runtime ? !runtime.backtest : false;

    const { data: entries, loading, error, reload } = useAsync<IStatusEntry[]>(async () => {
        const rows = await ioc.statusViewService.getStatusList();
        const details = await Promise.all(rows.map((row) => ioc.statusViewService.getStatusOne(row.id).catch(() => null)));
        return rows.map((row, index) => ({ row, detail: details[index] }));
    });

    const selected = useMemo(() => {
        if (!entries?.length) {
            return null;
        }
        return entries.find((entry) => entry.row.id === id) || entries[0];
    }, [entries, id]);

    // `/status` lands on the first signal so the URL always names the selection
    useEffect(() => {
        if (selected && !id) {
            ioc.routerService.replace(`/status/${selected.row.id}`);
        }
    }, [selected, id]);

    const crumbTitle = selected ? `${selected.row.symbol} (${selected.row.strategyName})` : t("Status");
    usePageCrumbs(
        isControl ? t("Manual Control") : t("Pending Status"),
        isControl ? [t("Main"), t("Status"), crumbTitle, t("Manual Control")] : [t("Main"), t("Status"), crumbTitle],
    );

    if (isControl && selected) {
        return <ControlView row={selected.row} onBack={() => ioc.routerService.push(`/status/${selected.row.id}`)} />;
    }

    const handleSelect = (row: IStatusRow) => ioc.routerService.push(`/status/${row.id}`);

    const handlePrint = async () => {
        if (selected?.detail) {
            await downloadMarkdown(statusMarkdown(selected.detail), `status-${selected.row.symbol}.pdf`);
        }
    };

    const handleDownload = () => {
        if (selected?.detail) {
            downloadJson(selected.detail, `status-${selected.row.symbol}.json`);
        }
    };

    const handleRefresh = async () => {
        await reload();
    };

    const actions = (
        <>
            <button
                className="btn p"
                type="button"
                disabled={!selected}
                onClick={() => selected && ioc.routerService.push(`/status/${selected.row.id}/control`)}
                style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}
            >
                <SlidersIcon />
                {t("Manual control")}
            </button>
            <IconButton label={t("Print")} onClick={() => void handlePrint()} disabled={!selected?.detail}>
                <PrintIcon />
            </IconButton>
            <IconButton label={t("Download JSON")} onClick={handleDownload} disabled={!selected?.detail}>
                <DownloadIcon />
            </IconButton>
            <IconButton label={t("Refresh")} onClick={() => void handleRefresh()}>
                <RefreshIcon />
            </IconButton>
        </>
    );

    const detail = (data: StatusModel | null, row: IStatusRow) =>
        data ? <StatusDetail key={row.id} row={row} data={data} symbolMap={symbolMap} /> : <Empty>{t("No status data")}</Empty>;

    return (
        <div className={`page${isMobile ? "" : " page-fixed"}`}>
            <TabbedPageHead title={t("Pending Status")} subtitle={t("Live positions by strategy · select one to inspect its state")} tabs={null} actions={actions} />
            {loading && !entries && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {entries && (
                isMobile ? (
                    <>
                        <StatusList entries={entries} selectedId={selected?.row.id || null} onSelect={handleSelect} symbolMap={symbolMap} />
                        {selected && detail(selected.detail, selected.row)}
                    </>
                ) : (
                    <div className="page-columns">
                        <StatusList entries={entries} selectedId={selected?.row.id || null} onSelect={handleSelect} symbolMap={symbolMap} />
                        <div className="page-scroll" style={{ flex: "999 1 560px", minWidth: 0 }}>
                            {selected ? detail(selected.detail, selected.row) : <Empty>{liveEngine ? t("No active signals") : t("A backtest has no pending positions")}</Empty>}
                        </div>
                    </div>
                )
            )}
        </div>
    );
};

export default StatusPage;

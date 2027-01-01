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
 * of the selected signal on the right. `/status/control/:symbol` is the
 * operator panel: it needs no position, only a symbol — the `control_*`
 * routes take the symbol and the engine's strategy context as parameters.
 */
export const StatusPage = () => {
    const { id, symbol: symbolParam } = useParams();
    const { pathname } = useLocation();
    const isMobile = useIsMobile();
    const isControl = pathname === "/status/control" || pathname.startsWith("/status/control/");
    const { data: symbolMap } = useSymbolMap();
    const { data: runtime } = useRuntimeInfo();
    // Symbols the live engine runs (`global/live_list`): the only ones the control routes have a target for
    const { data: symbols } = useAsync<string[]>(async () => {
        const runs = await ioc.liveGlobalService.list();
        return Array.from(new Set(runs.map((run) => run.symbol)));
    });
    // Only the empty-state wording depends on the engine mode: a backtest writes no pending positions
    const liveEngine = runtime ? !runtime.backtest : false;

    const { data: entries, loading, error, reload } = useAsync<IStatusEntry[]>(async () => {
        const rows = await ioc.statusViewService.getStatusList();
        const details = await Promise.all(rows.map((row) => ioc.statusViewService.getStatusOne(row.id).catch(() => null)));
        return rows.map((row, index) => ({ row, detail: details[index] }));
    });

    // Exactly the position the URL names; `/status` without an id means the first one
    const selected = useMemo(() => {
        if (!entries?.length) {
            return null;
        }
        if (!id) {
            return entries[0];
        }
        return entries.find((entry) => entry.row.id === id) || null;
    }, [entries, id]);

    // The URL always names the selection: `/status` lands on the first signal, an unknown id goes back to `/status`
    useEffect(() => {
        if (isControl || !entries?.length) {
            return;
        }
        if (!id) {
            ioc.routerService.replace(`/status/${entries[0].row.id}`);
        } else if (!selected) {
            ioc.routerService.replace("/status");
        }
    }, [entries, id, selected, isControl]);

    // The operator panel acts on a live symbol only: the one of the URL or of the selected position when the engine runs it, else the first live one
    const controlSymbol = useMemo(() => {
        if (!symbols) {
            return "";
        }
        const wanted = symbolParam || selected?.row.symbol;
        return wanted && symbols.includes(wanted) ? wanted : symbols[0] || "";
    }, [symbols, symbolParam, selected]);

    useEffect(() => {
        if (isControl && controlSymbol && symbolParam !== controlSymbol) {
            ioc.routerService.replace(`/status/control/${controlSymbol}`);
        }
    }, [isControl, symbolParam, controlSymbol]);

    const crumbTitle = selected ? `${selected.row.symbol} (${selected.row.strategyName})` : t("Status");
    usePageCrumbs(
        isControl ? t("Manual Control") : t("Pending Status"),
        isControl ? [t("Main"), t("Status"), controlSymbol || "—", t("Manual Control")] : [t("Main"), t("Status"), crumbTitle],
    );

    if (isControl) {
        if (!runtime || !symbols) {
            return <Spinner fill />;
        }
        if (!controlSymbol) {
            return (
                <div className="page">
                    <TabbedPageHead title={t("Manual Control")} subtitle={t("The engine runs no live symbols, so there is nothing to control")} tabs={null} actions={null} />
                    <Empty>{liveEngine ? t("No live symbols") : t("A backtest has no live symbols")}</Empty>
                </div>
            );
        }
        return (
            <ControlView
                key={controlSymbol}
                symbol={controlSymbol}
                strategyName={runtime.context.strategyName}
                exchangeName={runtime.context.exchangeName}
                symbols={symbols}
                symbolMap={symbolMap}
                onSymbol={(next) => ioc.routerService.replace(`/status/control/${next}`)}
                onBack={() => {
                    // A commit may have changed the positions while the panel was open
                    void reload();
                    ioc.routerService.push(selected ? `/status/${selected.row.id}` : "/status");
                }}
            />
        );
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
                onClick={() => ioc.routerService.push(selected ? `/status/control/${selected.row.symbol}` : "/status/control")}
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
        data ? <StatusDetail key={row.id} row={row} data={data} symbolMap={symbolMap} /> : <Empty>{`${row.symbol} · ${row.strategyName}: ${t("no open position — the run is waiting for a signal")}`}</Empty>;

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
                            {selected ? detail(selected.detail, selected.row) : <Empty>{liveEngine ? t("No active signals — open one from Manual control") : t("A backtest has no pending positions")}</Empty>}
                        </div>
                    </div>
                )
            )}
        </div>
    );
};

export default StatusPage;

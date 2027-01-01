import { useEffect, useMemo, useState } from "react";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { useMode } from "../../app/useMode";
import { ChevronRightIcon, CodeIcon, FileTextIcon, PrintIcon, RefreshIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { useSymbolMap } from "../../hooks/useSymbolMap";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { IconButton } from "../../widgets/common/IconButton";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { Chip, type ChipTone } from "../../widgets/common/Chip";
import { SymbolCell } from "../../widgets/common/SymbolCell";
import { ReportTabs } from "../../widgets/report/ReportTabs";
import { ReportContent } from "../../widgets/report/ReportContent";
import { fetchReportBundle, fetchReportData, reportContextOf, reportFileName, reportKindsOf, type ReportBundle, type ReportKind } from "../../widgets/report/reportKinds";
import { downloadJson, downloadText } from "../../utils/download";
import { downloadMarkdown } from "../../utils/downloadMarkdown";
import type { IRunRow } from "../../model/Run.model";

const STATUS_TONE: Record<string, ChipTone> = {
    done: "profit",
    running: "long",
    pending: "warn",
    idle: "muted",
    error: "loss",
    failed: "loss",
};

/** Markdown Reports: runs of the header mode on the left, the reports of the selected run on the right */
export const ReportPage = () => {
    const isMobile = useIsMobile();
    const mode = useMode();
    const backtest = mode === "backtest";
    const { data: symbolMap } = useSymbolMap();
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [kind, setKind] = useState<ReportKind | null>(null);

    const { data: runs, loading, error, reload } = useAsync<IRunRow[]>(
        () => (backtest ? ioc.backtestGlobalService.list() : ioc.liveGlobalService.list()),
        [mode],
    );

    const selected = useMemo(() => {
        if (!runs?.length) {
            return null;
        }
        return runs.find((run) => run.id === selectedId) || runs[0];
    }, [runs, selectedId]);

    const context = useMemo(() => (selected ? reportContextOf(selected, backtest) : null), [selected, backtest]);
    const kinds = useMemo(() => (context ? reportKindsOf(context) : []), [context]);
    const currentKind: ReportKind = kind && kinds.includes(kind) ? kind : kinds[0];

    const { data: bundle, loading: bundleLoading, error: bundleError, reload: reloadBundle } = useAsync<ReportBundle | null>(
        () => (context ? fetchReportBundle(context) : Promise.resolve(null)),
        [context],
    );

    useEffect(() => {
        setKind(null);
    }, [selected?.id]);

    usePageCrumbs(t("Markdown Reports"), isMobile ? [t("Main"), t("Reports")] : [t("Main"), t("Markdown Report"), selected ? `${selected.symbol}:${selected.strategyName}` : "—"]);

    const markdown = bundle && currentKind && bundle[currentKind] && "markdown" in bundle[currentKind]! ? (bundle[currentKind] as { markdown: string }).markdown : "";

    const handleMarkdown = () => context && markdown && downloadText(markdown, reportFileName(currentKind, context, "md"));
    const handlePdf = () => context && markdown && downloadMarkdown(markdown, reportFileName(currentKind, context, "pdf"));
    const handleJson = async () => {
        if (!context) {
            return;
        }
        downloadJson(await fetchReportData(currentKind, context), reportFileName(currentKind, context, "json"));
    };
    const handleRefresh = async () => {
        await reload();
        await reloadBundle();
    };

    const actions = isMobile ? (
        <>
            <IconButton label={t("Markdown")} onClick={handleMarkdown} disabled={!markdown}><FileTextIcon /></IconButton>
            <IconButton label={t("PDF")} onClick={() => void handlePdf()} disabled={!markdown}><PrintIcon /></IconButton>
            <IconButton label={t("JSON")} onClick={() => void handleJson()} disabled={!context}><CodeIcon /></IconButton>
            <button className="btn p" type="button" onClick={() => void handleRefresh()} style={{ flex: 1, justifyContent: "center" }}><RefreshIcon />{t("Refresh")}</button>
        </>
    ) : (
        <>
            <button className="btn" type="button" onClick={handleMarkdown} disabled={!markdown}><FileTextIcon />{t("Markdown")}</button>
            <button className="btn" type="button" onClick={() => void handlePdf()} disabled={!markdown}><PrintIcon />{t("PDF")}</button>
            <button className="btn" type="button" onClick={() => void handleJson()} disabled={!context}><CodeIcon />{t("JSON")}</button>
            <button className="btn p" type="button" onClick={() => void handleRefresh()}><RefreshIcon />{t("Refresh")}</button>
        </>
    );

    const groups = useMemo(() => {
        const map = new Map<string, IRunRow[]>();
        for (const run of runs || []) {
            const list = map.get(run.strategyName) || [];
            list.push(run);
            map.set(run.strategyName, list);
        }
        return Array.from(map.entries());
    }, [runs]);

    const openModal = (run: IRunRow) => {
        setSelectedId(run.id);
        ioc.modalService.pickReport(reportContextOf(run, backtest));
    };

    const runsTitle = backtest ? t("Backtest runs") : t("Live runs");

    const renderRow = (run: IRunRow) => {
        const active = selected?.id === run.id;
        return (
            <button
                key={run.id}
                type="button"
                onClick={() => openModal(run)}
                style={isMobile
                    ? { display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", minHeight: 52, color: "var(--text)", background: "transparent", border: 0, borderBottom: "1px solid var(--border-row)", cursor: "pointer", textAlign: "left", fontFamily: "inherit", width: "100%", minWidth: 0 }
                    : { display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", minHeight: 44, color: "var(--text)", background: active ? "var(--raised)" : "transparent", borderRadius: 8, margin: "0 6px", border: 0, cursor: "pointer", textAlign: "left", fontFamily: "inherit", width: "calc(100% - 12px)", minWidth: 0 }}
            >
                <span style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                    <SymbolCell symbol={run.symbol} meta={symbolMap?.[run.symbol]} iconOnly />
                    <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
                        <span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{symbolMap?.[run.symbol]?.displayName || run.symbol}</span>
                        <span className="mono" title={run.frameName || undefined} style={{ fontSize: 11, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{run.symbol}{!isMobile && run.frameName ? ` · ${run.frameName}` : ""}</span>
                    </span>
                </span>
                <span style={{ flex: "0 0 auto", display: "inline-flex" }}><Chip tone={STATUS_TONE[run.status] || "muted"}>{run.status}</Chip></span>
                {isMobile && <span style={{ color: "var(--text-4)", display: "inline-flex" }}><ChevronRightIcon /></span>}
            </button>
        );
    };

    const report = context && (
        <>
            {bundleLoading && !bundle && <Spinner fill />}
            {bundleError && <div style={{ padding: 16 }}><ErrorView error={bundleError} onRetry={() => void reloadBundle()} /></div>}
            {bundle && <ReportContent bundle={bundle} kind={currentKind} fileName={reportFileName(currentKind, context, "pdf")} compact={isMobile} plain />}
        </>
    );

    if (isMobile) {
        return (
            <div className="page">
                <TabbedPageHead title={t("Markdown Reports")} subtitle={t("Strategy-performance reports rendered from the engine's markdown")} tabs={null} actions={actions} />
                {loading && !runs && <Spinner fill />}
                {error && <ErrorView error={error} onRetry={() => void reload()} />}
                {runs && (
                    <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{runsTitle}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{groups.map(([strategy, list]) => `${strategy} · ${list.length}`).join(" · ")}</span>
                        </div>
                        {runs.length ? runs.map(renderRow) : <Empty>{t("No runs")}</Empty>}
                    </div>
                )}
                {context && (
                    <>
                        <ReportTabs kinds={kinds} value={currentKind} onChange={setKind} />
                        <div className="card" style={{ overflow: "hidden" }}>{report}</div>
                    </>
                )}
            </div>
        );
    }

    return (
        <div className="page page-fixed">
            <TabbedPageHead title={t("Markdown Reports")} subtitle={t("Strategy-performance reports rendered from the engine's markdown")} tabs={null} actions={actions} />
            {loading && !runs && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {runs && (
                <div className="page-columns">
                    <div className="card" style={{ flex: "0 1 300px", minWidth: 260, display: "flex", flexDirection: "column", padding: "6px 0 8px", overflowY: "auto" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 14px 6px" }}>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{runsTitle}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{runs.length}</span>
                        </div>
                        {!runs.length && <Empty>{t("No runs")}</Empty>}
                        {groups.map(([strategy, list]) => (
                            <div key={strategy} style={{ display: "contents" }}>
                                <span className="k" style={{ padding: "10px 14px 6px" }}>{strategy}</span>
                                {list.map(renderRow)}
                            </div>
                        ))}
                    </div>
                    <div className="card" style={{ flex: "999 1 560px", minWidth: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                        {context ? (
                            <>
                                <ReportTabs kinds={kinds} value={currentKind} onChange={setKind} />
                                <div className="page-scroll">{report}</div>
                            </>
                        ) : (
                            <Empty>{t("Select a run")}</Empty>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ReportPage;

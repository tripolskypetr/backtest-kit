import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import type { PerformanceStatisticsModel } from "backtest-kit";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { DownloadIcon, ExternalIcon, RefreshIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Kpi } from "../../widgets/common/Kpi";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { downloadText } from "../../utils/download";
import { formatNumber } from "../../utils/format";
import { CC_CORE_VERSION, CC_PACKAGE_NAME, CC_PACKAGE_REPOSITORY, CC_PACKAGE_VERSION } from "../../config/params";
import type { EnvironmentData } from "../../model/Environment.model";
import type { SetupData } from "../../model/Setup.model";

/** Keys of the setup table shown before "Show all" */
const SETUP_PREVIEW = 14;

const ms = (value: number) => `${formatNumber(value, 2)} ms`;

const hostOf = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** About & Setup: framework info, `performance_data`, `environment_data` and the resolved `setup_data` */
export const AboutPage = () => {
    const { pathname } = useLocation();
    const isMobile = useIsMobile();
    const isSetup = pathname.endsWith("/setup");
    usePageCrumbs(t("About & Setup"), isMobile ? [t("Main"), t("About")] : [t("Dashboard"), isSetup ? t("Setup") : t("Performance")]);
    const [showAll, setShowAll] = useState(isSetup);

    const { data, loading, error, reload } = useAsync<{ performance: PerformanceStatisticsModel; environment: EnvironmentData; setup: SetupData }>(async () => {
        const [performance, environment, setup] = await Promise.all([
            ioc.performanceViewService.getPerformanceData(),
            ioc.environmentViewService.getEnvironmentData(),
            ioc.setupViewService.getSetupData(),
        ]);
        return { performance, environment, setup };
    });

    const handleRefresh = async () => {
        ioc.performanceViewService.getPerformanceData.clear();
        ioc.performanceViewService.getPerformanceReport.clear();
        ioc.environmentViewService.getEnvironmentData.clear();
        ioc.setupViewService.getSetupData.clear();
        await reload();
    };

    const handleReport = async () => downloadText(await ioc.performanceViewService.getPerformanceReport(), "performance-report.md");

    const metrics = useMemo(() => (data ? Object.values(data.performance.metricStats || {}) : []), [data]);
    const setupEntries = useMemo(() => (data ? Object.entries(data.setup.config) : []), [data]);
    const shownSetup = showAll ? setupEntries : setupEntries.slice(0, SETUP_PREVIEW);
    const average = data && data.performance.totalEvents ? data.performance.totalDuration / data.performance.totalEvents : 0;

    const actions = (
        <>
            <button className="btn" type="button" onClick={() => void handleReport()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <DownloadIcon />
                {t("Performance report")}
            </button>
            <button className="btn p" type="button" onClick={() => void handleRefresh()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    const channel = data?.environment.telegram_channel || "";
    const channelUrl = channel ? `https://t.me/${channel.replace(/^@/, "")}` : "";
    const repoLabel = CC_PACKAGE_REPOSITORY.replace(/^https?:\/\/github\.com\//, "");

    const infoRows = data && [
        [t("Channel"), channel ? <a key="ch" href={channelUrl} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", fontWeight: 500 }}>{channel}<ExternalIcon size={14} /></a> : "—"],
        [t("GitHub"), CC_PACKAGE_REPOSITORY ? <a key="gh" href={CC_PACKAGE_REPOSITORY} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", fontWeight: 500 }}>{isMobile ? repoLabel.split("/").pop() : repoLabel}<ExternalIcon size={14} /></a> : "—"],
        [t("Dashboard"), <span key="db" className="mono">{data.environment.wwwroot_host}:{data.environment.wwwroot_port}</span>],
        [t("Charts host"), <span key="qc" className="mono">{data.environment.quickchart_host ? hostOf(data.environment.quickchart_host) : "—"}</span>],
    ];

    const infoCard = data && (
        <div className="card" style={isMobile ? { padding: 16, display: "flex", flexDirection: "column", gap: 12 } : { flex: "0 1 320px", minWidth: 260, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <img src="/logo/logo128.png" alt="" width={isMobile ? 48 : 56} height={isMobile ? 48 : 56} style={{ borderRadius: isMobile ? 12 : 14 }} />
                <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                    <span style={{ fontWeight: 700, fontSize: isMobile ? 16 : 18, letterSpacing: "-0.01em" }}>{t("Backtest Kit")}</span>
                    <span className="mono" style={{ fontSize: isMobile ? 11 : 11.5, color: "var(--text-3)", marginTop: 4 }}>
                        backtest-kit {CC_CORE_VERSION} · {CC_PACKAGE_NAME} {CC_PACKAGE_VERSION}
                    </span>
                </span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-2)", lineHeight: 1.5 }}>
                {t("Trading engine for Node.js: backtest, paper and live from the same code. MIT license.")}
            </p>
            <div style={{ display: "flex", flexDirection: "column", fontSize: 13 }}>
                {infoRows!.map(([label, value], index) => (
                    <div key={String(label)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: isMobile ? "9px 0" : "10px 0", borderBottom: index < infoRows!.length - 1 ? "1px solid var(--border)" : 0 }}>
                        <span style={{ color: "var(--text-3)" }}>{label}</span>
                        <span style={{ textAlign: "right" }}>{value}</span>
                    </div>
                ))}
            </div>
        </div>
    );

    const kpis = data && (
        <div style={isMobile ? { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } : { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 12 }}>
            <Kpi label={isMobile ? t("Events") : t("Total events")} value={formatNumber(data.performance.totalEvents, 0)} size={isMobile ? 18 : 26} detail={isMobile ? data.performance.strategyName : `${t("Strategy")} ${data.performance.strategyName}`} />
            <Kpi label={t("Total time")} value={`${formatNumber(data.performance.totalDuration, 0)} ms`} size={isMobile ? 18 : 26} detail={isMobile ? t("Whole run") : t("Whole backtest run")} />
            <Kpi label={isMobile ? t("Average") : t("Average time")} value={ms(average)} size={isMobile ? 18 : 26} detail={t("Per event")} />
        </div>
    );

    const performanceCard = data && (
        <div className="card" style={{ overflow: "hidden" }}>
            <div className="card-head" style={isMobile ? { padding: "12px 14px" } : undefined}>
                <span className="title">{t("Performance by event type")}</span>
                <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{metrics.length} {t("event types")}</span>
            </div>
            {!metrics.length && <Empty>{t("No events")}</Empty>}
            {isMobile ? (
                metrics.map((metric) => (
                    <div key={metric.metricType} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 14px", borderBottom: "1px solid var(--border-row)" }}>
                        <span style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                            <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>{metric.metricType}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-2)" }}>{metric.count} ×</span>
                        </span>
                        <span style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, fontSize: 11 }}>
                            {[[t("Avg"), metric.avgDuration], [t("Median"), metric.median], ["p95", metric.p95], [t("Max"), metric.maxDuration]].map(([label, value]) => (
                                <span key={String(label)} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                                    <span className="dim">{label}</span>
                                    <span className="mono">{ms(Number(value))}</span>
                                </span>
                            ))}
                        </span>
                    </div>
                ))
            ) : (
                <div className="scroll-x">
                    <table className="t" style={{ minWidth: 640 }}>
                        <thead>
                            <tr>
                                <th style={{ width: "28%" }}>{t("Metric")}</th>
                                <th style={{ width: "12%" }}>{t("Count")}</th>
                                <th style={{ width: "15%" }}>{t("Avg")}</th>
                                <th style={{ width: "15%" }}>{t("Median")}</th>
                                <th style={{ width: "15%" }}>p95</th>
                                <th style={{ width: "15%" }}>{t("Max")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {metrics.map((metric) => (
                                <tr key={metric.metricType}>
                                    <td className="mono">{metric.metricType}</td>
                                    <td className="mono">{metric.count}</td>
                                    <td className="mono">{ms(metric.avgDuration)}</td>
                                    <td className="mono">{ms(metric.median)}</td>
                                    <td className="mono">{ms(metric.p95)}</td>
                                    <td className="mono">{ms(metric.maxDuration)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );

    const setupCard = data && (
        <div className="card" style={{ overflow: "hidden" }}>
            <div className="card-head" style={{ flexWrap: "wrap", justifyContent: "flex-start", ...(isMobile ? { padding: "12px 14px" } : {}) }}>
                <span className="title">{t("Setup")}</span>
                <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>
                    {t("resolved config")} · {t("showing")} {shownSetup.length} {t("of")} {setupEntries.length} {t("keys")}
                </span>
                {!isMobile && (
                    <>
                        <span style={{ flex: 1 }} />
                        <button className="btn" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? t("Show less") : t("Show all")}</button>
                    </>
                )}
            </div>
            {isMobile ? (
                <>
                    {shownSetup.map(([key, value]) => (
                        <div key={key} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 14px", borderBottom: "1px solid var(--border-row)" }}>
                            <span className="mono" style={{ fontSize: 11.5, color: "var(--text-2)", wordBreak: "break-all" }}>{key}</span>
                            <span className="mono" style={{ fontSize: 13 }}>{String(value)}</span>
                        </div>
                    ))}
                    <button type="button" onClick={() => setShowAll((value) => !value)} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, fontSize: 12.5, fontWeight: 500, color: "var(--accent)", background: "transparent", border: 0, cursor: "pointer", fontFamily: "inherit", width: "100%" }}>
                        {showAll ? t("Show less") : `${t("Show all")} ${setupEntries.length} ${t("keys")}`}
                    </button>
                </>
            ) : (
                <div className="scroll-x">
                    <table className="t" style={{ minWidth: 560 }}>
                        <thead>
                            <tr>
                                <th style={{ width: "60%" }}>{t("Key")}</th>
                                <th style={{ width: "40%" }}>{t("Value")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {shownSetup.map(([key, value]) => (
                                <tr key={key}>
                                    <td className="mono">{key}</td>
                                    <td className="mono muted">{String(value)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );

    return (
        <div className="page">
            <TabbedPageHead title={t("About & Setup")} subtitle={t("Framework info, engine performance and the resolved configuration of this instance")} tabs={null} actions={actions} />
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && (isMobile ? (
                <>
                    {infoCard}
                    {kpis}
                    {performanceCard}
                    {setupCard}
                </>
            ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
                    {infoCard}
                    <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
                        {kpis}
                        {performanceCard}
                        {setupCard}
                    </div>
                </div>
            ))}
        </div>
    );
};

export default AboutPage;

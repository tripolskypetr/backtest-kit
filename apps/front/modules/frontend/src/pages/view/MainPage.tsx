import type { HeatmapStatisticsModel } from "backtest-kit";

import ioc from "../../lib";
import { t } from "../../i18n";
import { formatDuration } from "../../utils/formatMinutes";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { useAsync } from "../../hooks/useAsync";
import { useMode } from "../../app/useMode";
import { buildDatasetHeat, buildDatasetStatus } from "../../widgets/status/datasetStatus";
import { useSymbolMap } from "../../hooks/useSymbolMap";
import { AppLink } from "../../app/AppLink";
import { CopyIcon, DownloadIcon, RefreshIcon } from "../../app/icons";
import { PageHead } from "../../widgets/common/PageHead";
import { Kpi, kpiTone } from "../../widgets/common/Kpi";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { SymbolCell } from "../../widgets/common/SymbolCell";
import { SectionCards } from "../../widgets/common/SectionCards";
import { IconButton } from "../../widgets/common/IconButton";
import { statusInfoMarkdown } from "../../widgets/status/statusInfoMarkdown";
import { copyToClipboard } from "../../utils/copyToClipboard";
import { downloadText } from "../../utils/download";
import { formatFixed, formatPercent } from "../../utils/format";
import type { StatusInfoModel } from "../../model/StatusInfo.model";

/** Portfolio Overview › Signals filtered to one symbol */
const signalsOf = (symbol: string) => `/overview/signals?symbol=${encodeURIComponent(symbol)}`;

interface IMainData {
    status: StatusInfoModel;
    heat: HeatmapStatisticsModel;
}

const signed = (value: number | null) => formatPercent(value, 2, true);

/** The engine reports drawdown as a positive magnitude; it reads as a loss */
const drawdown = (value: number | null) => formatPercent(value == null ? null : -Math.abs(value), 2, true);

const HEAT_REPORT_FILE = "heat-report.md";

/** Home: portfolio KPIs and per-symbol table of `status_info`, section cards */
export const MainPage = () => {
    usePageCrumbs(t("Home"), [t("Main")]);
    const isMobile = useIsMobile();
    const mode = useMode();

    const { data, loading, error, reload } = useAsync<IMainData>(async () => {
        const [status, heat] = await Promise.all([
            ioc.statusViewService.getStatusInfo(),
            ioc.heatViewService.getStrategyHeatData(),
        ]);
        if (status.backtest === (mode === "backtest")) {
            return { status, heat };
        }
        // The engine runs in the other mode: the same metrics from this dataset's closed signals
        const rows = mode === "live" ? await ioc.storageViewService.listSignalLive() : await ioc.storageViewService.listSignalBacktest();
        return { status: buildDatasetStatus(rows, status.context, mode === "backtest"), heat: buildDatasetHeat(rows) };
    }, [mode]);
    const { data: symbolMap } = useSymbolMap();

    const handleRefresh = async () => {
        ioc.statusViewService.getStatusInfo.clear();
        ioc.heatViewService.getStrategyHeatData.clear();
        ioc.heatViewService.getStrategyHeatReport.clear();
        await reload();
    };

    const handleCopy = async () => {
        if (!data) {
            return;
        }
        if (await copyToClipboard(statusInfoMarkdown(data.status))) {
            ioc.alertService.notify(t("Copied!"));
        }
    };

    const handleHeatReport = async () => {
        const content = await ioc.heatViewService.getStrategyHeatReport();
        downloadText(content, HEAT_REPORT_FILE);
    };

    const status = data?.status;
    const title = status
        ? `${status.backtest ? t("Backtest") : t("Live")} ${status.context.strategyName}`
        : t("Home");

    const actions = isMobile ? (
        <>
            <button className="btn" type="button" onClick={handleCopy} disabled={!status} style={{ flex: 1, justifyContent: "center" }}>
                <CopyIcon />
                {t("Copy summary")}
            </button>
            <button className="btn" type="button" onClick={handleHeatReport} style={{ flex: 1, justifyContent: "center" }}>
                <DownloadIcon />
                {t("Heat report")}
            </button>
            <IconButton label={t("Refresh")} onClick={() => void handleRefresh()}>
                <RefreshIcon />
            </IconButton>
        </>
    ) : (
        <>
            <button className="btn" type="button" onClick={handleCopy} disabled={!status}>
                <CopyIcon />
                {t("Copy summary")}
            </button>
            <button className="btn" type="button" onClick={handleHeatReport}>
                <DownloadIcon />
                {t("Heat report")}
            </button>
            <button className="btn p" type="button" onClick={() => void handleRefresh()}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    return (
        <div className="page">
            <PageHead
                title={title}
                subtitle={
                    status && (
                        <>
                            <span className="mono tag">{status.context.exchangeName}</span>
                            {status.context.frameName && <span className="mono tag">{status.context.frameName}</span>}
                            <span>
                                {status.symbols.length} {t("symbols")} · {status.portfolioTotalTrades} {t("closed trades")}
                            </span>
                        </>
                    )
                }
                actions={<div className="page-actions" style={isMobile ? { display: "flex", gap: 8, flexWrap: "nowrap" } : undefined}>{actions}</div>}
            />

            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}

            {status && (
                <>
                    <div className="kpi-grid">
                        <Kpi
                            label={t("Total PNL")}
                            value={signed(status.portfolioTotalPnl)}
                            tone={kpiTone(status.portfolioTotalPnl)}
                            detail={`${status.portfolioTotalTrades} ${t("closed trades")}`}
                        />
                        <Kpi
                            label={t("Sharpe ratio")}
                            value={formatFixed(status.portfolioSharpeRatio)}
                            detail={`${t("Annualized")} ${formatFixed(status.portfolioAnnualizedSharpeRatio)}`}
                        />
                        <Kpi
                            label={isMobile ? t("Yearly returns") : t("Expected yearly returns")}
                            value={formatPercent(status.portfolioExpectedYearlyReturns, 1, false)}
                            detail={
                                isMobile
                                    ? `${formatFixed(status.portfolioTradesPerYear, 1)} ${t("trades / year")}`
                                    : `${formatFixed(status.portfolioTradesPerYear, 1)} ${t("trades per year")}`
                            }
                        />
                        <Kpi
                            label={t("Certainty ratio")}
                            value={formatFixed(status.portfolioCertaintyRatio)}
                            detail={`${t("Expectancy")} ${formatFixed(status.portfolioExpectancy)}`}
                        />
                        <Kpi
                            label={t("Max drawdown")}
                            value={signed(status.portfolioMaxDrawdownPnl)}
                            tone={kpiTone(status.portfolioMaxDrawdownPnl)}
                            detail={`${t("Peak profit")} ${signed(status.portfolioPeakProfitPnl)}`}
                        />
                        <Kpi
                            label={`${t("Sortino")} · ${t("Calmar")}`}
                            value={`${formatFixed(status.portfolioSortinoRatio)} · ${formatFixed(status.portfolioCalmarRatio)}`}
                            detail={`${t("Recovery factor")} ${formatFixed(status.portfolioRecoveryFactor)}`}
                        />
                        <Kpi
                            label={t("Avg duration")}
                            value={formatDuration(status.portfolioAvgDuration)}
                            detail={`${t("Wins")} ${formatDuration(status.portfolioAvgWinDuration)} · ${t("losses")} ${formatDuration(status.portfolioAvgLossDuration)}`}
                        />
                        <Kpi
                            label={t("Std deviation")}
                            value={formatFixed(status.portfolioStdDev)}
                            detail={`${t("Median PNL")} ${signed(status.portfolioMedianPnl)}`}
                        />
                    </div>

                    {isMobile ? (
                        <>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Per symbol")}</span>
                                <AppLink to="/heat" style={{ fontSize: 12.5, fontWeight: 500, textDecoration: "none" }}>
                                    {t("Open heatmap")} →
                                </AppLink>
                            </div>
                            {status.symbols.map((row) => (
                                <AppLink key={row.symbol} to={signalsOf(row.symbol)} className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10, color: "inherit", textDecoration: "none" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                        <SymbolCell symbol={row.symbol} meta={symbolMap?.[row.symbol]} />
                                        <span style={{ flex: 1 }} />
                                        <span className={`mono tone-${row.totalPnl != null && row.totalPnl < 0 ? "loss" : "profit"}`} style={{ fontSize: 18, fontWeight: 600 }}>
                                            {signed(row.totalPnl)}
                                        </span>
                                    </div>
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6, fontSize: 11 }}>
                                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span className="dim">{t("Win rate")}</span>
                                            <span className="mono">{formatPercent(row.winRate, 2, false)}</span>
                                        </span>
                                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span className="dim">{t("Profit f.")}</span>
                                            <span className="mono">{formatFixed(row.profitFactor)}</span>
                                        </span>
                                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span className="dim">{t("Sharpe")}</span>
                                            <span className="mono">{formatFixed(row.sharpeRatio)}</span>
                                        </span>
                                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span className="dim">{t("Max DD")}</span>
                                            <span className="mono tone-loss">{drawdown(row.maxDrawdown)}</span>
                                        </span>
                                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span className="dim">{t("Trades")}</span>
                                            <span className="mono">{row.totalTrades}</span>
                                        </span>
                                    </div>
                                </AppLink>
                            ))}
                        </>
                    ) : (
                        <div className="card" style={{ overflow: "hidden" }}>
                            <div className="card-head">
                                <span className="title">{t("Per symbol")}</span>
                                <AppLink to="/heat" style={{ fontSize: 12.5, fontWeight: 500, textDecoration: "none" }}>
                                    {t("Open heatmap")} →
                                </AppLink>
                            </div>
                            <div className="scroll-x">
                                <table className="t" style={{ minWidth: 760 }}>
                                    <thead>
                                        <tr>
                                            <th style={{ width: "22%" }}>{t("Symbol")}</th>
                                            <th style={{ width: "13%" }}>{t("Total PNL")}</th>
                                            <th style={{ width: "13%" }}>{t("Win rate")}</th>
                                            <th style={{ width: "13%" }}>{t("Profit factor")}</th>
                                            <th style={{ width: "13%" }}>{t("Sharpe")}</th>
                                            <th style={{ width: "13%" }}>{t("Max drawdown")}</th>
                                            <th style={{ width: "13%" }}>{t("Trades")}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {status.symbols.map((row) => (
                                            <tr
                                                key={row.symbol}
                                                className="clickable"
                                                tabIndex={0}
                                                onClick={() => ioc.routerService.push(signalsOf(row.symbol))}
                                                onKeyDown={(event) => event.key === "Enter" && ioc.routerService.push(signalsOf(row.symbol))}
                                            >
                                                <td>
                                                    <SymbolCell symbol={row.symbol} meta={symbolMap?.[row.symbol]} />
                                                </td>
                                                <td className={`mono tone-${row.totalPnl != null && row.totalPnl < 0 ? "loss" : "profit"}`} style={{ fontWeight: 600 }}>
                                                    {signed(row.totalPnl)}
                                                </td>
                                                <td className="mono">{formatPercent(row.winRate, 2, false)}</td>
                                                <td className="mono">{formatFixed(row.profitFactor)}</td>
                                                <td className="mono">{formatFixed(row.sharpeRatio)}</td>
                                                <td className="mono tone-loss">{drawdown(row.maxDrawdown)}</td>
                                                <td className="mono">{row.totalTrades}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}

            <SectionCards />
        </div>
    );
};

export default MainPage;

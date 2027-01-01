import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import type { HeatmapStatisticsModel, IRuntimeInfo } from "backtest-kit";
import dayjs from "dayjs";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { AppLink } from "../../app/AppLink";
import { BackIcon, ChevronRightIcon, CodeIcon, FileTextIcon, PrintIcon, RefreshIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { useMode } from "../../app/useMode";
import { buildDatasetHeat } from "../../widgets/status/datasetStatus";
import { useSymbolMap } from "../../hooks/useSymbolMap";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { IconButton } from "../../widgets/common/IconButton";
import { Kpi, kpiTone } from "../../widgets/common/Kpi";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { Chip, type ChipTone } from "../../widgets/common/Chip";
import { SymbolCell } from "../../widgets/common/SymbolCell";

/** Portfolio Overview › Signals filtered to one symbol */
const signalsOf = (symbol: string) => `/overview/signals?symbol=${encodeURIComponent(symbol)}`;
import { BalanceChart } from "../../widgets/chart/BalanceChart";
import { downloadJson, downloadText } from "../../utils/download";
import { downloadMarkdown } from "../../utils/downloadMarkdown";
import { formatFixed, formatMoney, formatNumber, formatPercent } from "../../utils/format";
import type { IBalanceMeasure, TBudgetHistoryRow } from "../../model/Budget.model";
import { HEAT_METRICS, rankBackground, type HeatRow, rankBackgroundBy, winShare, streakEdge } from "./heat/heatRank";
import { fetchBalanceMeasure } from "./heat/balanceMeasure";

const OPERATIONS_DESKTOP = 6;
const OPERATIONS_MOBILE = 5;

const OPERATION_TONE: Record<string, ChipTone> = {
    reserve: "warn",
    release: "profit",
    reject: "loss",
    deposit: "accent",
    withdraw: "muted",
};

const metricValue = (row: HeatRow, key: keyof HeatRow, format: "percent" | "fixed"): string => {
    const value = row[key];
    if (typeof value !== "number") {
        return "—";
    }
    // The engine reports drawdown as a positive magnitude; it reads as a loss
    const shown = key === "maxDrawdown" && value !== null ? -Math.abs(value) : value;
    return format === "percent" ? formatPercent(shown, 2, key === "totalPnl" || key === "maxDrawdown") : formatFixed(shown);
};

const rowPnl = (row: TBudgetHistoryRow): number | null => ("pnl" in row && typeof row.pnl === "number" ? row.pnl : null);

/** Reject rows carry the requested amount instead of a booked one */
const rowAmount = (row: TBudgetHistoryRow): number => {
    if ("amount" in row && typeof row.amount === "number") {
        return row.amount;
    }
    if ("requested" in row && typeof row.requested === "number") {
        return row.requested;
    }
    return 0;
};

const rowNote = (row: TBudgetHistoryRow): string => {
    if ("note" in row && typeof row.note === "string") {
        return row.note;
    }
    if ("reason" in row && typeof row.reason === "string") {
        return row.reason;
    }
    return "";
};

const rowKey = (row: TBudgetHistoryRow): string => `${row.seq}-${row.timestamp}-${"id" in row ? row.id : row.type}`;

const formatAmount = (value: number): string => formatNumber(value, 0);

/** Heatmap: `heat_data` ranked per metric; Balance tab: `budget_balance` + `budget_history` of the running strategy */
export const HeatPage = () => {
    const { pathname } = useLocation();
    const isMobile = useIsMobile();
    const isBalance = pathname.endsWith("/balance");
    usePageCrumbs(t("Heatmap"), isMobile ? [t("Main"), isBalance ? t("Balance") : t("Heatmap")] : [t("Dashboard"), isBalance ? t("Balance") : t("Heatmap")]);

    const { data: symbolMap } = useSymbolMap();
    const [page, setPage] = useState(0);

    const mode = useMode();
    const { data, loading, error, reload } = useAsync<{ heat: HeatmapStatisticsModel; runtime: IRuntimeInfo; balance: IBalanceMeasure | null }>(async () => {
        const [engineHeat, runtime] = await Promise.all([ioc.heatViewService.getStrategyHeatData(), ioc.runtimeViewService.getRuntimeInfo()]);
        const balance = await fetchBalanceMeasure(runtime);
        if (runtime.backtest === (mode === "backtest")) {
            return { heat: engineHeat, runtime, balance };
        }
        // The engine runs in the other mode: the same metrics from this dataset's closed signals
        const rows = mode === "live" ? await ioc.storageViewService.listSignalLive() : await ioc.storageViewService.listSignalBacktest();
        return { heat: buildDatasetHeat(rows), runtime, balance };
    }, [mode]);

    const handleRefresh = async () => {
        ioc.heatViewService.getStrategyHeatData.clear();
        ioc.heatViewService.getStrategyHeatReport.clear();
        ioc.runtimeViewService.getRuntimeInfo.clear();
        ioc.budgetViewService.getBalance.clear();
        ioc.budgetViewService.getHistory.clear();
        await reload();
    };

    const handleMarkdown = async () => downloadText(await ioc.heatViewService.getStrategyHeatReport(), "heat-report.md");
    const handlePdf = async () => downloadMarkdown(await ioc.heatViewService.getStrategyHeatReport(), "heat-report.pdf");
    const handleJson = async () => downloadJson(await ioc.heatViewService.getStrategyHeatData(), "heat-data.json");

    const rows = useMemo(() => [...(data?.heat.symbols || [])].sort((a, b) => (b.totalPnl ?? -Infinity) - (a.totalPnl ?? -Infinity)), [data]);
    const totals = useMemo(() => {
        const won = rows.reduce((sum, row) => sum + (row.winCount || 0), 0);
        const lost = rows.reduce((sum, row) => sum + (row.lossCount || 0), 0);
        return { won, lost, best: rows[0] || null };
    }, [rows]);

    const modeLabel = mode === "live" ? t("live") : t("backtest");

    const tabs = (
        <div className="tabs" role="tablist" style={isMobile ? undefined : { gap: 20, border: 0, overflow: "visible" }}>
            <AppLink to="/heat" role="tab" aria-selected={!isBalance} className={`tab${!isBalance ? " on" : ""}`}>{t("Heatmap")}</AppLink>
            <AppLink to="/heat/balance" role="tab" aria-selected={isBalance} className={`tab${isBalance ? " on" : ""}`}>{t("Balance")}</AppLink>
        </div>
    );

    const actions = isMobile ? (
        <>
            <IconButton label={t("Markdown")} onClick={() => void handleMarkdown()}><FileTextIcon /></IconButton>
            <IconButton label={t("PDF")} onClick={() => void handlePdf()}><PrintIcon /></IconButton>
            <IconButton label={t("JSON")} onClick={() => void handleJson()}><CodeIcon /></IconButton>
            <button className="btn p" type="button" onClick={() => void handleRefresh()} style={{ flex: 1, justifyContent: "center" }}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    ) : (
        <>
            <button className="btn" type="button" onClick={() => void handleMarkdown()}><FileTextIcon />{t("Markdown")}</button>
            <button className="btn" type="button" onClick={() => void handlePdf()}><PrintIcon />{t("PDF")}</button>
            <button className="btn" type="button" onClick={() => void handleJson()}><CodeIcon />{t("JSON")}</button>
            <button className="btn p" type="button" onClick={() => void handleRefresh()}><RefreshIcon />{t("Refresh")}</button>
        </>
    );

    const renderHeatmap = () => {
        if (!data) {
            return null;
        }
        const { heat } = data;
        const kpis = (
            <div className="kpi-grid">
                <Kpi label={t("Portfolio PNL")} value={formatPercent(heat.portfolioTotalPnl)} tone={kpiTone(heat.portfolioTotalPnl)} detail={`${heat.totalSymbols ?? rows.length} ${t("symbols")}`} />
                <Kpi label={t("Portfolio Sharpe")} value={formatFixed(heat.portfolioSharpeRatio)} detail={t("Across all symbols")} />
                <Kpi label={t("Total trades")} value={heat.portfolioTotalTrades} detail={`${totals.won} ${t("won")} · ${totals.lost} ${t("lost")}`} />
                <Kpi label={t("Best symbol")} value={totals.best?.symbol || "—"} detail={totals.best ? `${formatPercent(totals.best.totalPnl)} · ${t("Sharpe")} ${formatFixed(totals.best.sharpeRatio)}` : "—"} />
            </div>
        );
        if (isMobile) {
            return (
                <>
                    {kpis}
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Metrics by symbol")}</span>
                    {!rows.length && <Empty>{t("No symbols")}</Empty>}
                    {rows.map((row) => (
                        <AppLink key={row.symbol} to={signalsOf(row.symbol)} className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10, color: "inherit", textDecoration: "none" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <SymbolCell symbol={row.symbol} meta={symbolMap?.[row.symbol]} />
                                <span style={{ flex: 1 }} />
                                <span className="mono" style={{ fontSize: 11.5, color: "var(--text-2)" }}>
                                    {row.winCount} / {row.lossCount} · {t("streak")} {row.maxWinStreak} / {row.maxLossStreak} · {row.totalTrades} {t("trades")}
                                </span>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                                {HEAT_METRICS.map((metric) => (
                                    <span key={metric.key} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px", borderRadius: 8, background: rankBackground(rows, row, metric.key) || "var(--panel-3)" }}>
                                        <span style={{ fontSize: 10.5, color: "var(--text-2)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{t(metric.short)}</span>
                                        <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>{metricValue(row, metric.key, metric.format)}</span>
                                    </span>
                                ))}
                            </div>
                        </AppLink>
                    ))}
                </>
            );
        }
        return (
            <>
                {kpis}
                <div className="card" style={{ overflow: "hidden" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Metrics by symbol")}</span>
                        <span style={{ flex: 1 }} />
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--profit)", opacity: 0.5 }} />{t("Better than peers")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--loss)", opacity: 0.5 }} />{t("Worse than peers")}</span>
                    </div>
                    {rows.length ? (
                        <div className="scroll-x">
                            {/* Fixed layout: the column shares hold at any card width, long headers wrap instead of widening the table */}
                            <table className="t" style={{ minWidth: 960, width: "100%", tableLayout: "fixed" }}>
                                <thead>
                                    <tr>
                                        <th style={{ width: "15%" }}>{t("Symbol")}</th>
                                        {HEAT_METRICS.map((metric) => <th key={metric.key} style={{ width: "7%", whiteSpace: "normal" }}>{t(metric.label)}</th>)}
                                        <th style={{ width: "7%", whiteSpace: "normal" }}>{t("Won / lost")}</th>
                                        <th style={{ width: "6%", whiteSpace: "normal" }}>{t("Streaks")}</th>
                                        <th style={{ width: "6%", whiteSpace: "normal" }}>{t("Trades")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => (
                                        <tr
                                            key={row.symbol}
                                            className="clickable"
                                            tabIndex={0}
                                            onClick={() => ioc.routerService.push(signalsOf(row.symbol))}
                                            onKeyDown={(event) => event.key === "Enter" && ioc.routerService.push(signalsOf(row.symbol))}
                                        >
                                            <td><SymbolCell symbol={row.symbol} meta={symbolMap?.[row.symbol]} /></td>
                                            {HEAT_METRICS.map((metric) => (
                                                <td key={metric.key} className="mono" style={{ background: rankBackground(rows, row, metric.key) }}>{metricValue(row, metric.key, metric.format)}</td>
                                            ))}
                                            <td className="mono" style={{ background: rankBackgroundBy(rows, row, winShare) }}>{row.winCount} / {row.lossCount}</td>
                                            <td className="mono" style={{ background: rankBackgroundBy(rows, row, streakEdge) }}>{row.maxWinStreak} / {row.maxLossStreak}</td>
                                            <td className="mono" style={{ background: rankBackgroundBy(rows, row, (entry) => entry.totalTrades) }}>{row.totalTrades}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <Empty>{t("No symbols")}</Empty>
                    )}
                </div>
            </>
        );
    };

    const renderBalance = () => {
        if (!data) {
            return null;
        }
        const balance = data.balance;
        if (!balance) {
            return <Empty>{t("The strategy declared no budget")}</Empty>;
        }
        const pageSize = isMobile ? OPERATIONS_MOBILE : OPERATIONS_DESKTOP;
        const history = [...balance.history].sort((a, b) => b.timestamp - a.timestamp);
        const pageCount = Math.max(1, Math.ceil(history.length / pageSize));
        const current = Math.min(page, pageCount - 1);
        const from = current * pageSize;
        const slice = history.slice(from, from + pageSize);
        const assets = balance.assets.length ? balance.assets.map((asset) => `${formatNumber(asset.amount, 2)} ${asset.asset}`).join(" · ") : "—";
        const header = (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Balance")}</span>
                <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{balance.name} · {dayjs(balance.when).format("DD.MM.YYYY")}</span>
            </div>
        );
        const kpis = (
            <div className="kpi-grid">
                <Kpi label={t("Capital")} value={`${formatAmount(balance.kpi.capital)} $`} size={isMobile ? 22 : undefined} detail={isMobile ? t("Initial + realized PNL") : t("Initial capital plus realized PNL")} />
                <Kpi label={t("Deployed")} value={`${formatAmount(balance.kpi.deployed)} $`} tone="warn" size={isMobile ? 22 : undefined} detail={t("Reserved by open positions")} />
                <Kpi label={t("Free")} value={`${formatAmount(balance.kpi.free)} $`} tone="profit" size={isMobile ? 22 : undefined} detail={t("Available for new reserves")} />
                <Kpi label={t("Assets")} value={assets} size={isMobile ? 22 : undefined} detail={t("Held outside USDT")} />
            </div>
        );
        const legend = (
            <>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}><span style={{ width: isMobile ? 16 : 18, height: 2, background: "var(--accent)" }} />{t("Capital")}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}><span style={{ width: isMobile ? 16 : 18, height: 2, background: "var(--warn)" }} />{t("Deployed")}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}><span style={{ width: isMobile ? 16 : 18, height: 2, background: "var(--profit)" }} />{t("Free")}</span>
            </>
        );
        const pager = history.length > pageSize && (
            <div className="pager">
                <span style={{ fontSize: 12.5, color: "var(--text-2)" }}>{t("Rows")} {from + 1}–{from + slice.length} {t("of")} {history.length}</span>
                <span style={{ flex: 1 }} />
                <button className="ib" type="button" aria-label={t("Previous page")} disabled={current === 0} onClick={() => setPage(current - 1)}><BackIcon /></button>
                <button className="ib" type="button" aria-label={t("Next page")} disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}><ChevronRightIcon /></button>
            </div>
        );
        if (isMobile) {
            return (
                <>
                    {header}
                    {kpis}
                    <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{t("Balance history")}</span></div>
                        {balance.curve.length ? <BalanceChart points={balance.curve} compact /> : <Empty>{t("No operations")}</Empty>}
                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{legend}</div>
                    </div>
                    <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Operations")}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{t("last")} {slice.length} {t("of")} {history.length}</span>
                        </div>
                        {slice.map((row) => {
                            const pnl = rowPnl(row);
                            return (
                                <div key={rowKey(row)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", borderBottom: "1px solid var(--border-row)", fontSize: 12.5 }}>
                                    <Chip tone={OPERATION_TONE[row.type] || "muted"}>{row.type}</Chip>
                                    <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 0 }}>
                                        <span className="mono">{row.symbol || "—"} · {formatAmount(rowAmount(row))}</span>
                                        <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{dayjs(row.timestamp).format("DD.MM HH:mm")}{rowNote(row) ? ` · ${rowNote(row)}` : ""}</span>
                                    </span>
                                    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                                        {pnl != null && <span className={`mono tone-${pnl < 0 ? "loss" : "profit"}`} style={{ fontSize: 11.5 }}>{formatMoney(pnl, 0)}</span>}
                                        <span className="mono" style={{ fontSize: 11, color: "var(--text-2)" }}>{t("free")} {formatAmount(row.balance.free)}</span>
                                    </span>
                                </div>
                            );
                        })}
                        {!history.length && <Empty>{t("No operations")}</Empty>}
                        {pager}
                    </div>
                </>
            );
        }
        return (
            <>
                {header}
                {kpis}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "stretch" }}>
                    <div className="card" style={{ flex: "1 1 380px", minWidth: 0, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Balance history")}</span>
                            <span style={{ flex: 1 }} />
                            {legend}
                        </div>
                        {balance.curve.length ? <BalanceChart points={balance.curve} fill /> : <Empty>{t("No operations")}</Empty>}
                    </div>
                    <div className="card" style={{ flex: "1.4 1 480px", minWidth: 0, overflow: "hidden" }}>
                        <div className="card-head">
                            <span className="title">{t("Operations")}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{t("last")} {slice.length} {t("of")} {history.length}</span>
                        </div>
                        <div className="scroll-x">
                            <table className="t" style={{ minWidth: 560 }}>
                                <thead>
                                    <tr>
                                        <th style={{ width: "14%" }}>{t("Time")}</th>
                                        <th style={{ width: "12%" }}>{t("Type")}</th>
                                        <th style={{ width: "13%" }}>{t("Symbol")}</th>
                                        <th style={{ width: "12%" }}>{t("Amount")}</th>
                                        <th style={{ width: "12%" }}>{t("PNL")}</th>
                                        <th style={{ width: "25%" }}>{t("Note")}</th>
                                        <th style={{ width: "12%" }}>{t("Free after")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {slice.map((row) => {
                                        const pnl = rowPnl(row);
                                        return (
                                            <tr key={rowKey(row)}>
                                                <td className="mono muted" style={{ whiteSpace: "nowrap" }}>{dayjs(row.timestamp).format("DD.MM HH:mm")}</td>
                                                <td><Chip tone={OPERATION_TONE[row.type] || "muted"}>{row.type}</Chip></td>
                                                <td className="mono">{row.symbol || "—"}</td>
                                                <td className="mono" style={{ whiteSpace: "nowrap" }}>{formatAmount(rowAmount(row))}</td>
                                                <td style={{ whiteSpace: "nowrap" }}>{pnl != null && <span className={`mono tone-${pnl < 0 ? "loss" : "profit"}`}>{formatMoney(pnl, 0)}</span>}</td>
                                                <td className="muted" title={rowNote(row)} style={{ whiteSpace: "nowrap", maxWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{rowNote(row)}</td>
                                                <td className="mono">{formatAmount(row.balance.free)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {!history.length && <Empty>{t("No operations")}</Empty>}
                        {pager}
                    </div>
                </div>
            </>
        );
    };

    return (
        <div className="page">
            <TabbedPageHead
                title={t("Heatmap")}
                subtitle={`${t("Performance matrix across every tracked symbol")}${modeLabel ? ` · ${modeLabel}` : ""}`}
                tabs={tabs}
                actions={actions}
            />
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && (isBalance ? renderBalance() : renderHeatmap())}
        </div>
    );
};

export default HeatPage;

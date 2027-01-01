import { useMemo, useState } from "react";
import type { IStorageSignalRow } from "backtest-kit";
import dayjs from "dayjs";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { useMode } from "../../app/useMode";
import { AppLink } from "../../app/AppLink";
import { BackIcon, ChevronRightIcon, DownloadIcon, RefreshIcon } from "../../app/icons";
import { useStorageSignals } from "../../hooks/useStorageSignals";
import { useSymbolMap } from "../../hooks/useSymbolMap";
import { useRuntimeInfo } from "../../hooks/useRuntimeInfo";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Kpi, kpiTone } from "../../widgets/common/Kpi";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { Chip, positionTone } from "../../widgets/common/Chip";
import { SymbolCell } from "../../widgets/common/SymbolCell";
import { DonutChart } from "../../widgets/chart/DonutChart";
import { TradesPerDayChart } from "../../widgets/chart/TradesPerDayChart";
import { downloadJson } from "../../utils/download";
import { formatMoney, formatNumber, formatPercent } from "../../utils/format";
import { wordForm } from "../../utils/wordForm";
import { getPnl, sortNewestFirst } from "./overview/signalRow";
import { closedRows, getDailyTrades, getRevenueCount, getSuccessRates, getTradePerformance } from "./dashboard/measures";

const PAGE_SIZE = 8;
const MOBILE_LATEST = 5;

const Legend = ({ color, label, small = false }: { color: string; label: string; small?: boolean }) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: small ? 11.5 : 12, color: "var(--text-2)" }}>
        <span style={{ width: small ? 9 : 10, height: small ? 9 : 10, borderRadius: 2, background: color }} />
        {label}
    </span>
);

const Stat = ({ color, label, value, small = false, last = false }: { color: string; label: string; value: string; small?: boolean; last?: boolean }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: small ? "7px 0" : "8px 0", borderBottom: last ? 0 : "1px solid var(--border)" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: small ? 12.5 : 13, color: "var(--text-2)" }}>
            <span style={{ width: small ? 9 : 10, height: small ? 9 : 10, borderRadius: small ? 2 : 3, background: color }} />
            {label}
        </span>
        <span className="mono" style={{ fontWeight: 600, fontSize: small ? 13 : undefined }}>{value}</span>
    </div>
);

/** Portfolio Overview › Signals filtered to one symbol */
const signalsOf = (symbol: string) => `/overview/signals?symbol=${encodeURIComponent(symbol)}`;

/** PNL Performance: KPIs of the last days, success ring, trades per day, success rate by symbol and the signals table — all from `storage_list/<mode>` */
export const DashboardPage = () => {
    const isMobile = useIsMobile();
    const mode = useMode();
    usePageCrumbs(t("PNL Performance"), [t("Main"), t("Dashboard"), mode === "live" ? t("KPI Live") : t("KPI Backtest")]);

    const { data: rows, loading, error, reload } = useStorageSignals(mode);
    const { data: symbolMap } = useSymbolMap();
    const { data: runtime } = useRuntimeInfo();
    const [page, setPage] = useState(0);

    const measures = useMemo(() => {
        if (!rows) {
            return null;
        }
        const closed = closedRows(rows);
        // Live reads relative to the engine's logical time, backtest relative to its last close
        const anchor = mode === "live" && runtime?.when ? new Date(runtime.when).getTime() : null;
        return {
            revenue: getRevenueCount(closed, anchor),
            performance: getTradePerformance(closed),
            daily: getDailyTrades(closed),
            rates: getSuccessRates(closed),
            signals: sortNewestFirst(rows),
        };
    }, [rows, mode, runtime]);

    const handleDownload = () => {
        if (rows) {
            downloadJson(rows, `dashboard-${mode}.json`);
        }
    };

    const modeLabel = mode === "live" ? t("live") : t("backtest");

    const actions = (
        <>
            <button className="btn" type="button" onClick={handleDownload} disabled={!rows} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <DownloadIcon />
                {t("Download")}
            </button>
            <button className="btn p" type="button" onClick={() => void reload()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    const renderRevenue = () => {
        if (!measures) {
            return null;
        }
        const { revenue } = measures;
        const detail = (count: number) => `${count} ${wordForm(count, { one: t("trade"), many: t("trades") })} · USDT`;
        return (
            <div className="kpi-grid">
                <Kpi label={t("Today")} value={formatMoney(revenue.todayRevenue)} tone={kpiTone(revenue.todayRevenue)} detail={detail(revenue.todayCount)} />
                <Kpi label={t("Yesterday")} value={formatMoney(revenue.yesterdayRevenue)} tone={kpiTone(revenue.yesterdayRevenue)} detail={detail(revenue.yesterdayCount)} />
                <Kpi label={t("7 days")} value={formatMoney(revenue.sevenDaysRevenue)} tone={kpiTone(revenue.sevenDaysRevenue)} detail={detail(revenue.sevenDaysCount)} />
                <Kpi label={t("31 days")} value={formatMoney(revenue.thirtyOneDaysRevenue)} tone={kpiTone(revenue.thirtyOneDaysRevenue)} detail={detail(revenue.thirtyOneDaysCount)} />
            </div>
        );
    };

    const renderRates = () =>
        measures?.rates.map((rate) => {
            const won = rate.total ? Math.round((rate.won / rate.total) * 100) : 0;
            const lost = rate.total ? 100 - won : 0;
            return (
                <AppLink key={rate.symbol} to={signalsOf(rate.symbol)} className="link-row" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <SymbolCell symbol={rate.symbol} meta={symbolMap?.[rate.symbol]} />
                        <span className="mono" style={{ fontSize: 12, color: "var(--text-2)", whiteSpace: "nowrap" }}>
                            {rate.won} {t("won")} · {rate.lost} {t("lost")} · {rate.total} {t("total")}
                        </span>
                    </div>
                    <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", background: "var(--raised)" }}>
                        <span style={{ width: `${won}%`, background: "var(--profit)" }} />
                        <span style={{ width: `${lost}%`, background: "var(--loss)" }} />
                    </div>
                </AppLink>
            );
        });

    const renderSignalRow = (item: IStorageSignalRow) => {
        const pnl = getPnl(item);
        return (
            <tr key={item.id} className={`clickable${item.status === "opened" ? " row-open" : ""}`} onClick={() => ioc.modalService.pickSignal(item.id)}>
                <td>
                    <SymbolCell symbol={item.symbol} meta={symbolMap?.[item.symbol]} to={signalsOf(item.symbol)} />
                </td>
                <td>
                    <Chip tone={positionTone(item.position)} mono>{item.position.toUpperCase()}</Chip>
                </td>
                <td className="mono" style={{ whiteSpace: "nowrap" }}>{formatNumber(item.priceOpen)}</td>
                <td className="mono">{formatNumber(item.cost, 0)} $</td>
                <td style={{ whiteSpace: "nowrap" }}>
                    {pnl ? (
                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            <span className={`mono tone-${pnl.pnlPercentage < 0 ? "loss" : "profit"}`} style={{ fontWeight: 600 }}>
                                {formatPercent(pnl.pnlPercentage)}
                            </span>
                            <span className="mono" style={{ color: "var(--text-3)", fontSize: 11.5 }}>{formatMoney(pnl.pnlCost)}</span>
                        </span>
                    ) : (
                        <Chip tone="warn">{t("opened")}</Chip>
                    )}
                </td>
                <td className="mono muted" style={{ whiteSpace: "nowrap" }}>{dayjs(item.pendingAt || item.scheduledAt).format("DD.MM HH:mm")}</td>
                <td style={{ textAlign: "right" }}>
                    <span aria-label={t("Open signal details")} style={{ display: "inline-flex", width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, color: "var(--text-2)" }}>
                        <ChevronRightIcon />
                    </span>
                </td>
            </tr>
        );
    };

    const renderSignalsDesktop = () => {
        if (!measures) {
            return null;
        }
        const total = measures.signals.length;
        const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
        const current = Math.min(page, pageCount - 1);
        const from = current * PAGE_SIZE;
        const to = Math.min(total, from + PAGE_SIZE);
        return (
            <div className="card" style={{ overflow: "hidden" }}>
                <div className="card-head">
                    <span className="title">{t("Signals")}</span>
                    <AppLink to="/overview/signals" style={{ fontSize: 12.5, fontWeight: 500, textDecoration: "none" }}>
                        {t("Open Portfolio Overview")} →
                    </AppLink>
                </div>
                {total ? (
                    <div className="scroll-x">
                        <table className="t" style={{ minWidth: 900 }}>
                            <thead>
                                <tr>
                                    <th style={{ width: "21%" }}>{t("Symbol")}</th>
                                    <th style={{ width: "10%" }}>{t("Side")}</th>
                                    <th style={{ width: "15%" }}>{t("Entry")}</th>
                                    <th style={{ width: "11%" }}>{t("Invested")}</th>
                                    <th style={{ width: "21%" }}>{t("PNL")}</th>
                                    <th style={{ width: "16%" }}>{t("Opened")}</th>
                                    <th style={{ width: "6%" }} />
                                </tr>
                            </thead>
                            <tbody>{measures.signals.slice(from, to).map(renderSignalRow)}</tbody>
                        </table>
                    </div>
                ) : (
                    <Empty>{t("No signals")}</Empty>
                )}
                {total > PAGE_SIZE && (
                    <div className="pager">
                        <span style={{ fontSize: 12.5, color: "var(--text-2)" }}>
                            {t("Rows")} {from + 1}–{to} {t("of")} {total}
                        </span>
                        <span style={{ flex: 1 }} />
                        <button className="ib" type="button" aria-label={t("Previous page")} disabled={current === 0} onClick={() => setPage(current - 1)}>
                            <BackIcon />
                        </button>
                        <button className="ib" type="button" aria-label={t("Next page")} disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}>
                            <ChevronRightIcon />
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderSignalsMobile = () => {
        if (!measures) {
            return null;
        }
        const total = measures.signals.length;
        const latest = measures.signals.slice(0, MOBILE_LATEST);
        return (
            <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Signals")}</span>
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>
                        {t("latest")} {latest.length} {t("of")} {total}
                    </span>
                </div>
                {latest.map((item) => {
                    const pnl = getPnl(item);
                    return (
                        <div
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            className={item.status === "opened" ? "row-open" : undefined}
                            onClick={() => ioc.modalService.pickSignal(item.id)}
                            onKeyDown={(event) => event.key === "Enter" && ioc.modalService.pickSignal(item.id)}
                            style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", minHeight: 56, color: "var(--text)", borderBottom: "1px solid var(--border-row)", cursor: "pointer", textAlign: "left", width: "100%", boxSizing: "border-box" }}
                        >
                            <SymbolCell symbol={item.symbol} meta={symbolMap?.[item.symbol]} to={signalsOf(item.symbol)} />
                            <span style={{ flex: 1 }} />
                            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                                {pnl ? (
                                    <>
                                        <span className={`mono tone-${pnl.pnlPercentage < 0 ? "loss" : "profit"}`} style={{ fontWeight: 600 }}>{formatPercent(pnl.pnlPercentage)}</span>
                                        <span className="mono" style={{ color: "var(--text-3)", fontSize: 11.5 }}>{formatMoney(pnl.pnlCost)}</span>
                                    </>
                                ) : (
                                    <Chip tone="warn">{t("opened")}</Chip>
                                )}
                                <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>
                                    {dayjs(item.pendingAt || item.scheduledAt).format("DD.MM HH:mm")} · {formatNumber(item.priceOpen, 0)}
                                </span>
                            </span>
                            <Chip tone={positionTone(item.position)} mono>{item.position.toUpperCase()}</Chip>
                        </div>
                    );
                })}
                {!total && <Empty>{t("No signals")}</Empty>}
                <AppLink to="/overview/signals" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, fontSize: 12.5, fontWeight: 500, textDecoration: "none" }}>
                    {t("All signals")} →
                </AppLink>
            </div>
        );
    };

    return (
        <div className="page">
            <TabbedPageHead
                title={t("PNL Performance")}
                subtitle={`${t("KPI across all symbols of the")} ${modeLabel} ${t("dataset")}`}
                tabs={null}
                actions={actions}
            />
            {loading && !rows && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {measures && (
                <>
                    {renderRevenue()}
                    {isMobile ? (
                        <>
                            <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                                <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Trade performance")}</span>
                                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                                    <div style={{ flex: "0 0 150px" }}>
                                        <DonutChart won={measures.performance.resolvedCount} total={measures.performance.total} size={150} caption={`${measures.performance.resolvedCount} ${t("of")} ${measures.performance.total} ${t("won")}`} />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                                        <Stat small color="var(--profit)" label={t("Won")} value={String(measures.performance.resolvedCount)} />
                                        <Stat small color="var(--loss)" label={t("Lost")} value={String(measures.performance.rejectedCount)} />
                                        <Stat small last color="var(--accent)" label={t("Take profit / stop")} value={`${measures.rates.reduce((acm, rate) => acm + rate.takeProfit, 0)} / ${measures.rates.reduce((acm, rate) => acm + rate.stopLoss, 0)}`} />
                                    </div>
                                </div>
                            </div>
                            <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Trades per day")}</span>
                                </div>
                                {measures.daily.length ? <TradesPerDayChart items={measures.daily} compact /> : <Empty>{t("No closed trades")}</Empty>}
                                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                                    <Legend small color="var(--profit)" label={t("Resolved")} />
                                    <Legend small color="var(--loss)" label={t("Rejected")} />
                                </div>
                            </div>
                            <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 14 }}>
                                <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Success rate by symbol")}</span>
                                {renderRates()}
                            </div>
                            {renderSignalsMobile()}
                        </>
                    ) : (
                        <>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gridAutoRows: 380, gap: 12, alignItems: "stretch" }}>
                                <div className="card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12, minWidth: 0, overflow: "hidden" }}>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Trade performance")}</span>
                                    <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", flex: 1 }}>
                                        <div style={{ flex: "0 0 200px" }}>
                                            <DonutChart won={measures.performance.resolvedCount} total={measures.performance.total} caption={`${measures.performance.resolvedCount} ${t("of")} ${measures.performance.total} ${t("won")}`} />
                                        </div>
                                        <div style={{ display: "flex", flexDirection: "column", flex: "1 1 110px", minWidth: 0 }}>
                                            <Stat color="var(--profit)" label={t("Successful")} value={String(measures.performance.resolvedCount)} />
                                            <Stat color="var(--loss)" label={t("Failed")} value={String(measures.performance.rejectedCount)} />
                                            <Stat last color="var(--accent)" label={t("Total")} value={String(measures.performance.total)} />
                                        </div>
                                    </div>
                                </div>
                                <div className="card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12, minWidth: 0, overflow: "hidden" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Trades per day")}</span>
                                        <span style={{ flex: 1 }} />
                                        <Legend color="var(--profit)" label={t("Resolved")} />
                                        <Legend color="var(--loss)" label={t("Rejected")} />
                                    </div>
                                    <div style={{ flex: 1, display: "flex", alignItems: "center", minHeight: 0 }}>
                                        {measures.daily.length ? <TradesPerDayChart items={measures.daily} compact /> : <Empty>{t("No closed trades")}</Empty>}
                                    </div>
                                </div>
                                <div className="card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 18, minWidth: 0, overflow: "hidden" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Success rate by symbol")}</span>
                                        <span style={{ flex: 1 }} />
                                        <Legend color="var(--profit)" label={t("Won")} />
                                        <Legend color="var(--loss)" label={t("Lost")} />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 18, flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 4 }}>{renderRates()}</div>
                                </div>
                            </div>
                            {renderSignalsDesktop()}
                        </>
                    )}
                </>
            )}
        </div>
    );
};

export default DashboardPage;

import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { IStorageSignalRow } from "backtest-kit";
import dayjs from "dayjs";

import ioc from "../../../lib";
import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { useSymbolMap } from "../../../hooks/useSymbolMap";
import { BackIcon, ChevronRightIcon } from "../../../app/icons";
import { Chip, closeReasonTone, positionTone } from "../../../widgets/common/Chip";
import { Empty } from "../../../widgets/common/Empty";
import { SymbolCell } from "../../../widgets/common/SymbolCell";
import { formatMinutes } from "../../../utils/formatMinutes";
import { formatMoney, formatNumber, formatPercent } from "../../../utils/format";
import { wordForm } from "../../../utils/wordForm";
import { getCloseReason, getMinutesInPosition, getPnl, humanizeReason, sortNewestFirst } from "./signalRow";

interface ISignalsViewProps {
    rows: IStorageSignalRow[];
}

const PAGE_DESKTOP = 10;
const PAGE_MOBILE = 4;

const ALL = "__all__";

/** Closed signals grouped by symbol with a symbol filter (`?symbol=`, so Home can link into it) and client-side paging per group */
export const SignalsView = ({ rows }: ISignalsViewProps) => {
    const isMobile = useIsMobile();
    const { data: symbolMap } = useSymbolMap();
    const [searchParams, setSearchParams] = useSearchParams();
    const requested = searchParams.get("symbol") || ALL;
    const [pages, setPages] = useState<Record<string, number>>({});

    const setFilter = (symbol: string) =>
        setSearchParams(
            (params) => {
                const next = new URLSearchParams(params);
                if (symbol === ALL) {
                    next.delete("symbol");
                } else {
                    next.set("symbol", symbol);
                }
                return next;
            },
            { replace: true },
        );

    const pageSize = isMobile ? PAGE_MOBILE : PAGE_DESKTOP;

    const groups = useMemo(() => {
        const map = new Map<string, IStorageSignalRow[]>();
        for (const row of rows) {
            const list = map.get(row.symbol) || [];
            list.push(row);
            map.set(row.symbol, list);
        }
        return Array.from(map.entries())
            .map(([symbol, items]) => ({ symbol, items: sortNewestFirst(items) }))
            .sort((a, b) => b.items.length - a.items.length);
    }, [rows]);

    const summary = useMemo(() => {
        let total = 0;
        let takeProfit = 0;
        let stopLoss = 0;
        for (const row of rows) {
            const pnl = getPnl(row);
            if (pnl) {
                total += pnl.pnlCost;
            }
            const reason = getCloseReason(row);
            if (reason === "take_profit") {
                takeProfit += 1;
            }
            if (reason === "stop_loss") {
                stopLoss += 1;
            }
        }
        return { total, takeProfit, stopLoss };
    }, [rows]);

    // A symbol of another dataset (or a stale link) falls back to every group
    const filter = groups.some((group) => group.symbol === requested) ? requested : ALL;
    const visibleGroups = filter === ALL ? groups : groups.filter((group) => group.symbol === filter);

    const chipStyle = (active: boolean) =>
        active ? { background: "var(--raised)", borderColor: "var(--border-3)", color: "#fff" } : undefined;

    const renderChips = () => (
        <>
            <button className="btn" type="button" style={chipStyle(filter === ALL)} onClick={() => setFilter(ALL)}>
                {t("All")}
                <span className="mono" style={{ color: "var(--text-2)", fontSize: 12 }}>{rows.length}</span>
            </button>
            {groups.map((group) => (
                <button
                    key={group.symbol}
                    className="btn"
                    type="button"
                    style={chipStyle(filter === group.symbol)}
                    onClick={() => setFilter(group.symbol)}
                >
                    {symbolMap?.[group.symbol]?.displayName || group.symbol}
                    <span className="mono" style={{ color: "var(--text-2)", fontSize: 12 }}>{group.items.length}</span>
                </button>
            ))}
        </>
    );

    const summaryLine = (
        <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>
            {t("Total PNL")}{" "}
            <span className={`tone-${summary.total < 0 ? "loss" : "profit"}`} style={{ fontWeight: 600 }}>
                {formatMoney(summary.total)}
            </span>
            {" · "}
            {summary.takeProfit} {t("take profit")} · {summary.stopLoss} {t("stop loss")}
        </span>
    );

    const renderCount = (group: { symbol: string; items: IStorageSignalRow[] }, visible: number) => {
        const count = `${group.items.length} ${wordForm(group.items.length, { one: t("signal"), many: t("signals") })}`;
        return group.items.length > pageSize ? `${count} · ${t("showing")} ${visible}` : count;
    };

    /** Rows of the current page of a group and the "Rows a–b of n" pager */
    const paginate = (group: { symbol: string; items: IStorageSignalRow[] }) => {
        const total = group.items.length;
        const pageCount = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(pages[group.symbol] || 0, pageCount - 1);
        const from = page * pageSize;
        const to = Math.min(total, from + pageSize);
        const items = group.items.slice(from, to);
        const setPage = (next: number) => setPages((state) => ({ ...state, [group.symbol]: next }));
        const pager =
            total > pageSize ? (
                <div className="pager">
                    <span style={{ fontSize: 12.5, color: "var(--text-2)" }}>
                        {t("Rows")} {from + 1}–{to} {t("of")} {total}
                    </span>
                    <span style={{ flex: 1 }} />
                    <button className="ib" type="button" aria-label={t("Previous page")} disabled={page === 0} onClick={() => setPage(page - 1)}>
                        <BackIcon />
                    </button>
                    <button className="ib" type="button" aria-label={t("Next page")} disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>
                        <ChevronRightIcon />
                    </button>
                </div>
            ) : null;
        return { items, from, visible: items.length, pager };
    };

    if (!rows.length) {
        return (
            <>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>{renderChips()}</div>
                <Empty>{t("No signals")}</Empty>
            </>
        );
    }

    if (isMobile) {
        return (
            <>
                <div className="chips">{renderChips()}</div>
                {summaryLine}
                <div className="page-scroll" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {visibleGroups.map((group) => {
                    const { items, from, visible, pager } = paginate(group);
                    return (
                        <div key={group.symbol} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <div className="group-head-mobile" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <SymbolCell symbol={group.symbol} meta={symbolMap?.[group.symbol]} iconOnly size={26} />
                                <span style={{ fontSize: 14, fontWeight: 600 }}>{symbolMap?.[group.symbol]?.displayName || group.symbol}</span>
                                <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{group.symbol}</span>
                                <span style={{ flex: 1 }} />
                                <span className="mono" style={{ fontSize: 11.5, color: "var(--text-2)" }}>{renderCount(group, visible)}</span>
                            </div>
                            {items.map((item, index) => {
                                const pnl = getPnl(item);
                                const reason = getCloseReason(item);
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        className={`card${item.status === "opened" ? " row-open" : ""}`}
                                        onClick={() => ioc.modalService.pickSignal(item.id)}
                                        style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 14px", color: "var(--text)", textAlign: "left", cursor: "pointer", fontFamily: "inherit", width: "100%" }}
                                    >
                                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>#{group.items.length - from - index}</span>
                                            <span className="mono" style={{ fontSize: 12, color: "var(--text-2)" }}>
                                                {dayjs(item.pendingAt || item.scheduledAt).format("DD.MM.YYYY HH:mm")}
                                            </span>
                                            <span style={{ flex: 1 }} />
                                            <Chip tone={positionTone(item.position)} mono>{item.position.toUpperCase()}</Chip>
                                            <Chip tone={closeReasonTone(reason)}>{reason ? humanizeReason(reason) : t(item.status)}</Chip>
                                        </span>
                                        <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                                            <span className={`mono tone-${pnl && pnl.pnlPercentage < 0 ? "loss" : "profit"}`} style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em" }}>
                                                {pnl ? formatPercent(pnl.pnlPercentage) : "—"}
                                            </span>
                                            <span className="mono" style={{ fontSize: 12.5, color: "var(--text-3)" }}>{pnl ? formatMoney(pnl.pnlCost) : ""}</span>
                                            <span style={{ flex: 1 }} />
                                            <span className="mono" style={{ fontSize: 12, color: "var(--text-2)" }}>{formatMinutes(getMinutesInPosition(item))}</span>
                                        </span>
                                        <span style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, fontSize: 11.5 }}>
                                            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                                <span className="dim">{t("Entry")}</span>
                                                <span className="mono">{formatNumber(item.priceOpen, 0)}</span>
                                            </span>
                                            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                                <span className="dim">{t("TP")}</span>
                                                <span className="mono tone-profit">{formatNumber(item.priceTakeProfit, 0)}</span>
                                            </span>
                                            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                                <span className="dim">{t("SL")}</span>
                                                <span className="mono tone-loss">{formatNumber(item.priceStopLoss, 0)}</span>
                                            </span>
                                            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                                <span className="dim">{t("Invested")}</span>
                                                <span className="mono">{formatNumber(item.cost, 0)} $</span>
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                            {pager}
                        </div>
                    );
                })}
                </div>
            </>
        );
    }

    return (
        <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="k" style={{ marginRight: 4 }}>{t("Symbol")}</span>
                {renderChips()}
                <span style={{ flex: 1 }} />
                {summaryLine}
            </div>
            <div className="page-scroll" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {visibleGroups.map((group) => {
                const { items, from, visible, pager } = paginate(group);
                return (
                    <div key={group.symbol} className="card group-sticky">
                        <div className="group-head" style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
                            <SymbolCell symbol={group.symbol} meta={symbolMap?.[group.symbol]} iconOnly size={28} />
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{symbolMap?.[group.symbol]?.displayName || group.symbol}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{group.symbol}</span>
                            <span style={{ flex: 1 }} />
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-2)" }}>{renderCount(group, visible)}</span>
                        </div>
                        <div className="scroll-x">
                            {/* Fixed column shares instead of a 1100 px floor: no inner scroller, so the heads can stick to the page */}
                            <table className="t" style={{ width: "100%", tableLayout: "fixed" }}>
                                <thead>
                                    <tr>
                                        <th style={{ width: "5%" }}>#</th>
                                        <th style={{ width: "13%" }}>{t("Opened")}</th>
                                        <th style={{ width: "8%" }}>{t("Side")}</th>
                                        <th style={{ width: "10%" }}>{t("Entry")}</th>
                                        <th style={{ width: "10%" }}>{t("Take profit")}</th>
                                        <th style={{ width: "10%" }}>{t("Stop loss")}</th>
                                        <th style={{ width: "8%" }}>{t("Invested")}</th>
                                        <th style={{ width: "9%" }}>{t("PNL")}</th>
                                        <th style={{ width: "13%" }}>{t("Hold")}</th>
                                        <th style={{ width: "9%" }}>{t("Status")}</th>
                                        <th style={{ width: "5%" }} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((item, index) => {
                                        const pnl = getPnl(item);
                                        const reason = getCloseReason(item);
                                        return (
                                            <tr key={item.id} className={`clickable${item.status === "opened" ? " row-open" : ""}`} onClick={() => ioc.modalService.pickSignal(item.id)}>
                                                <td className="mono dim">#{group.items.length - from - index}</td>
                                                <td className="mono" style={{ whiteSpace: "nowrap" }}>
                                                    {dayjs(item.pendingAt || item.scheduledAt).format("DD.MM.YYYY HH:mm")}
                                                </td>
                                                <td>
                                                    <Chip tone={positionTone(item.position)} mono>{item.position.toUpperCase()}</Chip>
                                                </td>
                                                <td className="mono">{formatNumber(item.priceOpen)}</td>
                                                <td className="mono tone-profit">{formatNumber(item.priceTakeProfit)}</td>
                                                <td className="mono tone-loss">{formatNumber(item.priceStopLoss)}</td>
                                                <td className="mono">{formatNumber(item.cost, 0)} $</td>
                                                <td style={{ whiteSpace: "nowrap" }}>
                                                    {pnl ? (
                                                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                                            <span className={`mono tone-${pnl.pnlPercentage < 0 ? "loss" : "profit"}`} style={{ fontWeight: 600 }}>
                                                                {formatPercent(pnl.pnlPercentage)}
                                                            </span>
                                                            <span className="mono" style={{ color: "var(--text-3)", fontSize: 11.5 }}>
                                                                {formatMoney(pnl.pnlCost)}
                                                            </span>
                                                        </span>
                                                    ) : (
                                                        <span className="mono dim">—</span>
                                                    )}
                                                </td>
                                                <td className="mono muted" style={{ whiteSpace: "nowrap" }}>{formatMinutes(getMinutesInPosition(item))}</td>
                                                <td>
                                                    <Chip tone={closeReasonTone(reason)}>{reason ? humanizeReason(reason) : t(item.status)}</Chip>
                                                </td>
                                                <td style={{ textAlign: "right" }}>
                                                    <span
                                                        aria-label={t("Open signal details")}
                                                        style={{ display: "inline-flex", width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, color: "var(--text-2)" }}
                                                    >
                                                        <ChevronRightIcon />
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {pager}
                    </div>
                );
            })}
            </div>
        </>
    );
};

export default SignalsView;

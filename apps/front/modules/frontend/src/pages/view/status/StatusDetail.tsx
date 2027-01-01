import { useMemo, useState } from "react";
import type { CandleInterval, ICandleData } from "backtest-kit";
import dayjs from "dayjs";

import ioc from "../../../lib";
import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { useAsync } from "../../../hooks/useAsync";
import { Chip, positionTone } from "../../../widgets/common/Chip";
import { Kpi, kpiTone } from "../../../widgets/common/Kpi";
import { Segments } from "../../../widgets/common/Segments";
import { Spinner } from "../../../widgets/common/Spinner";
import { Empty } from "../../../widgets/common/Empty";
import { SymbolCell } from "../../../widgets/common/SymbolCell";
import { AppLink } from "../../../app/AppLink";

/** Portfolio Overview › Signals filtered to one symbol: the closed history behind a pending position */
const signalsOf = (symbol: string) => `/overview/signals?symbol=${encodeURIComponent(symbol)}`;
import { CandleChart, type ICandleMarker } from "../../../widgets/chart/CandleChart";
import { focusCandles, type ICandleFocus } from "../../../widgets/chart/focus";
import { DcaLadderChart } from "../../../widgets/chart/DcaLadderChart";
import { formatMinutes } from "../../../utils/formatMinutes";
import { formatMoney, formatNumber, formatPercent } from "../../../utils/format";
import type { StatusModel } from "../../../model/Status.model";
import type { IStatusRow } from "../../../model/StatusRow.model";
import type { ISymbolData } from "../../../lib/services/global/SymbolGlobalService";
import { getAccrualTotals, getBaseAsset, getClosePrice, getEffectiveAverage, getExecutedPercent, getInvested } from "./statusMath";

interface IStatusDetailProps {
    row: IStatusRow;
    data: StatusModel;
    symbolMap: Record<string, ISymbolData> | null;
}

type Timeframe = Extract<CandleInterval, "1m" | "15m" | "1h" | "1d">;

const TIMEFRAMES: Timeframe[] = ["1m", "15m", "1h", "1d"];

/** Candles kept on the 330px mobile chart per timeframe */
const MOBILE_LIMIT: Record<Timeframe, number> = { "1m": 40, "15m": 36, "1h": 24, "1d": 5 };

const Fact = ({ label, value, tone }: { label: string; value: string; tone?: "profit" | "loss" }) => (
    <span>
        <span style={{ color: "var(--text-3)" }}>{label}</span>{" "}
        <span className={`mono${tone ? ` tone-${tone}` : ""}`}>{value}</span>
    </span>
);

const MobileFact = ({ label, value, tone }: { label: string; value: string; tone?: "profit" | "loss" }) => (
    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ color: "var(--text-3)" }}>{label}</span>
        <span className={`mono${tone ? ` tone-${tone}` : ""}`}>{value}</span>
    </span>
);

/** Right column of Pending Status: summary, KPIs, candles with markers, DCA ladder, partials, extremes, accruals */
export const StatusDetail = ({ row, data, symbolMap }: IStatusDetailProps) => {
    const isMobile = useIsMobile();
    const [timeframe, setTimeframe] = useState<Timeframe>("1h");

    const { data: candles, loading: candlesLoading } = useAsync<ICandleData[]>(
        async () => await ioc.exchangeViewService.getLiveCandles(data.signalId, timeframe),
        [data.signalId, timeframe],
    );

    const focus = useMemo<ICandleFocus>(() => ({ from: data.pendingAt, to: data.updatedAt }), [data.pendingAt, data.updatedAt]);

    const shownCandles = useMemo(() => {
        if (!candles) {
            return [];
        }
        return isMobile ? focusCandles(candles, focus, MOBILE_LIMIT[timeframe]) : candles;
    }, [candles, focus, isMobile, timeframe]);

    const invested = getInvested(data.positionEntries);
    const effectiveAverage = getEffectiveAverage(data.positionEntries);
    const executed = getExecutedPercent(data);
    const accruals = getAccrualTotals(data);
    const baseAsset = getBaseAsset(data.symbol);
    const lastRung = data.positionEntries[data.positionEntries.length - 1];
    const lastPartial = data.positionPartials[data.positionPartials.length - 1];
    const vsEntry = data.priceOpen ? ((effectiveAverage - data.priceOpen) / data.priceOpen) * 100 : 0;

    const levels = useMemo(
        () => [
            { price: data.priceTakeProfit, title: "TP", color: "#3DDC97" },
            { price: data.priceOpen, title: t("Entry"), color: "#7C8CFF" },
            { price: data.priceStopLoss, title: "SL", color: "#FF7B7B" },
        ],
        [data.priceTakeProfit, data.priceOpen, data.priceStopLoss],
    );

    const markers = useMemo<ICandleMarker[]>(
        () => [
            ...data.positionEntries.map((entry, index) => ({
                timestamp: entry.timestamp,
                position: "belowBar" as const,
                shape: "circle" as const,
                color: "#F5A524",
                text: `${t("DCA")} ${index + 1}`,
            })),
            ...data.positionPartials.map((partial) => ({
                timestamp: partial.timestamp,
                position: partial.type === "profit" ? ("aboveBar" as const) : ("belowBar" as const),
                shape: "square" as const,
                color: partial.type === "profit" ? "#3DDC97" : "#FF7B7B",
                text: `${partial.type === "profit" ? t("PP") : t("PL")} ${partial.percent}%`,
            })),
            ...data.positionAccruals.map((accrual) => ({
                timestamp: accrual.timestamp,
                position: "aboveBar" as const,
                shape: "circle" as const,
                color: "#3DDC97",
                text: `${t("Dividend")} ${accrual.type === "cash" ? `${accrual.amount}$` : accrual.amount}`,
            })),
        ],
        [data.positionEntries, data.positionPartials, data.positionAccruals],
    );

    const accrualsLabel = accruals.count
        ? `${accruals.asset ? `${formatNumber(accruals.asset, 5)} ${baseAsset}` : ""}${accruals.cash ? `${accruals.asset ? " · " : ""}${formatMoney(accruals.cash, 2, false)}` : ""}`
        : "—";

    const chartHeader = isMobile ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Current status")}</span>
            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>
                {timeframe} · {shownCandles.length} {t("candles")}
            </span>
            <Segments<Timeframe> compact value={timeframe} onChange={setTimeframe} items={TIMEFRAMES.map((key) => ({ key, label: key }))} ariaLabel={t("Timeframe")} />
        </div>
    ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Current status")}</span>
            <span style={{ flex: 1 }} />
            <div role="group" aria-label={t("Timeframe")} className="seg-group" style={{ background: "var(--panel-2)", padding: 2 }}>
                {TIMEFRAMES.map((key) => (
                    <button key={key} type="button" className={`seg${key === timeframe ? " on" : ""}`} style={{ height: 32, padding: "0 10px" }} onClick={() => setTimeframe(key)}>
                        {key}
                    </button>
                ))}
            </div>
        </div>
    );

    const chart = candlesLoading && !candles ? (
        <Spinner fill />
    ) : shownCandles.length ? (
        <CandleChart candles={shownCandles} levels={levels} markers={markers} focus={focus} height={isMobile ? 220 : 260} />
    ) : (
        <Empty>{t("No candles")}</Empty>
    );

    const dcaFacts = (
        <>
            <span>
                <span style={{ color: "var(--text-3)" }}>{t("Eff. avg")}</span>{" "}
                <span className="mono" style={{ fontWeight: 600 }}>{formatNumber(effectiveAverage)} $</span>
                {isMobile && (
                    <>
                        {" · "}
                        <span style={{ color: "var(--text-3)" }}>{t("vs entry")}</span>{" "}
                        <span className={`mono tone-${vsEntry < 0 ? "loss" : "profit"}`}>{formatPercent(vsEntry)}</span>
                    </>
                )}
            </span>
            {!isMobile && (
                <span>
                    <span style={{ color: "var(--text-3)" }}>{t("vs entry")}</span>{" "}
                    <span className={`mono tone-${vsEntry < 0 ? "loss" : "profit"}`}>{formatPercent(vsEntry)}</span>
                </span>
            )}
            {lastRung && (
                <span>
                    <span style={{ color: "var(--text-3)" }}>{t("Rung")} {data.positionEntries.length}</span>{" "}
                    <span className="mono">
                        {formatNumber(lastRung.price)} · {formatNumber(lastRung.cost, 0)} $
                        {lastRung.note ? ` · ${lastRung.note}` : ""}
                    </span>
                </span>
            )}
        </>
    );

    const partialsCard = (
        <div className="card" style={{ padding: isMobile ? "12px 14px" : "14px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Partial exits")}</span>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="mono" style={{ fontSize: isMobile ? 20 : 22, fontWeight: 600 }}>{executed}%</span>
                <span style={{ flex: 1, height: 8, borderRadius: 4, background: "var(--raised)", overflow: "hidden", display: "flex" }}>
                    <span style={{ width: `${Math.min(100, executed)}%`, background: "var(--profit)" }} />
                </span>
            </div>
            <span style={{ fontSize: 12, color: "var(--text-2)" }}>
                {lastPartial
                    ? `${lastPartial.type} · ${formatNumber(lastPartial.currentPrice)} · ${t("basis")} ${formatNumber(lastPartial.costBasisAtClose, 0)} $${lastPartial.note ? ` · ${lastPartial.note}` : ""}`
                    : t("No partial exits")}
            </span>
        </div>
    );

    const extremeCards = (
        <>
            <Kpi label={t("Peak profit")} value={formatPercent(data._peak?.pnlPercentage ?? null, 2, false)} size={22} detail={data._peak ? `${t("at")} ${formatNumber(data._peak.price)}` : "—"} />
            <Kpi label={t("Max drawdown")} value={formatPercent(data._fall?.pnlPercentage ?? null, 2, false)} size={22} detail={data._fall ? `${t("at")} ${formatNumber(data._fall.price)}` : "—"} />
            <Kpi label={t("Accruals")} value={accrualsLabel} size={22} detail={`${accruals.count} ${t("accruals")}`} />
        </>
    );

    if (isMobile) {
        return (
            <>
                <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <AppLink to={signalsOf(data.symbol)} className="link-cell" style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, color: "inherit", textDecoration: "none" }}>
                            <SymbolCell symbol={data.symbol} meta={symbolMap?.[data.symbol]} iconOnly size={34} />
                            <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, flex: 1, minWidth: 0 }}>
                                <span style={{ fontWeight: 700, fontSize: 15 }}>{data.symbol}</span>
                                <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{data.strategyName} · {data.exchangeName}</span>
                            </span>
                        </AppLink>
                        <Chip tone={positionTone(data.position)} mono>{data.position.toUpperCase()}</Chip>
                        <Chip>{t(row.status || data.status || "pending")}</Chip>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, fontSize: 11.5 }}>
                        <MobileFact label={t("Entry")} value={formatNumber(data.priceOpen)} />
                        <MobileFact label="TP" value={formatNumber(data.priceTakeProfit)} tone="profit" />
                        <MobileFact label="SL" value={formatNumber(data.priceStopLoss)} tone="loss" />
                        <MobileFact label={t("Lifetime")} value={formatMinutes(data.minuteEstimatedTime)} />
                        <MobileFact label={t("Opened")} value={dayjs(data.pendingAt).format("DD.MM HH:mm")} />
                        <MobileFact label={t("Invested")} value={`${formatNumber(invested, 0)} $`} />
                    </div>
                </div>
                <div className="kpi-grid">
                    <Kpi label={t("PNL %")} value={formatPercent(data.pnlPercentage)} tone={kpiTone(data.pnlPercentage)} size={22} detail={`${t("Close")} ${formatNumber(getClosePrice(data))}`} />
                    <Kpi label={t("PNL $")} value={formatMoney(data.pnlCost)} tone={kpiTone(data.pnlCost)} size={22} detail={`${t("On")} ${formatNumber(data.pnlEntries, 0)} $ ${t("entries")}`} />
                    <Kpi label={t("Invested")} value={`${formatNumber(invested)} $`} size={22} detail={`${t("Cost")} ${formatNumber(data.pnlEntries, 0)} $ · ${data.totalEntries} ${t("entries")}`} />
                    <Kpi label={t("Entries / mult.")} value={`${data.totalEntries} / ${data.multiplier}×`} size={22} detail={`${t("Partials")} ${data.totalPartials} · ${executed}%`} />
                </div>
                <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                    {chartHeader}
                    {chart}
                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-2)" }}><span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--profit)" }} />{t("Up")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-2)" }}><span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--loss)" }} />{t("Down")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-2)" }}><span style={{ width: 16, height: 2, background: "var(--profit)" }} />{t("Accrual / partial")}</span>
                    </div>
                </div>
                <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Dollar cost averaging")}</span>
                    </div>
                    {data.positionEntries.length ? <DcaLadderChart entries={data.positionEntries} effectiveAverage={effectiveAverage} compact /> : <Empty>{t("No entries")}</Empty>}
                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-2)" }}><span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--warn)" }} />{t("Price")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-2)" }}><span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--profit)" }} />{t("Cost")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-2)" }}><span style={{ width: 16, height: 2, background: "var(--accent)" }} />{t("Eff. avg")}</span>
                    </div>
                    <div style={{ fontSize: 12.5, display: "flex", flexDirection: "column", gap: 4 }}>{dcaFacts}</div>
                </div>
                {partialsCard}
                <div className="kpi-grid">{extremeCards}</div>
            </>
        );
    }

    return (
        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="card" style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <AppLink to={signalsOf(data.symbol)} className="link-cell" style={{ display: "flex", alignItems: "center", gap: 12, color: "inherit", textDecoration: "none" }}>
                    <SymbolCell symbol={data.symbol} meta={symbolMap?.[data.symbol]} iconOnly size={36} />
                    <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                        <span style={{ fontWeight: 700, fontSize: 16 }}>{data.symbol}</span>
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--text-3)" }}>{data.strategyName} · {data.exchangeName}</span>
                    </span>
                </AppLink>
                <Chip tone={positionTone(data.position)} mono>{data.position.toUpperCase()}</Chip>
                <Chip>{t(row.status || data.status || "pending")}</Chip>
                <span style={{ flex: 1 }} />
                <span style={{ display: "flex", gap: 18, fontSize: 12.5, flexWrap: "wrap" }}>
                    <Fact label={t("Entry")} value={formatNumber(data.priceOpen)} />
                    <Fact label="TP" value={formatNumber(data.priceTakeProfit)} tone="profit" />
                    <Fact label="SL" value={formatNumber(data.priceStopLoss)} tone="loss" />
                    <Fact label={t("Lifetime")} value={formatMinutes(data.minuteEstimatedTime)} />
                    <Fact label={t("Opened")} value={dayjs(data.pendingAt).format("DD.MM.YYYY HH:mm")} />
                </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 12 }}>
                <Kpi label={t("PNL %")} value={formatPercent(data.pnlPercentage)} tone={kpiTone(data.pnlPercentage)} size={26} detail={`${t("Close price")} ${formatNumber(getClosePrice(data))}`} />
                <Kpi label={t("PNL $")} value={formatMoney(data.pnlCost)} tone={kpiTone(data.pnlCost)} size={26} detail={`${t("On")} ${formatNumber(data.pnlEntries, 0)} $ ${t("entries")}`} />
                <Kpi label={t("Invested")} value={`${formatNumber(invested)} $`} size={26} detail={`${t("Cost")} ${formatNumber(data.pnlEntries, 0)} $ · ${data.totalEntries} ${t("entries")}`} />
                <Kpi label={t("Entries / multiplier")} value={`${data.totalEntries} / ${data.multiplier}×`} size={26} detail={`${t("Partials")} ${data.totalPartials} · ${t("executed")} ${executed}%`} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 12 }}>
                <div className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                    {chartHeader}
                    {chart}
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: "var(--text-2)" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <span style={{ width: 8, height: 8, background: "var(--profit)", transform: "rotate(45deg)" }} />
                            {t("Dividend / accrual")}
                        </span>
                        <span className="mono">
                            {accruals.count ? `${data.positionAccruals[0]?.note?.replace(/\s*#?\d+$/, "") || t("Accrual")} ×${accruals.count} · ${accrualsLabel}` : t("No accruals")}
                        </span>
                    </div>
                </div>
                <div className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Dollar cost averaging")}</span>
                        <span style={{ flex: 1 }} />
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--warn)" }} />{t("Price")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" }}><span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--profit)" }} />{t("Cost")}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" }}><span style={{ width: 18, height: 2, background: "var(--accent)" }} />{t("Eff. avg")}</span>
                    </div>
                    {data.positionEntries.length ? <DcaLadderChart entries={data.positionEntries} effectiveAverage={effectiveAverage} /> : <Empty>{t("No entries")}</Empty>}
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5 }}>{dcaFacts}</div>
                </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 12 }}>
                {partialsCard}
                {extremeCards}
            </div>
        </div>
    );
};

export default StatusDetail;

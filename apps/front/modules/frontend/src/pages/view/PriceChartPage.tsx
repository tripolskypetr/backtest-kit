import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Select } from "@mantine/core";
import type { CandleInterval, ICandleData, IPublicSignalRow } from "backtest-kit";
import type { IChartApi } from "lightweight-charts";
import dayjs from "dayjs";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { ChevronRightIcon, ImageIcon, RefreshIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { useSymbolMap } from "../../hooks/useSymbolMap";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { Chip, positionTone } from "../../widgets/common/Chip";
import { CandleChart } from "../../widgets/chart/CandleChart";
import { downloadBlob } from "../../utils/download";
import { formatMinutes } from "../../utils/formatMinutes";
import { formatNumber } from "../../utils/format";
import { ChartInfoDialog } from "./chart/ChartInfoDialog";

type Interval = Extract<CandleInterval, "1m" | "5m" | "15m" | "1h" | "4h" | "1d">;

const DESKTOP_INTERVALS: Interval[] = ["1m", "15m", "1h"];
const MOBILE_INTERVALS: Interval[] = ["1m", "5m", "15m", "1h", "4h", "1d"];

/** Latest candles kept on the 330px mobile chart per interval */
const MOBILE_LIMIT: Record<Interval, number> = { "1m": 40, "5m": 40, "15m": 36, "1h": 24, "4h": 24, "1d": 5 };
const DEFAULT_INTERVAL: Interval = "15m";

const INTERVAL_NAMES: Record<Interval, string> = {
    "1m": "1 minute",
    "5m": "5 minutes",
    "15m": "15 minutes",
    "1h": "1 hour",
    "4h": "4 hours",
    "1d": "1 day",
};

const isInterval = (value: string | undefined): value is Interval => !!value && value in INTERVAL_NAMES;

/** Price Charts: `candles_last` of the chosen symbol and interval with the pending signal overlaid */
export const PriceChartPage = () => {
    const params = useParams();
    const isMobile = useIsMobile();
    const interval: Interval = isInterval(params.interval) ? params.interval : DEFAULT_INTERVAL;
    const [infoOpen, setInfoOpen] = useState(false);
    const chartRef = useRef<IChartApi | null>(null);

    const { data: symbols } = useAsync<string[]>(() => ioc.symbolGlobalService.getSymbolList());
    const { data: symbolMap } = useSymbolMap();

    const symbol = params.symbol || symbols?.[0] || "";

    // `/price_chart` lands on the first symbol so the URL always names the chart
    useEffect(() => {
        if (!params.symbol && symbols?.length) {
            ioc.routerService.replace(`/price_chart/${symbols[0]}/${interval}`);
        }
    }, [params.symbol, symbols, interval]);

    usePageCrumbs(t("Price Charts"), isMobile ? [t("Main"), symbol || t("Price Chart"), interval.toUpperCase()] : [t("Main"), t("Price Chart"), symbol || "—", interval.toUpperCase()]);

    const { data, loading, error, reload } = useAsync<{ candles: ICandleData[]; signal: IPublicSignalRow | null }>(async () => {
        if (!symbol) {
            return { candles: [], signal: null };
        }
        const [candles, signal] = await Promise.all([
            ioc.exchangeViewService.getLastCandles(symbol, interval),
            ioc.signalViewService.getPendingSignal(symbol),
        ]);
        return { candles, signal };
    }, [symbol, interval]);

    const candles = useMemo(() => {
        const list = data?.candles || [];
        return isMobile ? list.slice(-MOBILE_LIMIT[interval]) : list;
    }, [data, isMobile, interval]);
    const signal = data?.signal || null;

    const stats = useMemo(() => {
        if (!candles.length) {
            return null;
        }
        return {
            last: candles[candles.length - 1].close,
            high: Math.max(...candles.map((candle) => candle.high)),
            low: Math.min(...candles.map((candle) => candle.low)),
        };
    }, [candles]);

    const levels = useMemo(
        () =>
            signal
                ? [
                      { price: signal.priceTakeProfit, title: "TP", color: "#3DDC97" },
                      { price: signal.priceOpen, title: t("Entry"), color: "#7C8CFF" },
                      { price: signal.priceStopLoss, title: "SL", color: "#FF7B7B" },
                  ]
                : [],
        [signal],
    );

    const handleExport = async () => {
        const chart = chartRef.current;
        if (!chart) {
            return;
        }
        const canvas = chart.takeScreenshot();
        canvas.toBlob((blob) => {
            if (blob) {
                downloadBlob(blob, `${symbol}-${interval}.png`);
            }
        });
    };

    const navigate = (nextSymbol: string, nextInterval: Interval) => ioc.routerService.push(`/price_chart/${nextSymbol}/${nextInterval}`);

    const symbolOptions = (symbols || []).map((value) => ({
        value,
        label: symbolMap?.[value]?.displayName ? `${symbolMap[value].displayName} · ${value}` : value,
    }));

    const actions = (
        <>
            <button className="btn" type="button" onClick={() => void handleExport()} disabled={!candles.length} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <ImageIcon />
                {t("Export image")}
            </button>
            <button className="btn p" type="button" onClick={() => void reload()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    const intervals = isMobile ? MOBILE_INTERVALS : DESKTOP_INTERVALS;

    const intervalGroup = (
        <div
            role="group"
            aria-label={t("Interval")}
            className="seg-group"
            style={isMobile ? { display: "grid", gridTemplateColumns: `repeat(${intervals.length}, 1fr)` } : { background: "var(--panel-2)", height: 44 }}
        >
            {intervals.map((key) => (
                <button key={key} type="button" className={`seg${key === interval ? " on" : ""}`} style={isMobile ? { padding: 0 } : undefined} onClick={() => symbol && navigate(symbol, key)}>
                    {key}
                </button>
            ))}
        </div>
    );

    const symbolSelect = (
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="k">{t("Symbol")}</span>
            <Select
                data={symbolOptions}
                value={symbol || null}
                onChange={(value) => value && navigate(value, interval)}
                allowDeselect={false}
                searchable
                styles={{
                    input: { height: 44, minWidth: isMobile ? undefined : 200, borderRadius: 8, borderColor: "var(--border-2)", background: isMobile ? "var(--panel)" : "var(--panel-2)", fontWeight: 500, fontSize: 13 },
                }}
            />
        </label>
    );

    const legend = (
        <>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}><span style={{ width: isMobile ? 16 : 18, height: 2, background: "var(--profit)" }} />{isMobile ? "TP" : t("Take profit")}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}><span style={{ width: isMobile ? 16 : 18, height: 2, background: "var(--accent)" }} />{t("Entry")}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}><span style={{ width: isMobile ? 16 : 18, height: 2, background: "var(--loss)" }} />{isMobile ? "SL" : t("Stop loss")}</span>
        </>
    );

    const chart = loading && !data ? (
        <Spinner fill />
    ) : candles.length ? (
        <CandleChart candles={candles} levels={levels} height={isMobile ? 240 : 440} apiRef={chartRef} />
    ) : (
        <Empty>{t("No candles")}</Empty>
    );

    const infoRows = signal && (
        <>
            {[
                [t("Entry"), formatNumber(signal.priceOpen), undefined],
                [t("Take profit"), formatNumber(signal.priceTakeProfit), "var(--profit)"],
                [t("Stop loss"), formatNumber(signal.priceStopLoss), "var(--loss)"],
                [t("Invested"), `${formatNumber(signal.cost, 0)} $`, undefined],
                [t("Lifetime"), formatMinutes(signal.minuteEstimatedTime), undefined],
                [t("Opened"), dayjs(signal.pendingAt || signal.scheduledAt).format("DD.MM.YYYY HH:mm"), undefined],
                [t("Strategy"), signal.strategyName, undefined],
            ].map(([label, value, color], index, list) => (
                <div key={String(label)} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: isMobile ? "9px 0" : "8px 0", borderBottom: index < list.length - 1 ? "1px solid var(--border)" : 0, fontSize: 13 }}>
                    <span style={{ color: "var(--text-3)" }}>{label}</span>
                    <span className="mono" style={{ textAlign: "right", color: color as string | undefined }}>{value}</span>
                </div>
            ))}
        </>
    );

    const signalCard = signal ? (
        <button
            type="button"
            className="card"
            onClick={() => setInfoOpen(true)}
            style={isMobile
                ? { padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8, color: "var(--text)", textAlign: "left", cursor: "pointer", fontFamily: "inherit", width: "100%" }
                : { flex: "0 1 300px", minWidth: 260, padding: 16, display: "flex", flexDirection: "column", gap: 12, color: "var(--text)", textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}
        >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{t("Signal info")}</span>
                <Chip tone={positionTone(signal.position)} mono>{signal.position.toUpperCase()}</Chip>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>{infoRows}</div>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--accent)", fontWeight: 500 }}>
                {t("Open signal details")}
                <ChevronRightIcon size={16} />
            </span>
        </button>
    ) : (
        <div className="card" style={isMobile ? { padding: "12px 14px" } : { flex: "0 1 300px", minWidth: 260, padding: 16 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Signal info")}</span>
            <Empty>{t("No pending signal")}</Empty>
        </div>
    );

    const title = `${symbol || "—"} · ${t(INTERVAL_NAMES[interval])}`;

    return (
        <div className="page">
            <TabbedPageHead title={t("Price Charts")} subtitle={t("Candles by symbol and interval with the pending signal overlaid")} tabs={null} actions={actions} />
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {isMobile ? (
                <>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {symbolSelect}
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <span className="k">{t("Interval")}</span>
                            {intervalGroup}
                        </div>
                    </div>
                    <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{candles.length} {t("candles")}</span>
                        </div>
                        {chart}
                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{legend}</div>
                    </div>
                    {stats && (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, fontSize: 11.5 }}>
                            <span className="card" style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px" }}><span className="dim">{t("Last")}</span><span className="mono">{formatNumber(stats.last)}</span></span>
                            <span className="card" style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px" }}><span className="dim">{t("High")}</span><span className="mono">{formatNumber(stats.high)}</span></span>
                            <span className="card" style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px" }}><span className="dim">{t("Low")}</span><span className="mono">{formatNumber(stats.low)}</span></span>
                        </div>
                    )}
                    {signalCard}
                </>
            ) : (
                <>
                    <div className="card" style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        {symbolSelect}
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <span className="k">{t("Interval")}</span>
                            {intervalGroup}
                        </div>
                        <span style={{ flex: 1 }} />
                        {stats && (
                            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12.5 }}>
                                <span><span className="dim">{t("Last")}</span> <span className="mono" style={{ fontWeight: 600 }}>{formatNumber(stats.last)}</span></span>
                                <span><span className="dim">{t("High")}</span> <span className="mono">{formatNumber(stats.high)}</span></span>
                                <span><span className="dim">{t("Low")}</span> <span className="mono">{formatNumber(stats.low)}</span></span>
                                <span><span className="dim">{t("Candles")}</span> <span className="mono">{candles.length} × {interval}</span></span>
                            </div>
                        )}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
                        <div className="card" style={{ flex: "999 1 560px", minWidth: 0, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                                <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
                                <span style={{ flex: 1 }} />
                                {legend}
                            </div>
                            {chart}
                        </div>
                        {signalCard}
                    </div>
                </>
            )}
            {infoOpen && signal && <ChartInfoDialog signal={signal} onClose={() => setInfoOpen(false)} />}
        </div>
    );
};

export default PriceChartPage;

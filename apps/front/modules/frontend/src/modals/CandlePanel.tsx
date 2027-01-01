import { useMemo, useState } from "react";
import type { ICandleData } from "backtest-kit";

import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { CandleChart, type ICandleLevel, type ICandleMarker } from "../widgets/chart/CandleChart";
import { exceedsCandleLimit, focusCandles, type ICandleFocus } from "../widgets/chart/focus";
import { Empty } from "../widgets/common/Empty";
import { ErrorView } from "../widgets/common/ErrorView";
import { Spinner } from "../widgets/common/Spinner";

const INTERVAL_NAMES: Record<string, string> = {
    "1m": "1 minute",
    "15m": "15 minutes",
    "1h": "1 hour",
    "1d": "1 day",
};

/** Candles kept on the 330px mobile chart per timeframe */
export const MOBILE_LIMIT: Record<string, number> = { "1m": 40, "15m": 36, "1h": 24, "1d": 5 };

/** Why a loaded chart is empty: the window is too long for the timeframe, or the exchange had nothing */
export const describeMissingCandles = (interval: string, focus: ICandleFocus | null): string => {
    if (exceedsCandleLimit(focus, interval)) {
        return t("The signal is too long for this timeframe — switch to a longer one");
    }
    return t("No candles");
};

interface ICandlePanelProps {
    symbol: string;
    interval: string;
    /** null while loading */
    candles: ICandleData[] | null;
    error?: Error | null;
    onRetry?: () => void;
    levels: ICandleLevel[];
    markers?: ICandleMarker[];
    /** Event window the chart opens on */
    focus?: ICandleFocus | null;
}

/** Timeframe tab of the detail modals: title, visible candle count, legend, chart */
export const CandlePanel = ({ symbol, interval, candles, error = null, onRetry, levels, markers, focus = null }: ICandlePanelProps) => {
    const isMobile = useIsMobile();
    const [visible, setVisible] = useState<number | null>(null);
    const shown = useMemo(
        () => (candles ? (isMobile ? focusCandles(candles, focus, MOBILE_LIMIT[interval] || 40) : candles) : []),
        [candles, isMobile, focus, interval],
    );
    const legend = (
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {[["var(--profit)", "TP"], ["var(--accent)", t("Entry")], ["var(--loss)", "SL"]].map(([color, label]) => (
                <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: isMobile ? 11.5 : 12, color: "var(--text-2)" }}>
                    <span style={{ width: isMobile ? 16 : 18, height: 2, background: color }} />
                    {label}
                </span>
            ))}
        </div>
    );
    const renderChart = () => {
        if (error) {
            return <ErrorView error={error} onRetry={onRetry} />;
        }
        if (!candles) {
            return <Spinner fill />;
        }
        if (!shown.length) {
            return <Empty>{describeMissingCandles(interval, focus)}</Empty>;
        }
        return <CandleChart candles={shown} levels={levels} markers={markers} focus={focus} padBars={isMobile ? 3 : 20} height={isMobile ? 220 : 360} fill onVisibleCount={setVisible} />;
    };
    return (
        <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{symbol} · {t(INTERVAL_NAMES[interval] || interval)}</span>
                <span style={{ flex: 1 }} />
                {candles && shown.length > 0 && (
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{visible ?? shown.length} {t("of")} {candles.length} {t("candles")}</span>
                )}
                {!isMobile && legend}
            </div>
            <div className="card" style={{ padding: isMobile ? "10px 12px" : "14px 16px", display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: isMobile ? 240 : 380 }}>
                {renderChart()}
                {isMobile && legend}
            </div>
        </>
    );
};

export default CandlePanel;

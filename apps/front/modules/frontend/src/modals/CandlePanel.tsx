import type { ICandleData } from "backtest-kit";

import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { CandleChart, type ICandleLevel, type ICandleMarker } from "../widgets/chart/CandleChart";
import { focusCandles, type ICandleFocus } from "../widgets/chart/focus";
import { Empty } from "../widgets/common/Empty";

const INTERVAL_NAMES: Record<string, string> = {
    "1m": "1 minute",
    "15m": "15 minutes",
    "1h": "1 hour",
    "1d": "1 day",
};

/** Candles kept on the 330px mobile chart per timeframe */
const MOBILE_LIMIT: Record<string, number> = { "1m": 40, "15m": 36, "1h": 24, "1d": 5 };

interface ICandlePanelProps {
    symbol: string;
    interval: string;
    candles: ICandleData[] | null;
    levels: ICandleLevel[];
    markers?: ICandleMarker[];
    /** Event window the chart opens on */
    focus?: ICandleFocus | null;
}

/** Timeframe tab of the detail modals: title, candle count, legend, chart */
export const CandlePanel = ({ symbol, interval, candles, levels, markers, focus = null }: ICandlePanelProps) => {
    const isMobile = useIsMobile();
    const shown = candles ? (isMobile ? focusCandles(candles, focus, MOBILE_LIMIT[interval] || 40) : candles) : [];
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
    return (
        <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{symbol} · {t(INTERVAL_NAMES[interval] || interval)}</span>
                <span style={{ flex: 1 }} />
                <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{shown.length} {t("candles")}</span>
                {!isMobile && legend}
            </div>
            <div className="card" style={{ padding: isMobile ? "10px 12px" : "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                {shown.length ? <CandleChart candles={shown} levels={levels} markers={markers} focus={focus} height={isMobile ? 220 : 360} /> : <Empty>{t("No candles")}</Empty>}
                {isMobile && legend}
            </div>
        </>
    );
};

export default CandlePanel;

import { useEffect } from "react";

import ioc from "../lib";
import { t } from "../i18n";
import { useRuntimeInfo } from "../hooks/useRuntimeInfo";
import { formatPrice, formatWhen } from "../utils/format";

/** The engine clock moves, so the pill re-reads `runtime_info` this often */
const REFRESH_INTERVAL = 15_000;

interface IRuntimePillProps {
    compact?: boolean;
}

/** `symbol · when · currentPrice` from `view/runtime_info`, refreshed every 15 s and on click */
export const RuntimePill = ({ compact = false }: IRuntimePillProps) => {
    const { data, reload } = useRuntimeInfo();

    const refresh = () => {
        ioc.runtimeViewService.getRuntimeInfo.clear();
        void reload();
    };

    useEffect(() => {
        const timer = window.setInterval(refresh, REFRESH_INTERVAL);
        return () => window.clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!data) {
        return null;
    }

    const when = data.when ? new Date(data.when) : null;
    const title = data.backtest ? t("Backtest mode") : t("Live mode");

    if (compact) {
        return (
            <div className="mono pill" role="button" tabIndex={0} title={title} onClick={refresh} style={{ height: 36, fontSize: 11.5, padding: "0 2px", flex: "0 0 auto", cursor: "pointer" }}>
                <span style={{ padding: "0 10px", color: "var(--text)", fontWeight: 600 }}>{data.symbol}</span>
                <span style={{ padding: "0 10px", color: "var(--text)" }}>{formatPrice(data.currentPrice)}</span>
                <span style={{ padding: "0 10px" }}>{when ? formatWhen(when).replace(/ \d{4}$/, "") : "—"}</span>
            </div>
        );
    }

    return (
        <div className="mono pill" role="button" tabIndex={0} title={title} onClick={refresh} style={{ cursor: "pointer" }}>
            <span style={{ color: "var(--text)", fontWeight: 600 }}>{data.symbol}</span>
            <span>{when ? formatWhen(when) : "—"}</span>
            <span style={{ color: "var(--text)" }}>{formatPrice(data.currentPrice)}</span>
        </div>
    );
};

export default RuntimePill;

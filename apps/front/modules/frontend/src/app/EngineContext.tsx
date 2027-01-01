import { t } from "../i18n";
import { useStatusInfo } from "../hooks/useStatusInfo";
import { useRuntimeInfo } from "../hooks/useRuntimeInfo";

/** Sidebar / drawer card: strategy, `exchange · frame`, BACKTEST / LIVE badge */
export const EngineContext = () => {
    const { data: status } = useStatusInfo();
    const { data: runtime } = useRuntimeInfo();

    const context = status?.context;
    const backtest = runtime ? runtime.backtest : status?.backtest;

    return (
        <div
            style={{
                background: "var(--panel)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 6,
            }}
        >
            <span className="k">{t("Engine context")}</span>
            <span className="mono" style={{ fontSize: 12.5, color: "var(--text)" }}>
                {context?.strategyName || "—"}
            </span>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>
                {context ? [context.exchangeName, context.frameName].filter(Boolean).join(" · ") : "—"}
            </span>
            {backtest != null && (
                <span
                    className="mono"
                    style={{
                        alignSelf: "flex-start",
                        marginTop: 2,
                        padding: "2px 7px",
                        borderRadius: 5,
                        background: "var(--raised)",
                        color: "var(--text-2)",
                        fontSize: 10.5,
                        fontWeight: 600,
                        letterSpacing: "0.04em",
                    }}
                >
                    {backtest ? t("BACKTEST") : t("LIVE")}
                </span>
            )}
        </div>
    );
};

export default EngineContext;

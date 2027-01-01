import { useRuntimeInfo } from "../hooks/useRuntimeInfo";
import { formatPrice, formatWhen } from "../utils/format";

interface IRuntimePillProps {
    compact?: boolean;
}

/** `symbol · when · currentPrice` from `view/runtime_info` */
export const RuntimePill = ({ compact = false }: IRuntimePillProps) => {
    const { data } = useRuntimeInfo();

    if (!data) {
        return null;
    }

    const when = data.when ? new Date(data.when) : null;

    if (compact) {
        return (
            <div className="mono pill" style={{ height: 36, fontSize: 11.5, padding: "0 2px", flex: "0 0 auto" }}>
                <span style={{ padding: "0 10px", color: "var(--text)", fontWeight: 600 }}>{data.symbol}</span>
                <span style={{ padding: "0 10px", color: "var(--text)" }}>{formatPrice(data.currentPrice)}</span>
                <span style={{ padding: "0 10px" }}>{when ? formatWhen(when).replace(/ \d{4}$/, "") : "—"}</span>
            </div>
        );
    }

    return (
        <div className="mono pill">
            <span style={{ color: "var(--text)", fontWeight: 600 }}>{data.symbol}</span>
            <span>{when ? formatWhen(when) : "—"}</span>
            <span style={{ color: "var(--text)" }}>{formatPrice(data.currentPrice)}</span>
        </div>
    );
};

export default RuntimePill;

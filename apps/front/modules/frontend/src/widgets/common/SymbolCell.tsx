import type { ISymbolData } from "../../lib/services/global/SymbolGlobalService";
import { AppLink } from "../../app/AppLink";

interface ISymbolCellProps {
    symbol: string;
    meta?: ISymbolData | null;
    /** Only the round icon */
    iconOnly?: boolean;
    size?: number;
    /** Route the cell links to (Portfolio Overview filtered by the symbol); the click stays inside the cell */
    to?: string;
}

const FALLBACK_COLORS = ["#F5A524", "#7C8CFF", "#3DDC97", "#5AA9FF", "#FF7B7B", "#A3ACBF"];

const hashColor = (symbol: string) => {
    let hash = 0;
    for (const char of symbol) {
        hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    }
    return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
};

/** Round coin icon (`icon` of the symbol map, served by the backend) with display name and mono ticker */
export const SymbolCell = ({ symbol, meta, iconOnly = false, size = 24, to }: ISymbolCellProps) => {
    const icon = meta?.icon ? (
        <img
            src={meta.icon}
            alt=""
            width={size}
            height={size}
            style={{ width: size, height: size, borderRadius: "50%", flex: `0 0 ${size}px`, objectFit: "cover" }}
        />
    ) : (
        <span
            style={{
                width: size,
                height: size,
                borderRadius: "50%",
                background: meta?.color || hashColor(symbol),
                color: "#0B0E14",
                fontWeight: 700,
                fontSize: Math.round(size / 2),
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flex: `0 0 ${size}px`,
            }}
        >
            {symbol.slice(0, 1)}
        </span>
    );
    if (iconOnly) {
        return icon;
    }
    const names = (
        <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
            <span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {meta?.displayName || symbol}
            </span>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{symbol}</span>
        </span>
    );
    if (to) {
        return (
            <AppLink to={to} className="link-cell" onClick={(event) => event.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, color: "inherit", textDecoration: "none" }}>
                {icon}
                {names}
            </AppLink>
        );
    }
    return (
        <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {icon}
            {names}
        </span>
    );
};

export default SymbolCell;

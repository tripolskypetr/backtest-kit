import { useMemo, useState } from "react";

import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { ChevronDownIcon, ChevronRightIcon, SearchIcon } from "../../../app/icons";
import { IconButton } from "../../../widgets/common/IconButton";
import { Chip } from "../../../widgets/common/Chip";
import { formatNumber, formatPercent } from "../../../utils/format";
import type { StrategyStatus } from "backtest-kit";

interface IRecordViewProps {
    record: StrategyStatus;
    search: string;
    onSearch: (value: string) => void;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);

const PRICE_KEYS = new Set(["priceOpen", "priceTakeProfit", "priceStopLoss", "currentPrice", "price"]);

const valueTone = (key: string, value: unknown): string | undefined => {
    if (key === "position") {
        return value === "long" ? "var(--long)" : "var(--short)";
    }
    if (key === "priceTakeProfit") {
        return "var(--profit)";
    }
    if (key === "priceStopLoss") {
        return "var(--loss)";
    }
    return undefined;
};

const formatValue = (key: string, value: unknown): string => {
    if (value == null) {
        return "—";
    }
    if (typeof value === "number") {
        return PRICE_KEYS.has(key) ? formatNumber(value) : String(value);
    }
    if (typeof value === "boolean") {
        return value ? t("yes") : t("no");
    }
    if (typeof value === "object") {
        return JSON.stringify(value);
    }
    return String(value);
};

/** Flat key/value pairs of an object: `cost · multiplier` are joined like on the mockups */
const flatten = (value: Json): [string, unknown][] => {
    const entries = Object.entries(value).filter(([key]) => !key.startsWith("_"));
    const cost = entries.find(([key]) => key === "cost");
    const multiplier = entries.find(([key]) => key === "multiplier");
    const rest = entries.filter(([key]) => key !== "cost" && key !== "multiplier" && key !== "id");
    if (cost || multiplier) {
        rest.push(["cost · multiplier", `${cost ? `${formatNumber(Number(cost[1]), 0)} $` : "—"} · ${multiplier ? `${multiplier[1]}×` : "—"}`]);
    }
    return rest;
};

/** Parameter column of a commit queue item */
const commitParameter = (item: Json): string => {
    if (item.cost != null || item.totalEntries != null) {
        return `${t("cost")} ${formatNumber(Number(item.cost), 0)} $ · ${t("entries")} ${item.totalEntries ?? "—"}`;
    }
    if (item.percentToClose != null) {
        return `${t("close")} ${item.percentToClose}%`;
    }
    if (item.percentShift != null) {
        return `${t("shift")} ${formatPercent(Number(item.percentShift), 0)}`;
    }
    return "—";
};

const ACTION_COLOR: Record<string, string> = {
    "average-buy": "var(--warn)",
    "partial-profit": "var(--profit)",
    "partial-loss": "var(--loss)",
    "trailing-stop": "var(--loss)",
    "trailing-take": "var(--profit)",
    breakeven: "var(--long)",
};

/** Short summary of a collapsed signal section: `ETHUSDT · short · +2.71% peak · note` */
const signalSummary = (value: Json): string => {
    const parts: string[] = [];
    if (typeof value.symbol === "string") {
        parts.push(value.symbol);
    }
    if (typeof value.position === "string") {
        parts.push(value.position);
    }
    const peak = isObject(value._peak) && typeof value._peak.pnlPercentage === "number" ? value._peak.pnlPercentage : null;
    if (peak != null) {
        parts.push(`${formatPercent(peak)} ${t("peak")}`);
    }
    const note = value.closeNote || value.cancelNote || value.note;
    if (typeof note === "string" && note) {
        parts.push(note);
    }
    return parts.join(" · ");
};

/**
 * `control_status` record: every key of the strategy status is a collapsible
 * section — objects as key/value grids, the commit queue as a table.
 */
export const RecordView = ({ record, search, onSearch }: IRecordViewProps) => {
    const isMobile = useIsMobile();
    const [open, setOpen] = useState<Record<string, boolean>>({ createSignal: true, commitQueue: true });
    const [expandAll, setExpandAll] = useState(false);

    const sections = useMemo(
        () => Object.entries(record as unknown as Json).filter(([key]) => key !== "pendingSignalId"),
        [record],
    );

    const query = search.trim().toLowerCase();
    const matches = (key: string, value: unknown) =>
        !query || key.toLowerCase().includes(query) || formatValue(key, value).toLowerCase().includes(query);

    const isOpen = (key: string) => expandAll || !!open[key];
    const toggle = (key: string) => setOpen((state) => ({ ...state, [key]: !isOpen(key) }));

    const renderHeader = (key: string, summary: string) => (
        <button
            type="button"
            onClick={() => toggle(key)}
            style={{ display: "flex", alignItems: "center", gap: 8, padding: isMobile ? 0 : "6px 0 4px", minHeight: isMobile ? 36 : undefined, background: "transparent", border: 0, color: "var(--text)", cursor: "pointer", fontFamily: "inherit", textAlign: "left", width: "100%", minWidth: 0 }}
        >
            <span style={{ display: "inline-flex", color: "var(--text-3)" }}>{isOpen(key) ? <ChevronDownIcon /> : <ChevronRightIcon />}</span>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{key}</span>
            <span className="mono" style={{ fontSize: isMobile ? 10.5 : 11, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{summary}</span>
        </button>
    );

    const renderPairs = (value: Json) => {
        const pairs = flatten(value).filter(([key, entry]) => matches(key, entry));
        if (!pairs.length) {
            return null;
        }
        return (
            <div style={isMobile ? { display: "flex", flexDirection: "column" } : { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "8px 24px", paddingLeft: 26, fontSize: 13 }}>
                {pairs.map(([key, entry]) => (
                    <div key={key} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: isMobile ? "7px 0" : "6px 0", borderBottom: "1px solid var(--border-row)", fontSize: isMobile ? 12.5 : undefined }}>
                        <span style={{ color: "var(--text-3)" }}>{key}</span>
                        <span className={key === "note" && !isMobile ? undefined : "mono"} style={{ textAlign: "right", color: valueTone(key, entry) || (key === "note" ? "var(--text-2)" : "var(--text)") }}>
                            {formatValue(key, entry)}
                        </span>
                    </div>
                ))}
            </div>
        );
    };

    const renderQueue = (items: Json[]) => {
        const rows = items.filter((item) => !query || JSON.stringify(item).toLowerCase().includes(query));
        if (isMobile) {
            return rows.map((item, index) => (
                <div key={index} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border-row)", fontSize: 12.5 }}>
                    <span className="mono" style={{ color: ACTION_COLOR[String(item.action)] || "var(--text)", flex: 1 }}>{String(item.action)}</span>
                    <span className="mono" style={{ color: "var(--text-2)" }}>{commitParameter(item)}</span>
                    <span className="mono">{formatNumber(Number(item.currentPrice))}</span>
                </div>
            ));
        }
        return (
            <div style={{ paddingLeft: 26, overflowX: "auto" }}>
                <table className="t" style={{ minWidth: 520 }}>
                    <thead>
                        <tr>
                            <th style={{ width: "26%" }}>{t("Action")}</th>
                            <th style={{ width: "18%" }}>{t("Symbol")}</th>
                            <th style={{ width: "18%" }}>{t("Mode")}</th>
                            <th style={{ width: "20%" }}>{t("Parameter")}</th>
                            <th style={{ width: "18%" }}>{t("Current price")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((item, index) => (
                            <tr key={index}>
                                <td className="mono" style={{ color: ACTION_COLOR[String(item.action)] || "var(--text)" }}>{String(item.action)}</td>
                                <td className="mono">{String(item.symbol ?? "—")}</td>
                                <td><Chip>{item.backtest ? t("backtest") : t("live")}</Chip></td>
                                <td className="mono">{commitParameter(item)}</td>
                                <td className="mono">{formatNumber(Number(item.currentPrice))}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    };

    return (
        <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column", gap: isMobile ? 8 : 0, padding: isMobile ? "12px 14px" : 0 }}>
            {isMobile ? (
                <>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{t("Strategy status")}</span>
                        <IconButton label={t("Search fields")} onClick={() => onSearch(window.prompt(t("Search fields"), search) ?? search)}>
                            <SearchIcon />
                        </IconButton>
                        <button className="btn" type="button" style={{ height: 36, padding: "0 12px" }} onClick={() => setExpandAll((value) => !value)}>
                            {expandAll ? t("Collapse all") : t("Expand all")}
                        </button>
                    </div>
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--text-3)", wordBreak: "break-all" }}>
                        pendingSignalId {record.pendingSignalId || "—"}
                    </span>
                </>
            ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Strategy status")}</span>
                    <span className="mono" style={{ fontSize: 11.5, color: "var(--text-3)" }}>pendingSignalId {record.pendingSignalId || "—"}</span>
                    <span style={{ flex: 1 }} />
                    <label style={{ display: "flex", alignItems: "center", gap: 8, height: 44, padding: "0 12px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--panel-2)", color: "var(--text-3)", flex: "0 1 260px" }}>
                        <span style={{ display: "inline-flex" }}><SearchIcon /></span>
                        <input
                            type="search"
                            aria-label={t("Search record")}
                            placeholder={t("Search fields")}
                            value={search}
                            onChange={(event) => onSearch(event.currentTarget.value)}
                            style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: 0, color: "var(--text)", font: "13px var(--font)" }}
                        />
                    </label>
                    <button className="btn" type="button" onClick={() => setExpandAll((value) => !value)}>
                        {expandAll ? t("Collapse all") : t("Expand all")}
                    </button>
                </div>
            )}
            <div style={{ padding: isMobile ? 0 : "4px 16px 14px", display: "flex", flexDirection: "column", gap: isMobile ? 4 : 14 }}>
                {sections.map(([key, value]) => {
                    if (Array.isArray(value)) {
                        return (
                            <div key={key} style={{ display: "flex", flexDirection: "column", gap: isMobile ? 4 : 6 }}>
                                {renderHeader(key, `${value.length} ${t("items")}`)}
                                {isOpen(key) && value.length > 0 && renderQueue(value as Json[])}
                            </div>
                        );
                    }
                    if (isObject(value)) {
                        const summary = key === "createSignal" ? String(value.id ?? "") : signalSummary(value);
                        return (
                            <div key={key} style={{ display: "flex", flexDirection: "column", gap: isMobile ? 4 : 6 }}>
                                {renderHeader(key, summary)}
                                {isOpen(key) && renderPairs(value)}
                            </div>
                        );
                    }
                    return (
                        <div key={key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {renderHeader(key, value == null ? "" : formatValue(key, value))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default RecordView;

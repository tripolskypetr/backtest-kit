import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { SymbolCell } from "../../../widgets/common/SymbolCell";

/** Portfolio Overview › Signals filtered to one symbol: the closed history behind a pending position */
const signalsOf = (symbol: string) => `/overview/signals?symbol=${encodeURIComponent(symbol)}`;
import { Chip, positionTone } from "../../../widgets/common/Chip";
import { Empty } from "../../../widgets/common/Empty";
import { formatPercent } from "../../../utils/format";
import type { IStatusRow } from "../../../model/StatusRow.model";
import type { StatusModel } from "../../../model/Status.model";
import type { ISymbolData } from "../../../lib/services/global/SymbolGlobalService";

export interface IStatusEntry {
    row: IStatusRow;
    detail: StatusModel | null;
}

interface IStatusListProps {
    entries: IStatusEntry[];
    selectedId: string | null;
    onSelect: (row: IStatusRow) => void;
    symbolMap: Record<string, ISymbolData> | null;
}

/** Left column: active signals grouped by strategy, side chip and PNL per row */
export const StatusList = ({ entries, selectedId, onSelect, symbolMap }: IStatusListProps) => {
    const isMobile = useIsMobile();
    const groups = new Map<string, IStatusEntry[]>();
    for (const entry of entries) {
        const list = groups.get(entry.row.strategyName) || [];
        list.push(entry);
        groups.set(entry.row.strategyName, list);
    }
    // `status_list` lists live runs; a run has an active signal only when `status_one` returned a record
    const pending = entries.filter((entry) => entry.detail).length;

    const rows = Array.from(groups.entries()).map(([strategy, list]) => (
        <div key={strategy} style={{ display: "contents" }}>
            <span className="k" style={{ padding: "10px 14px 6px" }}>{strategy}</span>
            {list.map(({ row, detail }) => {
                const active = row.id === selectedId;
                return (
                    <div
                        key={row.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        onClick={() => onSelect(row)}
                        onKeyDown={(event) => event.key === "Enter" && onSelect(row)}
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            padding: "8px 14px",
                            minHeight: 44,
                            color: "var(--text)",
                            background: active ? "var(--raised)" : "transparent",
                            borderRadius: 8,
                            margin: "0 6px",
                            cursor: "pointer",
                            textAlign: "left",
                        }}
                    >
                        <SymbolCell symbol={row.symbol} meta={symbolMap?.[row.symbol]} to={signalsOf(row.symbol)} />
                        <span style={{ flex: 1 }} />
                        {detail ? (
                            <>
                                <Chip tone={positionTone(detail.position)} mono>{detail.position.toUpperCase()}</Chip>
                                <span
                                    className={`mono tone-${detail.pnlPercentage < 0 ? "loss" : "profit"}`}
                                    style={{ fontWeight: 600, fontSize: 12.5, minWidth: 56, textAlign: "right" }}
                                >
                                    {formatPercent(detail.pnlPercentage)}
                                </span>
                            </>
                        ) : (
                            <Chip tone="muted">{t("no position")}</Chip>
                        )}
                    </div>
                );
            })}
        </div>
    ));

    if (isMobile) {
        return (
            <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Active signals")}</span>
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{pending} {t("pending")}</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", paddingBottom: 8 }}>
                    {entries.length ? rows : <Empty>{t("No active signals")}</Empty>}
                </div>
            </div>
        );
    }

    return (
        <div className="card" style={{ flex: "0 1 300px", minWidth: 260, display: "flex", flexDirection: "column", padding: "6px 0 8px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 14px 6px" }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{t("Active signals")}</span>
                <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{pending} {t("of")} {entries.length}</span>
            </div>
            {entries.length ? rows : <Empty>{t("No active signals")}</Empty>}
        </div>
    );
};

export default StatusList;

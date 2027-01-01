import { t } from "../../i18n";
import { useIsMobile } from "../../app/useIsMobile";
import { Kpi, kpiTone } from "../common/Kpi";
import { Empty } from "../common/Empty";
import { DcaLadderChart } from "../chart/DcaLadderChart";
import { formatMoney, formatNumber, formatPercent } from "../../utils/format";
import { getBaseAsset, getEffectiveAverage, getInvested } from "../../pages/view/status/statusMath";
import type { IPositionView } from "./positionView";

interface IPositionPanelsProps {
    view: IPositionView;
    /** Card with the candles of the position, rendered between the KPIs and the DCA ladder */
    chart?: React.ReactNode;
}

const Legend = ({ color, label, line = false, small = false }: { color: string; label: string; line?: boolean; small?: boolean }) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: small ? 11.5 : 12, color: "var(--text-2)" }}>
        <span style={line ? { width: small ? 16 : 18, height: 2, background: color } : { width: small ? 9 : 10, height: small ? 9 : 10, borderRadius: 2, background: color }} />
        {label}
    </span>
);

/** KPIs, DCA ladder, partial exits, peak / drawdown and accruals of a position (status page and signal modal) */
export const PositionPanels = ({ view, chart }: IPositionPanelsProps) => {
    const isMobile = useIsMobile();
    const invested = getInvested(view.entries) || view.cost;
    const effectiveAverage = view.entries.length ? getEffectiveAverage(view.entries) : view.priceOpen;
    const executed = view.partialExecuted || view.partials.reduce((sum, partial) => sum + partial.percent, 0);
    const lastRung = view.entries[view.entries.length - 1];
    const lastPartial = view.partials[view.partials.length - 1];
    const vsEntry = view.priceOpen ? ((effectiveAverage - view.priceOpen) / view.priceOpen) * 100 : 0;
    const asset = view.accruals.reduce((sum, accrual) => sum + (accrual.type === "asset" ? accrual.amount : 0), 0);
    const cash = view.accruals.reduce((sum, accrual) => sum + (accrual.type === "cash" ? accrual.amount : 0), 0);
    const accrualsLabel = view.accruals.length
        ? [asset ? `${formatNumber(asset, 5)} ${getBaseAsset(view.symbol)}` : "", cash ? formatMoney(cash, 2, false) : ""].filter(Boolean).join(" · ")
        : "—";
    const cashCount = view.accruals.filter((accrual) => accrual.type === "cash").length;
    const accrualsDetail = view.accruals.length
        ? cashCount === view.accruals.length
            ? `${cashCount} ${t("cash dividend")}${cashCount === 1 ? "" : "s"}`
            : `${view.accruals.length} ${t("accruals")}`
        : t("No accruals");
    const size = isMobile ? 22 : 26;

    return (
        <>
            <div className="kpi-grid" style={isMobile ? undefined : { gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))" }}>
                <Kpi label={t("PNL %")} value={formatPercent(view.pnlPercentage)} tone={kpiTone(view.pnlPercentage)} size={size} detail={`${isMobile ? t("Close") : t("Close price")} ${formatNumber(view.closePrice)}`} />
                <Kpi label={t("PNL $")} value={formatMoney(view.pnlCost)} tone={kpiTone(view.pnlCost)} size={size} detail={`${t("On")} ${formatNumber(view.pnlEntries, 0)} $ ${t("entries")}`} />
                <Kpi label={t("Invested")} value={`${formatNumber(invested)} $`} size={size} detail={`${t("Cost")} ${formatNumber(view.cost, 0)} $ · ${view.totalEntries} ${view.totalEntries === 1 ? t("entry") : t("entries")}`} />
                <Kpi label={isMobile ? t("Entries / mult.") : t("Entries / multiplier")} value={`${view.totalEntries} / ${view.multiplier}×`} size={size} detail={`${t("Partials")} ${view.totalPartials} · ${isMobile ? "" : `${t("executed")} `}${executed}%`} />
            </div>
            <div style={isMobile ? { display: "flex", flexDirection: "column", gap: 14 } : { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 12 }}>
                {chart}
                <div className="card" style={{ padding: isMobile ? "12px 14px" : "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Dollar cost averaging")}</span>
                        {!isMobile && (
                            <>
                                <span style={{ flex: 1 }} />
                                <Legend color="var(--warn)" label={t("Price")} />
                                <Legend color="var(--profit)" label={t("Cost")} />
                                <Legend color="var(--accent)" label={t("Eff. avg")} line />
                            </>
                        )}
                    </div>
                    {view.entries.length ? <DcaLadderChart entries={view.entries} effectiveAverage={effectiveAverage} compact={isMobile} /> : <Empty>{t("No entries")}</Empty>}
                    {isMobile && (
                        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                            <Legend small color="var(--warn)" label={t("Price")} />
                            <Legend small color="var(--profit)" label={t("Cost")} />
                            <Legend small color="var(--accent)" label={t("Eff. avg")} line />
                        </div>
                    )}
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5, flexDirection: isMobile ? "column" : "row" }}>
                        <span>
                            <span style={{ color: "var(--text-3)" }}>{t("Eff. avg")}</span>{" "}
                            <span className="mono" style={{ fontWeight: 600 }}>{formatNumber(effectiveAverage)} $</span>
                            {view.entries.length > 1 && (
                                <>
                                    {" · "}
                                    <span style={{ color: "var(--text-3)" }}>{t("vs entry")}</span>{" "}
                                    <span className={`mono tone-${vsEntry < 0 ? "loss" : "profit"}`}>{formatPercent(vsEntry)}</span>
                                </>
                            )}
                        </span>
                        {lastRung && (
                            <span>
                                <span style={{ color: "var(--text-3)" }}>{t("Rung")} {view.entries.length}</span>{" "}
                                <span className="mono">{formatNumber(lastRung.price)} · {formatNumber(lastRung.cost, 0)} ${lastRung.note ? ` · ${lastRung.note}` : ""}</span>
                            </span>
                        )}
                    </div>
                </div>
            </div>
            <div className="kpi-grid" style={isMobile ? undefined : { gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))" }}>
                <div className="card" style={{ padding: isMobile ? "12px 14px" : "14px 16px", display: "flex", flexDirection: "column", gap: 8, gridColumn: isMobile ? "1 / -1" : undefined }}>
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
                <Kpi label={t("Peak profit")} value={formatPercent(view.peak?.pnlPercentage ?? null, 2, false)} size={22} detail={view.peak ? `${t("at")} ${formatNumber(view.peak.price)}` : "—"} />
                <Kpi label={t("Max drawdown")} value={formatPercent(view.fall?.pnlPercentage ?? null, 2, false)} size={22} detail={view.fall ? `${t("at")} ${formatNumber(view.fall.price)}` : "—"} />
                <Kpi label={t("Accruals")} value={accrualsLabel} size={22} detail={accrualsDetail} />
            </div>
        </>
    );
};

export default PositionPanels;

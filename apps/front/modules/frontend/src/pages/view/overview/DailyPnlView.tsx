import { useMemo } from "react";
import type { IStorageSignalRow } from "backtest-kit";
import dayjs from "dayjs";

import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { Kpi, kpiTone } from "../../../widgets/common/Kpi";
import { Empty } from "../../../widgets/common/Empty";
import { DailyPnlChart } from "../../../widgets/chart/DailyPnlChart";
import { getDailyPnl } from "../../../utils/getDailyPnl";
import { formatMoney } from "../../../utils/format";
import { wordForm } from "../../../utils/wordForm";
import type { Mode } from "../../../lib/services/base/ModeService";

interface IDailyPnlViewProps {
    rows: IStorageSignalRow[];
    mode: Mode;
}

const Legend = ({ small = false }: { small?: boolean }) => {
    const size = small ? 9 : 10;
    const font = small ? 11.5 : 12;
    return (
        <>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: font, color: "var(--text-2)" }}>
                <span style={{ width: size, height: size, borderRadius: 2, background: "var(--profit)" }} />
                {t("Profit day")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: font, color: "var(--text-2)" }}>
                <span style={{ width: size, height: size, borderRadius: 2, background: "var(--loss)" }} />
                {t("Loss day")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: font, color: "var(--text-2)" }}>
                <span style={{ width: small ? 16 : 18, height: 2, background: "var(--accent)" }} />
                {t("Cumulative")}
            </span>
        </>
    );
};

/** Realized PNL per day: four KPIs and the bars + cumulative chart, all from the storage rows */
export const DailyPnlView = ({ rows, mode }: IDailyPnlViewProps) => {
    const isMobile = useIsMobile();
    const days = useMemo(() => getDailyPnl(rows), [rows]);

    const stats = useMemo(() => {
        let total = 0;
        let trades = 0;
        let wins = 0;
        let losses = 0;
        let best = days[0] || null;
        for (const day of days) {
            total += day.pnl;
            trades += day.count;
            wins += day.wins;
            losses += day.losses;
            if (best && day.pnl > best.pnl) {
                best = day;
            }
        }
        return { total, trades, wins, losses, best };
    }, [days]);

    const modeLabel = mode === "live" ? t("live") : t("backtest");

    return (
        <>
            <div className="kpi-grid">
                <Kpi
                    label={t("Total PNL")}
                    value={formatMoney(stats.total)}
                    tone={kpiTone(stats.total)}
                    detail={isMobile ? `${t("Realized")}, ${modeLabel}` : `${t("Sum of realized PNL")}, ${modeLabel}`}
                />
                <Kpi
                    label={t("Trading days")}
                    value={days.length}
                    detail={isMobile ? t("With at least one close") : t("Days with at least one close")}
                />
                <Kpi
                    label={t("Closed trades")}
                    value={stats.trades}
                    detail={`${stats.wins} ${t("won")} · ${stats.losses} ${t("lost")}`}
                />
                <Kpi
                    label={t("Best day")}
                    value={stats.best ? formatMoney(stats.best.pnl) : "—"}
                    tone={stats.best ? kpiTone(stats.best.pnl) : undefined}
                    detail={
                        stats.best
                            ? `${dayjs(stats.best.stamp).format("DD.MM.YYYY")} · ${stats.best.count} ${wordForm(stats.best.count, { one: t("trade"), many: t("trades") })}`
                            : t("No closed trades")
                    }
                />
            </div>
            {isMobile ? (
                <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Daily PNL")}</span>
                    </div>
                    {days.length ? <DailyPnlChart items={days} compact /> : <Empty>{t("No closed trades")}</Empty>}
                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <Legend small />
                    </div>
                </div>
            ) : (
                <div className="card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Daily PNL")}</span>
                        <span style={{ flex: 1 }} />
                        <Legend />
                    </div>
                    {days.length ? <DailyPnlChart items={days} /> : <Empty>{t("No closed trades")}</Empty>}
                </div>
            )}
        </>
    );
};

export default DailyPnlView;

import dayjs from "dayjs";

import { t } from "../../i18n";
import { formatNumber } from "../../utils/format";
import { toPlainString } from "../../utils/markdown";
import { Chip } from "../common/Chip";

interface IPartial {
    type: "profit" | "loss";
    percent: number;
    currentPrice: number;
    costBasisAtClose: number;
    entryCountAtClose: number;
    timestamp: number;
    note?: string;
}

interface IEntry {
    price: number;
    cost: number;
    timestamp: number;
    note?: string;
}

interface IAccrual {
    type: "asset" | "cash";
    amount: number;
    currentPrice: number;
    timestamp: number;
    note?: string;
}

interface IPositionHistoryProps {
    data: { partials?: IPartial[]; entries?: IEntry[]; accruals?: IAccrual[] };
}

const MAX_NOTE = 36;

const Section = ({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) => (
    <fieldset className="mantine-Fieldset-root" style={{ minWidth: 0 }}>
        <legend className="mantine-Fieldset-legend">{title}</legend>
        <span style={{ fontSize: 12, color: "var(--text-3)", display: "block", marginBottom: 8 }}>{subtitle}</span>
        <div style={{ display: "flex", flexDirection: "column" }}>{children}</div>
    </fieldset>
);

const Row = ({ primary, secondary, time }: { primary: React.ReactNode; secondary: string; time: number }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border-row)", fontSize: 13 }}>
        <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 0 }}>
            <span style={{ fontWeight: 600 }}>{primary}</span>
            <span style={{ fontSize: 12, color: "var(--text-2)" }}>{secondary}</span>
        </span>
        <span className="mono" style={{ fontSize: 12, color: "var(--text-3)", whiteSpace: "nowrap" }}>{dayjs(time).format("DD.MM.YYYY HH:mm:ss")}</span>
    </div>
);

/** Position history of a public row: partial closes, DCA entries and accruals */
export const PositionHistory = ({ data }: IPositionHistoryProps) => {
    const partials = Array.isArray(data.partials) ? data.partials : [];
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const accruals = Array.isArray(data.accruals) ? data.accruals : [];
    if (!partials.length && !entries.length && !accruals.length) {
        return null;
    }
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Position History")}</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 16 }}>
                {partials.length > 0 && (
                    <Section title={t("Partials")} subtitle={t("Partial close history of the position")}>
                        {partials.map((row, index) => (
                            <Row
                                key={index}
                                primary={<><Chip tone={row.type === "profit" ? "profit" : "loss"}>{row.type === "profit" ? t("Partial Profit") : t("Partial Loss")}</Chip> {row.percent}% {t("at")} {formatNumber(row.currentPrice)} $</>}
                                secondary={[`${t("Cost basis")}: ${formatNumber(row.costBasisAtClose)} $`, `${t("Entries at close")}: ${row.entryCountAtClose}`, row.note ? toPlainString(row.note).slice(0, MAX_NOTE) : ""].filter(Boolean).join(" · ")}
                                time={row.timestamp}
                            />
                        ))}
                    </Section>
                )}
                {entries.length > 0 && (
                    <Section title={t("Entries")} subtitle={t("DCA entry history of the position")}>
                        {entries.map((row, index) => (
                            <Row
                                key={index}
                                primary={`${t("Entry")} #${index + 1}: ${formatNumber(row.price)} $`}
                                secondary={[`${t("Cost")}: ${formatNumber(row.cost)} $`, row.note ? toPlainString(row.note).slice(0, MAX_NOTE) : ""].filter(Boolean).join(" · ")}
                                time={row.timestamp}
                            />
                        ))}
                    </Section>
                )}
                {accruals.length > 0 && (
                    <Section title={t("Accruals")} subtitle={t("Dividend and accrual history of the position")}>
                        {accruals.map((row, index) => (
                            <Row
                                key={index}
                                primary={`${row.type === "cash" ? t("Cash") : t("Asset")} ${row.type === "cash" ? `${formatNumber(row.amount)} $` : row.amount}`}
                                secondary={[`${t("Price")}: ${formatNumber(row.currentPrice)} $`, row.note ? toPlainString(row.note).slice(0, MAX_NOTE) : ""].filter(Boolean).join(" · ")}
                                time={row.timestamp}
                            />
                        ))}
                    </Section>
                )}
            </div>
        </div>
    );
};

export default PositionHistory;

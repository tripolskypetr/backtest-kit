import type { ReactNode } from "react";

interface IKpiProps {
    label: string;
    value: ReactNode;
    /** Explanation line under the value */
    detail?: ReactNode;
    tone?: "profit" | "loss" | "accent" | "warn";
    /** Value font size, 28 by default (26/22/20 where the mockups shrink it) */
    size?: number;
}

/** KPI card: uppercase label, mono value, 12px detail */
export const Kpi = ({ label, value, detail, tone, size }: IKpiProps) => (
    <div className="card kpi">
        <span className="k">{label}</span>
        <span className={`mono v${tone ? ` tone-${tone}` : ""}`} style={size ? { fontSize: size } : undefined}>
            {value}
        </span>
        {detail != null && <span className="d">{detail}</span>}
    </div>
);

export const kpiTone = (value: number | null | undefined): "profit" | "loss" | undefined =>
    value == null || value === 0 ? undefined : value > 0 ? "profit" : "loss";

export default Kpi;

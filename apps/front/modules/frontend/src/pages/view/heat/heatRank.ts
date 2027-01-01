import type { HeatmapStatisticsModel } from "backtest-kit";

export type HeatRow = HeatmapStatisticsModel["symbols"][number];

export interface IHeatMetric {
    key: keyof HeatRow;
    label: string;
    /** Short label of the mobile tile */
    short: string;
    format: "percent" | "fixed";
}

/** Coloured columns of the heatmap, in table order; higher is better for every one (drawdown is negative) */
export const HEAT_METRICS: IHeatMetric[] = [
    { key: "totalPnl", label: "Total PNL", short: "Total PNL", format: "percent" },
    { key: "winRate", label: "Win rate", short: "Win rate", format: "percent" },
    { key: "profitFactor", label: "Profit factor", short: "Profit factor", format: "fixed" },
    { key: "sharpeRatio", label: "Sharpe", short: "Sharpe", format: "fixed" },
    { key: "sortinoRatio", label: "Sortino", short: "Sortino", format: "fixed" },
    { key: "calmarRatio", label: "Calmar", short: "Calmar", format: "fixed" },
    { key: "maxDrawdown", label: "Max drawdown", short: "Max DD", format: "percent" },
    { key: "expectancy", label: "Expectancy", short: "Expectancy", format: "fixed" },
    { key: "recoveryFactor", label: "Recovery", short: "Recovery", format: "fixed" },
];

/**
 * Cell background by rank among the symbols: the best of a column is 40 %
 * profit, the worst 40 % loss, the middle fades to the card colour.
 */
export const rankBackground = (rows: HeatRow[], row: HeatRow, key: keyof HeatRow): string | undefined => {
    const values = rows.map((entry) => entry[key]).filter((value): value is number => typeof value === "number" && !Number.isNaN(value));
    const value = row[key];
    if (typeof value !== "number" || Number.isNaN(value) || values.length < 2) {
        return undefined;
    }
    const sorted = [...values].sort((a, b) => b - a);
    const rank = sorted.indexOf(value);
    const position = 1 - rank / (sorted.length - 1);
    if (position === 0.5) {
        return undefined;
    }
    const strength = Math.round(Math.abs(position - 0.5) * 2 * 40);
    const color = position > 0.5 ? "var(--profit)" : "var(--loss)";
    return `color-mix(in srgb, ${color} ${strength}%, var(--panel))`;
};

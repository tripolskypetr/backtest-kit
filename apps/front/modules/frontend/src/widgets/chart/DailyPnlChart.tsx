import { useMemo } from "react";
import dayjs from "dayjs";

import type { IDailyPnl } from "../../model/DailyPnl.model";
import { axisLabels, formatTick, linearScale, pad, ticks, withZero } from "./scale";

interface IDailyPnlChartProps {
    items: IDailyPnl[];
    /** 330 px mobile variant: fewer labels, lower height */
    compact?: boolean;
}

const DESKTOP = { width: 1100, height: 320, left: 16, right: 56, top: 16, bottom: 36 };
const MOBILE = { width: 330, height: 220, left: 16, right: 40, top: 16, bottom: 36 };

/** Bars of the realized PNL per day with the cumulative line (SVG, as on the mockups) */
export const DailyPnlChart = ({ items, compact = false }: IDailyPnlChartProps) => {
    const box = compact ? MOBILE : DESKTOP;
    const plotRight = box.width - box.right;
    const plotBottom = box.height - box.bottom;

    const model = useMemo(() => {
        const values = items.flatMap((item) => [item.pnl, item.cumulative]);
        const [min, max] = pad(...withZero(Math.min(...values, 0), Math.max(...values, 0)));
        const y = linearScale([min, max], [plotBottom, box.top]);
        const slot = (plotRight - box.left) / Math.max(items.length, 1);
        const barWidth = slot * 0.62;
        const x = (index: number) => box.left + index * slot + (slot - barWidth) / 2;
        const center = (index: number) => x(index) + barWidth / 2;
        const labels = axisLabels(items.map((_, index) => center(index)), 56);
        return { y, slot, barWidth, x, center, labels, grid: ticks(min, max, 5) };
    }, [items, box.left, box.top, plotRight, plotBottom]);

    if (!items.length) {
        return null;
    }

    const { y, barWidth, x, center, labels, grid } = model;
    const zero = y(0);

    return (
        <svg
            viewBox={`0 0 ${box.width} ${box.height}`}
            width="100%"
            role="img"
            aria-label="Daily PNL bars with cumulative line"
            style={{ display: "block", fontFamily: "var(--mono)" }}
        >
            {grid.map((value) => (
                <g key={value}>
                    <line x1={box.left} y1={y(value)} x2={plotRight} y2={y(value)} stroke="var(--border)" strokeWidth={1} />
                    <text x={plotRight + 8} y={y(value) + 4} fontSize={11} fill="var(--text-3)">
                        {formatTick(value)}
                    </text>
                </g>
            ))}
            <line x1={box.left} y1={zero} x2={plotRight} y2={zero} stroke="var(--border-3)" strokeWidth={1} />
            {items.map((item, index) => {
                const top = Math.min(zero, y(item.pnl));
                const height = Math.max(1, Math.abs(y(item.pnl) - zero));
                return (
                    <g key={item.stamp}>
                        <rect
                            x={x(index)}
                            y={top}
                            width={barWidth}
                            height={height}
                            rx={2}
                            fill={item.pnl < 0 ? "var(--loss)" : "var(--profit)"}
                            opacity={0.85}
                        />
                        {labels.has(index) && (
                            <text x={center(index)} y={box.height - 12} fontSize={11} fill="var(--text-3)" textAnchor="middle">
                                {dayjs(item.stamp).format("DD.MM")}
                            </text>
                        )}
                    </g>
                );
            })}
            <polyline
                points={items.map((item, index) => `${center(index)},${y(item.cumulative)}`).join(" ")}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeLinejoin="round"
            />
            {items.map((item, index) => (
                <circle
                    key={`dot-${item.stamp}`}
                    cx={center(index)}
                    cy={y(item.cumulative)}
                    r={3}
                    fill="var(--bg)"
                    stroke="var(--accent)"
                    strokeWidth={2}
                />
            ))}
        </svg>
    );
};

export default DailyPnlChart;

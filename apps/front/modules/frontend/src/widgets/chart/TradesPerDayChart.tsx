import { useMemo } from "react";
import dayjs from "dayjs";

import type { IDailyTrades } from "../../model/DailyTrades.model";
import { axisLabels, linearScale, ticks } from "./scale";

interface ITradesPerDayChartProps {
    items: IDailyTrades[];
    compact?: boolean;
}

const DESKTOP = { width: 640, height: 220, left: 16, right: 36, top: 14, bottom: 34 };
const MOBILE = { width: 330, height: 180, left: 16, right: 36, top: 14, bottom: 34 };

/** Stacked bars per day: resolved (profit) at the bottom, rejected (loss) on top */
export const TradesPerDayChart = ({ items, compact = false }: ITradesPerDayChartProps) => {
    const box = compact ? MOBILE : DESKTOP;
    const plotRight = box.width - box.right;
    const plotBottom = box.height - box.bottom;

    const model = useMemo(() => {
        const max = Math.max(1, ...items.map((item) => item.count));
        const top = Math.ceil(max / 2) * 2;
        const y = linearScale([0, top], [plotBottom, box.top]);
        const slot = (plotRight - box.left) / Math.max(items.length, 1);
        const barWidth = slot * 0.6;
        const x = (index: number) => box.left + index * slot + (slot - barWidth) / 2;
        const labels = axisLabels(items.map((_, index) => x(index) + barWidth / 2), 56);
        return { y, slot, barWidth, x, labels, grid: ticks(0, top, 4) };
    }, [items, box.left, box.top, plotRight, plotBottom]);

    if (!items.length) {
        return null;
    }

    const { y, barWidth, x, labels, grid } = model;

    return (
        <svg
            viewBox={`0 0 ${box.width} ${box.height}`}
            width="100%"
            role="img"
            aria-label="Trades per day: resolved and rejected"
            style={{ display: "block", fontFamily: "var(--mono)" }}
        >
            {grid.map((value) => (
                <g key={value}>
                    <line x1={box.left} y1={y(value)} x2={plotRight} y2={y(value)} stroke="var(--border)" />
                    <text x={plotRight + 8} y={y(value) + 4} fontSize={11} fill="var(--text-3)">
                        {Math.round(value)}
                    </text>
                </g>
            ))}
            {items.map((item, index) => (
                <g key={item.stamp}>
                    {item.count > 0 && (
                        <rect x={x(index)} y={y(item.count)} width={barWidth} height={y(0) - y(item.count)} rx={2} fill="var(--loss)" opacity={0.8} />
                    )}
                    {item.resolved > 0 && (
                        <rect x={x(index)} y={y(item.resolved)} width={barWidth} height={y(0) - y(item.resolved)} rx={2} fill="var(--profit)" opacity={0.9} />
                    )}
                    {labels.has(index) && (
                        <text x={x(index) + barWidth / 2} y={box.height - 10} fontSize={11} fill="var(--text-3)" textAnchor="middle">
                            {dayjs(item.stamp).format("DD.MM")}
                        </text>
                    )}
                </g>
            ))}
        </svg>
    );
};

export default TradesPerDayChart;

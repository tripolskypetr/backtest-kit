import { useMemo } from "react";
import dayjs from "dayjs";

import type { IBalancePoint } from "../../model/Budget.model";
import { useElementSize } from "../../hooks/useElementSize";
import { axisLabels, linearScale, ticks } from "./scale";

interface IBalanceChartProps {
    points: IBalancePoint[];
    compact?: boolean;
    /** Fill the flex parent instead of the fixed box: the plot follows the card's height */
    fill?: boolean;
}

const DESKTOP = { width: 760, height: 260, left: 16, right: 70, top: 14, bottom: 34 };
const MOBILE = { width: 330, height: 200, left: 16, right: 48, top: 14, bottom: 34 };

const formatK = (value: number) => `${Math.round(value / 1000)}k`;

/** Capital (accent), deployed (warn) and free (profit) lines over the journal */
export const BalanceChart = ({ points, compact = false, fill = false }: IBalanceChartProps) => {
    const [hostRef, size] = useElementSize<HTMLDivElement>();
    const fixed = compact ? MOBILE : DESKTOP;
    const box = fill && size.width > 0 && size.height > 0 ? { ...fixed, width: size.width, height: size.height } : fixed;
    const plotRight = box.width - box.right;
    const plotBottom = box.height - box.bottom;

    const model = useMemo(() => {
        const values = points.flatMap((point) => [point.capital, point.gross - point.capital, point.free]);
        const max = Math.max(1, ...values);
        const min = Math.min(0, ...values);
        const span = max - min || 1;
        const y = linearScale([min - span * 0.15, max + span * 0.05], [plotBottom, box.top]);
        const first = points[0]?.timestamp ?? 0;
        const last = points[points.length - 1]?.timestamp ?? 1;
        const x = linearScale([first, last === first ? first + 1 : last], [box.left, plotRight]);
        // Labels by pixel distance, not by index: operations cluster in time, so index steps would collide
        const labels = axisLabels(points.map((point) => x(point.timestamp)), compact ? 44 : 56);
        return { x, y, labels, grid: ticks(min - span * 0.15, max + span * 0.05, 5) };
    }, [points, box.left, box.top, plotRight, plotBottom, compact]);

    if (!points.length) {
        return null;
    }

    const { x, y, labels, grid } = model;
    const line = (pick: (point: IBalancePoint) => number) => points.map((point) => `${x(point.timestamp).toFixed(1)},${y(pick(point)).toFixed(1)}`).join(" ");

    const svg = (
        <svg
            viewBox={`0 0 ${box.width} ${box.height}`}
            width={fill ? box.width : "100%"}
            height={fill ? box.height : undefined}
            role="img"
            aria-label="Capital, deployed and free balance over the frame"
            style={{ display: "block", fontFamily: "var(--mono)" }}
        >
            {grid.map((value) => (
                <g key={value}>
                    <line x1={box.left} y1={y(value)} x2={plotRight} y2={y(value)} stroke="var(--border)" />
                    <text x={plotRight + 8} y={y(value) + 4} fontSize={11} fill="var(--text-3)">{formatK(value)}</text>
                </g>
            ))}
            <polyline points={line((point) => point.capital)} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
            <polyline points={line((point) => point.gross - point.capital)} fill="none" stroke="var(--warn)" strokeWidth={2} strokeLinejoin="round" />
            <polyline points={line((point) => point.free)} fill="none" stroke="var(--profit)" strokeWidth={2} strokeLinejoin="round" />
            {points.map((point, index) =>
                labels.has(index) ? (
                    <text key={point.timestamp} x={x(point.timestamp)} y={box.height - 10} fontSize={11} fill="var(--text-3)" textAnchor="middle">
                        {dayjs(point.timestamp).format("DD.MM")}
                    </text>
                ) : null,
            )}
        </svg>
    );

    if (!fill) {
        return svg;
    }
    // The host is measured; the SVG is drawn at that exact size so text never scales
    return (
        <div ref={hostRef} style={{ flex: 1, minHeight: 220, width: "100%", overflow: "hidden" }}>
            {size.width > 0 && size.height > 0 && svg}
        </div>
    );
};

export default BalanceChart;

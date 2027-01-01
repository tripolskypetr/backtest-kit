import { useMemo } from "react";
import dayjs from "dayjs";

import { t } from "../../i18n";
import { formatNumber } from "../../utils/format";
import { axisLabels, linearScale, ticks } from "./scale";

export interface IDcaRung {
    price: number;
    cost: number;
    timestamp: number;
}

interface IDcaLadderChartProps {
    entries: IDcaRung[];
    /** Harmonic average of the rungs */
    effectiveAverage: number;
    compact?: boolean;
}

const DESKTOP = { width: 560, height: 240, left: 62, right: 46, top: 16, bottom: 34 };
const MOBILE = { width: 330, height: 220, left: 56, right: 40, top: 16, bottom: 34 };

/** DCA ladder: per rung a price bar (warn) and a cost bar (profit), dashed effective average line */
export const DcaLadderChart = ({ entries, effectiveAverage, compact = false }: IDcaLadderChartProps) => {
    const box = compact ? MOBILE : DESKTOP;
    const plotRight = box.width - box.right;
    const plotBottom = box.height - box.bottom;

    const model = useMemo(() => {
        const prices = [...entries.map((entry) => entry.price), effectiveAverage];
        const priceMin = Math.min(...prices);
        const priceMax = Math.max(...prices);
        const priceSpan = priceMax - priceMin || priceMax * 0.01 || 1;
        const priceDomain: [number, number] = [priceMin - priceSpan * 0.3, priceMax + priceSpan * 0.3];
        const costMax = Math.max(1, ...entries.map((entry) => entry.cost)) * 1.15;
        const priceY = linearScale(priceDomain, [plotBottom, box.top]);
        const costY = linearScale([0, costMax], [plotBottom, box.top]);
        const slot = (plotRight - box.left) / Math.max(entries.length, 1);
        const barWidth = Math.min(58.8, slot * 0.26);
        const gap = 6;
        const groupWidth = barWidth * 2 + gap;
        const x = (index: number) => box.left + index * slot + (slot - groupWidth) / 2;
        // `#12 · 07.02` needs about 80 units; rungs closer than that share one label
        const labels = axisLabels(entries.map((_, index) => x(index) + groupWidth / 2), 80);
        return { priceY, costY, priceDomain, costMax, barWidth, gap, x, groupWidth, labels };
    }, [entries, effectiveAverage, box.left, box.top, plotRight, plotBottom]);

    if (!entries.length) {
        return null;
    }

    const { priceY, costY, priceDomain, costMax, barWidth, gap, x, groupWidth, labels } = model;
    const priceTicks = ticks(priceDomain[0], priceDomain[1], 4);
    const costTicks = ticks(0, costMax, 4);

    return (
        <svg
            viewBox={`0 0 ${box.width} ${box.height}`}
            width="100%"
            role="img"
            aria-label="DCA ladder: entry price and cost per rung, effective average"
            style={{ display: "block", fontFamily: "var(--mono)" }}
        >
            {priceTicks.map((value, index) => (
                <g key={value}>
                    <line x1={box.left} y1={priceY(value)} x2={plotRight} y2={priceY(value)} stroke="var(--border)" />
                    <text x={box.left - 8} y={priceY(value) + 4} fontSize={11} fill="var(--text-3)" textAnchor="end">
                        {formatNumber(value, 0)}
                    </text>
                    <text x={plotRight + 8} y={priceY(value) + 4} fontSize={11} fill="var(--text-3)">
                        {Math.round(costTicks[index])} $
                    </text>
                </g>
            ))}
            {entries.map((entry, index) => (
                <g key={`${entry.timestamp}-${index}`}>
                    <rect x={x(index)} y={priceY(entry.price)} width={barWidth} height={Math.max(1, plotBottom - priceY(entry.price))} rx={2} fill="var(--warn)" opacity={0.9} />
                    <rect x={x(index) + barWidth + gap} y={costY(entry.cost)} width={barWidth} height={Math.max(1, plotBottom - costY(entry.cost))} rx={2} fill="var(--profit)" opacity={0.9} />
                    {labels.has(index) && (
                        <text x={x(index) + groupWidth / 2} y={box.height - 10} fontSize={11} fill="var(--text-3)" textAnchor="middle">
                            #{index + 1} · {dayjs(entry.timestamp).format("DD.MM")}
                        </text>
                    )}
                </g>
            ))}
            <line x1={box.left} y1={priceY(effectiveAverage)} x2={plotRight} y2={priceY(effectiveAverage)} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="6 5" />
            <text x={box.left + 6} y={priceY(effectiveAverage) - 9} fontSize={11} fill="var(--accent)">
                {t("Eff. avg")} {formatNumber(effectiveAverage)}
            </text>
        </svg>
    );
};

export default DcaLadderChart;

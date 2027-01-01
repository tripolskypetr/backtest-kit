interface IDonutChartProps {
    /** Count of the highlighted (green) share */
    won: number;
    total: number;
    /** Rendered size in px; the drawing is a 200×200 viewBox */
    size?: number;
    /** Caption under the percentage */
    caption: string;
}

const CX = 100;
const CY = 100;
const OUTER = 80;
const INNER = 58;

const polar = (radius: number, angle: number) => {
    const rad = ((angle - 90) * Math.PI) / 180;
    return [CX + radius * Math.cos(rad), CY + radius * Math.sin(rad)];
};

/** Ring sector from `start` to `end` degrees (clockwise from the top) */
const sector = (start: number, end: number) => {
    const sweep = end - start;
    const large = sweep > 180 ? 1 : 0;
    const [ox, oy] = polar(OUTER, start);
    const [ox2, oy2] = polar(OUTER, end);
    const [ix, iy] = polar(INNER, end);
    const [ix2, iy2] = polar(INNER, start);
    return `M${ox.toFixed(1)} ${oy.toFixed(1)}A${OUTER} ${OUTER} 0 ${large} 1 ${ox2.toFixed(1)} ${oy2.toFixed(1)}L${ix.toFixed(1)} ${iy.toFixed(1)}A${INNER} ${INNER} 0 ${large} 0 ${ix2.toFixed(1)} ${iy2.toFixed(1)}Z`;
};

/** Success ring: won share in profit colour, the rest in loss colour, percentage in the middle */
export const DonutChart = ({ won, total, size = 200, caption }: IDonutChartProps) => {
    const ratio = total > 0 ? won / total : 0;
    const split = Math.min(359.999, Math.max(0.001, ratio * 360));
    const percent = total > 0 ? Math.round(ratio * 100) : 0;
    return (
        <svg
            viewBox="0 0 200 200"
            width={size}
            height={size}
            role="img"
            aria-label={`${won} successful of ${total} signals`}
            style={{ display: "block", fontFamily: "var(--mono)" }}
        >
            {total > 0 ? (
                <>
                    {ratio > 0 && <path d={sector(0, split)} fill="var(--profit)" />}
                    {ratio < 1 && <path d={sector(split, 360)} fill="var(--loss)" />}
                </>
            ) : (
                <path d={sector(0, 359.999)} fill="var(--raised)" />
            )}
            <text x={CX} y={96} textAnchor="middle" fontSize={30} fontWeight={600} fill="var(--text)">
                {percent}%
            </text>
            <text x={CX} y={118} textAnchor="middle" fontSize={11} fill="var(--text-3)">
                {caption}
            </text>
        </svg>
    );
};

export default DonutChart;

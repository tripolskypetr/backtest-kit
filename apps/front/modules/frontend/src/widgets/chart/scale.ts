/** Linear scale helpers shared by the SVG charts */

export interface ILinearScale {
    (value: number): number;
    domain: [number, number];
    range: [number, number];
}

export const linearScale = (domain: [number, number], range: [number, number]): ILinearScale => {
    const [d0, d1] = domain;
    const [r0, r1] = range;
    const span = d1 - d0 || 1;
    const scale = ((value: number) => r0 + ((value - d0) / span) * (r1 - r0)) as ILinearScale;
    scale.domain = domain;
    scale.range = range;
    return scale;
};

/** `count` evenly spaced tick values from min to max */
export const ticks = (min: number, max: number, count = 5): number[] => {
    if (count < 2) {
        return [min];
    }
    const step = (max - min) / (count - 1);
    return Array.from({ length: count }, (_, index) => min + step * index);
};

/** Extends a domain so that it includes zero */
export const withZero = (min: number, max: number): [number, number] => [Math.min(0, min), Math.max(0, max)];

/** Adds head room so the highest bar does not touch the top */
export const pad = (min: number, max: number, ratio = 0.05): [number, number] => {
    const span = max - min || 1;
    return [min === 0 ? 0 : min - span * ratio, max === 0 ? 0 : max + span * ratio];
};

/**
 * Indexes of the axis labels that fit: walking left to right, a label is kept
 * only when it sits at least `minGap` (same units as `positions`) after the
 * previous kept one, and the last point always gets its label — the one
 * before it gives way when the two would collide. Works for time-scaled
 * series (clustered points) as well as evenly slotted bars.
 */
export const axisLabels = (positions: number[], minGap: number): Set<number> => {
    const kept: number[] = [];
    positions.forEach((position, index) => {
        if (!kept.length || position - positions[kept[kept.length - 1]] >= minGap) {
            kept.push(index);
        }
    });
    const last = positions.length - 1;
    if (last >= 0 && kept[kept.length - 1] !== last) {
        if (kept.length > 1 && positions[last] - positions[kept[kept.length - 1]] < minGap) {
            kept.pop();
        }
        kept.push(last);
    }
    return new Set(kept);
};

export const formatTick = (value: number): string => {
    const rounded = Math.round(value);
    if (rounded > 0) {
        return `+${rounded}`;
    }
    return String(rounded);
};

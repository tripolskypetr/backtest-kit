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

export const formatTick = (value: number): string => {
    const rounded = Math.round(value);
    if (rounded > 0) {
        return `+${rounded}`;
    }
    return String(rounded);
};

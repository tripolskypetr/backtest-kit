import dayjs from "dayjs";

import { getPriceScale } from "./getPriceScale";

const EMPTY = "—";

const isEmpty = (value: unknown): value is null | undefined =>
    value == null || (typeof value === "number" && Number.isNaN(value));

/** Grouped thousands with a fixed number of decimals, `45 181,99` style of the mockups */
export const formatNumber = (value: number | null | undefined, digits = 2): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return new Intl.NumberFormat("ru-RU", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(value);
};

/** Price in quote currency with decimals picked by magnitude, e.g. `45 181,99 $` */
export const formatPrice = (value: number | null | undefined, digits?: number): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return `${formatNumber(value, digits ?? getPriceScale(value))} $`;
};

/** Signed percent, e.g. `+12.47%` / `−3.14%` */
export const formatPercent = (value: number | null | undefined, digits = 2, signed = true): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    const fixed = Math.abs(value).toFixed(digits);
    if (value < 0) {
        return `−${fixed}%`;
    }
    return `${signed && value > 0 ? "+" : ""}${fixed}%`;
};

/** Signed money amount, e.g. `+1.24 $` / `−1.20 $` */
export const formatMoney = (value: number | null | undefined, digits = 2, signed = true): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    const fixed = Math.abs(value).toFixed(digits);
    if (value < 0) {
        return `−${fixed} $`;
    }
    return `${signed && value > 0 ? "+" : ""}${fixed} $`;
};

/** Plain ratio / count, e.g. `1.83` */
export const formatFixed = (value: number | null | undefined, digits = 2): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return value.toFixed(digits);
};

export const formatDateTime = (value: number | string | Date | null | undefined): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return dayjs(value).format("DD.MM.YYYY HH:mm:ss");
};

export const formatDateTimeShort = (value: number | string | Date | null | undefined): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return dayjs(value).format("DD.MM HH:mm");
};

export const formatDate = (value: number | string | Date | null | undefined): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return dayjs(value).format("DD.MM.YYYY");
};

export const formatTime = (value: number | string | Date | null | undefined): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return dayjs(value).format("HH:mm");
};

/** Header runtime pill: `12:00 · 15 Feb 2024` */
export const formatWhen = (value: number | string | Date | null | undefined): string => {
    if (isEmpty(value)) {
        return EMPTY;
    }
    return dayjs(value).format("HH:mm · D MMM YYYY");
};

/** Short id for subtitles: first 8 characters of a UUID */
export const shortId = (value: string | null | undefined): string =>
    value ? value.slice(0, 8) : EMPTY;

export { EMPTY };

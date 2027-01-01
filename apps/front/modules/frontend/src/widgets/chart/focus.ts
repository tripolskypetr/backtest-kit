import type { ICandleData } from "backtest-kit";

/** Time window of the event the chart is about (signal lifetime or a single moment), in ms */
export interface ICandleFocus {
    from: number;
    to: number;
}

/** Milliseconds of one candle per timeframe */
export const INTERVAL_MS: Record<string, number> = {
    "1m": 60_000,
    "3m": 180_000,
    "5m": 300_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "1h": 3_600_000,
    "2h": 7_200_000,
    "4h": 14_400_000,
    "6h": 21_600_000,
    "8h": 28_800_000,
    "12h": 43_200_000,
    "1d": 86_400_000,
};

/** The backend answers with no candles when the window spans more of them */
export const MAX_RANGE_CANDLES = 5_000;

/** Whether the backend refuses the window: more than `MAX_RANGE_CANDLES` candles of the timeframe between `from` and `to` */
export const exceedsCandleLimit = (focus: ICandleFocus | null, interval: string): boolean => {
    const step = INTERVAL_MS[interval];
    if (!focus || !step) {
        return false;
    }
    return Math.ceil((focus.to - focus.from) / step) > MAX_RANGE_CANDLES;
};

/** Candles kept on a small chart: the focus window, padded evenly on both sides up to the limit; a few bars always stay left of the window so its first marker is not cut */
export const focusCandles = (candles: ICandleData[], focus: ICandleFocus | null, limit: number): ICandleData[] => {
    if (candles.length <= limit) {
        return candles;
    }
    if (!focus) {
        return candles.slice(-limit);
    }
    let start = candles.findIndex((candle) => candle.timestamp >= focus.from);
    if (start === -1) {
        start = candles.length - 1;
    }
    let end = candles.findIndex((candle) => candle.timestamp > focus.to);
    if (end === -1) {
        end = candles.length;
    }
    // A fifth of the small chart, never under two bars, stays left of the window: the entry
    // marker's label (`Entry · DCA 1` once merged, ~50 px each side) is centred on its bar
    const minPad = Math.max(2, Math.ceil(limit * 0.2));
    const pad = Math.max(minPad, Math.floor((limit - Math.max(1, end - start)) / 2));
    const to = Math.min(candles.length, Math.max(0, start - pad) + limit);
    return candles.slice(Math.max(0, to - limit), to);
};

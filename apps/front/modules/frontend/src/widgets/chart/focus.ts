import type { ICandleData } from "backtest-kit";

/** Time window of the event the chart is about (signal lifetime or a single moment), in ms */
export interface ICandleFocus {
    from: number;
    to: number;
}

/** Candles kept on a small chart: the focus window, padded evenly on both sides up to the limit */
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
    const pad = Math.max(0, Math.floor((limit - Math.max(1, end - start)) / 2));
    const to = Math.min(candles.length, Math.max(0, start - pad) + limit);
    return candles.slice(Math.max(0, to - limit), to);
};

import { useEffect, useRef, type MutableRefObject } from "react";
import { createChart, type AutoscaleInfo, type IChartApi, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import type { ICandleData } from "backtest-kit";

import getPriceScale from "../../utils/getPriceScale";
import type { ICandleFocus } from "./focus";

export interface ICandleMarker {
    timestamp: number;
    position: "aboveBar" | "belowBar";
    shape: "circle" | "square" | "arrowUp" | "arrowDown";
    color: string;
    text?: string;
}

export interface ICandleLevel {
    price: number;
    /** Label on the right scale */
    title: string;
    color: string;
    dashed?: boolean;
}

interface ICandleChartProps {
    candles: ICandleData[];
    levels?: ICandleLevel[];
    markers?: ICandleMarker[];
    /** Window shown first (padded by `padBars` on each side); the user can pan and pinch from there */
    focus?: ICandleFocus | null;
    padBars?: number;
    height?: number;
    /** Receives the chart instance (Export image uses `takeScreenshot`) */
    apiRef?: MutableRefObject<IChartApi | null>;
    /** Number of candles inside the visible range, after every pan / pinch / resize */
    onVisibleCount?: (count: number) => void;
}

/** lightweight-charts draws UTC, so the axis gets timestamps shifted into the viewer's zone like the rest of the UI */
const toTime = (ms: number): UTCTimestamp => Math.floor((ms - new Date(ms).getTimezoneOffset() * 60_000) / 1000) as UTCTimestamp;

const COLORS = {
    bg: "#121722",
    text: "#7C869C",
    grid: "#1E2634",
    border: "#232C3B",
    up: "#3DDC97",
    down: "#FF7B7B",
};

/** Candles on lightweight-charts with TP / Entry / SL lines and event markers, in the design colours */
export const CandleChart = ({ candles, levels = [], markers = [], focus = null, padBars = 20, height = 260, apiRef, onVisibleCount }: ICandleChartProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const onVisibleCountRef = useRef(onVisibleCount);
    onVisibleCountRef.current = onVisibleCount;

    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        const chart = createChart(container, {
            width: container.clientWidth,
            height,
            layout: {
                backgroundColor: COLORS.bg,
                textColor: COLORS.text,
                fontFamily: '"Intel One Mono", ui-monospace, monospace',
                fontSize: 11,
            },
            grid: {
                vertLines: { color: COLORS.grid },
                horzLines: { color: COLORS.grid },
            },
            rightPriceScale: {
                borderColor: COLORS.border,
            },
            timeScale: {
                borderColor: COLORS.border,
                timeVisible: true,
                secondsVisible: false,
            },
            crosshair: {
                vertLine: { color: COLORS.border, labelBackgroundColor: "#1A2234" },
                horzLine: { color: COLORS.border, labelBackgroundColor: "#1A2234" },
            },
            localization: {
                priceFormatter: (price: number) =>
                    new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: getPriceScale(price) }).format(price),
            },
            handleScroll: { pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false, mouseWheel: false },
            handleScale: { axisPressedMouseMove: true, mouseWheel: false, pinch: true },
        });
        chartRef.current = chart;
        if (apiRef) {
            apiRef.current = chart;
        }

        const series = chart.addCandlestickSeries({
            upColor: COLORS.up,
            downColor: COLORS.down,
            borderVisible: false,
            wickUpColor: COLORS.up,
            wickDownColor: COLORS.down,
            lastValueVisible: false,
            priceLineVisible: false,
            // Keep every TP / Entry / SL line inside the visible price range
            autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
                const result = original();
                if (!result || !levels.length) {
                    return result;
                }
                const prices = levels.map((level) => level.price);
                return {
                    ...result,
                    priceRange: {
                        minValue: Math.min(result.priceRange.minValue, ...prices),
                        maxValue: Math.max(result.priceRange.maxValue, ...prices),
                    },
                };
            },
        });

        series.setData(
            candles.map((candle) => ({
                time: toTime(candle.timestamp),
                open: candle.open,
                high: candle.high,
                low: candle.low,
                close: candle.close,
            })),
        );

        for (const level of levels) {
            series.createPriceLine({
                price: level.price,
                color: level.color,
                lineWidth: 1,
                lineStyle: level.dashed === false ? 0 : 2,
                axisLabelVisible: true,
                title: level.title,
            });
        }

        if (markers.length && candles.length) {
            const first = candles[0].timestamp;
            const last = candles[candles.length - 1].timestamp;
            const list: SeriesMarker<Time>[] = markers
                .filter((marker) => marker.timestamp >= first && marker.timestamp <= last)
                .map((marker) => ({
                    time: toTime(marker.timestamp),
                    position: marker.position,
                    shape: marker.shape,
                    color: marker.color,
                    text: marker.text,
                }))
                .sort((a, b) => Number(a.time) - Number(b.time));
            series.setMarkers(list);
        }

        const applyRange = () => {
            if (focus && candles.length > 1) {
                const step = candles[1].timestamp - candles[0].timestamp;
                // The first marker may sit before the window (an entry before activation): keep it padded too
                const firstMarker = markers.reduce((acc, marker) => (marker.timestamp >= candles[0].timestamp ? Math.min(acc, marker.timestamp) : acc), focus.from);
                const from = Math.max(candles[0].timestamp, Math.min(focus.from, firstMarker) - step * padBars);
                const to = Math.min(candles[candles.length - 1].timestamp, focus.to + step * padBars);
                chart.timeScale().setVisibleRange({ from: toTime(from), to: toTime(to) });
                return;
            }
            chart.timeScale().fitContent();
        };
        applyRange();

        const reportVisible = (range: { from: number; to: number } | null) => {
            if (!range || !onVisibleCountRef.current) {
                return;
            }
            const first = Math.max(0, Math.ceil(range.from));
            const last = Math.min(candles.length - 1, Math.floor(range.to));
            onVisibleCountRef.current(Math.max(0, last - first + 1));
        };
        chart.timeScale().subscribeVisibleLogicalRangeChange(reportVisible);
        reportVisible(chart.timeScale().getVisibleLogicalRange());

        const observer = new ResizeObserver(() => {
            chart.applyOptions({ width: container.clientWidth });
            applyRange();
        });
        observer.observe(container);

        return () => {
            observer.disconnect();
            chart.timeScale().unsubscribeVisibleLogicalRangeChange(reportVisible);
            chart.remove();
            chartRef.current = null;
            if (apiRef) {
                apiRef.current = null;
            }
        };
    }, [candles, levels, markers, focus, padBars, height, apiRef]);

    return <div ref={containerRef} style={{ width: "100%", height, borderRadius: 8, overflow: "hidden" }} />;
};

export default CandleChart;

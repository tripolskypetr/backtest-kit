import { useEffect, useRef, type MutableRefObject } from "react";
import { createChart, type AutoscaleInfo, type IChartApi, type IPriceLine, type ISeriesApi, type LogicalRange, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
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
    /** Fill the flex parent: the chart follows the container's height as well as its width */
    fill?: boolean;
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

const NO_LEVELS: ICandleLevel[] = [];
const NO_MARKERS: ICandleMarker[] = [];

/** Room a marker label needs on each side of its bar: merged labels like `Dividend 0.00012 · Exit +1.67%` reach ~190 px */
const LABEL_PX = 96;

/**
 * Candles on lightweight-charts with TP / Entry / SL lines and event markers, in the design colours.
 * The chart is created once per mount and follows the container width through a ResizeObserver
 * (the AutoSizer pattern); data, levels, markers and the focus window are applied to the live
 * instance, so a re-render never rebuilds the chart or drops the user's pan.
 */
export const CandleChart = ({ candles, levels = NO_LEVELS, markers = NO_MARKERS, focus = null, padBars = 20, height = 260, fill = false, apiRef, onVisibleCount }: ICandleChartProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
    const priceLinesRef = useRef<IPriceLine[]>([]);
    const levelsRef = useRef(levels);
    levelsRef.current = levels;
    const candlesRef = useRef(candles);
    candlesRef.current = candles;
    const focusRef = useRef({ focus, padBars, markers });
    focusRef.current = { focus, padBars, markers };
    const onVisibleCountRef = useRef(onVisibleCount);
    onVisibleCountRef.current = onVisibleCount;
    const markersRef = useRef(markers);
    markersRef.current = markers;
    /** Bars within which same-side markers were last merged; 0 = nothing applied yet */
    const mergeBarsRef = useRef(0);

    /** Index of the candle a timestamp falls into: the last one at or before it (candles are sorted), the first when it is earlier than all */
    const indexAt = (list: ICandleData[], timestamp: number): number => {
        let low = 0;
        let high = list.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (list[middle].timestamp <= timestamp) {
                low = middle;
            } else {
                high = middle - 1;
            }
        }
        return low;
    };

    /**
     * Opens the chart on the focus window, or on every candle without one. The window is
     * set as a logical range, so the padding may reach past the first loaded candle into
     * empty space: the edge markers always get ~64 px for their labels, whatever the data
     */
    const applyRange = () => {
        const chart = chartRef.current;
        const container = containerRef.current;
        const list = candlesRef.current;
        const { focus: window, padBars: pad, markers: marks } = focusRef.current;
        if (!chart || !container || !list.length) {
            return;
        }
        if (window && list.length > 1) {
            // The first marker may sit before the window (an entry before activation): keep it padded too
            const firstMarker = marks.reduce((acc, marker) => (marker.timestamp >= list[0].timestamp ? Math.min(acc, marker.timestamp) : acc), window.from);
            const startIndex = indexAt(list, Math.min(window.from, firstMarker));
            const endIndex = Math.min(list.length - 1, indexAt(list, window.to));
            const span = Math.max(1, endIndex - startIndex + 1);
            // Plot width without the price axis; padding in bars that comes to LABEL_PX at the resulting bar spacing
            const plotWidth = Math.max(1, container.clientWidth - 64);
            const labelBars = Math.ceil((LABEL_PX * span) / Math.max(1, plotWidth - 2 * LABEL_PX));
            const bars = Math.max(pad, labelBars);
            chart.timeScale().setVisibleLogicalRange({ from: startIndex - bars, to: endIndex + bars });
            return;
        }
        chart.timeScale().fitContent();
    };

    /**
     * Draws the markers merged by proximity: same-side events closer than a label width at the
     * current bar spacing (same candle, the next one, or a dozen bars on a dense 1m chart) become one
     * marker with a joined label, because lightweight-charts would stack them over each other's text.
     * Re-run after every zoom, since the merge distance in bars follows the bar spacing.
     */
    const applyMarkers = (force = false) => {
        const chart = chartRef.current;
        const series = seriesRef.current;
        const list = candlesRef.current;
        const marks = markersRef.current;
        if (!chart || !series) {
            return;
        }
        if (!marks.length || !list.length) {
            mergeBarsRef.current = 0;
            series.setMarkers([]);
            return;
        }
        // The real spacing comes from the visible range: `options().barSpacing` is the initial option, zooming leaves it untouched
        const range = chart.timeScale().getVisibleLogicalRange();
        const scaleWidth = Math.max(1, (containerRef.current?.clientWidth || 0) - chart.priceScale("right").width());
        const barSpacing = range && range.to > range.from ? scaleWidth / (range.to - range.from) : 6;
        // Two labels centred on their bars overlap while the bars are closer than a label width
        const mergeBars = Math.max(1, Math.ceil((2 * LABEL_PX) / barSpacing));
        if (!force && mergeBars === mergeBarsRef.current) {
            return;
        }
        mergeBarsRef.current = mergeBars;
        const first = list[0].timestamp;
        const last = list[list.length - 1].timestamp;
        const step = list.length > 1 ? list[1].timestamp - list[0].timestamp : 0;
        // The candle a timestamp falls into (candles are sorted): markers are keyed by it, as the chart draws them
        const barOf = (timestamp: number): number => {
            let low = 0;
            let high = list.length - 1;
            while (low < high) {
                const middle = (low + high + 1) >> 1;
                if (list[middle].timestamp <= timestamp) {
                    low = middle;
                } else {
                    high = middle - 1;
                }
            }
            return list[low].timestamp;
        };
        const inRange = marks.filter((item) => item.timestamp >= first && item.timestamp <= last).sort((a, b) => a.timestamp - b.timestamp);
        const merged: (SeriesMarker<Time> & { bar: number })[] = [];
        for (const marker of inRange) {
            const bar = barOf(marker.timestamp);
            const previous = [...merged].reverse().find((item) => item.position === marker.position);
            if (previous && bar - previous.bar <= step * mergeBars) {
                previous.text = [previous.text, marker.text].filter(Boolean).join(" · ");
                continue;
            }
            merged.push({ bar, time: toTime(bar), position: marker.position, shape: marker.shape, color: marker.color, text: marker.text });
        }
        series.setMarkers(merged.map(({ bar: _bar, ...marker }) => marker).sort((a, b) => Number(a.time) - Number(b.time)));
    };

    // Mount: chart, series, resize observer, visible-range subscription
    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        const chart = createChart(container, {
            width: container.clientWidth,
            height: fill ? container.clientHeight || height : height,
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
            // Drag pans, the wheel and pinch zoom; vertical touch drags still scroll the page
            handleScroll: { pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false, mouseWheel: false },
            handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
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
                const lines = levelsRef.current;
                if (!result || !lines.length) {
                    return result;
                }
                const prices = lines.map((level) => level.price);
                return {
                    ...result,
                    priceRange: {
                        minValue: Math.min(result.priceRange.minValue, ...prices),
                        maxValue: Math.max(result.priceRange.maxValue, ...prices),
                    },
                };
            },
        });
        seriesRef.current = series;

        const reportVisible = (range: LogicalRange | null) => {
            // A new zoom changes the bar spacing, so the marker merge distance may change with it
            applyMarkers();
            if (!range || !onVisibleCountRef.current) {
                return;
            }
            const first = Math.max(0, Math.ceil(range.from));
            const last = Math.min(candlesRef.current.length - 1, Math.floor(range.to));
            onVisibleCountRef.current(Math.max(0, last - first + 1));
        };
        chart.timeScale().subscribeVisibleLogicalRangeChange(reportVisible);

        // Size follows the container; the visible window is the user's once they touched it
        let sized = container.clientWidth > 0;
        const observer = new ResizeObserver(() => {
            const width = container.clientWidth;
            if (!width) {
                return;
            }
            chart.applyOptions(fill ? { width, height: container.clientHeight || height } : { width });
            if (!sized) {
                sized = true;
                applyRange();
            }
        });
        observer.observe(container);

        return () => {
            observer.disconnect();
            chart.timeScale().unsubscribeVisibleLogicalRangeChange(reportVisible);
            chart.remove();
            chartRef.current = null;
            seriesRef.current = null;
            priceLinesRef.current = [];
            if (apiRef) {
                apiRef.current = null;
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!fill) {
            chartRef.current?.applyOptions({ height });
        }
    }, [height, fill]);

    // Data: the window is re-applied because new candles mean a new chart subject
    useEffect(() => {
        const series = seriesRef.current;
        if (!series) {
            return;
        }
        series.setData(
            candles.map((candle) => ({
                time: toTime(candle.timestamp),
                open: candle.open,
                high: candle.high,
                low: candle.low,
                close: candle.close,
            })),
        );
        applyRange();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [candles]);

    useEffect(() => {
        applyRange();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focus, padBars]);

    useEffect(() => {
        const series = seriesRef.current;
        if (!series) {
            return;
        }
        for (const line of priceLinesRef.current) {
            series.removePriceLine(line);
        }
        priceLinesRef.current = levels.map((level) =>
            series.createPriceLine({
                price: level.price,
                color: level.color,
                lineWidth: 1,
                lineStyle: level.dashed === false ? 0 : 2,
                axisLabelVisible: true,
                title: level.title,
            }),
        );
    }, [levels]);

    useEffect(() => {
        applyMarkers(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [markers, candles]);

    return <div ref={containerRef} style={fill ? { width: "100%", flex: 1, minHeight: 0, borderRadius: 8, overflow: "hidden" } : { width: "100%", height, borderRadius: 8, overflow: "hidden" }} />;
};

export default CandleChart;

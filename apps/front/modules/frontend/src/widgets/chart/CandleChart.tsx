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

    /** Opens the chart on the focus window (padded), or on every candle without one */
    const applyRange = () => {
        const chart = chartRef.current;
        const list = candlesRef.current;
        const { focus: window, padBars: pad, markers: marks } = focusRef.current;
        if (!chart || !list.length) {
            return;
        }
        if (window && list.length > 1) {
            const step = list[1].timestamp - list[0].timestamp;
            // The first marker may sit before the window (an entry before activation): keep it padded too
            const firstMarker = marks.reduce((acc, marker) => (marker.timestamp >= list[0].timestamp ? Math.min(acc, marker.timestamp) : acc), window.from);
            const start = Math.min(window.from, firstMarker);
            // At least `pad` bars, and a share of the window so the edge markers keep room for their labels
            const bars = Math.max(pad, Math.ceil(((window.to - start) / step) * 0.12));
            const from = Math.max(list[0].timestamp, start - step * bars);
            const to = Math.min(list[list.length - 1].timestamp, window.to + step * bars);
            chart.timeScale().setVisibleRange({ from: toTime(from), to: toTime(to) });
            return;
        }
        chart.timeScale().fitContent();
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
        const series = seriesRef.current;
        if (!series) {
            return;
        }
        if (!markers.length || !candles.length) {
            series.setMarkers([]);
            return;
        }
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
    }, [markers, candles]);

    return <div ref={containerRef} style={fill ? { width: "100%", flex: 1, minHeight: 0, borderRadius: 8, overflow: "hidden" } : { width: "100%", height, borderRadius: 8, overflow: "hidden" }} />;
};

export default CandleChart;

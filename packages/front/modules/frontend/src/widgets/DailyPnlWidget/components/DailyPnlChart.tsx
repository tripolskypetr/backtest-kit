import * as React from "react";
import { useRef, useLayoutEffect } from "react";

import {
    DeepPartial,
    ChartOptions,
    LineStyleOptions,
    SeriesOptionsCommon,
    MouseEventParams,
    BusinessDay,
} from "lightweight-charts";

import { createChart } from "lightweight-charts";

import { AutoSizer, dayjs, formatAmount } from "react-declarative";

import { makeStyles } from "../../../styles";
import IDailyPnl from "../../../model/DailyPnl.model";
import wordForm from "../../../utils/wordForm";
import { t } from "../../../i18n";

interface IChartProps {
    height: number;
    width: number;
    items: IDailyPnl[];
}

const useStyles = makeStyles()({
    root: {
        position: "relative",
    },
    tooltip: {
        position: "absolute",
        color: "gray",
        margin: 0,
        left: 5,
        top: 5,
        zIndex: 1,
        pointerEvents: "none",
    },
});

const PROFIT_COLOR = "#2EA96F";
const LOSS_COLOR = "#E25C5C";
const CUMULATIVE_COLOR = "#90cbfa";

const chartOptions: DeepPartial<ChartOptions> = {
    layout: {
        textColor: "#d1d4dc",
        backgroundColor: "#0000",
    },
    rightPriceScale: {
        scaleMargins: {
            top: 0.2,
            bottom: 0.2,
        },
    },
    crosshair: {
        vertLine: {
            width: 4,
            color: "#ebe0e301",
            style: 0,
        },
        horzLine: {
            visible: false,
            labelVisible: false,
        },
    },
    grid: {
        vertLines: {
            color: "#f8b3",
        },
        horzLines: {
            color: "#f8b3",
        },
    },
    handleScroll: {
        vertTouchDrag: false,
    },
};

const cumulativeSeriesOptions: DeepPartial<LineStyleOptions & SeriesOptionsCommon> = {
    color: CUMULATIVE_COLOR,
    lineWidth: 2,
    crosshairMarkerVisible: false,
    lastValueVisible: false,
    priceLineVisible: false,
};

type Ref = React.MutableRefObject<HTMLDivElement>;

/** Day stamps are milliseconds of local midnight; the chart wants a calendar day */
const TO_BUSINESS_DAY_FN = (stamp: number): BusinessDay => {
    const date = dayjs(stamp);
    return {
        year: date.get("year"),
        month: date.get("month") + 1,
        day: date.get("date"),
    };
};

const IS_SAME_DAY_FN = (a: BusinessDay, b: BusinessDay) =>
    a.year === b.year && a.month === b.month && a.day === b.day;

const FORMAT_SIGNED_FN = (value: number) => `${value >= 0 ? "+" : ""}${formatAmount(value)}$`;

const Chart = ({ height, width, items }: IChartProps) => {
    const { classes } = useStyles();

    const elementRef: Ref = useRef<HTMLDivElement>(undefined as never);
    const tooltipRef: Ref = useRef<HTMLDivElement>(undefined as never);

    useLayoutEffect(() => {
        const { current: chartElement } = elementRef;
        const { current: tooltipElement } = tooltipRef;

        const chart = createChart(chartElement, {
            ...chartOptions,
            height,
            width,
            localization: {
                priceFormatter: (price: number) => formatAmount(price),
            },
        });

        // Realized PNL of each day: green above zero, red below
        const pnlSeries = chart.addHistogramSeries({
            lastValueVisible: false,
            priceLineVisible: false,
        });

        // Running total across the days
        const cumulativeSeries = chart.addLineSeries({
            ...cumulativeSeriesOptions,
        });

        pnlSeries.setData(
            items.map(({ stamp, pnl }) => ({
                time: TO_BUSINESS_DAY_FN(stamp),
                value: pnl,
                color: pnl >= 0 ? PROFIT_COLOR : LOSS_COLOR,
            })),
        );

        cumulativeSeries.setData(
            items.map(({ stamp, cumulative }) => ({
                time: TO_BUSINESS_DAY_FN(stamp),
                value: cumulative,
            })),
        );

        const crosshairMoveHandler = ({ time }: MouseEventParams) => {
            if (!time) {
                tooltipElement.innerHTML = "";
                return;
            }
            try {
                const day = time as BusinessDay;
                const item = items.find(({ stamp }) => IS_SAME_DAY_FN(TO_BUSINESS_DAY_FN(stamp), day));
                if (item) {
                    const trades = `${item.count} ${wordForm(item.count, {
                        one: t("trade"),
                        many: t("trades"),
                    })}`;
                    tooltipElement.innerHTML = [
                        dayjs(item.stamp).format("DD/MM/YYYY"),
                        `${t("Day PNL")}: ${FORMAT_SIGNED_FN(item.pnl)}`,
                        `${t("Cumulative")}: ${FORMAT_SIGNED_FN(item.cumulative)}`,
                        `${trades} (${item.wins}/${item.losses})`,
                    ].join(", ");
                } else {
                    tooltipElement.innerHTML = "";
                }
            } catch (error) {
                console.log(error);
                tooltipElement.innerHTML = "";
            }
        };

        chart.timeScale().fitContent();

        chart.subscribeCrosshairMove(crosshairMoveHandler);

        return () => {
            chart.unsubscribeCrosshairMove(crosshairMoveHandler);
            chart.remove();
        };
    }, [height, width, items]);

    return (
        <div ref={elementRef} className={classes.root}>
            <p ref={tooltipRef} className={classes.tooltip} />
        </div>
    );
};

interface IDailyPnlChartProps {
    items: IDailyPnl[];
}

export const DailyPnlChart = ({ items }: IDailyPnlChartProps) => (
    <AutoSizer>
        {({ height, width }) => (
            <Chart height={height} width={width} items={items} />
        )}
    </AutoSizer>
);

export default DailyPnlChart;

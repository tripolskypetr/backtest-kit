import type { CandleInterval, ICandleData } from "backtest-kit";
import { trycatch } from "functools-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import ExchangeMockService from "../mock/ExchangeMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

export interface IPointCandlesDto {
    currentTime: number;
    interval: CandleInterval;
    symbol: string;
    exchangeName: string;
}

export interface IRangeCandlesDto {
    symbol: string;
    interval: CandleInterval;
    limit?: number;
    sDate?: number;
    eDate?: number;
}

export class ExchangeViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly exchangeMockService = inject<ExchangeMockService>(TYPES.exchangeMockService);

    /** Candles around a signal; a missing exchange yields an empty chart instead of an error */
    public getSignalCandles = trycatch(
        async (signalId: string, interval: CandleInterval): Promise<ICandleData[]> => {
            this.loggerService.log("exchangeViewService getSignalCandles", { signalId, interval });
            if (CC_ENABLE_MOCK) {
                return await this.exchangeMockService.getSignalCandles(signalId, interval);
            }
            return await request("/api/v1/view/candles_signal", { signalId, interval });
        },
        {
            fallback: (error) => console.log("exchangeViewService getSignalCandles exception", error),
            defaultValue: [] as ICandleData[],
        },
    );

    public getPointCandles = async (dto: IPointCandlesDto): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeViewService getPointCandles", { dto });
        if (CC_ENABLE_MOCK) {
            return await this.exchangeMockService.getPointCandles(dto);
        }
        return await request("/api/v1/view/candles_point", { ...dto });
    };

    public getLiveCandles = trycatch(
        async (signalId: string, interval: CandleInterval): Promise<ICandleData[]> => {
            this.loggerService.log("exchangeViewService getLiveCandles", { signalId, interval });
            if (CC_ENABLE_MOCK) {
                return await this.exchangeMockService.getLiveCandles(signalId, interval);
            }
            return await request("/api/v1/view/candles_live", { signalId, interval });
        },
        {
            fallback: (error) => console.log("exchangeViewService getLiveCandles exception", error),
            defaultValue: [] as ICandleData[],
        },
    );

    public getLastCandles = async (symbol: string, interval: CandleInterval): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeViewService getLastCandles", { symbol, interval });
        if (CC_ENABLE_MOCK) {
            return await this.exchangeMockService.getLastCandles(symbol, interval);
        }
        return await request("/api/v1/view/candles_last", { symbol, interval });
    };

    public getRangeCandles = async (dto: IRangeCandlesDto): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeViewService getRangeCandles", { dto });
        if (CC_ENABLE_MOCK) {
            return await this.exchangeMockService.getRangeCandles(dto);
        }
        return await request("/api/v1/view/candles_range", { ...dto });
    };
}

export default ExchangeViewService;

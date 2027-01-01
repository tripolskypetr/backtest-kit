import type { CandleInterval, ICandleData } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { IPointCandlesDto, IRangeCandlesDto } from "../view/ExchangeViewService";

export class ExchangeMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getSignalCandles = async (signalId: string, interval: CandleInterval): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeMockService getSignalCandles", { signalId, interval });
        return await request("/api/v1/mock/candles_signal", { signalId, interval });
    };

    public getPointCandles = async (dto: IPointCandlesDto): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeMockService getPointCandles", { dto });
        return await request("/api/v1/mock/candles_point", { ...dto });
    };

    public getLiveCandles = async (signalId: string, interval: CandleInterval): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeMockService getLiveCandles", { signalId, interval });
        return await request("/api/v1/mock/candles_live", { signalId, interval });
    };

    public getLastCandles = async (symbol: string, interval: CandleInterval): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeMockService getLastCandles", { symbol, interval });
        return await request("/api/v1/mock/candles_last", { symbol, interval });
    };

    public getRangeCandles = async (dto: IRangeCandlesDto): Promise<ICandleData[]> => {
        this.loggerService.log("exchangeMockService getRangeCandles", { dto });
        return await request("/api/v1/mock/candles_range", { ...dto });
    };
}

export default ExchangeMockService;

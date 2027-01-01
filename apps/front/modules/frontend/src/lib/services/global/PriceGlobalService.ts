import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class PriceGlobalService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getSignalPendingPrice = async (
        symbol: string,
        strategyName: string,
        exchangeName: string,
        frameName: string,
        backtest: boolean,
    ): Promise<number> => {
        this.loggerService.log("priceGlobalService getSignalPendingPrice", {
            symbol,
            strategyName,
            exchangeName,
            frameName,
            backtest,
        });
        return await request("/api/v1/global/signal_pending_price", {
            symbol,
            strategyName,
            exchangeName,
            frameName,
            backtest,
        });
    };
}

export default PriceGlobalService;

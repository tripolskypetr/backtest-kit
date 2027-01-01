import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { ControlStatusModel } from "../../../model/ControlStatus.model";
import type { IAverageBuyDto, IClosePendingDto, IOpenPendingDto, IStrategyContext } from "../view/ControlViewService";

export class ControlMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getStrategyStatus = async (symbol: string, context: IStrategyContext): Promise<ControlStatusModel> => {
        this.loggerService.log("controlMockService getStrategyStatus", { symbol, context });
        return await request("/api/v1/mock/control_status", { symbol, context });
    };

    public getAveragePrice = async (symbol: string, context: IStrategyContext): Promise<number> => {
        this.loggerService.log("controlMockService getAveragePrice", { symbol, context });
        return await request("/api/v1/mock/control_average_price", { symbol, context });
    };

    public commitOpenPending = async (symbol: string, context: IStrategyContext, dto: IOpenPendingDto): Promise<void> => {
        this.loggerService.log("controlMockService commitOpenPending", { symbol, context, dto });
        await request("/api/v1/mock/control_open_pending", { symbol, context, dto });
    };

    public commitAverageBuy = async (symbol: string, context: IStrategyContext, dto: IAverageBuyDto): Promise<void> => {
        this.loggerService.log("controlMockService commitAverageBuy", { symbol, context, dto });
        await request("/api/v1/mock/control_average_buy", { symbol, context, dto });
    };

    public commitClosePending = async (symbol: string, context: IStrategyContext, dto: IClosePendingDto): Promise<void> => {
        this.loggerService.log("controlMockService commitClosePending", { symbol, context, dto });
        await request("/api/v1/mock/control_close_pending", { symbol, context, dto });
    };

    public commitBreakeven = async (symbol: string, context: IStrategyContext): Promise<void> => {
        this.loggerService.log("controlMockService commitBreakeven", { symbol, context });
        await request("/api/v1/mock/control_breakeven", { symbol, context });
    };
}

export default ControlMockService;

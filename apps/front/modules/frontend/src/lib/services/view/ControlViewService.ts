import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import ControlMockService from "../mock/ControlMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { ControlStatusModel } from "../../../model/ControlStatus.model";

export interface IStrategyContext {
    strategyName: string;
    exchangeName: string;
}

export interface IOpenPendingDto {
    position: "long" | "short";
    cost: number;
    note: string;
}

export interface IAverageBuyDto {
    cost: number;
    note: string;
}

export interface IClosePendingDto {
    note: string;
}

const FETCH_PRICE_TTL = 2.5 * 60 * 1_000;
const FETCH_STATUS_TTL = 1.5 * 1_000;

const CONTEXT_KEY_FN = ([symbol, context]: [string, IStrategyContext]) =>
    `${symbol}-${context.strategyName}-${context.exchangeName}`;

export class ControlViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly controlMockService = inject<ControlMockService>(TYPES.controlMockService);

    public getStrategyStatus = ttl(
        async (symbol: string, context: IStrategyContext): Promise<ControlStatusModel> => {
            this.loggerService.log("controlViewService getStrategyStatus", { symbol, context });
            if (CC_ENABLE_MOCK) {
                return await this.controlMockService.getStrategyStatus(symbol, context);
            }
            return await request("/api/v1/view/control_status", { symbol, context });
        },
        { timeout: FETCH_STATUS_TTL, key: CONTEXT_KEY_FN },
    );

    public getAveragePrice = ttl(
        async (symbol: string, context: IStrategyContext): Promise<number> => {
            this.loggerService.log("controlViewService getAveragePrice", { symbol, context });
            if (CC_ENABLE_MOCK) {
                return await this.controlMockService.getAveragePrice(symbol, context);
            }
            return await request("/api/v1/view/control_average_price", { symbol, context });
        },
        { timeout: FETCH_PRICE_TTL, key: CONTEXT_KEY_FN },
    );

    public commitOpenPending = async (symbol: string, context: IStrategyContext, dto: IOpenPendingDto): Promise<void> => {
        this.loggerService.log("controlViewService commitOpenPending", { symbol, context, dto });
        if (CC_ENABLE_MOCK) {
            return await this.controlMockService.commitOpenPending(symbol, context, dto);
        }
        await request("/api/v1/view/control_open_pending", { symbol, context, dto });
    };

    public commitAverageBuy = async (symbol: string, context: IStrategyContext, dto: IAverageBuyDto): Promise<void> => {
        this.loggerService.log("controlViewService commitAverageBuy", { symbol, context, dto });
        if (CC_ENABLE_MOCK) {
            return await this.controlMockService.commitAverageBuy(symbol, context, dto);
        }
        await request("/api/v1/view/control_average_buy", { symbol, context, dto });
    };

    public commitClosePending = async (symbol: string, context: IStrategyContext, dto: IClosePendingDto): Promise<void> => {
        this.loggerService.log("controlViewService commitClosePending", { symbol, context, dto });
        if (CC_ENABLE_MOCK) {
            return await this.controlMockService.commitClosePending(symbol, context, dto);
        }
        await request("/api/v1/view/control_close_pending", { symbol, context, dto });
    };

    public commitBreakeven = async (symbol: string, context: IStrategyContext): Promise<void> => {
        this.loggerService.log("controlViewService commitBreakeven", { symbol, context });
        if (CC_ENABLE_MOCK) {
            return await this.controlMockService.commitBreakeven(symbol, context);
        }
        await request("/api/v1/view/control_breakeven", { symbol, context });
    };
}

export default ControlViewService;

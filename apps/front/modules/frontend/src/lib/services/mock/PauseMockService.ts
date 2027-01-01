import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { IStrategyContext } from "../view/ControlViewService";

export class PauseMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getPaused = async (symbol: string, context: IStrategyContext): Promise<boolean> => {
        this.loggerService.log("pauseMockService getPaused", { symbol, context });
        return await request("/api/v1/mock/pause_status", { symbol, context });
    };

    public setPaused = async (symbol: string, context: IStrategyContext, paused: boolean): Promise<void> => {
        this.loggerService.log("pauseMockService setPaused", { symbol, context, paused });
        await request("/api/v1/mock/pause_set", { symbol, context, paused });
    };
}

export default PauseMockService;

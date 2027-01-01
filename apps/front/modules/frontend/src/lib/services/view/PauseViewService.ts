import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import PauseMockService from "../mock/PauseMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { IStrategyContext } from "./ControlViewService";

export class PauseViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly pauseMockService = inject<PauseMockService>(TYPES.pauseMockService);

    public getPaused = async (symbol: string, context: IStrategyContext): Promise<boolean> => {
        this.loggerService.log("pauseViewService getPaused", { symbol, context });
        if (CC_ENABLE_MOCK) {
            return await this.pauseMockService.getPaused(symbol, context);
        }
        return await request("/api/v1/view/pause_status", { symbol, context });
    };

    public setPaused = async (symbol: string, context: IStrategyContext, paused: boolean): Promise<void> => {
        this.loggerService.log("pauseViewService setPaused", { symbol, context, paused });
        if (CC_ENABLE_MOCK) {
            return await this.pauseMockService.setPaused(symbol, context, paused);
        }
        await request("/api/v1/view/pause_set", { symbol, context, paused });
    };
}

export default PauseViewService;

import type { HeatmapStatisticsModel } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class HeatMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getStrategyHeatData = async (): Promise<HeatmapStatisticsModel> => {
        this.loggerService.log("heatMockService getStrategyHeatData");
        return await request("/api/v1/mock/heat_data");
    };

    public getStrategyHeatReport = async (): Promise<string> => {
        this.loggerService.log("heatMockService getStrategyHeatReport");
        return await request("/api/v1/mock/heat_report");
    };
}

export default HeatMockService;

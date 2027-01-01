import type { HeatmapStatisticsModel } from "backtest-kit";

import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import HeatMockService from "../mock/HeatMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

const TTL_TIMEOUT = 45_000;

export class HeatViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly heatMockService = inject<HeatMockService>(TYPES.heatMockService);

    public getStrategyHeatData = ttl(async (): Promise<HeatmapStatisticsModel> => {
        this.loggerService.log("heatViewService getStrategyHeatData");
        if (CC_ENABLE_MOCK) {
            return await this.heatMockService.getStrategyHeatData();
        }
        return await request("/api/v1/view/heat_data");
    }, { timeout: TTL_TIMEOUT });

    public getStrategyHeatReport = ttl(async (): Promise<string> => {
        this.loggerService.log("heatViewService getStrategyHeatReport");
        if (CC_ENABLE_MOCK) {
            return await this.heatMockService.getStrategyHeatReport();
        }
        return await request("/api/v1/view/heat_report");
    }, { timeout: TTL_TIMEOUT });
}

export default HeatViewService;

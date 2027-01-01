import type { PerformanceStatisticsModel } from "backtest-kit";

import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import PerformanceMockService from "../mock/PerformanceMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

const TTL_TIMEOUT = 45_000;

export class PerformanceViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly performanceMockService = inject<PerformanceMockService>(TYPES.performanceMockService);

    public getPerformanceData = ttl(async (): Promise<PerformanceStatisticsModel> => {
        this.loggerService.log("performanceViewService getPerformanceData");
        if (CC_ENABLE_MOCK) {
            return await this.performanceMockService.getPerformanceData();
        }
        return await request("/api/v1/view/performance_data");
    }, { timeout: TTL_TIMEOUT });

    public getPerformanceReport = ttl(async (): Promise<string> => {
        this.loggerService.log("performanceViewService getPerformanceReport");
        if (CC_ENABLE_MOCK) {
            return await this.performanceMockService.getPerformanceReport();
        }
        return await request("/api/v1/view/performance_report");
    }, { timeout: TTL_TIMEOUT });
}

export default PerformanceViewService;

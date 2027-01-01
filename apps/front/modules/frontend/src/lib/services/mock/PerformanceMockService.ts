import type { PerformanceStatisticsModel } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class PerformanceMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getPerformanceData = async (): Promise<PerformanceStatisticsModel> => {
        this.loggerService.log("performanceMockService getPerformanceData");
        return await request("/api/v1/mock/performance_data");
    };

    public getPerformanceReport = async (): Promise<string> => {
        this.loggerService.log("performanceMockService getPerformanceReport");
        return await request("/api/v1/mock/performance_report");
    };
}

export default PerformanceMockService;

import type { ILogEntry } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class LogMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getList = async (): Promise<ILogEntry[]> => {
        this.loggerService.log("logMockService getList");
        return await request("/api/v1/mock/log_list");
    };

    public getOne = async (id: string): Promise<ILogEntry | null> => {
        this.loggerService.log("logMockService getOne", { id });
        return await request(`/api/v1/mock/log_one/${id}`);
    };

    public findByFilter = async <T extends object = Record<string, string>>(
        filterData: T,
        limit?: number,
        offset?: number,
    ): Promise<ILogEntry[]> => {
        this.loggerService.log("logMockService findByFilter", { filterData, limit, offset });
        return await request("/api/v1/mock/log_filter", { filterData, limit, offset });
    };
}

export default LogMockService;

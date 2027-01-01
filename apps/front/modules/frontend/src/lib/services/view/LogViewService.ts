import type { ILogEntry } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import LogMockService from "../mock/LogMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

export class LogViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly logMockService = inject<LogMockService>(TYPES.logMockService);

    public getList = async (): Promise<ILogEntry[]> => {
        this.loggerService.log("logViewService getList");
        if (CC_ENABLE_MOCK) {
            return await this.logMockService.getList();
        }
        return await request("/api/v1/view/log_list");
    };

    public getOne = async (id: string): Promise<ILogEntry | null> => {
        this.loggerService.log("logViewService getOne", { id });
        if (CC_ENABLE_MOCK) {
            return await this.logMockService.getOne(id);
        }
        return await request(`/api/v1/view/log_one/${id}`);
    };

    public findByFilter = async <T extends object = Record<string, string>>(
        filterData: T,
        limit?: number,
        offset?: number,
    ): Promise<ILogEntry[]> => {
        this.loggerService.log("logViewService findByFilter", { filterData, limit, offset });
        if (CC_ENABLE_MOCK) {
            return await this.logMockService.findByFilter(filterData, limit, offset);
        }
        return await request("/api/v1/view/log_filter", { filterData, limit, offset });
    };
}

export default LogViewService;

import type { NotificationModel } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class NotificationMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getList = async (): Promise<NotificationModel[]> => {
        this.loggerService.log("notificationMockService getList");
        return await request("/api/v1/mock/notification_list");
    };

    public getOne = async (id: string): Promise<NotificationModel | null> => {
        this.loggerService.log("notificationMockService getOne", { id });
        return await request(`/api/v1/mock/notification_one/${id}`);
    };

    public findByFilter = async <T extends object = Record<string, string>>(
        filterData: T,
        limit?: number,
        offset?: number,
    ): Promise<NotificationModel[]> => {
        this.loggerService.log("notificationMockService findByFilter", { filterData, limit, offset });
        return await request("/api/v1/mock/notification_filter", { filterData, limit, offset });
    };
}

export default NotificationMockService;

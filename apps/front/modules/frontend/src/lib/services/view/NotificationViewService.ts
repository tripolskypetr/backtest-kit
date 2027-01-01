import type { NotificationModel } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import NotificationMockService from "../mock/NotificationMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

export class NotificationViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly notificationMockService = inject<NotificationMockService>(TYPES.notificationMockService);

    public getList = async (): Promise<NotificationModel[]> => {
        this.loggerService.log("notificationViewService getList");
        if (CC_ENABLE_MOCK) {
            return await this.notificationMockService.getList();
        }
        return await request("/api/v1/view/notification_list");
    };

    public getOne = async (id: string): Promise<NotificationModel | null> => {
        this.loggerService.log("notificationViewService getOne", { id });
        if (CC_ENABLE_MOCK) {
            return await this.notificationMockService.getOne(id);
        }
        return await request(`/api/v1/view/notification_one/${id}`);
    };

    public findByFilter = async <T extends object = Record<string, string>>(
        filterData: T,
        limit?: number,
        offset?: number,
    ): Promise<NotificationModel[]> => {
        this.loggerService.log("notificationViewService findByFilter", { filterData, limit, offset });
        if (CC_ENABLE_MOCK) {
            return await this.notificationMockService.findByFilter(filterData, limit, offset);
        }
        return await request("/api/v1/view/notification_filter", { filterData, limit, offset });
    };
}

export default NotificationViewService;

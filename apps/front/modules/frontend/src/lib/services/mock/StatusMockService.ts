import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { StatusModel } from "../../../model/Status.model";
import type { StatusInfoModel } from "../../../model/StatusInfo.model";
import type { IStatusRow } from "../../../model/StatusRow.model";

export class StatusMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getStatusList = async (): Promise<IStatusRow[]> => {
        this.loggerService.log("statusMockService getStatusList");
        return await request("/api/v1/mock/status_list");
    };

    public getStatusMap = async (): Promise<Record<string, IStatusRow>> => {
        this.loggerService.log("statusMockService getStatusMap");
        const list = await this.getStatusList();
        return list.reduce<Record<string, IStatusRow>>((acm, cur) => ({ ...acm, [cur.id]: cur }), {});
    };

    public getStatusOne = async (id: string): Promise<StatusModel | null> => {
        this.loggerService.log("statusMockService getStatusOne", { id });
        return await request(`/api/v1/mock/status_one/${id}`);
    };

    public getStatusInfo = async (): Promise<StatusInfoModel> => {
        this.loggerService.log("statusMockService getStatusInfo");
        return await request("/api/v1/mock/status_info");
    };
}

export default StatusMockService;

import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import StatusMockService from "../mock/StatusMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { StatusModel } from "../../../model/Status.model";
import type { StatusInfoModel } from "../../../model/StatusInfo.model";
import type { IStatusRow } from "../../../model/StatusRow.model";

const TTL_TIMEOUT = 45_000;

export class StatusViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly statusMockService = inject<StatusMockService>(TYPES.statusMockService);

    public getStatusList = async (): Promise<IStatusRow[]> => {
        this.loggerService.log("statusViewService getStatusList");
        if (CC_ENABLE_MOCK) {
            return await this.statusMockService.getStatusList();
        }
        return await request("/api/v1/view/status_list");
    };

    public getStatusMap = async (): Promise<Record<string, IStatusRow>> => {
        this.loggerService.log("statusViewService getStatusMap");
        if (CC_ENABLE_MOCK) {
            return await this.statusMockService.getStatusMap();
        }
        const list = await this.getStatusList();
        return list.reduce<Record<string, IStatusRow>>((acm, cur) => ({ ...acm, [cur.id]: cur }), {});
    };

    public getStatusOne = async (id: string): Promise<StatusModel | null> => {
        this.loggerService.log("statusViewService getStatusOne", { id });
        if (CC_ENABLE_MOCK) {
            return await this.statusMockService.getStatusOne(id);
        }
        return await request(`/api/v1/view/status_one/${id}`);
    };

    public getStatusInfo = ttl(async (): Promise<StatusInfoModel> => {
        this.loggerService.log("statusViewService getStatusInfo");
        if (CC_ENABLE_MOCK) {
            return await this.statusMockService.getStatusInfo();
        }
        return await request("/api/v1/view/status_info");
    }, { timeout: TTL_TIMEOUT });
}

export default StatusViewService;

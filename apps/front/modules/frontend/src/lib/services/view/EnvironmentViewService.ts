import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import EnvironmentMockService from "../mock/EnvironmentMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { EnvironmentData } from "../../../model/Environment.model";

const TTL_TIMEOUT = 45_000;

export class EnvironmentViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly environmentMockService = inject<EnvironmentMockService>(TYPES.environmentMockService);

    public getEnvironmentData = ttl(async (): Promise<EnvironmentData> => {
        this.loggerService.log("environmentViewService getEnvironmentData");
        if (CC_ENABLE_MOCK) {
            return await this.environmentMockService.getEnvironmentData();
        }
        return await request("/api/v1/view/environment_data");
    }, { timeout: TTL_TIMEOUT });
}

export default EnvironmentViewService;

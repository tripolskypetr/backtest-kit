import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { EnvironmentData } from "../../../model/Environment.model";

export class EnvironmentMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getEnvironmentData = async (): Promise<EnvironmentData> => {
        this.loggerService.log("environmentMockService getEnvironmentData");
        return await request("/api/v1/mock/environment_data");
    };
}

export default EnvironmentMockService;

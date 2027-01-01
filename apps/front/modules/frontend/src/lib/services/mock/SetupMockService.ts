import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { SetupData } from "../../../model/Setup.model";

export class SetupMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getSetupData = async (): Promise<SetupData> => {
        this.loggerService.log("setupMockService getSetupData");
        return await request("/api/v1/mock/setup_data");
    };
}

export default SetupMockService;

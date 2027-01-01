import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import SetupMockService from "../mock/SetupMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { SetupData } from "../../../model/Setup.model";

const TTL_TIMEOUT = 45_000;

export class SetupViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly setupMockService = inject<SetupMockService>(TYPES.setupMockService);

    public getSetupData = ttl(async (): Promise<SetupData> => {
        this.loggerService.log("setupViewService getSetupData");
        if (CC_ENABLE_MOCK) {
            return await this.setupMockService.getSetupData();
        }
        return await request("/api/v1/view/setup_data");
    }, { timeout: TTL_TIMEOUT });
}

export default SetupViewService;

import type { IRuntimeInfo } from "backtest-kit";

import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import RuntimeMockService from "../mock/RuntimeMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

const TTL_TIMEOUT = 5_000;

export class RuntimeViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly runtimeMockService = inject<RuntimeMockService>(TYPES.runtimeMockService);

    public getRuntimeInfo = ttl(async (): Promise<IRuntimeInfo> => {
        this.loggerService.log("runtimeViewService getRuntimeInfo");
        if (CC_ENABLE_MOCK) {
            return await this.runtimeMockService.getRuntimeInfo();
        }
        return await request("/api/v1/view/runtime_info");
    }, { timeout: TTL_TIMEOUT });
}

export default RuntimeViewService;

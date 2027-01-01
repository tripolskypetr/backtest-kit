import type { IRuntimeInfo } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class RuntimeMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getRuntimeInfo = async (): Promise<IRuntimeInfo> => {
        this.loggerService.log("runtimeMockService getRuntimeInfo");
        return await request("/api/v1/mock/runtime_info");
    };
}

export default RuntimeMockService;

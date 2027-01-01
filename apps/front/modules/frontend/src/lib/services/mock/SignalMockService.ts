import type { IPublicSignalRow } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class SignalMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getLastUpdateTimestamp = async (signalId: string): Promise<number> => {
        this.loggerService.log("signalMockService getLastUpdateTimestamp", { signalId });
        return await request(`/api/v1/mock/signal_last_update/${signalId}`);
    };

    public getPendingSignal = async (symbol: string): Promise<IPublicSignalRow | null> => {
        this.loggerService.log("signalMockService getPendingSignal", { symbol });
        return await request("/api/v1/mock/signal_pending", { symbol });
    };
}

export default SignalMockService;

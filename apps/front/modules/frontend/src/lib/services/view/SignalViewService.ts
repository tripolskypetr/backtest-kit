import type { IPublicSignalRow } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import SignalMockService from "../mock/SignalMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

export class SignalViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly signalMockService = inject<SignalMockService>(TYPES.signalMockService);

    public getLastUpdateTimestamp = async (signalId: string): Promise<number> => {
        this.loggerService.log("signalViewService getLastUpdateTimestamp", { signalId });
        if (CC_ENABLE_MOCK) {
            return await this.signalMockService.getLastUpdateTimestamp(signalId);
        }
        return await request(`/api/v1/view/signal_last_update/${signalId}`);
    };

    public getPendingSignal = async (symbol: string): Promise<IPublicSignalRow | null> => {
        this.loggerService.log("signalViewService getPendingSignal", { symbol });
        if (CC_ENABLE_MOCK) {
            return await this.signalMockService.getPendingSignal(symbol);
        }
        return await request("/api/v1/view/signal_pending", { symbol });
    };
}

export default SignalViewService;

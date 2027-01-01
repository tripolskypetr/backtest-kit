import type { IStorageSignalRow } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export class StorageMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public findSignalById = async (signalId: string): Promise<IStorageSignalRow | null> => {
        this.loggerService.log("storageMockService findSignalById", { signalId });
        return await request(`/api/v1/mock/storage_one/${signalId}`);
    };

    public listSignalLive = async (): Promise<IStorageSignalRow[]> => {
        this.loggerService.log("storageMockService listSignalLive");
        return await request("/api/v1/mock/storage_list/live");
    };

    public listSignalBacktest = async (): Promise<IStorageSignalRow[]> => {
        this.loggerService.log("storageMockService listSignalBacktest");
        return await request("/api/v1/mock/storage_list/backtest");
    };
}

export default StorageMockService;

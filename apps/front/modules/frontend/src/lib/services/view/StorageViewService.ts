import type { IStorageSignalRow } from "backtest-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import StorageMockService from "../mock/StorageMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

export class StorageViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly storageMockService = inject<StorageMockService>(TYPES.storageMockService);

    public findSignalById = async (signalId: string): Promise<IStorageSignalRow | null> => {
        this.loggerService.log("storageViewService findSignalById", { signalId });
        if (CC_ENABLE_MOCK) {
            return await this.storageMockService.findSignalById(signalId);
        }
        return await request(`/api/v1/view/storage_one/${signalId}`);
    };

    public listSignalLive = async (): Promise<IStorageSignalRow[]> => {
        this.loggerService.log("storageViewService listSignalLive");
        if (CC_ENABLE_MOCK) {
            return await this.storageMockService.listSignalLive();
        }
        return await request("/api/v1/view/storage_list/live");
    };

    public listSignalBacktest = async (): Promise<IStorageSignalRow[]> => {
        this.loggerService.log("storageViewService listSignalBacktest");
        if (CC_ENABLE_MOCK) {
            return await this.storageMockService.listSignalBacktest();
        }
        return await request("/api/v1/view/storage_list/backtest");
    };
}

export default StorageViewService;

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { IRunRow } from "../../../model/Run.model";

export class LiveGlobalService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public list = async (): Promise<IRunRow[]> => {
        this.loggerService.log("liveGlobalService list");
        return await request("/api/v1/global/live_list");
    };
}

export default LiveGlobalService;

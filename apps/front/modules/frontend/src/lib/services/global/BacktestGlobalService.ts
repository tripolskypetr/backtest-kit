import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { IRunRow } from "../../../model/Run.model";

export class BacktestGlobalService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public list = async (): Promise<IRunRow[]> => {
        this.loggerService.log("backtestGlobalService list");
        return await request("/api/v1/global/backtest_list");
    };
}

export default BacktestGlobalService;

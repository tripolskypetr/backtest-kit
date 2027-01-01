import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";
import type { IBudgetViewContext, TBudgetBalance, TBudgetHistoryRow } from "../../../model/Budget.model";

export class BudgetMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getBalance = async (context: IBudgetViewContext, when: number): Promise<TBudgetBalance | null> => {
        this.loggerService.log("budgetMockService getBalance", { context, when });
        return await request("/api/v1/mock/budget_balance", { context, when });
    };

    public getHistory = async (context: IBudgetViewContext, when: number): Promise<TBudgetHistoryRow[]> => {
        this.loggerService.log("budgetMockService getHistory", { context, when });
        return await request("/api/v1/mock/budget_history", { context, when });
    };
}

export default BudgetMockService;

import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import BudgetMockService from "../mock/BudgetMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { IBudgetViewContext, TBudgetBalance, TBudgetHistoryRow } from "../../../model/Budget.model";

const TTL_TIMEOUT = 5_000;

const CONTEXT_KEY_FN = ([context]: [IBudgetViewContext, number]) =>
    `${context.strategyName}-${context.exchangeName}-${context.frameName}`;

export class BudgetViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly budgetMockService = inject<BudgetMockService>(TYPES.budgetMockService);

    public getBalance = ttl(
        async (context: IBudgetViewContext, when: number): Promise<TBudgetBalance | null> => {
            this.loggerService.log("budgetViewService getBalance", { context, when });
            if (CC_ENABLE_MOCK) {
                return await this.budgetMockService.getBalance(context, when);
            }
            return await request("/api/v1/view/budget_balance", { context, when });
        },
        { timeout: TTL_TIMEOUT, key: CONTEXT_KEY_FN },
    );

    public getHistory = ttl(
        async (context: IBudgetViewContext, when: number): Promise<TBudgetHistoryRow[]> => {
            this.loggerService.log("budgetViewService getHistory", { context, when });
            if (CC_ENABLE_MOCK) {
                return await this.budgetMockService.getHistory(context, when);
            }
            return await request("/api/v1/view/budget_history", { context, when });
        },
        { timeout: TTL_TIMEOUT, key: CONTEXT_KEY_FN },
    );
}

export default BudgetViewService;

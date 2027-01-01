import type { IRuntimeInfo } from "backtest-kit";

import ioc from "../../../lib";
import type { IBalanceAsset, IBalanceKpi, IBalanceMeasure, IBalancePoint, IBudgetViewContext, TBudgetBalance, TBudgetHistoryRow } from "../../../model/Budget.model";

/**
 * Record key and logical time of the budget read, both from the running
 * strategy: `runtime_info` carries the context, the mode and `when` of the
 * current tick. The page never invents a time.
 */
export const getBudgetScope = (runtime: IRuntimeInfo): { context: IBudgetViewContext; when: number } => ({
    context: {
        strategyName: runtime.context.strategyName,
        exchangeName: runtime.context.exchangeName,
        frameName: runtime.context.frameName,
        backtest: runtime.backtest,
    },
    when: new Date(runtime.when).getTime(),
});

/** Initial capital of the record: the balance before the first row, or the current capital when the journal is empty */
const getInitialCapital = (balance: TBudgetBalance, history: TBudgetHistoryRow[]): number => {
    const first = history[0];
    if (!first) {
        return balance.capital;
    }
    if (first.type === "release") {
        return first.balance.capital - first.pnl;
    }
    return first.balance.capital;
};

const getKpi = (balance: TBudgetBalance, history: TBudgetHistoryRow[]): IBalanceKpi => {
    const overdrafts = history.filter(
        (row): row is Extract<TBudgetHistoryRow, { type: "reserve" }> => row.type === "reserve" && row.overdraft !== undefined,
    );
    return {
        capital: balance.capital,
        deployed: balance.deployed,
        free: balance.free,
        realized: balance.capital - getInitialCapital(balance, history),
        rejectCount: history.filter((row) => row.type === "reject").length,
        overdraftCount: overdrafts.length,
        overdraftTotal: overdrafts.reduce((acc, row) => acc + (row.overdraft ?? 0), 0),
        actionCount: history.length,
    };
};

/** One point per timestamp: the balance after the last row at that time */
const getCurve = (history: TBudgetHistoryRow[]): IBalancePoint[] => {
    const map = new Map<number, IBalancePoint>();
    for (const row of history) {
        map.set(row.timestamp, {
            timestamp: row.timestamp,
            capital: row.balance.capital,
            gross: row.balance.capital + row.balance.deployed,
            free: row.balance.free,
        });
    }
    return Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);
};

const getAssets = (balance: TBudgetBalance): IBalanceAsset[] =>
    Object.keys(balance.assets)
        .map((asset) => ({ asset, amount: balance.assets[asset] }))
        .sort((a, b) => a.asset.localeCompare(b.asset));

/** `budget_balance` + `budget_history` of the running strategy; null when it declared no budget */
export const fetchBalanceMeasure = async (runtime: IRuntimeInfo): Promise<IBalanceMeasure | null> => {
    const { context, when } = getBudgetScope(runtime);
    const [balance, history] = await Promise.all([
        ioc.budgetViewService.getBalance(context, when),
        ioc.budgetViewService.getHistory(context, when),
    ]);
    if (!balance) {
        return null;
    }
    return {
        mode: runtime.backtest ? "backtest" : "live",
        name: balance.name,
        when,
        balance,
        history,
        kpi: getKpi(balance, history),
        curve: getCurve(history),
        assets: getAssets(balance),
    };
};

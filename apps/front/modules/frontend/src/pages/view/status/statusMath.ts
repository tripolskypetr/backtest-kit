import type { StatusModel } from "../../../model/Status.model";

/** Harmonic mean of the rungs: total cost over total quantity */
export const getEffectiveAverage = (entries: StatusModel["positionEntries"]): number => {
    const totalCost = entries.reduce((sum, entry) => sum + entry.cost, 0);
    const totalQuantity = entries.reduce((sum, entry) => sum + entry.cost / entry.price, 0);
    return totalQuantity > 0 ? totalCost / totalQuantity : 0;
};

export const getInvested = (entries: StatusModel["positionEntries"]): number =>
    entries.reduce((sum, entry) => sum + entry.cost, 0);

/** Price implied by the realized percentage against the entry */
export const getClosePrice = (data: StatusModel): number =>
    data.position === "short"
        ? data.priceOpen * (1 - data.pnlPercentage / 100)
        : data.priceOpen * (1 + data.pnlPercentage / 100);

/** Base asset of a pair for accrual amounts (ETHUSDT → ETH) */
export const getBaseAsset = (symbol: string): string => symbol.replace(/(USDT|USDC|BUSD|FDUSD|USD|BTC|ETH)$/, "") || symbol;

export const getExecutedPercent = (data: StatusModel): number =>
    data.partialExecuted || data.positionPartials.reduce((sum, partial) => sum + partial.percent, 0);

export interface IAccrualTotals {
    asset: number;
    cash: number;
    count: number;
}

export const getAccrualTotals = (data: StatusModel): IAccrualTotals =>
    data.positionAccruals.reduce<IAccrualTotals>(
        (acm, accrual) => ({
            asset: acm.asset + (accrual.type === "asset" ? accrual.amount : 0),
            cash: acm.cash + (accrual.type === "cash" ? accrual.amount : 0),
            count: acm.count + 1,
        }),
        { asset: 0, cash: 0, count: 0 },
    );

import type { IStorageSignalRow } from "backtest-kit";

import type { StatusModel } from "../../model/Status.model";

interface IEntry {
    price: number;
    cost: number;
    timestamp: number;
    note?: string;
}

interface IPartial {
    type: "profit" | "loss";
    percent: number;
    currentPrice: number;
    costBasisAtClose: number;
    entryCountAtClose: number;
    timestamp: number;
    note?: string;
}

interface IAccrual {
    type: "asset" | "cash";
    amount: number;
    currentPrice: number;
    timestamp: number;
    note?: string;
}

interface IExtreme {
    price: number;
    timestamp: number;
    pnlPercentage: number;
    pnlCost: number;
}

/** What the position panels (KPIs, DCA ladder, partials, extremes, accruals) need, from either a status record or a storage row */
export interface IPositionView {
    symbol: string;
    position: "long" | "short";
    priceOpen: number;
    priceTakeProfit: number;
    priceStopLoss: number;
    /** null while the position is open */
    pnlPercentage: number | null;
    pnlCost: number | null;
    pnlEntries: number;
    closePrice: number | null;
    cost: number;
    totalEntries: number;
    totalPartials: number;
    multiplier: number;
    partialExecuted: number;
    entries: IEntry[];
    partials: IPartial[];
    accruals: IAccrual[];
    peak: IExtreme | null;
    fall: IExtreme | null;
}

export const positionViewOfStatus = (data: StatusModel): IPositionView => ({
    symbol: data.symbol,
    position: data.position,
    priceOpen: data.priceOpen,
    priceTakeProfit: data.priceTakeProfit,
    priceStopLoss: data.priceStopLoss,
    pnlPercentage: data.pnlPercentage,
    pnlCost: data.pnlCost,
    pnlEntries: data.pnlEntries,
    closePrice: data.position === "short" ? data.priceOpen * (1 - data.pnlPercentage / 100) : data.priceOpen * (1 + data.pnlPercentage / 100),
    cost: data.pnlEntries,
    totalEntries: data.totalEntries,
    totalPartials: data.totalPartials,
    multiplier: data.multiplier,
    partialExecuted: data.partialExecuted,
    entries: data.positionEntries,
    partials: data.positionPartials,
    accruals: data.positionAccruals,
    peak: data._peak || null,
    fall: data._fall || null,
});

type RowWithHistory = IStorageSignalRow & {
    entries?: IEntry[];
    partials?: IPartial[];
    accruals?: IAccrual[];
    _entry?: IEntry[];
    _partial?: IPartial[];
    _accruals?: IAccrual[];
    _peak?: IExtreme;
    _fall?: IExtreme;
};

export const positionViewOfRow = (row: IStorageSignalRow): IPositionView => {
    const data = row as RowWithHistory;
    const pnl = row.status === "closed" ? row.pnl : null;
    return {
        symbol: row.symbol,
        position: row.position,
        priceOpen: row.priceOpen,
        priceTakeProfit: row.priceTakeProfit,
        priceStopLoss: row.priceStopLoss,
        pnlPercentage: pnl ? pnl.pnlPercentage : null,
        pnlCost: pnl ? pnl.pnlCost : null,
        pnlEntries: pnl ? pnl.pnlEntries : row.cost,
        closePrice: pnl ? pnl.priceClose : null,
        cost: row.cost,
        totalEntries: row.totalEntries,
        totalPartials: row.totalPartials,
        multiplier: row.multiplier,
        partialExecuted: row.partialExecuted,
        entries: data.entries || data._entry || [],
        partials: data.partials || data._partial || [],
        accruals: data.accruals || data._accruals || [],
        peak: data._peak || null,
        fall: data._fall || null,
    };
};

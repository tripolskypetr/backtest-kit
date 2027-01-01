import { type IPublicSignalRow, type ISignalAccrual } from "backtest-kit";

type Partial = {
    type: "profit" | "loss";
    percent: number;
    currentPrice: number;
    costBasisAtClose: number;
    entryCountAtClose: number;
    timestamp: number;
    note?: string;
};

type Entry = {
    price: number;
    cost: number;
    timestamp: number;
    note?: string;
};

type Accrual = ISignalAccrual;

type Level = number;

/** Best / worst moment of the position */
export interface IStatusExtreme {
    price: number;
    timestamp: number;
    pnlPercentage: number;
    pnlCost: number;
}

export interface StatusModel {
    position: "short" | "long";
    status?: string;
    exchangeName: string;
    strategyName: string;
    symbol: string;
    signalId: string;
    totalEntries: number;
    totalPartials: number;
    originalPriceStopLoss: number;
    originalPriceTakeProfit: number;
    originalPriceOpen: number;
    priceOpen: number;
    priceTakeProfit: number;
    priceStopLoss: number;
    pnlPercentage: number;
    pnlCost: number;
    pnlEntries: number;
    partialExecuted: number;
    pendingAt: number;
    updatedAt: number;
    timestamp: number;
    minuteEstimatedTime: number;
    multiplier: number;
    positionLevels: Level[];
    positionEntries: Entry[];
    positionPartials: Partial[];
    positionAccruals: Accrual[];
    _peak?: IStatusExtreme;
    _fall?: IStatusExtreme;
}

export default StatusModel;

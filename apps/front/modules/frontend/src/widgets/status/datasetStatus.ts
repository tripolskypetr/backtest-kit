import type { HeatmapStatisticsModel, IStorageSignalRow } from "backtest-kit";

import type { StatusInfoModel } from "../../model/StatusInfo.model";

type ClosedSignal = Extract<IStorageSignalRow, { status: "closed" }>;
type HeatRow = HeatmapStatisticsModel["symbols"][number];
type SymbolStats = StatusInfoModel["symbols"][number] & HeatRow;

/** Statistics below this many closed signals are too noisy: the engine reports them as null */
const MIN_SAMPLE = 10;
/** Annualisation needs at least this calendar span */
const MIN_SPAN_DAYS = 14;
/** Above this raw trade frequency annualisation is unreliable */
const MAX_TRADES_PER_YEAR = 365;
const EPSILON = 1e-9;
const DAY_MS = 86_400_000;

const closedAt = (row: ClosedSignal) => row.closeTimestamp || row.updatedAt;
const openedAt = (row: ClosedSignal) => row.pendingAt || row.scheduledAt;
const durationMinutes = (row: ClosedSignal) => (closedAt(row) - openedAt(row)) / 60_000;

const mean = (values: number[]) => (values.length ? values.reduce((acm, value) => acm + value, 0) / values.length : null);
const sum = (values: number[]) => values.reduce((acm, value) => acm + value, 0);
const median = (values: number[]) => {
    if (!values.length) {
        return null;
    }
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Sample standard deviation (N − 1), null below the minimum sample */
const sampleStdDev = (values: number[]) => {
    if (values.length < MIN_SAMPLE) {
        return null;
    }
    const avg = mean(values) as number;
    return Math.sqrt(values.reduce((acm, value) => acm + (value - avg) ** 2, 0) / (values.length - 1));
};

/** Largest peak-to-trough decline of the cumulative PNL curve, as a positive magnitude */
const maxDrawdownOf = (pnls: number[]) => {
    let cumulative = 0;
    let peak = 0;
    let drawdown = 0;
    for (const pnl of pnls) {
        cumulative += pnl;
        peak = Math.max(peak, cumulative);
        drawdown = Math.max(drawdown, peak - cumulative);
    }
    return drawdown;
};

/** Longest run of wins / losses and the average PNL sum of such runs */
const streaks = (pnls: number[]) => {
    let maxWin = 0;
    let maxLoss = 0;
    let run = 0;
    let runSum = 0;
    let sign: 1 | -1 | 0 = 0;
    const winRuns: number[] = [];
    const lossRuns: number[] = [];
    const flush = () => {
        if (sign > 0) {
            winRuns.push(runSum);
            maxWin = Math.max(maxWin, run);
        }
        if (sign < 0) {
            lossRuns.push(runSum);
            maxLoss = Math.max(maxLoss, run);
        }
    };
    for (const pnl of pnls) {
        const next: 1 | -1 = pnl > 0 ? 1 : -1;
        if (next !== sign) {
            flush();
            sign = next;
            run = 0;
            runSum = 0;
        }
        run += 1;
        runSum += pnl;
    }
    flush();
    return { maxWin, maxLoss, avgWinRun: mean(winRuns), avgLossRun: mean(lossRuns) };
};

/**
 * The metrics `status_info` reports, computed from closed storage rows of a
 * dataset with the same definitions and sample guards the engine documents
 * (per-trade Sharpe, annualisation by calendar span, geometric yearly return).
 */
const statsOf = (rows: ClosedSignal[]) => {
    const sorted = [...rows].sort((a, b) => closedAt(a) - closedAt(b));
    const pnls = sorted.map((row) => row.pnl.pnlPercentage);
    const wins = pnls.filter((pnl) => pnl > 0);
    const losses = pnls.filter((pnl) => pnl < 0);
    const count = pnls.length;
    const enough = count >= MIN_SAMPLE;

    const totalPnl = count ? sum(pnls) : null;
    const avgPnl = mean(pnls);
    const stdDev = sampleStdDev(pnls);
    const avgWin = mean(wins);
    const avgLoss = mean(losses);
    const winRate = wins.length + losses.length ? (wins.length / (wins.length + losses.length)) * 100 : null;
    const profitFactor = losses.length ? sum(wins) / Math.abs(sum(losses)) : null;
    const maxDrawdown = count ? maxDrawdownOf(pnls) : null;

    const sharpeRatio = enough && stdDev !== null && stdDev > EPSILON && avgPnl !== null ? avgPnl / stdDev : null;
    const spanDays = count > 1 ? (closedAt(sorted[count - 1]) - closedAt(sorted[0])) / DAY_MS : 0;
    const rawTradesPerYear = spanDays > 0 ? (count * 365) / spanDays : null;
    const annualised = enough && rawTradesPerYear !== null && spanDays >= MIN_SPAN_DAYS && rawTradesPerYear <= MAX_TRADES_PER_YEAR;
    const tradesPerYear = annualised ? rawTradesPerYear : null;
    const annualizedSharpeRatio = annualised && sharpeRatio !== null && tradesPerYear !== null ? sharpeRatio * Math.sqrt(tradesPerYear) : null;
    const certaintyRatio = enough && avgWin !== null && avgLoss !== null && Math.abs(avgLoss) > EPSILON ? avgWin / Math.abs(avgLoss) : null;
    const finalEquity = pnls.reduce((acm, pnl) => acm * (1 + pnl / 100), 1);
    const expectedYearlyReturns = annualised && tradesPerYear !== null && finalEquity > 0 ? (finalEquity ** (tradesPerYear / count) - 1) * 100 : null;

    const downside = pnls.map((pnl) => Math.min(0, pnl));
    const downsideDeviation = enough ? Math.sqrt(downside.reduce((acm, value) => acm + value ** 2, 0) / count) : null;
    const sortinoRatio = downsideDeviation !== null && downsideDeviation > EPSILON && avgPnl !== null ? avgPnl / downsideDeviation : null;
    const calmarRatio = expectedYearlyReturns !== null && maxDrawdown !== null && maxDrawdown > EPSILON ? expectedYearlyReturns / maxDrawdown : null;
    const recoveryFactor = totalPnl !== null && maxDrawdown !== null && maxDrawdown > EPSILON ? totalPnl / maxDrawdown : null;

    const peaks = sorted.map((row) => row._peak?.pnlPercentage).filter((value): value is number => typeof value === "number");
    const falls = sorted.map((row) => row._fall?.pnlPercentage).filter((value): value is number => typeof value === "number");
    const winRows = sorted.filter((row) => row.pnl.pnlPercentage > 0);
    const lossRows = sorted.filter((row) => row.pnl.pnlPercentage <= 0);
    const run = streaks(pnls);

    return {
        totalPnl,
        avgPnl,
        stdDev,
        avgWin,
        avgLoss,
        winRate,
        profitFactor,
        maxDrawdown,
        sharpeRatio,
        annualizedSharpeRatio,
        certaintyRatio,
        expectedYearlyReturns,
        tradesPerYear,
        sortinoRatio,
        calmarRatio,
        recoveryFactor,
        expectancy: avgPnl,
        totalTrades: count,
        winCount: wins.length,
        lossCount: losses.length,
        maxWinStreak: run.maxWin,
        maxLossStreak: run.maxLoss,
        avgConsecutiveWinPnl: run.avgWinRun,
        avgConsecutiveLossPnl: run.avgLossRun,
        avgPeakPnl: mean(peaks),
        avgFallPnl: mean(falls),
        peakProfitPnl: peaks.length ? Math.max(...peaks) : null,
        maxDrawdownPnl: falls.length ? Math.min(...falls) : null,
        avgDuration: mean(sorted.map(durationMinutes)),
        avgWinDuration: mean(winRows.map(durationMinutes)),
        avgLossDuration: mean(lossRows.map(durationMinutes)),
        medianPnl: median(pnls),
    };
};

const symbolStats = (symbol: string, rows: ClosedSignal[]): SymbolStats => ({
    symbol,
    ...statsOf(rows),
    medianStepSize: null,
    buyerPressure: null,
    sellerPressure: null,
    buyerStrength: null,
    sellerStrength: null,
    pressureImbalance: null,
    trend: null,
    trendStrength: null,
    trendConfidence: null,
});

/** Per-symbol rows of a dataset, in the `status_info` / `heat_data` shape, sorted by Sharpe then PNL */
export const buildSymbolStats = (rows: IStorageSignalRow[]): SymbolStats[] => {
    const closed = rows.filter((row): row is ClosedSignal => row.status === "closed");
    const map = new Map<string, ClosedSignal[]>();
    for (const row of closed) {
        map.set(row.symbol, [...(map.get(row.symbol) || []), row]);
    }
    return Array.from(map.entries())
        .map(([symbol, list]) => symbolStats(symbol, list))
        .sort((a, b) => (b.sharpeRatio ?? -Infinity) - (a.sharpeRatio ?? -Infinity) || (b.totalPnl ?? 0) - (a.totalPnl ?? 0));
};

const portfolioOf = (rows: IStorageSignalRow[]) => statsOf(rows.filter((row): row is ClosedSignal => row.status === "closed"));

/** `heat_data` of a dataset the engine is not running in, from its closed storage rows */
export const buildDatasetHeat = (rows: IStorageSignalRow[]): HeatmapStatisticsModel => {
    const portfolio = portfolioOf(rows);
    const symbols = buildSymbolStats(rows);
    return {
        symbols,
        totalSymbols: symbols.length,
        portfolioTotalPnl: portfolio.totalPnl,
        portfolioSharpeRatio: portfolio.sharpeRatio,
        portfolioTotalTrades: portfolio.totalTrades,
        portfolioAvgPeakPnl: portfolio.avgPeakPnl,
        portfolioAvgFallPnl: portfolio.avgFallPnl,
        portfolioPeakProfitPnl: portfolio.peakProfitPnl,
        portfolioMaxDrawdownPnl: portfolio.maxDrawdownPnl,
        portfolioAvgDuration: portfolio.avgDuration,
        portfolioMedianPnl: portfolio.medianPnl,
        portfolioAvgConsecutiveWinPnl: portfolio.avgConsecutiveWinPnl,
        portfolioAvgConsecutiveLossPnl: portfolio.avgConsecutiveLossPnl,
        portfolioAvgWinDuration: portfolio.avgWinDuration,
        portfolioAvgLossDuration: portfolio.avgLossDuration,
        portfolioStdDev: portfolio.stdDev,
        portfolioSortinoRatio: portfolio.sortinoRatio,
        portfolioCalmarRatio: portfolio.calmarRatio,
        portfolioRecoveryFactor: portfolio.recoveryFactor,
        portfolioExpectancy: portfolio.expectancy,
        portfolioAnnualizedSharpeRatio: portfolio.annualizedSharpeRatio,
        portfolioCertaintyRatio: portfolio.certaintyRatio,
        portfolioExpectedYearlyReturns: portfolio.expectedYearlyReturns,
        portfolioTradesPerYear: portfolio.tradesPerYear,
    };
};

/**
 * `status_info` of a dataset the engine is not running in: the same portfolio
 * and per-symbol metrics computed from `storage_list/<mode>` closed rows.
 */
export const buildDatasetStatus = (rows: IStorageSignalRow[], context: StatusInfoModel["context"], backtest: boolean): StatusInfoModel => {
    const portfolio = portfolioOf(rows);
    return {
        context,
        backtest,
        symbols: buildSymbolStats(rows),
        portfolioTotalPnl: portfolio.totalPnl,
        portfolioSharpeRatio: portfolio.sharpeRatio,
        portfolioTotalTrades: portfolio.totalTrades,
        portfolioStdDev: portfolio.stdDev,
        portfolioSortinoRatio: portfolio.sortinoRatio,
        portfolioCalmarRatio: portfolio.calmarRatio,
        portfolioRecoveryFactor: portfolio.recoveryFactor,
        portfolioExpectancy: portfolio.expectancy,
        portfolioAvgPeakPnl: portfolio.avgPeakPnl,
        portfolioAvgFallPnl: portfolio.avgFallPnl,
        portfolioPeakProfitPnl: portfolio.peakProfitPnl,
        portfolioMaxDrawdownPnl: portfolio.maxDrawdownPnl,
        portfolioAvgDuration: portfolio.avgDuration,
        portfolioMedianPnl: portfolio.medianPnl,
        portfolioAvgConsecutiveWinPnl: portfolio.avgConsecutiveWinPnl,
        portfolioAvgConsecutiveLossPnl: portfolio.avgConsecutiveLossPnl,
        portfolioAvgWinDuration: portfolio.avgWinDuration,
        portfolioAvgLossDuration: portfolio.avgLossDuration,
        portfolioAnnualizedSharpeRatio: portfolio.annualizedSharpeRatio,
        portfolioCertaintyRatio: portfolio.certaintyRatio,
        portfolioExpectedYearlyReturns: portfolio.expectedYearlyReturns,
        portfolioTradesPerYear: portfolio.tradesPerYear,
    };
};

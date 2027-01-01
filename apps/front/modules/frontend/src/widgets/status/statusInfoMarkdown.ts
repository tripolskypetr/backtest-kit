import { t } from "../../i18n";
import { formatDuration } from "../../utils/formatMinutes";
import type { StatusInfoModel } from "../../model/StatusInfo.model";

const fmt = (value: number | null, suffix = "%") =>
    value == null || Number.isNaN(value) ? "—" : `${value.toFixed(2)}${suffix}`;

const fmtMin = (value: number | null) =>
    formatDuration(value);

/** Markdown summary of `status_info` (Copy summary on Home) */
export const statusInfoMarkdown = (data: StatusInfoModel): string => {
    const mode = data.backtest ? t("Backtest") : t("Live");
    const frame = data.context.frameName ? ` / ${data.context.frameName}` : "";

    const lines: string[] = [
        `## ${mode}: ${data.context.strategyName} / ${data.context.exchangeName}${frame}`,
        "",
        `**${t("Total PNL")}:** ${fmt(data.portfolioTotalPnl)}  `,
        `**${t("Sharpe Ratio")}:** ${fmt(data.portfolioSharpeRatio, "")}  `,
        `**${t("Annualized Sharpe")}:** ${fmt(data.portfolioAnnualizedSharpeRatio, "")}  `,
        `**${t("Certainty Ratio")}:** ${fmt(data.portfolioCertaintyRatio, "")}  `,
        `**${t("Expected Yearly Returns")}:** ${fmt(data.portfolioExpectedYearlyReturns)}  `,
        `**${t("Trades Per Year")}:** ${data.portfolioTradesPerYear !== null ? data.portfolioTradesPerYear.toFixed(1) : "—"}  `,
        `**${t("Total trades")}:** ${data.portfolioTotalTrades}  `,
        `**${t("Standard Deviation Per Trade")}:** ${fmt(data.portfolioStdDev)}  `,
        `**${t("Sortino Ratio")}:** ${fmt(data.portfolioSortinoRatio, "")}  `,
        `**${t("Calmar Ratio")}:** ${fmt(data.portfolioCalmarRatio, "")}  `,
        `**${t("Recovery Factor Per Equity Drawdown")}:** ${fmt(data.portfolioRecoveryFactor, "")}  `,
        `**${t("Expectancy")}:** ${fmt(data.portfolioExpectancy)}  `,
        `**${t("Median PNL")}:** ${fmt(data.portfolioMedianPnl)}  `,
        `**${t("Avg Peak PNL")}:** ${fmt(data.portfolioAvgPeakPnl)}  `,
        `**${t("Avg Drawdown PNL")}:** ${fmt(data.portfolioAvgFallPnl)}  `,
        `**${t("Peak Profit PNL")}:** ${fmt(data.portfolioPeakProfitPnl)}  `,
        `**${t("Max Drawdown PNL")}:** ${fmt(data.portfolioMaxDrawdownPnl)}  `,
        `**${t("Avg Duration")}:** ${fmtMin(data.portfolioAvgDuration)}  `,
        `**${t("Avg Win Duration")}:** ${fmtMin(data.portfolioAvgWinDuration)}  `,
        `**${t("Avg Loss Duration")}:** ${fmtMin(data.portfolioAvgLossDuration)}  `,
        `**${t("Avg Consecutive Win PNL Per Symbol")}:** ${fmt(data.portfolioAvgConsecutiveWinPnl)}  `,
        `**${t("Avg Consecutive Loss PNL Per Symbol")}:** ${fmt(data.portfolioAvgConsecutiveLossPnl)}`,
        "",
    ];

    for (const s of data.symbols) {
        lines.push(
            `### ${s.symbol}`,
            "",
            `**${t("PNL")}:** ${fmt(s.totalPnl)}  `,
            `**${t("Avg PNL")}:** ${fmt(s.avgPnl)}  `,
            `**${t("Median PNL")}:** ${fmt(s.medianPnl)}  `,
            `**${t("Win Rate")}:** ${fmt(s.winRate)}  `,
            `**${t("Profit Factor")}:** ${fmt(s.profitFactor, "")}  `,
            `**${t("Max Drawdown")}:** ${fmt(s.maxDrawdown)}  `,
            `**${t("Expectancy")}:** ${fmt(s.expectancy)}  `,
            `**${t("Sharpe Ratio")}:** ${fmt(s.sharpeRatio, "")}  `,
            `**${t("Annualized Sharpe")}:** ${fmt(s.annualizedSharpeRatio, "")}  `,
            `**${t("Certainty Ratio")}:** ${fmt(s.certaintyRatio, "")}  `,
            `**${t("Expected Yearly Returns")}:** ${fmt(s.expectedYearlyReturns)}  `,
            `**${t("Trades Per Year")}:** ${s.tradesPerYear !== null ? s.tradesPerYear.toFixed(1) : "—"}  `,
            `**${t("Sortino Ratio")}:** ${fmt(s.sortinoRatio, "")}  `,
            `**${t("Calmar Ratio")}:** ${fmt(s.calmarRatio, "")}  `,
            `**${t("Recovery Factor Per Equity Drawdown")}:** ${fmt(s.recoveryFactor, "")}  `,
            `**${t("Standard Deviation")}:** ${fmt(s.stdDev)}  `,
            `**${t("Avg Win")}:** ${fmt(s.avgWin)}  `,
            `**${t("Avg Loss")}:** ${fmt(s.avgLoss)}  `,
            `**${t("Max Win Streak")}:** ${s.maxWinStreak}  `,
            `**${t("Max Loss Streak")}:** ${s.maxLossStreak}  `,
            `**${t("Avg Peak PNL")}:** ${fmt(s.avgPeakPnl)}  `,
            `**${t("Avg Drawdown PNL")}:** ${fmt(s.avgFallPnl)}  `,
            `**${t("Peak Profit PNL")}:** ${fmt(s.peakProfitPnl)}  `,
            `**${t("Max Drawdown PNL")}:** ${fmt(s.maxDrawdownPnl)}  `,
            `**${t("Avg Duration")}:** ${fmtMin(s.avgDuration)}  `,
            `**${t("Avg Win Duration")}:** ${fmtMin(s.avgWinDuration)}  `,
            `**${t("Avg Loss Duration")}:** ${fmtMin(s.avgLossDuration)}  `,
            `**${t("Avg Consecutive Win PNL")}:** ${fmt(s.avgConsecutiveWinPnl)}  `,
            `**${t("Avg Consecutive Loss PNL")}:** ${fmt(s.avgConsecutiveLossPnl)}  `,
            `**${t("Trades")}:** ${s.totalTrades}`,
            "",
        );
    }

    return lines.join("\n");
};

export default statusInfoMarkdown;

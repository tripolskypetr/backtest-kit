import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import MarkdownMockService from "../mock/MarkdownMockService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";

/**
 * Markdown reports of a strategy run: `<kind>_report` is the rendered
 * markdown, `<kind>_data` the raw JSON behind it. Signatures repeat the
 * backend routes: backtest/live reports have no `backtest` flag, budget/heat
 * are per run rather than per symbol, walker is per walker name.
 */
export class MarkdownViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly markdownMockService = inject<MarkdownMockService>(TYPES.markdownMockService);

    private run = async <T>(
        method: string,
        route: string,
        body: Record<string, unknown>,
        mock: () => Promise<T>,
    ): Promise<T> => {
        this.loggerService.log(`markdownViewService ${method}`, body);
        if (CC_ENABLE_MOCK) {
            return await mock();
        }
        return await request<T>(`/api/v1/markdown_view/${route}`, body);
    };

    public getStrategyData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getStrategyData", "strategy_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getStrategyData(symbol, strategyName, exchangeName, frameName, backtest));

    public getStrategyReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getStrategyReport", "strategy_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getStrategyReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getBacktestData = (symbol: string, strategyName: string, exchangeName: string, frameName: string) =>
        this.run<unknown>("getBacktestData", "backtest_data", { symbol, strategyName, exchangeName, frameName },
            () => this.markdownMockService.getBacktestData(symbol, strategyName, exchangeName, frameName));

    public getBacktestReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string) =>
        this.run<string>("getBacktestReport", "backtest_report", { symbol, strategyName, exchangeName, frameName },
            () => this.markdownMockService.getBacktestReport(symbol, strategyName, exchangeName, frameName));

    public getLiveData = (symbol: string, strategyName: string, exchangeName: string) =>
        this.run<unknown>("getLiveData", "live_data", { symbol, strategyName, exchangeName },
            () => this.markdownMockService.getLiveData(symbol, strategyName, exchangeName));

    public getLiveReport = (symbol: string, strategyName: string, exchangeName: string) =>
        this.run<string>("getLiveReport", "live_report", { symbol, strategyName, exchangeName },
            () => this.markdownMockService.getLiveReport(symbol, strategyName, exchangeName));

    public getBreakevenData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getBreakevenData", "breakeven_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getBreakevenData(symbol, strategyName, exchangeName, frameName, backtest));

    public getBreakevenReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getBreakevenReport", "breakeven_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getBreakevenReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getRiskData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getRiskData", "risk_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getRiskData(symbol, strategyName, exchangeName, frameName, backtest));

    public getRiskReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getRiskReport", "risk_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getRiskReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getPartialData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getPartialData", "partial_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getPartialData(symbol, strategyName, exchangeName, frameName, backtest));

    public getPartialReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getPartialReport", "partial_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getPartialReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getHighestProfitData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getHighestProfitData", "highest_profit_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getHighestProfitData(symbol, strategyName, exchangeName, frameName, backtest));

    public getHighestProfitReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getHighestProfitReport", "highest_profit_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getHighestProfitReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getMaxDrawdownData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getMaxDrawdownData", "max_drawdown_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getMaxDrawdownData(symbol, strategyName, exchangeName, frameName, backtest));

    public getMaxDrawdownReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getMaxDrawdownReport", "max_drawdown_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getMaxDrawdownReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getScheduleData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getScheduleData", "schedule_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getScheduleData(symbol, strategyName, exchangeName, frameName, backtest));

    public getScheduleReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getScheduleReport", "schedule_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getScheduleReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getPerformanceData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getPerformanceData", "performance_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getPerformanceData(symbol, strategyName, exchangeName, frameName, backtest));

    public getPerformanceReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getPerformanceReport", "performance_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getPerformanceReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getSyncData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getSyncData", "sync_data", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getSyncData(symbol, strategyName, exchangeName, frameName, backtest));

    public getSyncReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getSyncReport", "sync_report", { symbol, strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getSyncReport(symbol, strategyName, exchangeName, frameName, backtest));

    public getBudgetData = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getBudgetData", "budget_data", { strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getBudgetData(strategyName, exchangeName, frameName, backtest));

    public getBudgetReport = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getBudgetReport", "budget_report", { strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getBudgetReport(strategyName, exchangeName, frameName, backtest));

    public getHeatData = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getHeatData", "heat_data", { strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getHeatData(strategyName, exchangeName, frameName, backtest));

    public getHeatReport = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getHeatReport", "heat_report", { strategyName, exchangeName, frameName, backtest },
            () => this.markdownMockService.getHeatReport(strategyName, exchangeName, frameName, backtest));

    public getWalkerData = (symbol: string, walkerName: string) =>
        this.run<unknown>("getWalkerData", "walker_data", { symbol, walkerName },
            () => this.markdownMockService.getWalkerData(symbol, walkerName));

    public getWalkerReport = (symbol: string, walkerName: string) =>
        this.run<string>("getWalkerReport", "walker_report", { symbol, walkerName },
            () => this.markdownMockService.getWalkerReport(symbol, walkerName));
}

export default MarkdownViewService;

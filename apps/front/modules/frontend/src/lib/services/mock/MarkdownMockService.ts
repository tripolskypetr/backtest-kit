import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

/** Mirror of MarkdownViewService on the `/api/v1/markdown_mock/*` routes */
export class MarkdownMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    private run = async <T>(method: string, route: string, body: Record<string, unknown>): Promise<T> => {
        this.loggerService.log(`markdownMockService ${method}`, body);
        return await request<T>(`/api/v1/markdown_mock/${route}`, body);
    };

    public getStrategyData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getStrategyData", "strategy_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getStrategyReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getStrategyReport", "strategy_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getBacktestData = (symbol: string, strategyName: string, exchangeName: string, frameName: string) =>
        this.run<unknown>("getBacktestData", "backtest_data", { symbol, strategyName, exchangeName, frameName });

    public getBacktestReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string) =>
        this.run<string>("getBacktestReport", "backtest_report", { symbol, strategyName, exchangeName, frameName });

    public getLiveData = (symbol: string, strategyName: string, exchangeName: string) =>
        this.run<unknown>("getLiveData", "live_data", { symbol, strategyName, exchangeName });

    public getLiveReport = (symbol: string, strategyName: string, exchangeName: string) =>
        this.run<string>("getLiveReport", "live_report", { symbol, strategyName, exchangeName });

    public getBreakevenData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getBreakevenData", "breakeven_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getBreakevenReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getBreakevenReport", "breakeven_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getRiskData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getRiskData", "risk_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getRiskReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getRiskReport", "risk_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getPartialData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getPartialData", "partial_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getPartialReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getPartialReport", "partial_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getHighestProfitData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getHighestProfitData", "highest_profit_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getHighestProfitReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getHighestProfitReport", "highest_profit_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getMaxDrawdownData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getMaxDrawdownData", "max_drawdown_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getMaxDrawdownReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getMaxDrawdownReport", "max_drawdown_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getScheduleData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getScheduleData", "schedule_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getScheduleReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getScheduleReport", "schedule_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getPerformanceData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getPerformanceData", "performance_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getPerformanceReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getPerformanceReport", "performance_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getSyncData = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getSyncData", "sync_data", { symbol, strategyName, exchangeName, frameName, backtest });

    public getSyncReport = (symbol: string, strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getSyncReport", "sync_report", { symbol, strategyName, exchangeName, frameName, backtest });

    public getBudgetData = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getBudgetData", "budget_data", { strategyName, exchangeName, frameName, backtest });

    public getBudgetReport = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getBudgetReport", "budget_report", { strategyName, exchangeName, frameName, backtest });

    public getHeatData = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<unknown>("getHeatData", "heat_data", { strategyName, exchangeName, frameName, backtest });

    public getHeatReport = (strategyName: string, exchangeName: string, frameName: string, backtest = false) =>
        this.run<string>("getHeatReport", "heat_report", { strategyName, exchangeName, frameName, backtest });

    public getWalkerData = (symbol: string, walkerName: string) =>
        this.run<unknown>("getWalkerData", "walker_data", { symbol, walkerName });

    public getWalkerReport = (symbol: string, walkerName: string) =>
        this.run<string>("getWalkerReport", "walker_report", { symbol, walkerName });
}

export default MarkdownMockService;

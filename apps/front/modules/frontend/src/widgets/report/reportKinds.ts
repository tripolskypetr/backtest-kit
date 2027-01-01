import ioc from "../../lib";
import type { IRunRow } from "../../model/Run.model";

/** Report tabs in the order of the mockups; the first one is Backtest or Live by the run mode */
export type ReportKind =
    | "backtest"
    | "live"
    | "strategy"
    | "breakeven"
    | "risk"
    | "partial"
    | "highest_profit"
    | "max_drawdown"
    | "schedule"
    | "performance"
    | "sync"
    | "budget"
    | "heat"
    | "walker";

export const REPORT_LABELS: Record<ReportKind, string> = {
    backtest: "Backtest",
    live: "Live",
    strategy: "Strategy",
    breakeven: "Breakeven",
    risk: "Risk",
    partial: "Partial",
    highest_profit: "Highest profit",
    max_drawdown: "Max drawdown",
    schedule: "Schedule",
    performance: "Performance",
    sync: "Sync",
    budget: "Budget",
    heat: "Heat",
    walker: "Walker",
};

export interface IReportContext {
    symbol: string;
    strategyName: string;
    exchangeName: string;
    frameName: string;
    backtest: boolean;
    walkerName?: string;
}

export const reportContextOf = (run: IRunRow, backtest: boolean): IReportContext => ({
    symbol: run.symbol,
    strategyName: run.strategyName,
    exchangeName: run.exchangeName,
    frameName: run.frameName || "",
    backtest,
    walkerName: (run as { walkerName?: string }).walkerName,
});

/** Tabs of a run: 12 reports, plus Walker when the run names a walker */
export const reportKindsOf = (context: IReportContext): ReportKind[] => [
    context.backtest ? "backtest" : "live",
    "strategy",
    "breakeven",
    "risk",
    "partial",
    "highest_profit",
    "max_drawdown",
    "schedule",
    "performance",
    "sync",
    "budget",
    "heat",
    ...(context.walkerName ? (["walker"] as ReportKind[]) : []),
];

const svc = () => ioc.markdownViewService;

/** `markdown_view/<kind>_report` of one run */
export const fetchReport = (kind: ReportKind, c: IReportContext): Promise<string> => {
    switch (kind) {
        case "backtest":
            return svc().getBacktestReport(c.symbol, c.strategyName, c.exchangeName, c.frameName);
        case "live":
            return svc().getLiveReport(c.symbol, c.strategyName, c.exchangeName);
        case "strategy":
            return svc().getStrategyReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "breakeven":
            return svc().getBreakevenReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "risk":
            return svc().getRiskReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "partial":
            return svc().getPartialReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "highest_profit":
            return svc().getHighestProfitReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "max_drawdown":
            return svc().getMaxDrawdownReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "schedule":
            return svc().getScheduleReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "performance":
            return svc().getPerformanceReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "sync":
            return svc().getSyncReport(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "budget":
            return svc().getBudgetReport(c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "heat":
            return svc().getHeatReport(c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "walker":
            return svc().getWalkerReport(c.symbol, c.walkerName || "");
    }
};

/** `markdown_view/<kind>_data` of one run (JSON download) */
export const fetchReportData = (kind: ReportKind, c: IReportContext): Promise<unknown> => {
    switch (kind) {
        case "backtest":
            return svc().getBacktestData(c.symbol, c.strategyName, c.exchangeName, c.frameName);
        case "live":
            return svc().getLiveData(c.symbol, c.strategyName, c.exchangeName);
        case "strategy":
            return svc().getStrategyData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "breakeven":
            return svc().getBreakevenData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "risk":
            return svc().getRiskData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "partial":
            return svc().getPartialData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "highest_profit":
            return svc().getHighestProfitData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "max_drawdown":
            return svc().getMaxDrawdownData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "schedule":
            return svc().getScheduleData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "performance":
            return svc().getPerformanceData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "sync":
            return svc().getSyncData(c.symbol, c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "budget":
            return svc().getBudgetData(c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "heat":
            return svc().getHeatData(c.strategyName, c.exchangeName, c.frameName, c.backtest);
        case "walker":
            return svc().getWalkerData(c.symbol, c.walkerName || "");
    }
};

export type ReportBundle = Partial<Record<ReportKind, { markdown: string } | { error: string }>>;

/** Every report of a run in one Promise.all; a failed kind keeps its error so the other tabs still show */
export const fetchReportBundle = async (context: IReportContext): Promise<ReportBundle> => {
    const kinds = reportKindsOf(context);
    const results = await Promise.all(
        kinds.map(async (kind) => {
            try {
                return [kind, { markdown: await fetchReport(kind, context) }] as const;
            } catch (error) {
                return [kind, { error: error instanceof Error ? error.message : String(error) }] as const;
            }
        }),
    );
    return Object.fromEntries(results) as ReportBundle;
};

export const reportFileName = (kind: ReportKind, context: IReportContext, extension: string) =>
    `${context.symbol}-${context.strategyName}-${kind}.${extension}`;

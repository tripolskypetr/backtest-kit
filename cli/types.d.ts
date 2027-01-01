import * as functools_kit from 'functools-kit';
import * as BacktestKit from 'backtest-kit';
import { CandleInterval, TrailingTakeCommit, TrailingStopCommit, BreakevenCommit, PartialProfitCommit, PartialLossCommit, IStrategyTickResultScheduled, IStrategyTickResultCancelled, IStrategyTickResultOpened, IStrategyTickResultClosed, RiskContract, AverageBuyCommit, OrderFillOpenContract, OrderFillCloseContract, OrderRejectOpenContract, OrderRejectCloseContract, OrderContinueContract, OrderStopContract, CancelScheduledCommit, ClosePendingCommit, SignalInfoContract } from 'backtest-kit';
import * as BacktestKitUi from '@backtest-kit/ui';
import * as BacktestKitGraph from '@backtest-kit/graph';
import * as BacktestKitOllama from '@backtest-kit/ollama';
import * as BacktestKitPinets from '@backtest-kit/pinets';
import * as BacktestKitSignals from '@backtest-kit/signals';
import { Input } from 'telegraf';

interface ILogger {
    log(topic: string, ...args: any[]): void;
    debug(topic: string, ...args: any[]): void;
    info(topic: string, ...args: any[]): void;
    warn(topic: string, ...args: any[]): void;
}

declare class LoggerService implements ILogger {
    private _commonLogger;
    log: (topic: string, ...args: any[]) => Promise<void>;
    debug: (topic: string, ...args: any[]) => Promise<void>;
    info: (topic: string, ...args: any[]) => Promise<void>;
    warn: (topic: string, ...args: any[]) => Promise<void>;
    setLogger: (logger: ILogger) => void;
}

declare class PaperMainService {
    private loggerService;
    private resolveService;
    private configService;
    private exchangeSchemaService;
    private symbolSchemaService;
    private frontendModernProviderService;
    private frontendClassicProviderService;
    private telegramProviderService;
    private moduleConnectionService;
    run: ((payload: {
        entryPoint: string;
        symbol: string;
        strategy: string;
        exchange: string;
        verbose: boolean;
    }) => Promise<void>) & functools_kit.ISingleshotClearable<(payload: {
        entryPoint: string;
        symbol: string;
        strategy: string;
        exchange: string;
        verbose: boolean;
    }) => Promise<void>>;
    connect: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare class LiveMainService {
    private loggerService;
    private resolveService;
    private configService;
    private exchangeSchemaService;
    private symbolSchemaService;
    private frontendModernProviderService;
    private frontendClassicProviderService;
    private telegramProviderService;
    private moduleConnectionService;
    run: ((payload: {
        entryPoint: string;
        symbol: string;
        strategy: string;
        exchange: string;
        verbose: boolean;
    }) => Promise<void>) & functools_kit.ISingleshotClearable<(payload: {
        entryPoint: string;
        symbol: string;
        strategy: string;
        exchange: string;
        verbose: boolean;
    }) => Promise<void>>;
    connect: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare class BacktestMainService {
    private loggerService;
    private resolveService;
    private configService;
    private exchangeSchemaService;
    private frameSchemaService;
    private symbolSchemaService;
    private cacheLogicService;
    private frontendModernProviderService;
    private frontendClassicProviderService;
    private telegramProviderService;
    private moduleConnectionService;
    run: ((payload: {
        entryPoint: string;
        symbol: string;
        strategy: string;
        exchange: string;
        frame: string;
        cacheInterval: string[];
        verbose: boolean;
        noCache: boolean;
    }) => Promise<void>) & functools_kit.ISingleshotClearable<(payload: {
        entryPoint: string;
        symbol: string;
        strategy: string;
        exchange: string;
        frame: string;
        cacheInterval: string[];
        verbose: boolean;
        noCache: boolean;
    }) => Promise<void>>;
    connect: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare class WalkerMainService {
    private loggerService;
    private resolveService;
    private configService;
    private exchangeSchemaService;
    private symbolSchemaService;
    private cacheLogicService;
    private moduleConnectionService;
    run: ((payload: {
        entryPoints: string[];
        symbol: string;
        output: string;
        cacheInterval: CandleInterval[];
        json: boolean;
        markdown: boolean;
        verbose: boolean;
        noCache: boolean;
    }) => Promise<void>) & functools_kit.ISingleshotClearable<(payload: {
        entryPoints: string[];
        symbol: string;
        output: string;
        cacheInterval: CandleInterval[];
        json: boolean;
        markdown: boolean;
        verbose: boolean;
        noCache: boolean;
    }) => Promise<void>>;
    connect: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare class ExchangeSchemaService {
    readonly loggerService: LoggerService;
    addSchema: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare class FrameSchemaService {
    readonly loggerService: LoggerService;
    addSchema: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

interface IBabel {
    transpile(code: string, filename: string): string;
}

declare class BabelService implements IBabel {
    readonly loggerService: LoggerService;
    transpile: (code: string, filename: string) => any;
}

interface IResolve {
    DEFAULT_TEMPLATE_DIR: string;
    DEFAULT_MODULES_DIR: string;
    OVERRIDE_TEMPLATE_DIR: string;
    OVERRIDE_MODULES_DIR: string;
    PROJECT_ROOT_DIR: string;
}

interface ILoaderParams {
    path: string;
    logger: ILogger;
    babel: IBabel;
    resolve: IResolve;
}
interface ILoader {
    import(filePath: string): any;
    check(filePath: string): boolean;
}

declare const BacktestKitCli: {};
declare global {
    interface Window {
        BacktestKit: typeof BacktestKit;
        BacktestKitCli: typeof BacktestKitCli;
        BacktestKitUi: typeof BacktestKitUi;
        BacktestKitGraph: typeof BacktestKitGraph;
        BacktestKitOllama: typeof BacktestKitOllama;
        BacktestKitPinets: typeof BacktestKitPinets;
        BacktestKitSignals: typeof BacktestKitSignals;
    }
}
declare class ClientLoader implements ILoader {
    readonly params: ILoaderParams;
    __filename: string;
    __dirname: string;
    baseRequire: (() => NodeRequire) & functools_kit.ISingleshotClearable<() => NodeRequire>;
    constructor(params: ILoaderParams);
    fork(basePath: string): ClientLoader;
    import(filePath: string, seen?: Set<string>): any;
    check(filePath: string): boolean;
}

declare class LoaderService {
    readonly babelService: BabelService;
    readonly loggerService: LoggerService;
    readonly resolveService: ResolveService;
    _getInstance: ((basePath: string) => ClientLoader) & functools_kit.IClearableMemoize<string> & functools_kit.IControlMemoize<string, ClientLoader>;
    import: (filePath: string, basePath?: string) => Promise<any>;
    check: (filePath: string, basePath?: string) => Promise<boolean>;
}

declare class ResolveService implements IResolve {
    readonly loggerService: LoggerService;
    readonly loaderService: LoaderService;
    readonly DEFAULT_TEMPLATE_DIR: string;
    readonly DEFAULT_MODULES_DIR: string;
    readonly DEFAULT_CONFIG_DIR: string;
    readonly OVERRIDE_TEMPLATE_DIR: string;
    readonly OVERRIDE_MODULES_DIR: string;
    readonly OVERRIDE_CONFIG_DIR: string;
    readonly PROJECT_ROOT_DIR: string;
    getIsLaunched: () => boolean;
    attachPine: (pinePath: string) => Promise<string>;
    attachStrategy: (jsPath: string) => Promise<void>;
    attachJavascript: (jsPath: string) => Promise<string>;
    attachEntry: (jsPath: string) => Promise<string>;
}

declare class ErrorService {
    handleGlobalError: (error: Error) => Promise<void>;
    private _listenForError;
    protected init: (() => void) & functools_kit.ISingleshotClearable<() => void>;
}

declare class SymbolSchemaService {
    readonly loggerService: LoggerService;
    addSchema: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare class ConfigConnectionService {
    readonly loggerService: LoggerService;
    readonly resolveService: ResolveService;
    readonly loaderService: LoaderService;
    hasConfig: (fileName: string) => boolean;
    loadConfig: ((fileName: string) => Promise<any>) & functools_kit.IClearableMemoize<string> & functools_kit.IControlMemoize<string, Promise<any>>;
}

/** The redesigned dashboard (`@backtest-kit/ui2`): what `--ui` starts next to a backtest, paper or live run */
declare class FrontendModernProviderService {
    readonly loggerService: LoggerService;
    readonly resolveService: ResolveService;
    readonly configConnectionService: ConfigConnectionService;
    enable: (() => () => void) & functools_kit.ISingleshotClearable<() => () => void>;
    disable: () => void;
    connect: (() => Promise<() => void>) & functools_kit.ISingleshotClearable<() => Promise<() => void>>;
}

/** The classic dashboard (`@backtest-kit/ui`, the Windows XP look with the Pine Script tooling): what `--pine` starts */
declare class FrontendClassicProviderService {
    readonly loggerService: LoggerService;
    readonly resolveService: ResolveService;
    readonly configConnectionService: ConfigConnectionService;
    enable: (() => () => void) & functools_kit.ISingleshotClearable<() => () => void>;
    disable: () => void;
    connect: (() => Promise<() => void>) & functools_kit.ISingleshotClearable<() => Promise<() => void>>;
}

declare class TelegramProviderService {
    private readonly loggerService;
    private readonly telegramLogicService;
    enable: (() => () => void) & functools_kit.ISingleshotClearable<() => () => void>;
    disable: () => void;
    connect: (() => Promise<() => void>) & functools_kit.ISingleshotClearable<() => Promise<() => void>>;
}

declare class CacheLogicService {
    private readonly loggerService;
    execute: (intervalList: CandleInterval[], dto: {
        symbol: string;
        frameName: string;
        exchangeName: string;
    }) => Promise<void>;
}

type InputFile = ReturnType<typeof Input.fromReadableStream>;
type Image = string | InputFile;
declare class TelegramApiService {
    publish: (channel: string, msg: string, images?: Image[]) => Promise<"Message scheduled for publication" | "Message published successfully">;
}

declare class QuickchartApiService {
    readonly loggerService: LoggerService;
    getChart: (symbol: string, interval: string) => Promise<Buffer<ArrayBufferLike>>;
}

declare class TelegramWebService {
    private readonly loggerService;
    private readonly telegramApiService;
    private readonly quickchartApiService;
    publishNotify: (dto: {
        symbol: string;
        markdown: string;
    }) => Promise<void>;
}

declare class TelegramLogicService {
    private readonly loggerService;
    private readonly telegramTemplateService;
    private readonly telegramWebService;
    private notifyTrailingTake;
    private notifyTrailingStop;
    private notifyBreakeven;
    private notifyPartialProfit;
    private notifyPartialLoss;
    private notifyScheduled;
    private notifyCancelled;
    private notifyOpened;
    private notifyClosed;
    private notifyRisk;
    private notifyAverageBuy;
    private notifyOrderFillOpen;
    private notifyOrderFillClose;
    private notifyOrderRejectOpen;
    private notifyOrderRejectClose;
    /**
     * Post-verdict order-check CONTINUE (order_continue). Fires every live tick the
     * order survives the check, so it is throttled via functools-kit ttl:
     * one message per signalId per ORDER_CHECK_NOTIFY_TTL (15 minutes).
     */
    private notifyOrderContinue;
    /**
     * Post-verdict order-check STOP (order_stop). Terminal — fires once per signal,
     * so no throttle; drops the continue throttle slot for this signalId
     * (the signal leaves monitoring, the ttl entry would only leak otherwise).
     */
    private notifyOrderStop;
    private notifySignalInfo;
    private notifyCancelScheduled;
    private notifyClosePending;
    connect: (() => () => void) & functools_kit.ISingleshotClearable<() => () => void>;
}

interface NotificationConfig {
    signal: boolean;
    risk: boolean;
    pause: boolean;
    info: boolean;
    breakeven: boolean;
    common_error: boolean;
    critical_error: boolean;
    validation_error: boolean;
    partial_loss: boolean;
    partial_profit: boolean;
    order_sync: boolean;
    order_check: boolean;
    order_fill: boolean;
    order_reject: boolean;
    order_continue: boolean;
    order_stop: boolean;
    strategy_commit: boolean;
}
interface TelegramConfig {
    getTrailingTakeMarkdown(event: TrailingTakeCommit): Promise<string>;
    getTrailingStopMarkdown(event: TrailingStopCommit): Promise<string>;
    getBreakevenMarkdown(event: BreakevenCommit): Promise<string>;
    getPartialProfitMarkdown(event: PartialProfitCommit): Promise<string>;
    getPartialLossMarkdown(event: PartialLossCommit): Promise<string>;
    getScheduledMarkdown(event: IStrategyTickResultScheduled): Promise<string>;
    getCancelledMarkdown(event: IStrategyTickResultCancelled): Promise<string>;
    getOpenedMarkdown(event: IStrategyTickResultOpened): Promise<string>;
    getClosedMarkdown(event: IStrategyTickResultClosed): Promise<string>;
    getRiskMarkdown(event: RiskContract): Promise<string>;
    getAverageBuyMarkdown(event: AverageBuyCommit): Promise<string>;
    getOrderFillOpenMarkdown(event: OrderFillOpenContract): Promise<string>;
    getOrderFillCloseMarkdown(event: OrderFillCloseContract): Promise<string>;
    getOrderRejectOpenMarkdown(event: OrderRejectOpenContract): Promise<string>;
    getOrderRejectCloseMarkdown(event: OrderRejectCloseContract): Promise<string>;
    getOrderContinueMarkdown(event: OrderContinueContract): Promise<string>;
    getOrderStopMarkdown(event: OrderStopContract): Promise<string>;
    getCancelScheduledMarkdown(event: CancelScheduledCommit): Promise<string>;
    getClosePendingMarkdown(event: ClosePendingCommit): Promise<string>;
    getSignalInfoMarkdown(event: SignalInfoContract): Promise<string>;
}

declare class TelegramTemplateService implements TelegramConfig {
    readonly loggerService: LoggerService;
    readonly resolveService: ResolveService;
    readonly configConnectionService: ConfigConnectionService;
    private getTelegramAdapter;
    getTrailingTakeMarkdown: (event: TrailingTakeCommit) => Promise<string>;
    getTrailingStopMarkdown: (event: TrailingStopCommit) => Promise<string>;
    getBreakevenMarkdown: (event: BreakevenCommit) => Promise<string>;
    getPartialProfitMarkdown: (event: PartialProfitCommit) => Promise<string>;
    getPartialLossMarkdown: (event: PartialLossCommit) => Promise<string>;
    getScheduledMarkdown: (event: IStrategyTickResultScheduled) => Promise<string>;
    getCancelledMarkdown: (event: IStrategyTickResultCancelled) => Promise<string>;
    getOpenedMarkdown: (event: IStrategyTickResultOpened) => Promise<string>;
    getClosedMarkdown: (event: IStrategyTickResultClosed) => Promise<string>;
    getRiskMarkdown: (event: RiskContract) => Promise<string>;
    getAverageBuyMarkdown: (event: AverageBuyCommit) => Promise<string>;
    getOrderFillOpenMarkdown: (event: OrderFillOpenContract) => Promise<string>;
    getOrderFillCloseMarkdown: (event: OrderFillCloseContract) => Promise<string>;
    getOrderRejectOpenMarkdown: (event: OrderRejectOpenContract) => Promise<string>;
    getOrderRejectCloseMarkdown: (event: OrderRejectCloseContract) => Promise<string>;
    getOrderContinueMarkdown: (event: OrderContinueContract) => Promise<string>;
    getOrderStopMarkdown: (event: OrderStopContract) => Promise<string>;
    getCancelScheduledMarkdown: (event: CancelScheduledCommit) => Promise<string>;
    getClosePendingMarkdown: (event: ClosePendingCommit) => Promise<string>;
    getSignalInfoMarkdown: (event: SignalInfoContract) => Promise<string>;
}

declare class ModuleConnectionService {
    readonly loggerService: LoggerService;
    readonly resolveService: ResolveService;
    readonly loaderService: LoaderService;
    hasModule: (fileName: string) => boolean;
    loadModule: ((fileName: string) => Promise<boolean>) & functools_kit.IClearableMemoize<string> & functools_kit.IControlMemoize<string, Promise<boolean>>;
}

declare class ConfigService {
    readonly loggerService: LoggerService;
    readonly configConnectionService: ConfigConnectionService;
    getNotificationConfig: (() => NotificationConfig) & functools_kit.ISingleshotClearable<() => NotificationConfig>;
    waitForInit: (() => Promise<void>) & functools_kit.ISingleshotClearable<() => Promise<void>>;
}

declare const cli: {
    telegramTemplateService: TelegramTemplateService;
    telegramWebService: TelegramWebService;
    frontendModernProviderService: FrontendModernProviderService;
    frontendClassicProviderService: FrontendClassicProviderService;
    telegramProviderService: TelegramProviderService;
    exchangeSchemaService: ExchangeSchemaService;
    symbolSchemaService: SymbolSchemaService;
    frameSchemaService: FrameSchemaService;
    cacheLogicService: CacheLogicService;
    telegramLogicService: TelegramLogicService;
    backtestMainService: BacktestMainService;
    walkerMainService: WalkerMainService;
    paperMainService: PaperMainService;
    liveMainService: LiveMainService;
    moduleConnectionService: ModuleConnectionService;
    configConnectionService: ConfigConnectionService;
    resolveService: ResolveService;
    loaderService: LoaderService;
    configService: ConfigService;
    babelService: BabelService;
    errorService: ErrorService;
    loggerService: LoggerService;
    telegramApiService: TelegramApiService;
    quickchartApiService: QuickchartApiService;
};

declare class SetupUtils {
    enable: (() => void) & functools_kit.ISingleshotClearable<() => void>;
    clear: () => void;
    update: () => void;
}
declare const Setup: SetupUtils;

declare enum ExchangeName {
    DefaultExchange = "default_exchange"
}

declare enum FrameName {
    DefaultFrame = "default_frame"
}

declare function setLogger(logger: ILogger): void;

type PayloadBacktest = Parameters<typeof cli.backtestMainService.run>[0];
type PayloadPaper = Parameters<typeof cli.paperMainService.run>[0];
type PayloadLive = Parameters<typeof cli.liveMainService.run>[0];
type Mode = "backtest" | "live" | "paper";
type Args = Partial<PayloadBacktest> | Partial<PayloadPaper> | Partial<PayloadLive>;
declare function run(mode: Mode, args: Args): Promise<void>;

export { ExchangeName, FrameName, type IBabel, type ILoader, type ILogger, Setup, cli, run, setLogger };

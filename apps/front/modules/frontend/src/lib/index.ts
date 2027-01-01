import "./core/provide";

import { getErrorMessage } from "functools-kit";

import { init, inject } from "./core/di";
import TYPES from "./core/TYPES";

import LoggerService from "./services/base/LoggerService";
import ErrorService from "./services/base/ErrorService";
import AlertService from "./services/base/AlertService";
import RouterService from "./services/base/RouterService";
import ModalService from "./services/base/ModalService";
import LinkService from "./services/base/LinkService";
import ModeService from "./services/base/ModeService";

import SymbolGlobalService from "./services/global/SymbolGlobalService";
import PriceGlobalService from "./services/global/PriceGlobalService";
import BacktestGlobalService from "./services/global/BacktestGlobalService";
import LiveGlobalService from "./services/global/LiveGlobalService";
import ReplGlobalService from "./services/global/ReplGlobalService";

import ExplorerHelperService from "./services/helpers/ExplorerHelperService";
import MarkdownHelperService from "./services/helpers/MarkdownHelperService";

import ExchangeMockService from "./services/mock/ExchangeMockService";
import NotificationMockService from "./services/mock/NotificationMockService";
import StorageMockService from "./services/mock/StorageMockService";
import LogMockService from "./services/mock/LogMockService";
import StatusMockService from "./services/mock/StatusMockService";
import MarkdownMockService from "./services/mock/MarkdownMockService";
import ExplorerMockService from "./services/mock/ExplorerMockService";
import SignalMockService from "./services/mock/SignalMockService";
import HeatMockService from "./services/mock/HeatMockService";
import PerformanceMockService from "./services/mock/PerformanceMockService";
import EnvironmentMockService from "./services/mock/EnvironmentMockService";
import SetupMockService from "./services/mock/SetupMockService";
import RuntimeMockService from "./services/mock/RuntimeMockService";
import ControlMockService from "./services/mock/ControlMockService";
import BudgetMockService from "./services/mock/BudgetMockService";
import PauseMockService from "./services/mock/PauseMockService";

import ExchangeViewService from "./services/view/ExchangeViewService";
import NotificationViewService from "./services/view/NotificationViewService";
import StorageViewService from "./services/view/StorageViewService";
import LogViewService from "./services/view/LogViewService";
import StatusViewService from "./services/view/StatusViewService";
import MarkdownViewService from "./services/view/MarkdownViewService";
import ExplorerViewService from "./services/view/ExplorerViewService";
import SignalViewService from "./services/view/SignalViewService";
import HeatViewService from "./services/view/HeatViewService";
import PerformanceViewService from "./services/view/PerformanceViewService";
import EnvironmentViewService from "./services/view/EnvironmentViewService";
import SetupViewService from "./services/view/SetupViewService";
import RuntimeViewService from "./services/view/RuntimeViewService";
import ControlViewService from "./services/view/ControlViewService";
import BudgetViewService from "./services/view/BudgetViewService";
import PauseViewService from "./services/view/PauseViewService";

const baseServices = {
    loggerService: inject<LoggerService>(TYPES.loggerService),
    errorService: inject<ErrorService>(TYPES.errorService),
    alertService: inject<AlertService>(TYPES.alertService),
    routerService: inject<RouterService>(TYPES.routerService),
    modalService: inject<ModalService>(TYPES.modalService),
    linkService: inject<LinkService>(TYPES.linkService),
    modeService: inject<ModeService>(TYPES.modeService),
};

const globalServices = {
    symbolGlobalService: inject<SymbolGlobalService>(TYPES.symbolGlobalService),
    priceGlobalService: inject<PriceGlobalService>(TYPES.priceGlobalService),
    backtestGlobalService: inject<BacktestGlobalService>(TYPES.backtestGlobalService),
    liveGlobalService: inject<LiveGlobalService>(TYPES.liveGlobalService),
    replGlobalService: inject<ReplGlobalService>(TYPES.replGlobalService),
};

const helperServices = {
    explorerHelperService: inject<ExplorerHelperService>(TYPES.explorerHelperService),
    markdownHelperService: inject<MarkdownHelperService>(TYPES.markdownHelperService),
};

const mockServices = {
    exchangeMockService: inject<ExchangeMockService>(TYPES.exchangeMockService),
    notificationMockService: inject<NotificationMockService>(TYPES.notificationMockService),
    storageMockService: inject<StorageMockService>(TYPES.storageMockService),
    logMockService: inject<LogMockService>(TYPES.logMockService),
    statusMockService: inject<StatusMockService>(TYPES.statusMockService),
    markdownMockService: inject<MarkdownMockService>(TYPES.markdownMockService),
    explorerMockService: inject<ExplorerMockService>(TYPES.explorerMockService),
    signalMockService: inject<SignalMockService>(TYPES.signalMockService),
    heatMockService: inject<HeatMockService>(TYPES.heatMockService),
    performanceMockService: inject<PerformanceMockService>(TYPES.performanceMockService),
    environmentMockService: inject<EnvironmentMockService>(TYPES.environmentMockService),
    setupMockService: inject<SetupMockService>(TYPES.setupMockService),
    runtimeMockService: inject<RuntimeMockService>(TYPES.runtimeMockService),
    controlMockService: inject<ControlMockService>(TYPES.controlMockService),
    budgetMockService: inject<BudgetMockService>(TYPES.budgetMockService),
    pauseMockService: inject<PauseMockService>(TYPES.pauseMockService),
};

const viewServices = {
    exchangeViewService: inject<ExchangeViewService>(TYPES.exchangeViewService),
    notificationViewService: inject<NotificationViewService>(TYPES.notificationViewService),
    storageViewService: inject<StorageViewService>(TYPES.storageViewService),
    logViewService: inject<LogViewService>(TYPES.logViewService),
    statusViewService: inject<StatusViewService>(TYPES.statusViewService),
    markdownViewService: inject<MarkdownViewService>(TYPES.markdownViewService),
    explorerViewService: inject<ExplorerViewService>(TYPES.explorerViewService),
    signalViewService: inject<SignalViewService>(TYPES.signalViewService),
    heatViewService: inject<HeatViewService>(TYPES.heatViewService),
    performanceViewService: inject<PerformanceViewService>(TYPES.performanceViewService),
    environmentViewService: inject<EnvironmentViewService>(TYPES.environmentViewService),
    setupViewService: inject<SetupViewService>(TYPES.setupViewService),
    runtimeViewService: inject<RuntimeViewService>(TYPES.runtimeViewService),
    controlViewService: inject<ControlViewService>(TYPES.controlViewService),
    budgetViewService: inject<BudgetViewService>(TYPES.budgetViewService),
    pauseViewService: inject<PauseViewService>(TYPES.pauseViewService),
};

export const ioc = {
    ...baseServices,
    ...globalServices,
    ...helperServices,
    ...mockServices,
    ...viewServices,
};

init();

window.addEventListener("unhandledrejection", (event) => {
    ioc.errorService.handleGlobalError(new Error(getErrorMessage(event.reason)));
});

window.addEventListener("error", (event) => {
    ioc.errorService.handleGlobalError(new Error(getErrorMessage(event.error || event.message)));
});

Object.assign(window, { ioc });

export default ioc;

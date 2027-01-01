const baseServices = {
    loggerService: Symbol("loggerService"),
    errorService: Symbol("errorService"),
    alertService: Symbol("alertService"),
    routerService: Symbol("routerService"),
    modalService: Symbol("modalService"),
    linkService: Symbol("linkService"),
    modeService: Symbol("modeService"),
};

const globalServices = {
    symbolGlobalService: Symbol("symbolGlobalService"),
    priceGlobalService: Symbol("priceGlobalService"),
    backtestGlobalService: Symbol("backtestGlobalService"),
    liveGlobalService: Symbol("liveGlobalService"),
    replGlobalService: Symbol("replGlobalService"),
};

const helperServices = {
    explorerHelperService: Symbol("explorerHelperService"),
    markdownHelperService: Symbol("markdownHelperService"),
};

const mockServices = {
    exchangeMockService: Symbol("exchangeMockService"),
    notificationMockService: Symbol("notificationMockService"),
    storageMockService: Symbol("storageMockService"),
    logMockService: Symbol("logMockService"),
    statusMockService: Symbol("statusMockService"),
    markdownMockService: Symbol("markdownMockService"),
    explorerMockService: Symbol("explorerMockService"),
    signalMockService: Symbol("signalMockService"),
    heatMockService: Symbol("heatMockService"),
    performanceMockService: Symbol("performanceMockService"),
    environmentMockService: Symbol("environmentMockService"),
    setupMockService: Symbol("setupMockService"),
    runtimeMockService: Symbol("runtimeMockService"),
    controlMockService: Symbol("controlMockService"),
    budgetMockService: Symbol("budgetMockService"),
    pauseMockService: Symbol("pauseMockService"),
};

const viewServices = {
    exchangeViewService: Symbol("exchangeViewService"),
    notificationViewService: Symbol("notificationViewService"),
    storageViewService: Symbol("storageViewService"),
    logViewService: Symbol("logViewService"),
    statusViewService: Symbol("statusViewService"),
    markdownViewService: Symbol("markdownViewService"),
    explorerViewService: Symbol("explorerViewService"),
    signalViewService: Symbol("signalViewService"),
    heatViewService: Symbol("heatViewService"),
    performanceViewService: Symbol("performanceViewService"),
    environmentViewService: Symbol("environmentViewService"),
    setupViewService: Symbol("setupViewService"),
    runtimeViewService: Symbol("runtimeViewService"),
    controlViewService: Symbol("controlViewService"),
    budgetViewService: Symbol("budgetViewService"),
    pauseViewService: Symbol("pauseViewService"),
};

export const TYPES = {
    ...baseServices,
    ...globalServices,
    ...helperServices,
    ...mockServices,
    ...viewServices,
};

export default TYPES;

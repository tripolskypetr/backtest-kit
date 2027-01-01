import "./core/provide";
import { inject, init } from "./core/di";
import TYPES from "./core/types";
import LoggerService from "./services/base/LoggerService";
import PaperMainService from "./services/main/PaperMainService";
import LiveMainService from "./services/main/LiveMainService";
import BacktestMainService from "./services/main/BacktestMainService";
import WalkerMainService from "./services/main/WalkerMainService";
import ExchangeSchemaService from "./services/schema/ExchangeSchemaService";
import FrameSchemaService from "./services/schema/FrameSchemaService";
import ResolveService from "./services/core/ResolveService";
import ErrorService from "./services/base/ErrorService";
import SymbolSchemaService from "./services/schema/SymbolSchemaService";
import FrontendModernProviderService from "./services/provider/FrontendModernProviderService";
import FrontendClassicProviderService from "./services/provider/FrontendClassicProviderService";
import TelegramProviderService from "./services/provider/TelegramProviderService";
import CacheLogicService from "./services/logic/CacheLogicService";
import TelegramApiService from "./services/api/TelegramApiService";
import QuickchartApiService from "./services/api/QuickchartApiService";
import TelegramWebService from "./services/web/TelegramWebService";
import TelegramLogicService from "./services/logic/TelegramLogicService";
import TelegramTemplateService from "./services/template/TelegramTemplateService";
import ModuleConnectionService from "./services/connection/ModuleConnectionService";
import BabelService from "./services/core/BabelService";
import LoaderService from "./services/core/LoaderService";
import ConfigConnectionService from "./services/connection/ConfigConnectionService";
import ConfigService from "./services/core/ConfigService";

const apiServices = {
  telegramApiService: inject<TelegramApiService>(TYPES.telegramApiService),
  quickchartApiService: inject<QuickchartApiService>(TYPES.quickchartApiService),
};

const baseServices = {
  errorService: inject<ErrorService>(TYPES.errorService),
  loggerService: inject<LoggerService>(TYPES.loggerService),
};

const coreServices = {
  resolveService: inject<ResolveService>(TYPES.resolveService),
  loaderService: inject<LoaderService>(TYPES.loaderService),
  configService: inject<ConfigService>(TYPES.configService),
  babelService: inject<BabelService>(TYPES.babelService),
};

const connectionServices = {
  moduleConnectionService: inject<ModuleConnectionService>(TYPES.moduleConnectionService),
  configConnectionService: inject<ConfigConnectionService>(TYPES.configConnectionService),
};

const mainServices = {
  backtestMainService: inject<BacktestMainService>(TYPES.backtestMainService),
  walkerMainService: inject<WalkerMainService>(TYPES.walkerMainService),
  paperMainService: inject<PaperMainService>(TYPES.paperMainService),
  liveMainService: inject<LiveMainService>(TYPES.liveMainService),
}

const logicServices = {
  cacheLogicService: inject<CacheLogicService>(TYPES.cacheLogicService),
  telegramLogicService: inject<TelegramLogicService>(TYPES.telegramLogicService),
}

const schemaServices = {
  exchangeSchemaService: inject<ExchangeSchemaService>(TYPES.exchangeSchemaService),
  symbolSchemaService: inject<SymbolSchemaService>(TYPES.symbolSchemaService),
  frameSchemaService: inject<FrameSchemaService>(TYPES.frameSchemaService),
}

const providerServices = {
  frontendModernProviderService: inject<FrontendModernProviderService>(TYPES.frontendModernProviderService),
  frontendClassicProviderService: inject<FrontendClassicProviderService>(TYPES.frontendClassicProviderService),
  telegramProviderService: inject<TelegramProviderService>(TYPES.telegramProviderService),
}

const webServices = {
  telegramWebService: inject<TelegramWebService>(TYPES.telegramWebService),
}

const templateServices = {
  telegramTemplateService: inject<TelegramTemplateService>(TYPES.telegramTemplateService),
}

export const cli = {
  ...apiServices,
  ...baseServices,
  ...coreServices,
  ...connectionServices,
  ...mainServices,
  ...logicServices,
  ...schemaServices,
  ...providerServices,
  ...webServices,
  ...templateServices,
};

init();

export default cli;

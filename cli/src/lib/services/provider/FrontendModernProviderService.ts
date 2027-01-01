import { BehaviorSubject, singleshot, sleep } from "functools-kit";
import { holdShutdown } from "backtest-kit";
import { serve, lib } from "@backtest-kit/ui2";
import { inject } from "../../../lib/core/di";
import LoggerService from "../base/LoggerService";
import TYPES from "../../../lib/core/types";
import { getArgs } from "../../../helpers/getArgs";
import { getReadySubject } from "../../../config/emitters";
import { getEnv } from "../../../helpers/getEnv";
import ResolveService from "../core/ResolveService";
import ConfigConnectionService from "../connection/ConfigConnectionService";
import { SymbolConfig } from "../../../model/Config.model";

const READY_SUBJECT = new BehaviorSubject<true>();
const MAX_WAIT_TIME = 5_000;

const GET_SYMBOL_EXPORTS_FN = async (self: FrontendModernProviderService) => {
  const exports = await self.configConnectionService.loadConfig("symbol.config");
  if (!exports) {
    return null;
  }
  return "default" in exports
    ? exports.default
    : exports;
};

const GET_SYMBOL_CONFIG_FN = async (self: FrontendModernProviderService): Promise<SymbolConfig[]> => {
  const config = await GET_SYMBOL_EXPORTS_FN(self);
  if (!config) {
    throw new Error("FrontendModernProviderService getSymbolConfig `symbol.config` is not found");
  }
  if (Array.isArray(config)) {
    return config;
  }
  if ("symbol_list" in config) {
    return config.symbol_list;
  }
  throw new Error("FrontendModernProviderService getSymbolConfig `symbol.config` is not found");
};

const MAP_SYMBOL_CONFIG_FN = (config: SymbolConfig[]) => {
  const uniqueSymbols = new Set<string>();

  const symbolList = config
    .filter((item) => {
      if (uniqueSymbols.has(item.symbol)) {
        return false;
      }
      uniqueSymbols.add(item.symbol);
      return true;
    })
    .map(({ priority, displayName, symbol, logo, icon, ...other }, idx) => ({
      symbol,
      icon,
      logo: logo ?? icon,
      priority: priority ?? -idx,
      displayName: displayName ?? symbol,
      index: idx,
      ...other,
    }));
  symbolList.sort(
    ({ priority: a_p, index: a_x }, { priority: b_p, index: b_x }) =>
      b_p - a_p || a_x - b_x
  );
  return symbolList;
};

const CREATE_LISTEN_FN = (self: FrontendModernProviderService) => async () => {
  const promise = READY_SUBJECT.toPromise();
  self.enable();
  if (READY_SUBJECT.data) {
    return;
  }
  await Promise.race([
    promise,
    sleep(MAX_WAIT_TIME),
  ]);
};

/** The redesigned dashboard (`@backtest-kit/ui2`): what `--ui` starts next to a backtest, paper or live run */
export class FrontendModernProviderService {
  readonly loggerService = inject<LoggerService>(TYPES.loggerService);
  readonly resolveService = inject<ResolveService>(TYPES.resolveService);

  readonly configConnectionService = inject<ConfigConnectionService>(TYPES.configConnectionService);

  public enable = singleshot(() => {
    this.loggerService.log("frontendModernProviderService enable");
    const { CC_WWWROOT_HOST, CC_WWWROOT_PORT } = getEnv();
    // the UI reads candles and reports from the database after the runs are over: the process keeps
    // serving and the shutdown (database clients closing) waits until disable() lets go
    const release = holdShutdown("frontend modern provider");
    let unServer: Function;

    const init = async () => {
      {
        const config = await GET_SYMBOL_CONFIG_FN(this);
        if (config) {
          const symbolList = MAP_SYMBOL_CONFIG_FN(config);
          lib.symbolConnectionService.getSymbolList.setValue(Promise.resolve(symbolList));
        }
      }
      unServer = serve(
        CC_WWWROOT_HOST, 
        CC_WWWROOT_PORT, 
        this.resolveService.PROJECT_ROOT_DIR,
        () => READY_SUBJECT.next(true),
      );
    }
    init();

    return () => {
      unServer && unServer();
      release();
      this.enable.clear();
    };
  });

  public disable = () => {
    this.loggerService.log("frontendModernProviderService disable");
    if (this.enable.hasValue()) {
      const lastSubscription = this.enable();
      lastSubscription();
    }
  };

  public connect = singleshot(async () => {
    this.loggerService.log("frontendModernProviderService connect");
    if (!getArgs().values.ui) {
      return;
    }
    return getReadySubject().subscribe(
      CREATE_LISTEN_FN(this)
    );
  });
}

export default FrontendModernProviderService;

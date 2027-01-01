import { BehaviorSubject, singleshot, sleep } from "functools-kit";
import { holdShutdown } from "backtest-kit";
import { serve, lib } from "@backtest-kit/ui";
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

const GET_SYMBOL_EXPORTS_FN = async (self: FrontendClassicProviderService) => {
  const exports = await self.configConnectionService.loadConfig("symbol.config");
  if (!exports) {
    return null;
  }
  return "default" in exports
    ? exports.default
    : exports;
};

/** `symbol.config` is optional for the editor: without it the classic dashboard keeps its own symbol list */
const GET_SYMBOL_CONFIG_FN = async (self: FrontendClassicProviderService): Promise<SymbolConfig[] | null> => {
  const config = await GET_SYMBOL_EXPORTS_FN(self);
  if (!config) {
    return null;
  }
  if (Array.isArray(config)) {
    return config;
  }
  if ("symbol_list" in config) {
    return config.symbol_list;
  }
  throw new Error("FrontendClassicProviderService getSymbolConfig `symbol.config` is not found");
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

const CREATE_LISTEN_FN = (self: FrontendClassicProviderService) => async () => {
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

/** The classic dashboard (`@backtest-kit/ui`, the Windows XP look with the Pine Script tooling): what `--pine` starts */
export class FrontendClassicProviderService {
  readonly loggerService = inject<LoggerService>(TYPES.loggerService);
  readonly resolveService = inject<ResolveService>(TYPES.resolveService);

  readonly configConnectionService = inject<ConfigConnectionService>(TYPES.configConnectionService);

  public enable = singleshot(() => {
    this.loggerService.log("frontendClassicProviderService enable");
    const { CC_WWWROOT_HOST, CC_WWWROOT_PORT } = getEnv();
    // the editor keeps the process alive until disable() lets the shutdown go
    const release = holdShutdown("frontend classic provider");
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
    this.loggerService.log("frontendClassicProviderService disable");
    if (this.enable.hasValue()) {
      const lastSubscription = this.enable();
      lastSubscription();
    }
  };

  public connect = singleshot(async () => {
    this.loggerService.log("frontendClassicProviderService connect");
    const { pine, uiClassic } = getArgs().values;
    if (!pine && !uiClassic) {
      return;
    }
    return getReadySubject().subscribe(
      CREATE_LISTEN_FN(this)
    );
  });
}

export default FrontendClassicProviderService;

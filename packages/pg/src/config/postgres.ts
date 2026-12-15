import { singleshot } from "functools-kit";
import { DataSource } from "typeorm";
import { getConfig } from "./params";

import { BreakevenModel } from "../schema/Breakeven.schema";
import { BudgetModel } from "../schema/Budget.schema";
import { CandleModel } from "../schema/Candle.schema";
import { DictionaryModel } from "../schema/Dictionary.schema";
import { IntervalModel } from "../schema/Interval.schema";
import { LogModel } from "../schema/Log.schema";
import { MeasureModel } from "../schema/Measure.schema";
import { MemoryModel } from "../schema/Memory.schema";
import { NotificationModel } from "../schema/Notification.schema";
import { PartialModel } from "../schema/Partial.schema";
import { RecentModel } from "../schema/Recent.schema";
import { RiskModel } from "../schema/Risk.schema";
import { ScheduleModel } from "../schema/Schedule.schema";
import { SessionModel } from "../schema/Session.schema";
import { SignalModel } from "../schema/Signal.schema";
import { StateModel } from "../schema/State.schema";
import { StorageModel } from "../schema/Storage.schema";
import { StrategyModel } from "../schema/Strategy.schema";

/**
 * The TypeORM data source of the package, initialized on first use (see PostgresService.waitForInit).
 * Released by `closePostgres` (through `dispose`, which the shutdown of backtest-kit runs once every
 * run has settled). No SIGINT handler: a Ctrl+C is the orchestrator's to handle — stop the runs,
 * then shutdown — and destroying the pool under a run that is still finishing would fail its last writes.
 */
export const getPostgres = singleshot(async () => {

  const GLOBAL_CONFIG = getConfig();

  const dataSource = new DataSource({
    type: "postgres",
    url: GLOBAL_CONFIG.CC_POSTGRES_CONNECTION_STRING,
    entities: [
      BreakevenModel,
      BudgetModel,
      CandleModel,
      DictionaryModel,
      IntervalModel,
      LogModel,
      MeasureModel,
      MemoryModel,
      NotificationModel,
      PartialModel,
      RecentModel,
      RiskModel,
      ScheduleModel,
      SessionModel,
      SignalModel,
      StateModel,
      StorageModel,
      StrategyModel,
    ],
    synchronize: true,
    logging: false,
  });

  await dataSource.initialize();

  return dataSource;
});

/** Destroys the data source if one was initialized and forgets it, so the next use initializes again */
export const closePostgres = async () => {
  if (!getPostgres.hasValue()) {
    return;
  }
  const dataSource = await getPostgres().catch(() => null);
  getPostgres.clear();
  if (dataSource && dataSource.isInitialized) {
    await dataSource.destroy();
  }
};

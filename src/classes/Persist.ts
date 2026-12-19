import fs from "fs/promises";
import { createReadStream, createWriteStream, WriteStream } from "fs";
import {
  getErrorMessage,
  makeExtendable,
  memoize,
  not,
  queued,
  retry,
  singleshot,
  timeout,
  trycatch,
  errorData,
  TIMEOUT_SYMBOL,
} from "functools-kit";
import { dirname, join } from "path";
import { writeFileAtomic, TMP_FILE_PREFIX } from "../utils/writeFileAtomic";
import { intervalStepMs } from "../utils/intervalStepMs";
import {
  ISignalRow,
  ISignalDto, IPendingSignalDto,
  IScheduledSignalRow,
  IPublicSignalRow,
  StrategyName,
  ICommitRow,
  ISignalCloseRow,
  IScheduledSignalCancelRow,
  IScheduledSignalActivateRow,
} from "../interfaces/Strategy.interface";
import { errorEmitter, shutdownEmitter } from "../config/emitters";
import { GLOBAL_CONFIG } from "../config/params";
import { IRiskActivePosition, RiskName } from "../interfaces/Risk.interface";
import { IPartialData } from "../interfaces/Partial.interface";
import { IBreakevenData } from "../interfaces/Breakeven.interface";
import { ExchangeName, CandleInterval, ICandleData } from "../interfaces/Exchange.interface";
import { IStorageSignalRow } from "../interfaces/Strategy.interface";
import { NotificationModel } from "../model/Notification.model";
import { ILogEntry } from "../interfaces/Logger.interface";
import LoggerService from "../lib/services/base/LoggerService";
import { FrameName } from "../interfaces/Frame.interface";

/** Logger service injected as DI singleton */
const LOGGER_SERVICE = new LoggerService();

/** Symbol key for the singleshot waitForInit function on PersistJsonBase instances. */
const BASE_WAIT_FOR_INIT_SYMBOL = Symbol("wait-for-init");

// Calculate step in milliseconds for candle close time validation
const INTERVAL_MINUTES: Record<CandleInterval, number> = {
  "1m": 1,
  "3m": 3,
  "5m": 5,
  "15m": 15,
  "30m": 30,
  "1h": 60,
  "2h": 120,
  "4h": 240,
  "6h": 360,
  "8h": 480,
  "12h": 720,
  "1d": 1440,
};

const MS_PER_MINUTE = 60_000;

const PERSIST_SIGNAL_UTILS_METHOD_NAME_USE_PERSIST_SIGNAL_ADAPTER =
  "PersistSignalUtils.usePersistSignalAdapter";
const PERSIST_SIGNAL_UTILS_METHOD_NAME_READ_DATA =
  "PersistSignalUtils.readSignalData";
const PERSIST_SIGNAL_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistSignalUtils.writeSignalData";
const PERSIST_SIGNAL_UTILS_METHOD_NAME_USE_JSON = "PersistSignalUtils.useJson";
const PERSIST_SIGNAL_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistSignalUtils.useDummy";
const PERSIST_SIGNAL_UTILS_METHOD_NAME_CLEAR = "PersistSignalUtils.clear";

const PERSIST_SCHEDULE_UTILS_METHOD_NAME_USE_PERSIST_SCHEDULE_ADAPTER =
  "PersistScheduleUtils.usePersistScheduleAdapter";
const PERSIST_SCHEDULE_UTILS_METHOD_NAME_READ_DATA =
  "PersistScheduleUtils.readScheduleData";
const PERSIST_SCHEDULE_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistScheduleUtils.writeScheduleData";
const PERSIST_SCHEDULE_UTILS_METHOD_NAME_USE_JSON =
  "PersistScheduleUtils.useJson";
const PERSIST_SCHEDULE_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistScheduleUtils.useDummy";
const PERSIST_SCHEDULE_UTILS_METHOD_NAME_CLEAR = "PersistScheduleUtils.clear";

const PERSIST_STRATEGY_UTILS_METHOD_NAME_USE_PERSIST_STRATEGY_ADAPTER =
  "PersistStrategyUtils.usePersistStrategyAdapter";
const PERSIST_STRATEGY_UTILS_METHOD_NAME_READ_DATA =
  "PersistStrategyUtils.readStrategyData";
const PERSIST_STRATEGY_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistStrategyUtils.writeStrategyData";
const PERSIST_STRATEGY_UTILS_METHOD_NAME_USE_JSON =
  "PersistStrategyUtils.useJson";
const PERSIST_STRATEGY_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistStrategyUtils.useDummy";
const PERSIST_STRATEGY_UTILS_METHOD_NAME_CLEAR = "PersistStrategyUtils.clear";

const PERSIST_PARTIAL_UTILS_METHOD_NAME_USE_PERSIST_PARTIAL_ADAPTER =
  "PersistPartialUtils.usePersistPartialAdapter";
const PERSIST_PARTIAL_UTILS_METHOD_NAME_READ_DATA =
  "PersistPartialUtils.readPartialData";
const PERSIST_PARTIAL_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistPartialUtils.writePartialData";
const PERSIST_PARTIAL_UTILS_METHOD_NAME_USE_JSON =
  "PersistPartialUtils.useJson";
const PERSIST_PARTIAL_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistPartialUtils.useDummy";
const PERSIST_PARTIAL_UTILS_METHOD_NAME_CLEAR = "PersistPartialUtils.clear";

const PERSIST_BREAKEVEN_UTILS_METHOD_NAME_USE_PERSIST_BREAKEVEN_ADAPTER =
  "PersistBreakevenUtils.usePersistBreakevenAdapter";
const PERSIST_BREAKEVEN_UTILS_METHOD_NAME_READ_DATA =
  "PersistBreakevenUtils.readBreakevenData";
const PERSIST_BREAKEVEN_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistBreakevenUtils.writeBreakevenData";
const PERSIST_BREAKEVEN_UTILS_METHOD_NAME_USE_JSON =
  "PersistBreakevenUtils.useJson";
const PERSIST_BREAKEVEN_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistBreakevenUtils.useDummy";
const PERSIST_BREAKEVEN_UTILS_METHOD_NAME_CLEAR = "PersistBreakevenUtils.clear";

const PERSIST_RISK_UTILS_METHOD_NAME_USE_PERSIST_RISK_ADAPTER =
  "PersistRiskUtils.usePersistRiskAdapter";
const PERSIST_RISK_UTILS_METHOD_NAME_READ_DATA =
  "PersistRiskUtils.readPositionData";
const PERSIST_RISK_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistRiskUtils.writePositionData";
const PERSIST_RISK_UTILS_METHOD_NAME_USE_JSON = "PersistRiskUtils.useJson";
const PERSIST_RISK_UTILS_METHOD_NAME_USE_DUMMY = "PersistRiskUtils.useDummy";
const PERSIST_RISK_UTILS_METHOD_NAME_CLEAR = "PersistRiskUtils.clear";

const PERSIST_BASE_METHOD_NAME_CTOR = "PersistJsonBase.CTOR";
const PERSIST_BASE_METHOD_NAME_WAIT_FOR_INIT = "PersistJsonBase.waitForInit";
const PERSIST_BASE_METHOD_NAME_READ_VALUE = "PersistJsonBase.readValue";
const PERSIST_BASE_METHOD_NAME_WRITE_VALUE = "PersistJsonBase.writeValue";
const PERSIST_BASE_METHOD_NAME_HAS_VALUE = "PersistJsonBase.hasValue";
const PERSIST_BASE_METHOD_NAME_KEYS = "PersistJsonBase.keys";

const PERSIST_STORAGE_UTILS_METHOD_NAME_READ_DATA =
  "PersistStorageUtils.readStorageData";
const PERSIST_STORAGE_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistStorageUtils.writeStorageData";
const PERSIST_STORAGE_UTILS_METHOD_NAME_USE_JSON =
  "PersistStorageUtils.useJson";
const PERSIST_STORAGE_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistStorageUtils.useDummy";
const PERSIST_STORAGE_UTILS_METHOD_NAME_CLEAR = "PersistStorageUtils.clear";
const PERSIST_STORAGE_UTILS_METHOD_NAME_USE_PERSIST_STORAGE_ADAPTER =
  "PersistStorageUtils.usePersistStorageAdapter";

const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_READ_DATA =
  "PersistNotificationUtils.readNotificationData";
const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistNotificationUtils.writeNotificationData";
const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_JSON =
  "PersistNotificationUtils.useJson";
const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistNotificationUtils.useDummy";
const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_CLEAR = "PersistNotificationUtils.clear";
const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_PERSIST_NOTIFICATION_ADAPTER =
  "PersistNotificationUtils.usePersistNotificationAdapter";
const PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_JSONL =
  "PersistNotificationUtils.useJsonl";

const PERSIST_LOG_UTILS_METHOD_NAME_READ_DATA =
  "PersistLogUtils.readLogData";
const PERSIST_LOG_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistLogUtils.writeLogData";
const PERSIST_LOG_UTILS_METHOD_NAME_USE_JSON =
  "PersistLogUtils.useJson";
const PERSIST_LOG_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistLogUtils.useDummy";
const PERSIST_LOG_UTILS_METHOD_NAME_USE_PERSIST_LOG_ADAPTER =
  "PersistLogUtils.usePersistLogAdapter";
const PERSIST_LOG_UTILS_METHOD_NAME_CLEAR = "PersistLogUtils.clear";
const PERSIST_LOG_UTILS_METHOD_NAME_USE_JSONL = "PersistLogUtils.useJsonl";

const PERSIST_MEASURE_UTILS_METHOD_NAME_READ_DATA =
  "PersistMeasureUtils.readMeasureData";
const PERSIST_MEASURE_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistMeasureUtils.writeMeasureData";
const PERSIST_MEASURE_UTILS_METHOD_NAME_USE_JSON =
  "PersistMeasureUtils.useJson";
const PERSIST_MEASURE_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistMeasureUtils.useDummy";
const PERSIST_MEASURE_UTILS_METHOD_NAME_REMOVE_DATA =
  "PersistMeasureUtils.removeMeasureData";
const PERSIST_MEASURE_UTILS_METHOD_NAME_LIST_DATA =
  "PersistMeasureUtils.listMeasureData";
const PERSIST_MEASURE_UTILS_METHOD_NAME_CLEAR = "PersistMeasureUtils.clear";
const PERSIST_MEASURE_UTILS_METHOD_NAME_USE_PERSIST_MEASURE_ADAPTER =
  "PersistMeasureUtils.usePersistMeasureAdapter";

const PERSIST_INTERVAL_UTILS_METHOD_NAME_READ_DATA =
  "PersistIntervalUtils.readIntervalData";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistIntervalUtils.writeIntervalData";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_USE_JSON =
  "PersistIntervalUtils.useJson";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistIntervalUtils.useDummy";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_REMOVE_DATA =
  "PersistIntervalUtils.removeIntervalData";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_LIST_DATA =
  "PersistIntervalUtils.listIntervalData";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_CLEAR = "PersistIntervalUtils.clear";
const PERSIST_INTERVAL_UTILS_METHOD_NAME_USE_PERSIST_INTERVAL_ADAPTER =
  "PersistIntervalUtils.usePersistIntervalAdapter";

const PERSIST_CANDLE_UTILS_METHOD_NAME_USE_PERSIST_CANDLE_ADAPTER =
  "PersistCandleUtils.usePersistCandleAdapter";
const PERSIST_CANDLE_UTILS_METHOD_NAME_READ_DATA =
  "PersistCandleUtils.readCandlesData";
const PERSIST_CANDLE_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistCandleUtils.writeCandlesData";
const PERSIST_CANDLE_UTILS_METHOD_NAME_LIST_DATA =
  "PersistCandleUtils.listCandlesData";
const PERSIST_CANDLE_UTILS_METHOD_NAME_USE_JSON = "PersistCandleUtils.useJson";
const PERSIST_CANDLE_UTILS_METHOD_NAME_USE_JSONL = "PersistCandleUtils.useJsonl";
const PERSIST_CANDLE_UTILS_METHOD_NAME_USE_DUMMY = "PersistCandleUtils.useDummy";
const PERSIST_CANDLE_UTILS_METHOD_NAME_CLEAR = "PersistCandleUtils.clear";

const JSONL_BASE_METHOD_NAME_CTOR = "PersistJsonlBase.CTOR";
const JSONL_BASE_METHOD_NAME_WAIT_FOR_INIT = "PersistJsonlBase.waitForInit";
const JSONL_BASE_METHOD_NAME_WAIT_FOR_INIT_FN = "PersistJsonlBase.waitForInitFn";
const JSONL_BASE_METHOD_NAME_READ_VALUE = "PersistJsonlBase.readValue";
const JSONL_BASE_METHOD_NAME_READ_MANY = "PersistJsonlBase.readMany";
const JSONL_BASE_METHOD_NAME_WRITE_VALUES = "PersistJsonlBase.writeValues";
const JSONL_BASE_METHOD_NAME_ENTRIES = "PersistJsonlBase.entries";
const JSONL_BASE_METHOD_NAME_DISPOSE = "PersistJsonlBase.dispose";

/** Symbol key for the singleshot waitForInit function on PersistJsonlBase instances. */
const JSONL_BASE_WAIT_FOR_INIT_SYMBOL = Symbol("jsonl-wait-for-init");

/** Symbol key for the queued, timeout-protected append function on PersistJsonlBase instances. */
const JSONL_BASE_WRITE_SYMBOL = Symbol("jsonl-write");

/** Chunk size of the init scan read stream: 1 MiB keeps the syscall count low on multi-GB journals. */
const JSONL_BASE_READ_HIGH_WATER_MARK = 1024 * 1024;

/** Upper bound for one append to the journal before it is reported as a stuck disk. */
const JSONL_BASE_WRITE_TIMEOUT_MS = 15_000;

/**
 * Gap (bytes) between two requested records that is still read in ONE syscall:
 * neighbouring candles are adjacent on disk, so a 1000-candle window becomes a
 * single read instead of a thousand.
 */
const JSONL_BASE_READ_COALESCE_GAP = 16 * 1024;

/** Records per batch when a range listing is materialized from the index. */
const JSONL_BASE_LIST_BATCH_SIZE = 1_000;

/** ASCII code of the line feed that terminates every JSONL record. */
const JSONL_NEWLINE_BYTE = 0x0a;

const PERSIST_MEMORY_UTILS_METHOD_NAME_USE_PERSIST_MEMORY_ADAPTER =
  "PersistMemoryUtils.usePersistMemoryAdapter";
const PERSIST_MEMORY_UTILS_METHOD_NAME_READ_DATA =
  "PersistMemoryUtils.readMemoryData";
const PERSIST_MEMORY_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistMemoryUtils.writeMemoryData";
const PERSIST_MEMORY_UTILS_METHOD_NAME_REMOVE_DATA =
  "PersistMemoryUtils.removeMemoryData";
const PERSIST_MEMORY_UTILS_METHOD_NAME_LIST_DATA =
  "PersistMemoryUtils.listMemoryData";
const PERSIST_MEMORY_UTILS_METHOD_NAME_HAS_DATA =
  "PersistMemoryUtils.hasMemoryData";
const PERSIST_MEMORY_UTILS_METHOD_NAME_CLEAR =
  "PersistMemoryUtils.clear";
const PERSIST_MEMORY_UTILS_METHOD_NAME_DISPOSE =
  "PersistMemoryUtils.dispose";
const PERSIST_MEMORY_UTILS_METHOD_NAME_USE_JSON =
  "PersistMemoryUtils.useJson";
const PERSIST_MEMORY_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistMemoryUtils.useDummy";

const PERSIST_STATE_UTILS_METHOD_NAME_USE_PERSIST_STATE_ADAPTER =
  "PersistStateUtils.usePersistStateAdapter";
const PERSIST_STATE_UTILS_METHOD_NAME_READ_DATA =
  "PersistStateUtils.readStateData";
const PERSIST_STATE_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistStateUtils.writeStateData";
const PERSIST_STATE_UTILS_METHOD_NAME_CLEAR =
  "PersistStateUtils.clear";
const PERSIST_STATE_UTILS_METHOD_NAME_DISPOSE =
  "PersistStateUtils.dispose";
const PERSIST_STATE_UTILS_METHOD_NAME_WAIT_FOR_INIT =
  "PersistStateUtils.waitForInit";
const PERSIST_STATE_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistStateUtils.useDummy";
const PERSIST_STATE_UTILS_METHOD_NAME_USE_JSON =
  "PersistStateUtils.useJson";

const PERSIST_BUDGET_UTILS_METHOD_NAME_USE_PERSIST_BUDGET_ADAPTER =
  "PersistBudgetUtils.usePersistBudgetAdapter";
const PERSIST_BUDGET_UTILS_METHOD_NAME_READ_DATA =
  "PersistBudgetUtils.readBudgetData";
const PERSIST_BUDGET_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistBudgetUtils.writeBudgetData";
const PERSIST_BUDGET_UTILS_METHOD_NAME_DISPOSE =
  "PersistBudgetUtils.dispose";
const PERSIST_BUDGET_UTILS_METHOD_NAME_WAIT_FOR_INIT =
  "PersistBudgetUtils.waitForInit";
const PERSIST_BUDGET_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistBudgetUtils.useDummy";
const PERSIST_BUDGET_UTILS_METHOD_NAME_USE_JSON =
  "PersistBudgetUtils.useJson";
const PERSIST_BUDGET_UTILS_METHOD_NAME_CLEAR =
  "PersistBudgetUtils.clear";

const PERSIST_DICTIONARY_UTILS_METHOD_NAME_USE_PERSIST_DICTIONARY_ADAPTER =
  "PersistDictionaryUtils.usePersistDictionaryAdapter";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_READ_DATA =
  "PersistDictionaryUtils.readDictionaryData";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistDictionaryUtils.writeDictionaryData";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_CLEAR =
  "PersistDictionaryUtils.clear";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_DISPOSE =
  "PersistDictionaryUtils.dispose";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_WAIT_FOR_INIT =
  "PersistDictionaryUtils.waitForInit";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistDictionaryUtils.useDummy";
const PERSIST_DICTIONARY_UTILS_METHOD_NAME_USE_JSON =
  "PersistDictionaryUtils.useJson";

const PERSIST_SESSION_UTILS_METHOD_NAME_USE_PERSIST_SESSION_ADAPTER =
  "PersistSessionUtils.usePersistSessionAdapter";
const PERSIST_SESSION_UTILS_METHOD_NAME_READ_DATA =
  "PersistSessionUtils.readSessionData";
const PERSIST_SESSION_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistSessionUtils.writeSessionData";
const PERSIST_SESSION_UTILS_METHOD_NAME_CLEAR =
  "PersistSessionUtils.clear";
const PERSIST_SESSION_UTILS_METHOD_NAME_DISPOSE =
  "PersistSessionUtils.dispose";
const PERSIST_SESSION_UTILS_METHOD_NAME_WAIT_FOR_INIT =
  "PersistSessionUtils.waitForInit";
const PERSIST_SESSION_UTILS_METHOD_NAME_USE_DUMMY =
  "PersistSessionUtils.useDummy";
const PERSIST_SESSION_UTILS_METHOD_NAME_USE_JSON =
  "PersistSessionUtils.useJson";

const PERSIST_RECENT_UTILS_METHOD_NAME_USE_PERSIST_RECENT_ADAPTER =
  "PersistRecentUtils.usePersistRecentAdapter";
const PERSIST_RECENT_UTILS_METHOD_NAME_READ_DATA =
  "PersistRecentUtils.readRecentData";
const PERSIST_RECENT_UTILS_METHOD_NAME_WRITE_DATA =
  "PersistRecentUtils.writeRecentData";
const PERSIST_RECENT_UTILS_METHOD_NAME_USE_JSON = "PersistRecentUtils.useJson";
const PERSIST_RECENT_UTILS_METHOD_NAME_USE_DUMMY = "PersistRecentUtils.useDummy";
const PERSIST_RECENT_UTILS_METHOD_NAME_CLEAR = "PersistRecentUtils.clear";

const BASE_WAIT_FOR_INIT_FN_METHOD_NAME = "PersistJsonBase.waitForInitFn";

const BASE_UNLINK_RETRY_COUNT = 5;

/**
 * Minimum age (ms) of a `${TMP_FILE_PREFIX}...` file before the init sweep
 * reaps it: younger tmp files may belong to an in-flight atomic write of a
 * concurrent process sharing the same persistence directory.
 */
const BASE_STALE_TMP_FILE_AGE = 120_000;
const BASE_UNLINK_RETRY_DELAY = 1_000;

/**
 * Signal data stored in persistence layer.
 * Contains nullable signal for atomic updates.
 */
export type SignalData = ISignalRow | null;

/**
 * Cache.file data type stored in persistence layer.
 */
export type MeasureData = {
  id: string;
  data: unknown;
  removed: boolean;
};

/**
 * Interval.file data type stored in persistence layer.
 */
export type IntervalData = {
  id: string;
  data: unknown;
  when: Date;
  removed: boolean;
};

/**
 * Type helper for PersistJsonBase instance.
 */
export type TPersistJsonBase = InstanceType<typeof PersistJsonBase>;

/**
 * Constructor type for PersistJsonBase.
 * Used for custom persistence adapters.
 */
export type TPersistJsonBaseCtor<
  EntityName extends string = string,
  Entity extends IEntity | null = IEntity
> = new (entityName: EntityName, baseDir: string) => IPersistJsonBase<Entity>;

/**
 * Entity identifier - string or number.
 */
export type EntityId = string | number;

/**
 * Base interface for persisted entities.
 */
export interface IEntity {}

/**
 * Persistence interface for custom adapters.
 * Defines only the essential CRUD operations required for persistence.
 * Custom adapters should implement this interface.
 *
 * Architecture:
 * - IPersistJsonBase: Public API for custom adapters (5 methods: waitForInit, readValue, hasValue, writeValue, keys)
 * - PersistJsonBase: Default implementation with keys() method for validation and iteration
 * - TPersistJsonBaseCtor: Constructor type requiring IPersistJsonBase
 */
export interface IPersistJsonBase<Entity extends IEntity | null = IEntity> {
  /**
   * Initialize persistence directory and validate existing files.
   * Uses singleshot to ensure one-time execution.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read entity from persistence storage.
   *
   * @param entityId - Unique entity identifier
   * @returns Promise resolving to entity data
   * @throws Error if entity not found or read fails
   */
  readValue(entityId: EntityId): Promise<Entity>;

  /**
   * Check if entity exists in storage.
   *
   * @param entityId - Unique entity identifier
   * @returns Promise resolving to true if exists, false otherwise
   */
  hasValue(entityId: EntityId): Promise<boolean>;

  /**
   * Write entity to storage with atomic file writes.
   *
   * @param entityId - Unique entity identifier
   * @param entity - Entity data to persist
   * @returns Promise that resolves when write is complete
   * @throws Error if write fails
   */
  writeValue(entityId: EntityId, entity: Entity): Promise<void>;

  /**
   * Async generator yielding all entity IDs.
   * Sorted alphanumerically.
   * Used for iteration and validation.
   *
   * @returns AsyncGenerator yielding entity IDs
   * @throws Error if reading fails
   */
  keys(): AsyncGenerator<EntityId>;
}

const BASE_WAIT_FOR_INIT_FN = async (self: TPersistJsonBase): Promise<void> => {
  LOGGER_SERVICE.debug(BASE_WAIT_FOR_INIT_FN_METHOD_NAME, {
    entityName: self.entityName,
    directory: self._directory,
  });
  await fs.mkdir(self._directory, { recursive: true });
  // Sweep tmp leftovers from writeFileAtomic: a crash between the tmp write
  // and the rename leaves a `${TMP_FILE_PREFIX}...` file that KEEPS the .json
  // extension. keys() excludes the prefix (so it can never resurrect as a
  // phantom entity). An in-flight atomic write from a CONCURRENT process
  // sharing this directory also produces a tmp file here — only reap ones
  // old enough (BASE_STALE_TMP_FILE_AGE) to be true crash leftovers.
  try {
    for await (const entry of await fs.opendir(self._directory)) {
      if (entry.isFile() && entry.name.startsWith(TMP_FILE_PREFIX)) {
        const tmpPath = join(self._directory, entry.name);
        const stat = await fs.stat(tmpPath).catch(() => null);
        if (!stat || Date.now() - stat.mtimeMs < BASE_STALE_TMP_FILE_AGE) {
          continue;
        }
        console.error(
          `backtest-kit PersistJsonBase sweeping stale atomic-write tmp file filePath=${tmpPath} entityName=${self.entityName}`
        );
        if (await not(BASE_WAIT_FOR_INIT_UNLINK_FN(tmpPath))) {
          console.error(
            `backtest-kit PersistJsonBase failed to remove stale tmp file filePath=${tmpPath} entityName=${self.entityName}`
          );
        }
      }
    }
  } catch {
    // best-effort sweep: never block init on cleanup errors
  }
  for await (const key of self.keys()) {
    try {
      await self.readValue(key);
    } catch {
      const filePath = self._getFilePath(key);
      console.error(
        `backtest-kit PersistJsonBase found invalid document for filePath=${filePath} entityName=${self.entityName}`
      );
      if (await not(BASE_WAIT_FOR_INIT_UNLINK_FN(filePath))) {
        console.error(
          `backtest-kit PersistJsonBase failed to remove invalid document for filePath=${filePath} entityName=${self.entityName}`
        );
      }
    }
  }
};

// NB: this must BE the wrapped function, not a factory returning one — the
// previous `async (filePath) => trycatch(retry(...))` shape returned the
// wrapper without invoking it, so `not(...)` saw a function (falsy-negated)
// and the unlink never ran: invalid documents survived every init while the
// log claimed success.
const BASE_WAIT_FOR_INIT_UNLINK_FN = trycatch(
  retry(
    async (filePath: string) => {
      try {
        await fs.unlink(filePath);
        return true;
      } catch (error) {
        console.error(
          `backtest-kit PersistJsonBase unlink failed for filePath=${filePath} error=${getErrorMessage(
            error
          )}`
        );
        throw error;
      }
    },
    BASE_UNLINK_RETRY_COUNT,
    BASE_UNLINK_RETRY_DELAY
  ),
  {
    defaultValue: false,
  }
);

/**
 * Base class for file-based persistence with atomic writes.
 *
 * Features:
 * - Atomic file writes using writeFileAtomic
 * - Auto-validation and cleanup of corrupted files
 * - Async generator support for iteration
 * - Retry logic for file deletion
 *
 * @example
 * ```typescript
 * const persist = new PersistJsonBase("my-entity", "./data");
 * await persist.waitForInit(true);
 * await persist.writeValue("key1", { data: "value" });
 * const value = await persist.readValue("key1");
 * ```
 */
class PersistJsonBase<EntityName extends string = string> implements IPersistJsonBase {
  /** Computed directory path for entity storage */
  _directory: string;

  /**
   * Creates new persistence instance.
   *
   * @param entityName - Unique entity type identifier
   * @param baseDir - Base directory for all entities (default: <cwd>/logs/data)
   */
  constructor(
    readonly entityName: EntityName,
    readonly baseDir = join(process.cwd(), "logs/data")
  ) {
    LOGGER_SERVICE.debug(PERSIST_BASE_METHOD_NAME_CTOR, {
      entityName: this.entityName,
      baseDir,
    });
    this._directory = join(this.baseDir, this.entityName);
  }

  /**
   * Computes file path for entity ID.
   *
   * @param entityId - Entity identifier
   * @returns Full file path to entity JSON file
   */
  _getFilePath(entityId: EntityId): string {
    return join(this.baseDir, this.entityName, `${entityId}.json`);
  }

  [BASE_WAIT_FOR_INIT_SYMBOL] = singleshot(
    async (): Promise<void> => await BASE_WAIT_FOR_INIT_FN(this)
  );

  async waitForInit(initial: boolean): Promise<void> {
    LOGGER_SERVICE.debug(PERSIST_BASE_METHOD_NAME_WAIT_FOR_INIT, {
      entityName: this.entityName,
      initial,
    });
    await this[BASE_WAIT_FOR_INIT_SYMBOL]();
  }

  async readValue<T extends IEntity = IEntity>(entityId: EntityId): Promise<T> {
    LOGGER_SERVICE.debug(PERSIST_BASE_METHOD_NAME_READ_VALUE, {
      entityName: this.entityName,
      entityId,
    });
    try {
      const filePath = this._getFilePath(entityId);
      const fileContent = await fs.readFile(filePath, "utf-8");
      return JSON.parse(fileContent) as T;
    } catch (error: any) {
      if (error?.code === "ENOENT") {
        throw new Error(`Entity ${this.entityName}:${entityId} not found`);
      }
      throw new Error(
        `Failed to read entity ${
          this.entityName
        }:${entityId}: ${getErrorMessage(error)}`
      );
    }
  }

  async hasValue(entityId: EntityId): Promise<boolean> {
    LOGGER_SERVICE.debug(PERSIST_BASE_METHOD_NAME_HAS_VALUE, {
      entityName: this.entityName,
      entityId,
    });
    try {
      const filePath = this._getFilePath(entityId);
      await fs.access(filePath);
      return true;
    } catch (error: any) {
      if (error?.code === "ENOENT") {
        return false;
      }
      throw new Error(
        `Failed to check existence of entity ${
          this.entityName
        }:${entityId}: ${getErrorMessage(error)}`
      );
    }
  }

  async writeValue<T extends IEntity = IEntity>(
    entityId: EntityId,
    entity: T
  ): Promise<void> {
    LOGGER_SERVICE.debug(PERSIST_BASE_METHOD_NAME_WRITE_VALUE, {
      entityName: this.entityName,
      entityId,
    });
    try {
      const filePath = this._getFilePath(entityId);
      const serializedData = JSON.stringify(entity);
      await writeFileAtomic(filePath, serializedData, "utf-8");
    } catch (error) {
      throw new Error(
        `Failed to write entity ${
          this.entityName
        }:${entityId}: ${getErrorMessage(error)}`
      );
    }
  }

  /**
   * Async generator yielding all entity IDs.
   * Sorted alphanumerically.
   * Used internally by waitForInit for validation.
   *
   * @returns AsyncGenerator yielding entity IDs
   * @throws Error if reading fails
   */
  async *keys(): AsyncGenerator<EntityId> {
    LOGGER_SERVICE.debug(PERSIST_BASE_METHOD_NAME_KEYS, {
      entityName: this.entityName,
    });
    try {
      const entityIds: string[] = [];
      for await (const entry of await fs.opendir(this._directory)) {
        // Skip writeFileAtomic tmp files: their names keep the .json extension
        // (`.tmp-<hex>-<id>.json`), so a crash between write and rename would
        // otherwise resurrect one as a phantom `.tmp-<hex>-<id>` entity here.
        if (entry.name.startsWith(TMP_FILE_PREFIX)) {
          continue;
        }
        if (entry.isFile() && entry.name.endsWith(".json")) {
          entityIds.push(entry.name.slice(0, -5));
        }
      }
      entityIds.sort((a, b) =>
        a.localeCompare(b, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
      for (const entityId of entityIds) {
        yield entityId;
      }
    } catch (error) {
      throw new Error(
        `Failed to read keys for ${this.entityName}: ${getErrorMessage(error)}`
      );
    }
  }
}

// @ts-ignore
PersistJsonBase = makeExtendable(PersistJsonBase);

/**
 * Dummy persist adapter that discards all writes.
 * Used for disabling persistence.
 */
export class PersistDummy implements IPersistJsonBase {
  /**
   * No-op initialization function.
   * @returns Promise that resolves immediately
   */
  async waitForInit() {
    void 0;
  }
  /**
   * No-op read function.
   * @returns Promise that resolves with empty object
   */
  async readValue() {
    return {} as any;
  }
  /**
   * No-op has value check.
   * @returns Promise that resolves to false
   */
  async hasValue() {
    return false;
  }
  /**
   * No-op write function.
   * @returns Promise that resolves immediately
   */
  async writeValue() {
    void 0;
  }
  /**
   * No-op keys generator.
   * @returns Empty async generator
   */
  async *keys(): AsyncGenerator<EntityId> {
    // Empty generator - no keys
  }
}

/**
 * Byte location of one record inside a JSONL journal: `offset` is the first
 * byte of the line, `length` is the line length WITHOUT the trailing newline.
 */
export interface IJsonlLocation {
  offset: number;
  length: number;
}

/**
 * One physical line of a JSONL file as yielded by JSONL_LINES_FN.
 */
interface IJsonlLine {
  offset: number;
  length: number;
  buffer: Buffer;
}

/**
 * Streams a JSONL file line by line without loading it into memory.
 * The chunks are split on the raw line-feed byte, so `offset` and `length`
 * are exact BYTE positions usable with `FileHandle.read` (readline works on
 * decoded strings and cannot provide them). An unterminated last line (no
 * trailing newline — a crash mid-append) is NOT yielded: the caller detects
 * it by comparing the consumed byte count with the file size.
 */
async function* JSONL_LINES_FN(filePath: string): AsyncGenerator<IJsonlLine> {
  const stream = createReadStream(filePath, {
    highWaterMark: JSONL_BASE_READ_HIGH_WATER_MARK,
  });
  let offset = 0;
  let pending: Buffer[] = [];
  let pendingLength = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    let start = 0;
    while (start < chunk.length) {
      const newline = chunk.indexOf(JSONL_NEWLINE_BYTE, start);
      if (newline === -1) {
        pending.push(chunk.subarray(start));
        pendingLength += chunk.length - start;
        break;
      }
      const part = chunk.subarray(start, newline);
      const buffer = pending.length ? Buffer.concat([...pending, part]) : part;
      const length = pendingLength + part.length;
      yield { offset, length, buffer };
      offset += length + 1;
      pending = [];
      pendingLength = 0;
      start = newline + 1;
    }
  }
}

/**
 * Collects the LAST `limit` records of an async sequence through a ring
 * buffer: memory stays O(limit) however long the journal is, and the records
 * come back in their original order. A non-finite limit collects everything.
 */
const JSONL_TAIL_FN = async <T>(
  entries: AsyncIterable<T>,
  limit: number
): Promise<T[]> => {
  if (!Number.isFinite(limit)) {
    const result: T[] = [];
    for await (const entry of entries) {
      result.push(entry);
    }
    return result;
  }
  if (limit <= 0) {
    return [];
  }
  const ring: T[] = new Array(limit);
  let total = 0;
  for await (const entry of entries) {
    ring[total % limit] = entry;
    total += 1;
  }
  const count = Math.min(total, limit);
  const result: T[] = new Array(count);
  for (let i = 0; i < count; i++) {
    result[i] = ring[(total - count + i) % limit];
  }
  return result;
};

/**
 * Calls `dispose()` on a memoized persist instance when it has one. Custom
 * adapters written against the pre-JSONL interfaces (and the in-memory mocks
 * in the tests) may lack the method, so the call is guarded at runtime.
 */
const DISPOSE_INSTANCE_FN = (instance: { dispose?: () => void } | null | undefined): void => {
  if (!instance || typeof instance.dispose !== "function") {
    return;
  }
  try {
    instance.dispose();
  } catch (error) {
    console.error(
      `backtest-kit Persist dispose failed error=${getErrorMessage(error)}`
    );
  }
};

const JSONL_BASE_WAIT_FOR_INIT_FN = async (
  self: PersistJsonlBase<any>
): Promise<void> => {
  LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_WAIT_FOR_INIT_FN, {
    entityName: self.entityName,
    filePath: self._filePath,
  });
  await fs.mkdir(dirname(self._filePath), { recursive: true });
  {
    // Create the journal when it is missing; an existing one is never rewritten.
    const handle = await fs.open(self._filePath, "a");
    await handle.close();
  }
  // Build the in-memory index with ONE streaming pass: only `key -> byte range`
  // is kept, the records themselves stay on disk until somebody reads them.
  let consumed = 0;
  for await (const { offset, length, buffer } of JSONL_LINES_FN(self._filePath)) {
    consumed = offset + length + 1;
    if (!length) {
      continue;
    }
    let key: string;
    try {
      key = String(self.keyOf(JSON.parse(buffer.toString("utf8"))));
    } catch (error) {
      // The line stays in the journal as debugging evidence; it is just not indexed.
      console.error(
        `backtest-kit PersistJsonlBase skipping unreadable line filePath=${self._filePath} offset=${offset} length=${length} error=${getErrorMessage(error)}`
      );
      continue;
    }
    self._index.set(key, { offset, length });
  }
  self._readHandle = await fs.open(self._filePath, "r");
  const { size } = await fs.stat(self._filePath);
  self._size = size;
  if (size > consumed) {
    // A crash mid-append left an unterminated tail. Nothing is deleted: the
    // bytes are kept as the debugging record, and when they already form a
    // complete JSON document they are indexed right away. Only a newline is
    // appended so the next record starts on its own line instead of gluing
    // onto the fragment.
    const tail = Buffer.alloc(size - consumed);
    await self._readHandle.read(tail, 0, tail.length, consumed);
    try {
      const key = String(self.keyOf(JSON.parse(tail.toString("utf8"))));
      self._index.set(key, { offset: consumed, length: tail.length });
      console.error(
        `backtest-kit PersistJsonlBase found unterminated last record filePath=${self._filePath} offset=${consumed} bytes=${tail.length}; indexed it and appended the missing newline`
      );
    } catch (error) {
      console.error(
        `backtest-kit PersistJsonlBase found unterminated tail filePath=${self._filePath} offset=${consumed} bytes=${tail.length} error=${getErrorMessage(error)}; keeping the bytes and appending a newline`
      );
    }
    await fs.appendFile(self._filePath, "\n");
    self._size = size + 1;
  }
  const stream = createWriteStream(self._filePath, { flags: "a" });
  stream.on("error", (error: Error) => {
    self._streamError = error;
    console.error(
      `backtest-kit PersistJsonlBase append stream failed filePath=${self._filePath} error=${getErrorMessage(error)}`
    );
    errorEmitter.next(error);
  });
  self._stream = stream;
  self._unsubscribeShutdown = shutdownEmitter.subscribe(() => self.dispose());
};

/**
 * Base class for append-only JSONL persistence: one journal file per entity,
 * one JSON document per line, never rewritten.
 *
 * Features:
 * - `waitForInit` streams the journal once and keeps only `key -> byte range`
 *   in memory, so multi-GB files cost RAM proportional to the record count,
 *   not the file size
 * - A single append stream (`flags: "a"`) stays open for the instance lifetime;
 *   appends are serialized through a queue and resolve only after the bytes
 *   reached the file descriptor, so a key found in the index is always readable
 * - Point reads go through one persistent read handle by offset; neighbouring
 *   records are coalesced into one syscall
 * - `entries()` replays the whole journal as an async iterator for consumers
 *   that need everything (or its tail) without holding the file in memory
 * - Nothing is ever deleted or compacted: a record written twice simply has two
 *   lines and the LAST one wins; unreadable lines and crash fragments are kept
 *   and reported, which makes the journal the debugging record of the process
 *
 * Suited for write-once keys (candles, log entries, notifications). Adapters
 * that rewrite the same key many times (positions updated every tick, soft
 * deletes) keep the per-key `PersistJsonBase` layout instead.
 *
 * @example
 * ```typescript
 * const journal = new PersistJsonlBase<ICandleData>("binance/BTCUSDT/1m", "./dump/data/candle", (c) => String(c.timestamp));
 * await journal.waitForInit(true);
 * await journal.writeValues(candles);
 * const [first] = await journal.readMany([String(candles[0].timestamp)]);
 * for await (const candle of journal.entries()) { ... }
 * journal.dispose();
 * ```
 */
class PersistJsonlBase<T extends object = object> {
  /** Absolute or cwd-relative path of the journal file */
  readonly _filePath: string;

  /** `key -> byte range` of the LAST line written for that key */
  readonly _index = new Map<string, IJsonlLocation>();

  /** Current journal length in bytes; the offset the next append lands at */
  _size = 0;

  /** Persistent read handle for offset reads, null until initialized or after dispose */
  _readHandle: fs.FileHandle | null = null;

  /** Append stream, null until initialized or after dispose */
  _stream: WriteStream | null = null;

  /** First stream error; every later append fails fast with it */
  _streamError: Error | null = null;

  /** Unsubscribe handle of the shutdownEmitter subscription */
  _unsubscribeShutdown: (() => void) | null = null;

  /**
   * Creates a new JSONL journal.
   *
   * @param entityName - Journal name, may contain `/` to nest directories
   * @param baseDir - Base directory; the journal lives at `<baseDir>/<entityName>.jsonl`
   * @param keyOf - Extracts the index key from a record
   */
  constructor(
    readonly entityName: string,
    readonly baseDir: string,
    readonly keyOf: (row: T) => string
  ) {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_CTOR, {
      entityName: this.entityName,
      baseDir,
    });
    this._filePath = join(this.baseDir, `${this.entityName}.jsonl`);
  }

  [JSONL_BASE_WAIT_FOR_INIT_SYMBOL] = singleshot(
    async (): Promise<void> => await JSONL_BASE_WAIT_FOR_INIT_FN(this)
  );

  /**
   * Queued, timeout-protected append. The byte range is reserved BEFORE the
   * write is issued: the stream preserves write order, so an append that
   * starts after a timeout here still lands behind these bytes and the
   * reserved offsets stay exact. The index is updated only after the bytes
   * reached the file descriptor, so a reader that finds the key is
   * guaranteed to see the record.
   */
  [JSONL_BASE_WRITE_SYMBOL] = queued(
    timeout(async (rows: T[]): Promise<void> => {
      if (this._streamError) {
        throw this._streamError;
      }
      if (!this._stream) {
        throw new Error(
          `PersistJsonlBase ${this.entityName} is not initialized or already disposed`
        );
      }
      const locations: Array<[string, IJsonlLocation]> = [];
      let chunk = "";
      let offset = this._size;
      for (const row of rows) {
        const line = JSON.stringify(row);
        const length = Buffer.byteLength(line, "utf8");
        locations.push([String(this.keyOf(row)), { offset, length }]);
        chunk += line;
        chunk += "\n";
        offset += length + 1;
      }
      this._size = offset;
      const stream = this._stream;
      await new Promise<void>((resolve, reject) => {
        stream.write(chunk, (error) => (error ? reject(error) : resolve()));
      });
      for (const [key, location] of locations) {
        this._index.set(key, location);
      }
    }, JSONL_BASE_WRITE_TIMEOUT_MS)
  );

  /**
   * Initializes the journal: creates the file, builds the index with one
   * streaming pass, opens the read handle and the append stream.
   * Uses singleshot so repeated calls are no-ops.
   *
   * @param initial - Whether this is the first initialization (informational)
   */
  async waitForInit(initial: boolean): Promise<void> {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_WAIT_FOR_INIT, {
      entityName: this.entityName,
      initial,
    });
    await this[JSONL_BASE_WAIT_FOR_INIT_SYMBOL]();
  }

  /**
   * Whether a record with this key is indexed.
   */
  has(key: string): boolean {
    return this._index.has(key);
  }

  /**
   * Indexed keys in journal (insertion) order. Synchronous: the index is in memory.
   */
  *keys(): IterableIterator<string> {
    yield* this._index.keys();
  }

  /**
   * Reads one record by key.
   *
   * @throws Error if the key is not indexed or the line cannot be read
   */
  async readValue(key: string): Promise<T> {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_READ_VALUE, {
      entityName: this.entityName,
      key,
    });
    const [row] = await this.readMany([key]);
    return row;
  }

  /**
   * Reads several records by key, in the order of `keys`. Byte ranges are
   * sorted and neighbours within JSONL_BASE_READ_COALESCE_GAP are fetched
   * with one syscall, so a contiguous window costs a single read.
   *
   * @throws Error if any key is not indexed or a line cannot be read
   */
  async readMany(keys: string[]): Promise<T[]> {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_READ_MANY, {
      entityName: this.entityName,
      count: keys.length,
    });
    const handle = this._readHandle;
    if (!handle) {
      throw new Error(
        `PersistJsonlBase ${this.entityName} is not initialized or already disposed`
      );
    }
    const order = keys.map((key, index) => {
      const location = this._index.get(key);
      if (!location) {
        throw new Error(`Entity ${this.entityName}:${key} not found`);
      }
      return { location, index };
    });
    order.sort((a, b) => a.location.offset - b.location.offset);
    const result: T[] = new Array(keys.length);
    let i = 0;
    while (i < order.length) {
      const start = order[i].location.offset;
      let end = start + order[i].location.length;
      let j = i + 1;
      while (
        j < order.length &&
        order[j].location.offset <= end + JSONL_BASE_READ_COALESCE_GAP
      ) {
        end = Math.max(end, order[j].location.offset + order[j].location.length);
        j += 1;
      }
      const buffer = Buffer.alloc(end - start);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
      if (bytesRead !== buffer.length) {
        throw new Error(
          `Failed to read entity ${this.entityName}: short read offset=${start} expected=${buffer.length} actual=${bytesRead}`
        );
      }
      for (let k = i; k < j; k++) {
        const { location, index } = order[k];
        const slice = buffer.subarray(
          location.offset - start,
          location.offset - start + location.length
        );
        try {
          result[index] = JSON.parse(slice.toString("utf8")) as T;
        } catch (error) {
          throw new Error(
            `Failed to read entity ${this.entityName}:${keys[index]}: ${getErrorMessage(error)}`
          );
        }
      }
      i = j;
    }
    return result;
  }

  /**
   * Appends records as one chunk and indexes them once the bytes are on the
   * file descriptor. Keys that already exist get a NEW line; the index then
   * points at the newest one and the old line stays in the journal.
   *
   * @throws Error if the stream failed, the instance is disposed, or the
   *   append did not complete within JSONL_BASE_WRITE_TIMEOUT_MS
   */
  async writeValues(rows: T[]): Promise<void> {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_WRITE_VALUES, {
      entityName: this.entityName,
      count: rows.length,
    });
    if (!rows.length) {
      return;
    }
    const status = await this[JSONL_BASE_WRITE_SYMBOL](rows);
    if (status === TIMEOUT_SYMBOL) {
      throw new Error(
        `Failed to write ${rows.length} entities for ${this.entityName}: timeout after ${JSONL_BASE_WRITE_TIMEOUT_MS}ms filePath=${this._filePath}`
      );
    }
  }

  /**
   * Appends one record. See writeValues.
   */
  async writeValue(row: T): Promise<void> {
    await this.writeValues([row]);
  }

  /**
   * Replays every readable record of the journal in file order as an async
   * iterator. Duplicated keys appear as many times as they were written;
   * unreadable lines are reported and skipped. The file is streamed, so the
   * consumer decides how much to keep.
   */
  async *entries(): AsyncGenerator<T> {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_ENTRIES, {
      entityName: this.entityName,
    });
    for await (const { offset, length, buffer } of JSONL_LINES_FN(this._filePath)) {
      if (!length) {
        continue;
      }
      let row: T;
      try {
        row = JSON.parse(buffer.toString("utf8")) as T;
      } catch (error) {
        console.error(
          `backtest-kit PersistJsonlBase skipping unreadable line filePath=${this._filePath} offset=${offset} length=${length} error=${getErrorMessage(error)}`
        );
        continue;
      }
      yield row;
    }
  }

  /**
   * Ends the append stream and closes the read handle. Called by the owning
   * Utils on `clear()` / adapter switch and on shutdownEmitter. The journal
   * on disk is untouched; a new instance re-indexes it.
   */
  dispose(): void {
    LOGGER_SERVICE.debug(JSONL_BASE_METHOD_NAME_DISPOSE, {
      entityName: this.entityName,
    });
    if (this._unsubscribeShutdown) {
      this._unsubscribeShutdown();
      this._unsubscribeShutdown = null;
    }
    if (this._stream) {
      this._stream.end();
      this._stream = null;
    }
    if (this._readHandle) {
      const handle = this._readHandle;
      this._readHandle = null;
      handle.close().catch(() => {});
    }
  }
}

// @ts-ignore
PersistJsonlBase = makeExtendable(PersistJsonlBase);

/**
 * Type helper for PersistJsonlBase instance.
 */
export type TPersistJsonlBase<T extends object = object> = PersistJsonlBase<T>;

/**
 * Per-context signal persistence instance interface.
 * Scoped to a specific (symbol, strategyName, exchangeName) triple.
 *
 * Custom adapters should implement this interface to override the default
 * file-based signal persistence behavior.
 */
export interface IPersistSignalInstance {
  /**
   * Initialize storage for this signal context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted signal data for this context.
   *
   * @returns Promise resolving to signal or null if none persisted
   */
  readSignalData(): Promise<ISignalRow | null>;

  /**
   * Write signal data for this context (null to clear).
   *
   * @param signalRow - Signal data to persist, or null to clear
   * @returns Promise that resolves when write is complete
   */
  writeSignalData(signalRow: ISignalRow | null): Promise<void>;
}

/**
 * Default file-based implementation of IPersistSignalInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses symbol as entity ID within a per-context PersistJsonBase
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistSignalInstance("BTCUSDT", "my-strategy", "binance");
 * await instance.waitForInit(true);
 * await instance.writeSignalData(signalRow);
 * const restored = await instance.readSignalData();
 * ```
 */
export class PersistSignalInstance implements IPersistSignalInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<SignalData>;

  /**
   * Creates new signal persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${symbol}_${strategyName}_${exchangeName}`,
      `./dump/data/signal/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   * Delegates to PersistJsonBase.waitForInit which uses singleshot.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted signal using `symbol` as the entity key.
   *
   * @returns Promise resolving to the signal or null if not found
   */
  async readSignalData(): Promise<ISignalRow | null> {
    if (await this._storage.hasValue(this.symbol)) {
      const signalRow = await this._storage.readValue(this.symbol);
      // JSON serializes Infinity as null, so an eternal-hold signal
      // (minuteEstimatedTime: Infinity) reads back as null — restore it.
      if (signalRow && signalRow.minuteEstimatedTime == null) {
        signalRow.minuteEstimatedTime = Infinity;
      }
      // Back-compat: rows persisted before the multiplier field existed read
      // back without it — restore the config default.
      if (signalRow && signalRow.multiplier == null) {
        signalRow.multiplier = GLOBAL_CONFIG.CC_SIGNAL_LEVERAGE_MULTIPLIER;
      }
      if (signalRow && signalRow.isolated == null) {
        signalRow.isolated = GLOBAL_CONFIG.CC_SIGNAL_ISOLATED_MARGIN;
      }
      return signalRow;
    }
    return null;
  }

  /**
   * Writes the signal (or null to clear) using `symbol` as the entity key.
   *
   * @param signalRow - Signal data to persist, or null to clear
   * @returns Promise that resolves when write is complete
   */
  async writeSignalData(signalRow: ISignalRow | null): Promise<void> {
    await this._storage.writeValue(this.symbol, signalRow);
  }
}

/**
 * No-op IPersistSignalInstance implementation used by PersistSignalUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistSignalDummyInstance implements IPersistSignalInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistSignalInstanceCtor.
   */
  constructor(_symbol: string, _strategyName: StrategyName, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted signal).
   * @returns Promise resolving to null
   */
  async readSignalData(): Promise<ISignalRow | null> { return null; }
  /**
   * No-op write (discards data).
   * @returns Promise that resolves immediately
   */
  async writeSignalData(_signalRow: ISignalRow | null): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistSignalInstance.
 * Used by PersistSignalUtils.usePersistSignalAdapter() to register custom adapters.
 */
export type TPersistSignalInstanceCtor = new (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
) => IPersistSignalInstance;

/**
 * Utility class for managing signal persistence.
 *
 * Features:
 * - Memoized storage instances per strategy
 * - Custom adapter support
 * - Atomic read/write operations
 * - Crash-safe signal state management
 *
 * Used by ClientStrategy for live mode persistence.
 */
export class PersistSignalUtils {
  /**
   * Constructor used to create per-context signal instances.
   * Replaceable via usePersistSignalAdapter() / useJson() / useDummy().
   */
  private PersistSignalInstanceCtor: TPersistSignalInstanceCtor = PersistSignalInstance;

  /**
   * Memoized factory creating one IPersistSignalInstance per (symbol, strategy, exchange) triple.
   */
  private getStorage = memoize(
    ([symbol, strategyName, exchangeName]: [
      string,
      StrategyName,
      ExchangeName
    ]): string => `${symbol}:${strategyName}:${exchangeName}`,
    (
      symbol: string,
      strategyName: StrategyName,
      exchangeName: ExchangeName
    ): IPersistSignalInstance =>
      Reflect.construct(this.PersistSignalInstanceCtor, [symbol, strategyName, exchangeName])
  );

  /**
   * Registers a custom IPersistSignalInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistSignalInstance constructor
   */
  public usePersistSignalAdapter(Ctor: TPersistSignalInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_SIGNAL_UTILS_METHOD_NAME_USE_PERSIST_SIGNAL_ADAPTER);
    this.PersistSignalInstanceCtor = Ctor;
    this.getStorage.clear();
  }

  /**
   * Reads persisted signal for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @returns Promise resolving to signal or null if none persisted
   */
  public readSignalData = async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName
  ): Promise<ISignalRow | null> => {
    LOGGER_SERVICE.info(PERSIST_SIGNAL_UTILS_METHOD_NAME_READ_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getStorage.has(key);
    const instance = this.getStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readSignalData();
  };

  /**
   * Writes signal data (or null to clear) for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param signalRow - Signal data to persist, or null to clear
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @returns Promise that resolves when write is complete
   */
  public writeSignalData = async (
    signalRow: ISignalRow | null,
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_SIGNAL_UTILS_METHOD_NAME_WRITE_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getStorage.has(key);
    const instance = this.getStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writeSignalData(signalRow);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_SIGNAL_UTILS_METHOD_NAME_CLEAR);
    this.getStorage.clear();
  }

  /**
   * Switches to the default file-based PersistSignalInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_SIGNAL_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistSignalAdapter(PersistSignalInstance);
  }

  /**
   * Switches to PersistSignalDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_SIGNAL_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistSignalAdapter(PersistSignalDummyInstance);
  }
}

/**
 * Global singleton instance of PersistSignalUtils.
 * Used by ClientStrategy for signal persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistSignalAdapter.usePersistSignalAdapter(RedisPersist);
 *
 * // Read signal
 * const signal = await PersistSignalAdapter.readSignalData("BTCUSDT", "my-strategy", "binance");
 *
 * // Write signal
 * await PersistSignalAdapter.writeSignalData(signal, "BTCUSDT", "my-strategy", "binance");
 * ```
 */
export const PersistSignalAdapter = new PersistSignalUtils();

/**
 * Type for persisted risk positions data.
 * Stores Map entries as array of [key, value] tuples for JSON serialization.
 */
export type RiskData = Array<[string, IRiskActivePosition]>;

/**
 * Per-context risk positions persistence instance interface.
 * Scoped to a specific (riskName, exchangeName) pair.
 *
 * Custom adapters should implement this interface to override the default
 * file-based active positions persistence behavior.
 */
export interface IPersistRiskInstance {
  /**
   * Initialize storage for this risk context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted active positions for this context.
   *
   * @param when - Logical timestamp at which the read is happening (reserved for API consistency)
   * @returns Promise resolving to position entries (empty array if none persisted)
   */
  readPositionData(when: Date): Promise<RiskData>;

  /**
   * Write active positions for this context.
   *
   * @param riskRow - Position entries to persist
   * @param when - Logical timestamp this write belongs to (reserved for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writePositionData(riskRow: RiskData, when: Date): Promise<void>;
}

/**
 * Default file-based implementation of IPersistRiskInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses fixed entity ID "positions" within a per-context PersistJsonBase
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistRiskInstance("my-risk", "binance");
 * await instance.waitForInit(true);
 * await instance.writePositionData([["strategy:BTCUSDT", positionData]], when);
 * const positions = await instance.readPositionData(when);
 * ```
 */
export class PersistRiskInstance implements IPersistRiskInstance {
  /** Fixed entity key for storing the positions array */
  private static readonly STORAGE_KEY = "positions";
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<RiskData>;

  /**
   * Creates new risk positions persistence instance.
   *
   * @param riskName - Risk profile identifier
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly riskName: RiskName,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${riskName}_${exchangeName}`,
      `./dump/data/risk/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted positions array using the fixed STORAGE_KEY.
   *
   * @returns Promise resolving to positions (empty array if none persisted)
   */
  async readPositionData(_when: Date): Promise<RiskData> {
    if (await this._storage.hasValue(PersistRiskInstance.STORAGE_KEY)) {
      const riskData = await this._storage.readValue(PersistRiskInstance.STORAGE_KEY);
      if (!riskData) {
        return [];
      }
      // JSON serializes Infinity as null, so an eternal-hold position
      // (minuteEstimatedTime: Infinity) reads back as null — restore it.
      for (const [, position] of riskData) {
        if (position && position.minuteEstimatedTime == null) {
          position.minuteEstimatedTime = Infinity;
        }
      }
      return riskData;
    }
    return [];
  }

  /**
   * Writes the positions array using the fixed STORAGE_KEY.
   *
   * @param riskRow - Position entries to persist
   * @param when - Logical timestamp (reserved for API consistency; not used)
   * @returns Promise that resolves when write is complete
   */
  async writePositionData(riskRow: RiskData, _when: Date): Promise<void> {
    await this._storage.writeValue(PersistRiskInstance.STORAGE_KEY, riskRow);
  }
}

/**
 * No-op IPersistRiskInstance implementation used by PersistRiskUtils.useDummy().
 * All reads return empty array, all writes are discarded.
 */
class PersistRiskDummyInstance implements IPersistRiskInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistRiskInstanceCtor.
   */
  constructor(_riskName: RiskName, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns empty positions array.
   * @returns Promise resolving to []
   */
  async readPositionData(_when: Date): Promise<RiskData> { return []; }
  /**
   * No-op write (discards positions).
   * @returns Promise that resolves immediately
   */
  async writePositionData(_riskRow: RiskData, _when: Date): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistRiskInstance.
 * Used by PersistRiskUtils.usePersistRiskAdapter() to register custom adapters.
 */
export type TPersistRiskInstanceCtor = new (
  riskName: RiskName,
  exchangeName: ExchangeName,
) => IPersistRiskInstance;

/**
 * Utility class for managing risk active positions persistence.
 *
 * Features:
 * - Memoized storage instances per risk profile
 * - Custom adapter support
 * - Atomic read/write operations for RiskData
 * - Crash-safe position state management
 *
 * Used by ClientRisk for live mode persistence of active positions.
 */
export class PersistRiskUtils {
  /**
   * Constructor used to create per-context risk instances.
   * Replaceable via usePersistRiskAdapter() / useJson() / useDummy().
   */
  private PersistRiskInstanceCtor: TPersistRiskInstanceCtor = PersistRiskInstance;

  /**
   * Memoized factory creating one IPersistRiskInstance per (riskName, exchange) pair.
   */
  private getRiskStorage = memoize(
    ([riskName, exchangeName]: [RiskName, ExchangeName]): string =>
      `${riskName}:${exchangeName}`,
    (riskName: RiskName, exchangeName: ExchangeName): IPersistRiskInstance =>
      Reflect.construct(this.PersistRiskInstanceCtor, [riskName, exchangeName])
  );

  /**
   * Registers a custom IPersistRiskInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistRiskInstance constructor
   */
  public usePersistRiskAdapter(Ctor: TPersistRiskInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_RISK_UTILS_METHOD_NAME_USE_PERSIST_RISK_ADAPTER);
    this.PersistRiskInstanceCtor = Ctor;
    this.getRiskStorage.clear();
  }

  /**
   * Reads persisted active positions for the given risk context.
   * Lazily initializes the instance on first access.
   *
   * @param riskName - Risk profile identifier
   * @param exchangeName - Exchange identifier
   * @param when - Logical timestamp at which the read is happening (reserved for API consistency)
   * @returns Promise resolving to position entries (empty array if none)
   */
  public readPositionData = async (
    riskName: RiskName,
    exchangeName: ExchangeName,
    when: Date,
  ): Promise<RiskData> => {
    LOGGER_SERVICE.info(PERSIST_RISK_UTILS_METHOD_NAME_READ_DATA);
    const key = `${riskName}:${exchangeName}`;
    const isInitial = !this.getRiskStorage.has(key);
    const instance = this.getRiskStorage(riskName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readPositionData(when);
  };

  /**
   * Writes active positions for the given risk context.
   * Lazily initializes the instance on first access.
   *
   * @param riskRow - Position entries to persist
   * @param riskName - Risk profile identifier
   * @param exchangeName - Exchange identifier
   * @param when - Logical timestamp this write belongs to (reserved for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writePositionData = async (
    riskRow: RiskData,
    riskName: RiskName,
    exchangeName: ExchangeName,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_RISK_UTILS_METHOD_NAME_WRITE_DATA);
    const key = `${riskName}:${exchangeName}`;
    const isInitial = !this.getRiskStorage.has(key);
    const instance = this.getRiskStorage(riskName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writePositionData(riskRow, when);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_RISK_UTILS_METHOD_NAME_CLEAR);
    this.getRiskStorage.clear();
  }

  /**
   * Switches to the default file-based PersistRiskInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_RISK_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistRiskAdapter(PersistRiskInstance);
  }

  /**
   * Switches to PersistRiskDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_RISK_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistRiskAdapter(PersistRiskDummyInstance);
  }
}

/**
 * Global singleton instance of PersistRiskUtils.
 * Used by ClientRisk for active positions persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistRiskAdapter.usePersistRiskAdapter(RedisPersist);
 *
 * // Read positions
 * const positions = await PersistRiskAdapter.readPositionData("my-risk", "binance", when);
 *
 * // Write positions
 * await PersistRiskAdapter.writePositionData(positions, "my-risk", "binance", when);
 * ```
 */
export const PersistRiskAdapter = new PersistRiskUtils();

/**
 * Type for persisted scheduled signal data.
 * Contains nullable scheduled signal for atomic updates.
 */
export type ScheduleData = IScheduledSignalRow | null;

/**
 * Per-context scheduled signal persistence instance interface.
 * Scoped to a specific (symbol, strategyName, exchangeName) triple.
 *
 * Custom adapters should implement this interface to override the default
 * file-based scheduled signal persistence behavior.
 */
export interface IPersistScheduleInstance {
  /**
   * Initialize storage for this scheduled signal context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted scheduled signal for this context.
   *
   * @returns Promise resolving to scheduled signal or null if none persisted
   */
  readScheduleData(): Promise<IScheduledSignalRow | null>;

  /**
   * Write scheduled signal for this context (null to clear).
   *
   * @param row - Scheduled signal data to persist, or null to clear
   * @returns Promise that resolves when write is complete
   */
  writeScheduleData(row: IScheduledSignalRow | null): Promise<void>;
}

/**
 * Default file-based implementation of IPersistScheduleInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses symbol as entity ID within a per-context PersistJsonBase
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistScheduleInstance("BTCUSDT", "my-strategy", "binance");
 * await instance.waitForInit(true);
 * await instance.writeScheduleData(scheduledRow);
 * const restored = await instance.readScheduleData();
 * ```
 */
export class PersistScheduleInstance implements IPersistScheduleInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<ScheduleData>;

  /**
   * Creates new scheduled signal persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${symbol}_${strategyName}_${exchangeName}`,
      `./dump/data/schedule/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted scheduled signal using `symbol` as the entity key.
   *
   * @returns Promise resolving to scheduled signal or null if not found
   */
  async readScheduleData(): Promise<IScheduledSignalRow | null> {
    if (await this._storage.hasValue(this.symbol)) {
      const scheduledRow = await this._storage.readValue(this.symbol);
      // JSON serializes Infinity as null, so an eternal-hold signal
      // (minuteEstimatedTime: Infinity) reads back as null — restore it.
      if (scheduledRow && scheduledRow.minuteEstimatedTime == null) {
        scheduledRow.minuteEstimatedTime = Infinity;
      }
      // Back-compat: rows persisted before the multiplier field existed read
      // back without it — restore the config default.
      if (scheduledRow && scheduledRow.multiplier == null) {
        scheduledRow.multiplier = GLOBAL_CONFIG.CC_SIGNAL_LEVERAGE_MULTIPLIER;
      }
      if (scheduledRow && scheduledRow.isolated == null) {
        scheduledRow.isolated = GLOBAL_CONFIG.CC_SIGNAL_ISOLATED_MARGIN;
      }
      return scheduledRow;
    }
    return null;
  }

  /**
   * Writes the scheduled signal (or null to clear) using `symbol` as the entity key.
   *
   * @param row - Scheduled signal data to persist, or null to clear
   * @returns Promise that resolves when write is complete
   */
  async writeScheduleData(row: IScheduledSignalRow | null): Promise<void> {
    await this._storage.writeValue(this.symbol, row);
  }
}

/**
 * No-op IPersistScheduleInstance implementation used by PersistScheduleUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistScheduleDummyInstance implements IPersistScheduleInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistScheduleInstanceCtor.
   */
  constructor(_symbol: string, _strategyName: StrategyName, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted scheduled signal).
   * @returns Promise resolving to null
   */
  async readScheduleData(): Promise<IScheduledSignalRow | null> { return null; }
  /**
   * No-op write (discards scheduled signal).
   * @returns Promise that resolves immediately
   */
  async writeScheduleData(_row: IScheduledSignalRow | null): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistScheduleInstance.
 * Used by PersistScheduleUtils.usePersistScheduleAdapter() to register custom adapters.
 */
export type TPersistScheduleInstanceCtor = new (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
) => IPersistScheduleInstance;

/**
 * Utility class for managing scheduled signal persistence.
 *
 * Features:
 * - Memoized storage instances per strategy
 * - Custom adapter support
 * - Atomic read/write operations for scheduled signals
 * - Crash-safe scheduled signal state management
 *
 * Used by ClientStrategy for live mode persistence of scheduled signals (_scheduledSignal).
 */
export class PersistScheduleUtils {
  /**
   * Constructor used to create per-context scheduled signal instances.
   * Replaceable via usePersistScheduleAdapter() / useJson() / useDummy().
   */
  private PersistScheduleInstanceCtor: TPersistScheduleInstanceCtor = PersistScheduleInstance;

  /**
   * Memoized factory creating one IPersistScheduleInstance per (symbol, strategy, exchange) triple.
   */
  private getScheduleStorage = memoize(
    ([symbol, strategyName, exchangeName]: [
      string,
      StrategyName,
      ExchangeName
    ]): string => `${symbol}:${strategyName}:${exchangeName}`,
    (
      symbol: string,
      strategyName: StrategyName,
      exchangeName: ExchangeName
    ): IPersistScheduleInstance =>
      Reflect.construct(this.PersistScheduleInstanceCtor, [symbol, strategyName, exchangeName])
  );

  /**
   * Registers a custom IPersistScheduleInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistScheduleInstance constructor
   */
  public usePersistScheduleAdapter(Ctor: TPersistScheduleInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_SCHEDULE_UTILS_METHOD_NAME_USE_PERSIST_SCHEDULE_ADAPTER);
    this.PersistScheduleInstanceCtor = Ctor;
    this.getScheduleStorage.clear();
  }

  /**
   * Reads persisted scheduled signal for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @returns Promise resolving to scheduled signal or null if none persisted
   */
  public readScheduleData = async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName
  ): Promise<IScheduledSignalRow | null> => {
    LOGGER_SERVICE.info(PERSIST_SCHEDULE_UTILS_METHOD_NAME_READ_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getScheduleStorage.has(key);
    const instance = this.getScheduleStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readScheduleData();
  };

  /**
   * Writes scheduled signal (or null to clear) for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param scheduledSignalRow - Scheduled signal data to persist, or null to clear
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @returns Promise that resolves when write is complete
   */
  public writeScheduleData = async (
    scheduledSignalRow: IScheduledSignalRow | null,
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_SCHEDULE_UTILS_METHOD_NAME_WRITE_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getScheduleStorage.has(key);
    const instance = this.getScheduleStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writeScheduleData(scheduledSignalRow);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_SCHEDULE_UTILS_METHOD_NAME_CLEAR);
    this.getScheduleStorage.clear();
  }

  /**
   * Switches to the default file-based PersistScheduleInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_SCHEDULE_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistScheduleAdapter(PersistScheduleInstance);
  }

  /**
   * Switches to PersistScheduleDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_SCHEDULE_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistScheduleAdapter(PersistScheduleDummyInstance);
  }
}

/**
 * Global singleton instance of PersistScheduleUtils.
 * Used by ClientStrategy for scheduled signal persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistScheduleAdapter.usePersistScheduleAdapter(RedisPersist);
 *
 * // Read scheduled signal
 * const scheduled = await PersistScheduleAdapter.readScheduleData("BTCUSDT", "my-strategy", "binance");
 *
 * // Write scheduled signal
 * await PersistScheduleAdapter.writeScheduleData(scheduled, "BTCUSDT", "my-strategy", "binance");
 * ```
 */
export const PersistScheduleAdapter = new PersistScheduleUtils();

/**
 * Type for persisted deferred strategy state.
 * Snapshot of the in-flight commit queue and deferred user actions that have not yet
 * been forwarded to the broker. Restored on waitForInit after a live crash so the
 * pending broker operations are not silently lost.
 */
export type StrategyData = {
  /**
   * Id of the pending signal these deferred operations belong to (from _pendingSignal.id),
   * or null if there was no pending signal when the snapshot was written. On restore, the
   * deferred fields are applied only when this matches the restored _pendingSignal.id —
   * otherwise the snapshot belongs to a different/stale position and is discarded.
   */
  pendingSignalId: string | null;
  /**
   * Whipsaw-guard slot (_lastPendingId): the id of the last successfully OPENED signal
   * or the last TERMINALLY REJECTED one (OrderRejectedError consumes the id). Persisted
   * so the consumption survives restarts: a terminally rejected deterministic id must
   * not re-hit the exchange with one more real order after every process restart.
   * Old snapshots without the field read as null and fall back to the
   * PersistRecentAdapter-based restore (last successfully opened id only).
   */
  lastPendingId: string | null;
  /**
   * User-supplied signal DTO scheduled to be consumed by the next getSignal tick instead
   * of params.getSignal (set via createPending / createScheduled), or null if none queued.
   * createPending and createScheduled overwrite the same slot, so only the latest wins.
   */
  createdSignal: ISignalDto | null;
  /** Deferred adoption slot (public setPendingSignal): the DTO of a position already open on the exchange, drained by the first tick after the command (the same tick when issued during it) */
  adoptedSignal: IPendingSignalDto | null;
  /** Queued commit events (average-buy / partial-* / trailing-* / breakeven) not yet drained */
  commitQueue: ICommitRow[];
  /** Deferred user-initiated close (closePending), or null if none pending */
  closedSignal: ISignalCloseRow | null;
  /** Deferred user-initiated scheduled cancel (cancelScheduled), or null if none pending */
  cancelledSignal: IScheduledSignalCancelRow | null;
  /** Deferred user-initiated scheduled activate (activateScheduled), or null if none pending */
  activatedSignal: IScheduledSignalActivateRow | null;
  /**
   * Deferred broker-confirmed take-profit fill (createTakeProfit), or null if none pending.
   * Set when the exchange reports the TP order was actually filled (e.g. by candle high/low),
   * independent of the framework's VWAP-based TP check. Drained on the next tick to close with "take_profit".
   */
  takeProfitSignal: ISignalCloseRow | null;
  /**
   * Deferred broker-confirmed stop-loss fill (createStopLoss), or null if none pending.
   * Set when the exchange reports the SL order was actually filled (e.g. by candle high/low),
   * independent of the framework's touch-based SL check (closed-candle granularity). Drained on the next tick to close with "stop_loss".
   */
  stopLossSignal: ISignalCloseRow | null;
  /**
   * Gate-rejected open awaiting an identity-stable retry (CC_ORDER_OPEN_RETRY_ATTEMPTS), or
   * null if none. The row is re-submitted with its ORIGINAL signalId so an idempotent broker
   * adapter (clientOrderId = signalId) reconciles a lost-response fill instead of double-buying.
   * Write-ahead: stays persisted until the open outcome (success / exhaustion / failed
   * re-validation) is durably recorded — a crash right after the broker confirmed the open
   * replays the same id and resolves on the exchange side.
   */
  retryOpenSignal: ISignalRow | IScheduledSignalRow | null;
  /**
   * Number of gate attempts STARTED for retryOpenSignal's signalId (pre-armed BEFORE each
   * gate call, so a crash mid-attempt still counts it). The gate event carries
   * `attempt = retryOpenCount - 1`; once the started-attempts budget (1 initial + CC retries) is spent, the
   * retry row is dropped loudly and signal generation resumes. Reset on successful open.
   * Restored CLAMPED to 1 after a restart: only the `attempt >= 1` reconcile bit
   * survives — a stale pre-crash streak must not burn the fresh retry budget.
   */
  retryOpenCount: number;
  /**
   * Number of close-gate attempts STARTED for the current pending signal (pre-armed BEFORE
   * each gate call — a crash mid-close-attempt still counts it, so after a restart the next
   * close event carries `attempt > 0` and the adapter knows a prior exit order MAY have
   * reached the exchange). Restored only when the snapshot belongs to the restored pending
   * signal (pendingSignalId match) or to a deferred user-close drain (closedSignal present),
   * and CLAMPED to 1 — a stale pre-crash streak must not force-close on the first
   * post-restart rejection; only the reconcile bit survives.
   * Reset on a confirmed close and on any pending-signal transition.
   */
  retryCloseCount: number;
  /**
   * Number of activation-gate attempts STARTED for the current scheduled signal (pre-armed
   * BEFORE each `onOrderOpenCommit` type "active" call that activates the resting entry).
   * A transient refusal keeps the scheduled signal and retries the activation with the
   * same id and `attempt + 1` up to CC_ORDER_OPEN_RETRY_ATTEMPTS. Restored CLAMPED to 1
   * (only the reconcile bit survives a restart); reset on every scheduled-signal transition.
   */
  retryActivateCount: number;
  /**
   * Pause flag: while true nothing new opens — params.getSignal is NOT called and a
   * queued createSignal DTO is NOT consumed (it stays queued and drains after unpause);
   * an existing pending/scheduled signal keeps being monitored and closes normally.
   * Unlike the deferred slots above this flag is NOT tied to any signalId — it is
   * restored unconditionally on waitForInit and survives signal transitions until an
   * explicit setPaused(false).
   */
  isPaused: boolean;
};

/**
 * Per-context deferred strategy state persistence instance interface.
 * Scoped to a specific (symbol, strategyName, exchangeName) triple.
 *
 * Custom adapters should implement this interface to override the default
 * file-based deferred strategy state persistence behavior.
 */
export interface IPersistStrategyInstance {
  /**
   * Initialize storage for this strategy state context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted deferred strategy state for this context.
   *
   * @returns Promise resolving to strategy state snapshot or null if none persisted
   */
  readStrategyData(): Promise<StrategyData | null>;

  /**
   * Write deferred strategy state for this context (null to clear).
   *
   * @param row - Strategy state snapshot to persist, or null to clear
   * @returns Promise that resolves when write is complete
   */
  writeStrategyData(row: StrategyData | null): Promise<void>;
}

/**
 * Default file-based implementation of IPersistStrategyInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses fixed entity ID "strategy" within a per-context PersistJsonBase
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistStrategyInstance("BTCUSDT", "my-strategy", "binance");
 * await instance.waitForInit(true);
 * await instance.writeStrategyData(snapshot);
 * const restored = await instance.readStrategyData();
 * ```
 */
export class PersistStrategyInstance implements IPersistStrategyInstance {
  /** Fixed entity key for storing the strategy state snapshot */
  private static readonly STORAGE_KEY = "strategy";
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<StrategyData>;

  /**
   * Creates new deferred strategy state persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${symbol}_${strategyName}_${exchangeName}`,
      `./dump/data/strategy/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted strategy state snapshot using the fixed STORAGE_KEY.
   *
   * @returns Promise resolving to strategy state snapshot or null if not found
   */
  async readStrategyData(): Promise<StrategyData | null> {
    if (await this._storage.hasValue(PersistStrategyInstance.STORAGE_KEY)) {
      const strategyData = await this._storage.readValue(PersistStrategyInstance.STORAGE_KEY);
      // writeStrategyData(null) stores a literal null under the key, so an
      // existing key does not imply an object (mirrors the signalRow/scheduledRow
      // guards in readSignalData/readScheduleData).
      if (!strategyData) {
        return null;
      }
      // JSON serializes Infinity as null, so an eternal-hold signal
      // (minuteEstimatedTime: Infinity) reads back as null — restore it.
      for (const signal of [strategyData.closedSignal, strategyData.cancelledSignal, strategyData.activatedSignal, strategyData.takeProfitSignal, strategyData.stopLossSignal, strategyData.retryOpenSignal]) {
        if (signal && signal.minuteEstimatedTime == null) {
          signal.minuteEstimatedTime = Infinity;
        }
        // Back-compat: rows persisted before the multiplier field existed read
        // back without it — restore the config default.
        if (signal && signal.multiplier == null) {
          signal.multiplier = GLOBAL_CONFIG.CC_SIGNAL_LEVERAGE_MULTIPLIER;
        }
        if (signal && signal.isolated == null) {
          signal.isolated = GLOBAL_CONFIG.CC_SIGNAL_ISOLATED_MARGIN;
        }
      }
      return strategyData;
    }
    return null;
  }

  /**
   * Writes the strategy state snapshot (or null to clear) using the fixed STORAGE_KEY.
   *
   * @param row - Strategy state snapshot to persist, or null to clear
   * @returns Promise that resolves when write is complete
   */
  async writeStrategyData(row: StrategyData | null): Promise<void> {
    await this._storage.writeValue(PersistStrategyInstance.STORAGE_KEY, row);
  }
}

/**
 * No-op IPersistStrategyInstance implementation used by PersistStrategyUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistStrategyDummyInstance implements IPersistStrategyInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistStrategyInstanceCtor.
   */
  constructor(_symbol: string, _strategyName: StrategyName, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted strategy state).
   * @returns Promise resolving to null
   */
  async readStrategyData(): Promise<StrategyData | null> { return null; }
  /**
   * No-op write (discards strategy state).
   * @returns Promise that resolves immediately
   */
  async writeStrategyData(_row: StrategyData | null): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistStrategyInstance.
 * Used by PersistStrategyUtils.usePersistStrategyAdapter() to register custom adapters.
 */
export type TPersistStrategyInstanceCtor = new (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
) => IPersistStrategyInstance;

/**
 * Utility class for managing deferred strategy state persistence.
 *
 * Features:
 * - Memoized storage instances per strategy
 * - Custom adapter support
 * - Atomic read/write operations for the deferred state snapshot
 * - Crash-safe in-flight broker operation state management
 *
 * Used by ClientStrategy for live mode persistence of the commit queue and deferred
 * user actions (_commitQueue, _closedSignal, _cancelledSignal, _activatedSignal).
 */
export class PersistStrategyUtils {
  /**
   * Constructor used to create per-context strategy state instances.
   * Replaceable via usePersistStrategyAdapter() / useJson() / useDummy().
   */
  private PersistStrategyInstanceCtor: TPersistStrategyInstanceCtor = PersistStrategyInstance;

  /**
   * Memoized factory creating one IPersistStrategyInstance per (symbol, strategy, exchange) triple.
   */
  private getStrategyStorage = memoize(
    ([symbol, strategyName, exchangeName]: [
      string,
      StrategyName,
      ExchangeName
    ]): string => `${symbol}:${strategyName}:${exchangeName}`,
    (
      symbol: string,
      strategyName: StrategyName,
      exchangeName: ExchangeName
    ): IPersistStrategyInstance =>
      Reflect.construct(this.PersistStrategyInstanceCtor, [symbol, strategyName, exchangeName])
  );

  /**
   * Registers a custom IPersistStrategyInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistStrategyInstance constructor
   */
  public usePersistStrategyAdapter(Ctor: TPersistStrategyInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_STRATEGY_UTILS_METHOD_NAME_USE_PERSIST_STRATEGY_ADAPTER);
    this.PersistStrategyInstanceCtor = Ctor;
    this.getStrategyStorage.clear();
  }

  /**
   * Reads persisted deferred strategy state for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @returns Promise resolving to strategy state snapshot or null if none persisted
   */
  public readStrategyData = async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName
  ): Promise<StrategyData | null> => {
    LOGGER_SERVICE.info(PERSIST_STRATEGY_UTILS_METHOD_NAME_READ_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getStrategyStorage.has(key);
    const instance = this.getStrategyStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readStrategyData();
  };

  /**
   * Writes deferred strategy state (or null to clear) for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param strategyRow - Strategy state snapshot to persist, or null to clear
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @returns Promise that resolves when write is complete
   */
  public writeStrategyData = async (
    strategyRow: StrategyData | null,
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_STRATEGY_UTILS_METHOD_NAME_WRITE_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getStrategyStorage.has(key);
    const instance = this.getStrategyStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writeStrategyData(strategyRow);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_STRATEGY_UTILS_METHOD_NAME_CLEAR);
    this.getStrategyStorage.clear();
  }

  /**
   * Switches to the default file-based PersistStrategyInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_STRATEGY_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistStrategyAdapter(PersistStrategyInstance);
  }

  /**
   * Switches to PersistStrategyDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_STRATEGY_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistStrategyAdapter(PersistStrategyDummyInstance);
  }
}

/**
 * Global singleton instance of PersistStrategyUtils.
 * Used by ClientStrategy for deferred strategy state persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistStrategyAdapter.usePersistStrategyAdapter(RedisPersist);
 *
 * // Read strategy state
 * const state = await PersistStrategyAdapter.readStrategyData("BTCUSDT", "my-strategy", "binance");
 *
 * // Write strategy state
 * await PersistStrategyAdapter.writeStrategyData(state, "BTCUSDT", "my-strategy", "binance");
 * ```
 */
export const PersistStrategyAdapter = new PersistStrategyUtils();

/**
 * Type for persisted partial data.
 * Stores profit and loss levels as arrays for JSON serialization.
 */
export type PartialData = Record<string, IPartialData>;

/**
 * Per-context partial profit/loss levels persistence instance interface.
 * Scoped to a specific (symbol, strategyName, exchangeName) triple.
 *
 * Each signal's partial data is stored under its own signalId key within
 * the context-scoped storage.
 *
 * Custom adapters should implement this interface to override the default
 * file-based partial data persistence behavior.
 */
export interface IPersistPartialInstance {
  /**
   * Initialize storage for this partial context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted partial data for a specific signal.
   *
   * @param signalId - Signal identifier
   * @param when - Logical timestamp at which the read is happening (reserved for API consistency)
   * @returns Promise resolving to partial data record (empty object if none persisted)
   */
  readPartialData(signalId: string, when: Date): Promise<PartialData>;

  /**
   * Write partial data for a specific signal.
   *
   * @param data - Partial data record to persist
   * @param signalId - Signal identifier
   * @param when - Logical timestamp this write belongs to (reserved for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writePartialData(data: PartialData, signalId: string, when: Date): Promise<void>;
}

/**
 * Default file-based implementation of IPersistPartialInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses signalId as entity ID within a per-context PersistJsonBase
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistPartialInstance("BTCUSDT", "my-strategy", "binance");
 * await instance.waitForInit(true);
 * await instance.writePartialData(partialData, "signal-id-1", when);
 * const restored = await instance.readPartialData("signal-id-1", when);
 * ```
 */
export class PersistPartialInstance implements IPersistPartialInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<PartialData>;

  /**
   * Creates new partial data persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${symbol}_${strategyName}_${exchangeName}`,
      `./dump/data/partial/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the partial data for the given signal using `signalId` as the entity key.
   *
   * @param signalId - Signal identifier
   * @returns Promise resolving to partial data record (empty object if not found)
   */
  async readPartialData(signalId: string, _when: Date): Promise<PartialData> {
    if (await this._storage.hasValue(signalId)) {
      return await this._storage.readValue(signalId);
    }
    return {};
  }

  /**
   * Writes the partial data for the given signal using `signalId` as the entity key.
   *
   * @param data - Partial data record to persist
   * @param signalId - Signal identifier
   * @param when - Logical timestamp (reserved for API consistency; not used)
   * @returns Promise that resolves when write is complete
   */
  async writePartialData(data: PartialData, signalId: string, _when: Date): Promise<void> {
    await this._storage.writeValue(signalId, data);
  }
}

/**
 * No-op IPersistPartialInstance implementation used by PersistPartialUtils.useDummy().
 * All reads return empty object, all writes are discarded.
 */
class PersistPartialDummyInstance implements IPersistPartialInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistPartialInstanceCtor.
   */
  constructor(_symbol: string, _strategyName: StrategyName, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns empty partial data record.
   * @returns Promise resolving to {}
   */
  async readPartialData(_signalId: string, _when: Date): Promise<PartialData> { return {}; }
  /**
   * No-op write (discards partial data).
   * @returns Promise that resolves immediately
   */
  async writePartialData(_data: PartialData, _signalId: string, _when: Date): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistPartialInstance.
 * Used by PersistPartialUtils.usePersistPartialAdapter() to register custom adapters.
 */
export type TPersistPartialInstanceCtor = new (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
) => IPersistPartialInstance;

/**
 * Utility class for managing partial profit/loss levels persistence.
 *
 * Features:
 * - Memoized storage instances per symbol:strategyName
 * - Custom adapter support
 * - Atomic read/write operations for partial data
 * - Crash-safe partial state management
 *
 * Used by ClientPartial for live mode persistence of profit/loss levels.
 */
export class PersistPartialUtils {
  /**
   * Constructor used to create per-context partial data instances.
   * Replaceable via usePersistPartialAdapter() / useJson() / useDummy().
   */
  private PersistPartialInstanceCtor: TPersistPartialInstanceCtor = PersistPartialInstance;

  /**
   * Memoized factory creating one IPersistPartialInstance per (symbol, strategy, exchange) triple.
   * Each signal's partial data is stored under its own signalId within the instance.
   */
  private getPartialStorage = memoize(
    ([symbol, strategyName, exchangeName]: [
      string,
      StrategyName,
      ExchangeName
    ]): string => `${symbol}:${strategyName}:${exchangeName}`,
    (
      symbol: string,
      strategyName: StrategyName,
      exchangeName: ExchangeName
    ): IPersistPartialInstance =>
      Reflect.construct(this.PersistPartialInstanceCtor, [symbol, strategyName, exchangeName])
  );

  /**
   * Registers a custom IPersistPartialInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistPartialInstance constructor
   */
  public usePersistPartialAdapter(Ctor: TPersistPartialInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_PARTIAL_UTILS_METHOD_NAME_USE_PERSIST_PARTIAL_ADAPTER);
    this.PersistPartialInstanceCtor = Ctor;
    this.getPartialStorage.clear();
  }

  /**
   * Reads partial data for the given context and signalId.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param signalId - Signal identifier
   * @param exchangeName - Exchange identifier
   * @param when - Logical timestamp at which the read is happening (reserved for API consistency)
   * @returns Promise resolving to partial data record (empty object if none)
   */
  public readPartialData = async (
    symbol: string,
    strategyName: StrategyName,
    signalId: string,
    exchangeName: ExchangeName,
    when: Date,
  ): Promise<PartialData> => {
    LOGGER_SERVICE.info(PERSIST_PARTIAL_UTILS_METHOD_NAME_READ_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getPartialStorage.has(key);
    const instance = this.getPartialStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readPartialData(signalId, when);
  };

  /**
   * Writes partial data for the given context and signalId.
   * Lazily initializes the instance on first access.
   *
   * @param partialData - Partial data record to persist
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param signalId - Signal identifier
   * @param exchangeName - Exchange identifier
   * @param when - Logical timestamp this write belongs to (reserved for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writePartialData = async (
    partialData: PartialData,
    symbol: string,
    strategyName: StrategyName,
    signalId: string,
    exchangeName: ExchangeName,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_PARTIAL_UTILS_METHOD_NAME_WRITE_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getPartialStorage.has(key);
    const instance = this.getPartialStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writePartialData(partialData, signalId, when);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_PARTIAL_UTILS_METHOD_NAME_CLEAR);
    this.getPartialStorage.clear();
  }

  /**
   * Switches to the default file-based PersistPartialInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_PARTIAL_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistPartialAdapter(PersistPartialInstance);
  }

  /**
   * Switches to PersistPartialDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_PARTIAL_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistPartialAdapter(PersistPartialDummyInstance);
  }
}

/**
 * Global singleton instance of PersistPartialUtils.
 * Used by ClientPartial for partial profit/loss levels persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistPartialAdapter.usePersistPartialAdapter(RedisPersist);
 *
 * // Read partial data
 * const partialData = await PersistPartialAdapter.readPartialData(
 *   "BTCUSDT", "my-strategy", "signal-id-1", "binance", when
 * );
 *
 * // Write partial data
 * await PersistPartialAdapter.writePartialData(
 *   partialData, "BTCUSDT", "my-strategy", "signal-id-1", "binance", when
 * );
 * ```
 */
export const PersistPartialAdapter = new PersistPartialUtils();

/**
 * Type for persisted breakeven data.
 * Stores breakeven state (reached flag) for each signal ID.
 */
export type BreakevenData = Record<string, IBreakevenData>;

/**
 * Per-context breakeven state persistence instance interface.
 * Scoped to a specific (symbol, strategyName, exchangeName) triple.
 *
 * Each signal's breakeven data is stored under its own signalId key within
 * the context-scoped storage.
 *
 * Custom adapters should implement this interface to override the default
 * file-based breakeven persistence behavior.
 */
export interface IPersistBreakevenInstance {
  /**
   * Initialize storage for this breakeven context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted breakeven data for a specific signal.
   *
   * @param signalId - Signal identifier
   * @param when - Logical timestamp at which the read is happening (reserved for API consistency)
   * @returns Promise resolving to breakeven data record (empty object if none persisted)
   */
  readBreakevenData(signalId: string, when: Date): Promise<BreakevenData>;

  /**
   * Write breakeven data for a specific signal.
   *
   * @param data - Breakeven data record to persist
   * @param signalId - Signal identifier
   * @param when - Logical timestamp this write belongs to (reserved for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeBreakevenData(data: BreakevenData, signalId: string, when: Date): Promise<void>;
}

/**
 * Default file-based implementation of IPersistBreakevenInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses signalId as entity ID within a per-context PersistJsonBase
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistBreakevenInstance("BTCUSDT", "my-strategy", "binance");
 * await instance.waitForInit(true);
 * await instance.writeBreakevenData(breakevenData, "signal-id-1", when);
 * const restored = await instance.readBreakevenData("signal-id-1", when);
 * ```
 */
export class PersistBreakevenInstance implements IPersistBreakevenInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<BreakevenData>;

  /**
   * Creates new breakeven persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${symbol}_${strategyName}_${exchangeName}`,
      `./dump/data/breakeven/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the breakeven data for the given signal using `signalId` as the entity key.
   *
   * @param signalId - Signal identifier
   * @returns Promise resolving to breakeven data record (empty object if not found)
   */
  async readBreakevenData(signalId: string, _when: Date): Promise<BreakevenData> {
    if (await this._storage.hasValue(signalId)) {
      return await this._storage.readValue(signalId);
    }
    return {};
  }

  /**
   * Writes the breakeven data for the given signal using `signalId` as the entity key.
   *
   * @param data - Breakeven data record to persist
   * @param signalId - Signal identifier
   * @param when - Logical timestamp (reserved for API consistency; not used)
   * @returns Promise that resolves when write is complete
   */
  async writeBreakevenData(data: BreakevenData, signalId: string, _when: Date): Promise<void> {
    await this._storage.writeValue(signalId, data);
  }
}

/**
 * No-op IPersistBreakevenInstance implementation used by PersistBreakevenUtils.useDummy().
 * All reads return empty object, all writes are discarded.
 */
class PersistBreakevenDummyInstance implements IPersistBreakevenInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistBreakevenInstanceCtor.
   */
  constructor(_symbol: string, _strategyName: StrategyName, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns empty breakeven data record.
   * @returns Promise resolving to {}
   */
  async readBreakevenData(_signalId: string, _when: Date): Promise<BreakevenData> { return {}; }
  /**
   * No-op write (discards breakeven data).
   * @returns Promise that resolves immediately
   */
  async writeBreakevenData(_data: BreakevenData, _signalId: string, _when: Date): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistBreakevenInstance.
 * Used by PersistBreakevenUtils.usePersistBreakevenAdapter() to register custom adapters.
 */
export type TPersistBreakevenInstanceCtor = new (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
) => IPersistBreakevenInstance;

/**
 * Persistence utility class for breakeven state management.
 *
 * Handles reading and writing breakeven state to disk.
 * Uses memoized PersistBreakevenInstance instances per (symbol, strategyName, exchangeName) triple.
 *
 * Features:
 * - Atomic file writes via PersistJsonBase.writeValue()
 * - Lazy initialization on first access
 * - Singleton pattern for global access
 * - Custom adapter support via usePersistBreakevenAdapter()
 *
 * File structure (one JSON file per signalId inside the context directory):
 * ```
 * ./dump/data/breakeven/
 * ├── BTCUSDT_my-strategy_binance/
 * │   ├── signal-id-1.json   // { "signal-id-1": { reached: true } }
 * │   └── signal-id-2.json
 * └── ETHUSDT_other-strategy_binance/
 *     └── signal-id-3.json
 * ```
 *
 * @example
 * ```typescript
 * // Read breakeven data
 * const breakevenData = await PersistBreakevenAdapter.readBreakevenData(
 *   "BTCUSDT", "my-strategy", "signal-id-1", "binance", when
 * );
 * // Returns: { "signal-id-1": { reached: true } }
 *
 * // Write breakeven data
 * await PersistBreakevenAdapter.writeBreakevenData(
 *   breakevenData, "BTCUSDT", "my-strategy", "signal-id-1", "binance", when
 * );
 * ```
 */
class PersistBreakevenUtils {
  /**
   * Constructor used to create per-context breakeven instances.
   * Replaceable via usePersistBreakevenAdapter() / useJson() / useDummy().
   */
  private PersistBreakevenInstanceCtor: TPersistBreakevenInstanceCtor = PersistBreakevenInstance;

  /**
   * Memoized factory creating one IPersistBreakevenInstance per (symbol, strategy, exchange) triple.
   * Each signal's breakeven data is stored under its own signalId within the instance.
   */
  private getBreakevenStorage = memoize(
    ([symbol, strategyName, exchangeName]: [
      string,
      StrategyName,
      ExchangeName
    ]): string => `${symbol}:${strategyName}:${exchangeName}`,
    (
      symbol: string,
      strategyName: StrategyName,
      exchangeName: ExchangeName
    ): IPersistBreakevenInstance =>
      Reflect.construct(this.PersistBreakevenInstanceCtor, [symbol, strategyName, exchangeName])
  );

  /**
   * Registers a custom IPersistBreakevenInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistBreakevenInstance constructor
   */
  public usePersistBreakevenAdapter(Ctor: TPersistBreakevenInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_BREAKEVEN_UTILS_METHOD_NAME_USE_PERSIST_BREAKEVEN_ADAPTER);
    this.PersistBreakevenInstanceCtor = Ctor;
    this.getBreakevenStorage.clear();
  }

  /**
   * Reads breakeven data for the given context and signalId.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param signalId - Signal identifier
   * @param exchangeName - Exchange identifier
   * @param when - Logical timestamp at which the read is happening (reserved for API consistency)
   * @returns Promise resolving to breakeven data record (empty object if none)
   */
  public readBreakevenData = async (
    symbol: string,
    strategyName: StrategyName,
    signalId: string,
    exchangeName: ExchangeName,
    when: Date,
  ): Promise<BreakevenData> => {
    LOGGER_SERVICE.info(PERSIST_BREAKEVEN_UTILS_METHOD_NAME_READ_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getBreakevenStorage.has(key);
    const instance = this.getBreakevenStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readBreakevenData(signalId, when);
  };

  /**
   * Writes breakeven data for the given context and signalId.
   * Lazily initializes the instance on first access.
   *
   * @param breakevenData - Breakeven data record to persist
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param signalId - Signal identifier
   * @param exchangeName - Exchange identifier
   * @param when - Logical timestamp this write belongs to (reserved for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeBreakevenData = async (
    breakevenData: BreakevenData,
    symbol: string,
    strategyName: StrategyName,
    signalId: string,
    exchangeName: ExchangeName,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_BREAKEVEN_UTILS_METHOD_NAME_WRITE_DATA);
    const key = `${symbol}:${strategyName}:${exchangeName}`;
    const isInitial = !this.getBreakevenStorage.has(key);
    const instance = this.getBreakevenStorage(symbol, strategyName, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writeBreakevenData(breakevenData, signalId, when);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_BREAKEVEN_UTILS_METHOD_NAME_CLEAR);
    this.getBreakevenStorage.clear();
  }

  /**
   * Switches to the default file-based PersistBreakevenInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_BREAKEVEN_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistBreakevenAdapter(PersistBreakevenInstance);
  }

  /**
   * Switches to PersistBreakevenDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_BREAKEVEN_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistBreakevenAdapter(PersistBreakevenDummyInstance);
  }
}

/**
 * Global singleton instance of PersistBreakevenUtils.
 * Used by ClientBreakeven for breakeven state persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistBreakevenAdapter.usePersistBreakevenAdapter(RedisPersist);
 *
 * // Read breakeven data
 * const breakevenData = await PersistBreakevenAdapter.readBreakevenData(
 *   "BTCUSDT", "my-strategy", "signal-id-1", "binance", when
 * );
 *
 * // Write breakeven data
 * await PersistBreakevenAdapter.writeBreakevenData(
 *   breakevenData, "BTCUSDT", "my-strategy", "signal-id-1", "binance", when
 * );
 * ```
 */
export const PersistBreakevenAdapter = new PersistBreakevenUtils();

/**
 * Type for persisted candle cache data.
 * Each candle is stored as a separate JSON file.
 */
export type CandleData = ICandleData;

/**
 * Per-context candle cache persistence instance interface.
 * Scoped to a specific (symbol, interval, exchangeName) triple.
 *
 * Each candle is keyed by its timestamp inside the context-scoped storage.
 * `readCandlesData` returns `null` when ANY of the expected timestamps is
 * missing (cache miss), so the caller can refetch from the exchange.
 *
 * Custom adapters should implement this interface to override the default
 * file-based candle cache behavior.
 */
export interface IPersistCandleInstance {
  /**
   * Initialize storage for this candle context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read cached candles for the requested time window.
   * Returns null if any candle in the window is missing (cache miss).
   *
   * @param limit - Number of candles requested
   * @param sinceTimestamp - Aligned start timestamp (openTime of first candle)
   * @param untilTimestamp - Reserved for API compatibility, not used by default
   * @returns Promise resolving to candles in order, or null on cache miss
   */
  readCandlesData(limit: number, sinceTimestamp: number, untilTimestamp: number): Promise<CandleData[] | null>;

  /**
   * Write candles to cache.
   * Implementations may skip incomplete candles (closeTime > now) and
   * existing keys to avoid overwriting fully closed candles.
   *
   * @param candles - Array of candle data to cache
   * @returns Promise that resolves when all writes are complete
   */
  writeCandlesData(candles: CandleData[]): Promise<void>;

  /**
   * Stream every cached candle whose open timestamp lies in
   * `[sinceTimestamp, untilTimestamp)`, in ascending timestamp order.
   * MUST be an async iterator: the range can span years of 1m candles and
   * is never materialized as a whole. Gaps are simply not yielded — the
   * caller (`_checkFsCandles`) detects them from consecutive timestamps.
   *
   * @param sinceTimestamp - Inclusive start (open time, ms)
   * @param untilTimestamp - Exclusive end (open time, ms)
   * @returns AsyncGenerator yielding cached candles one at a time
   */
  listCandlesData(sinceTimestamp: number, untilTimestamp: number): AsyncGenerator<CandleData>;

  /**
   * Release any resources held by this instance (open file handles,
   * connections). Called by PersistCandleUtils on `clear()`, on adapter
   * switch and on shutdown. Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistCandleInstance.
 *
 * Features:
 * - Each candle stored as a separate JSON file keyed by its timestamp
 * - Read returns null on any missing timestamp (cache miss → refetch)
 * - Write skips incomplete candles (closeTime > now) and existing keys
 * - Invalid cached candles emit warnings via errorEmitter and treated as miss
 *
 * @example
 * ```typescript
 * const instance = new PersistCandleInstance("BTCUSDT", "1m", "binance");
 * await instance.waitForInit(true);
 * await instance.writeCandlesData(candles);
 * const cached = await instance.readCandlesData(100, since, until);
 * ```
 */
export class PersistCandleInstance implements IPersistCandleInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<CandleData>;

  /**
   * Creates new candle cache persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param interval - Candle interval (1m, 5m, 1h, etc.)
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly interval: CandleInterval,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonBase(
      `${exchangeName}/${symbol}/${interval}`,
      `./dump/data/candle/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads cached candles for the requested window.
   * Computes expected timestamps (sinceTimestamp + i * stepMs) and reads each
   * by timestamp key. Returns null on ANY missing timestamp (cache miss).
   * Invalid cached candles emit a warning via errorEmitter and are treated as miss.
   *
   * @param limit - Number of candles requested
   * @param sinceTimestamp - Aligned start timestamp (openTime of first candle)
   * @param _untilTimestamp - Reserved for API compatibility, unused
   * @returns Promise resolving to candles in order, or null on cache miss
   */
  async readCandlesData(limit: number, sinceTimestamp: number, _untilTimestamp: number): Promise<CandleData[] | null> {
    const stepMs = INTERVAL_MINUTES[this.interval] * MS_PER_MINUTE;
    const cachedCandles: CandleData[] = [];

    for (let i = 0; i < limit; i++) {
      const expectedTimestamp = sinceTimestamp + i * stepMs;
      const timestampKey = String(expectedTimestamp);

      if (await not(this._storage.hasValue(timestampKey))) {
        return null;
      }

      try {
        const candle = await this._storage.readValue(timestampKey);
        cachedCandles.push(candle);
      } catch (error) {
        const message = `PersistCandleInstance.readCandlesData found invalid candle symbol=${this.symbol} interval=${this.interval} timestamp=${expectedTimestamp}`;
        const payload = {
          error: errorData(error),
          message: getErrorMessage(error),
        };
        LOGGER_SERVICE.warn(message, payload);
        console.warn(message, payload);
        errorEmitter.next(error);
        return null;
      }
    }

    return cachedCandles;
  }

  /**
   * Writes candles to cache.
   * Skips incomplete candles (closeTime > now) and existing keys to keep
   * the cache append-only for fully closed candles.
   *
   * @param candles - Array of candle data to cache
   * @returns Promise that resolves when all writes are complete
   */
  async writeCandlesData(candles: CandleData[]): Promise<void> {
    const stepMs = INTERVAL_MINUTES[this.interval] * MS_PER_MINUTE;
    const now = Date.now();

    for (const candle of candles) {
      const candleCloseTime = candle.timestamp + stepMs;
      if (candleCloseTime > now) {
        LOGGER_SERVICE.debug(
          "PersistCandleInstance.writeCandlesData: skipping incomplete candle",
          {
            symbol: this.symbol,
            interval: this.interval,
            exchangeName: this.exchangeName,
            timestamp: candle.timestamp,
            closeTime: candleCloseTime,
            now,
          }
        );
        continue;
      }

      if (await not(this._storage.hasValue(String(candle.timestamp)))) {
        await this._storage.writeValue(String(candle.timestamp), candle);
      }
    }
  }

  /**
   * Streams cached candles in `[sinceTimestamp, untilTimestamp)` by walking the
   * per-candle files in ascending key order (PersistJsonBase.keys sorts numerically)
   * and reading one file at a time.
   *
   * @param sinceTimestamp - Inclusive start (open time, ms)
   * @param untilTimestamp - Exclusive end (open time, ms)
   * @returns AsyncGenerator yielding cached candles one at a time
   */
  async *listCandlesData(sinceTimestamp: number, untilTimestamp: number): AsyncGenerator<CandleData> {
    for await (const key of this._storage.keys()) {
      const timestamp = Number(key);
      if (!Number.isFinite(timestamp) || timestamp < sinceTimestamp || timestamp >= untilTimestamp) {
        continue;
      }
      yield await this._storage.readValue(String(key));
    }
  }

  /**
   * No-op: the per-file layout holds no open handles between calls.
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistCandleInstance implementation used by PersistCandleUtils.useDummy().
 * Always returns null on read (forces refetch), discards writes.
 */
class PersistCandleDummyInstance implements IPersistCandleInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistCandleInstanceCtor.
   */
  constructor(_symbol: string, _interval: CandleInterval, _exchangeName: ExchangeName) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (forces refetch via cache miss).
   * @returns Promise resolving to null
   */
  async readCandlesData(_limit: number, _since: number, _until: number): Promise<CandleData[] | null> { return null; }
  /**
   * No-op write (discards candles).
   * @returns Promise that resolves immediately
   */
  async writeCandlesData(_candles: CandleData[]): Promise<void> { void 0; }
  /**
   * Empty generator — nothing is cached.
   * @returns AsyncGenerator that immediately completes
   */
  async *listCandlesData(_since: number, _until: number): AsyncGenerator<CandleData> { /* empty */ }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Index key of a candle inside the JSONL journal: its open timestamp.
 */
const CANDLE_KEY_FN = (candle: CandleData): string => String(candle.timestamp);

/**
 * Lower bound in an ascending number array: index of the first element that is
 * not less than `value` (= array length when every element is smaller).
 */
const LOWER_BOUND_FN = (sorted: number[], value: number): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sorted[middle] < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

/**
 * Inserts `value` into an ascending number array, keeping it sorted and
 * duplicate-free. Appending the newest candle is O(1); a backfill that lands
 * in the middle pays one splice.
 */
const INSERT_SORTED_FN = (sorted: number[], value: number): void => {
  if (!sorted.length || value > sorted[sorted.length - 1]) {
    sorted.push(value);
    return;
  }
  const position = LOWER_BOUND_FN(sorted, value);
  if (sorted[position] !== value) {
    sorted.splice(position, 0, value);
  }
};

/**
 * Default (JSONL) implementation of IPersistCandleInstance.
 *
 * One journal per (exchangeName, symbol, interval) at
 * `./dump/data/candle/<exchangeName>/<symbol>/<interval>.jsonl`, one candle per
 * line. Candles are immutable and keyed by open timestamp, which makes them the
 * ideal append-only payload: a timestamp is written once, never rewritten.
 *
 * Features:
 * - `waitForInit` streams the journal once; RAM holds `timestamp -> byte range`
 *   plus an ascending timestamp array for ordered range listings — never the
 *   candles themselves
 * - The append stream opened at init stays open for the instance lifetime;
 *   `writeCandlesData` skips incomplete candles (closeTime > now) and known
 *   timestamps, then appends the rest as one chunk
 * - `readCandlesData` resolves the whole window from the index first (null on
 *   ANY missing timestamp, so the caller refetches) and then reads the records
 *   with coalesced offset reads — a contiguous 1000-candle window is one syscall
 * - `listCandlesData` yields candles in ascending order, batch by batch, so a
 *   multi-year range never sits in memory at once
 * - Nothing is deleted from the journal; an unreadable line is reported and
 *   treated as a cache miss for its timestamp
 *
 * @example
 * ```typescript
 * const instance = new PersistCandleJsonlInstance("BTCUSDT", "1m", "binance");
 * await instance.waitForInit(true);
 * await instance.writeCandlesData(candles);
 * const cached = await instance.readCandlesData(100, since, until);
 * for await (const candle of instance.listCandlesData(since, until)) { ... }
 * instance.dispose();
 * ```
 */
export class PersistCandleJsonlInstance implements IPersistCandleInstance {
  /** Underlying journal scoped to this context */
  private readonly _storage: PersistJsonlBase<CandleData>;

  /** Cached open timestamps in ascending order: the ordered view of the journal index */
  private _timestamps: number[] = [];

  /**
   * Creates new JSONL candle cache instance.
   *
   * @param symbol - Trading pair symbol
   * @param interval - Candle interval (1m, 5m, 1h, etc.)
   * @param exchangeName - Exchange identifier
   */
  constructor(
    readonly symbol: string,
    readonly interval: CandleInterval,
    readonly exchangeName: ExchangeName,
  ) {
    this._storage = new PersistJsonlBase<CandleData>(
      `${exchangeName}/${symbol}/${interval}`,
      `./dump/data/candle/`,
      CANDLE_KEY_FN,
    );
  }

  /**
   * Singleshot initialization: builds the journal index, then derives the
   * ascending timestamp array from it with one sort.
   */
  private readonly _waitForInit = singleshot(async (): Promise<void> => {
    await this._storage.waitForInit(true);
    const timestamps: number[] = [];
    for (const key of this._storage.keys()) {
      const timestamp = Number(key);
      if (Number.isFinite(timestamp)) {
        timestamps.push(timestamp);
      }
    }
    timestamps.sort((a, b) => a - b);
    this._timestamps = timestamps;
  });

  /**
   * Initializes the journal and the ordered timestamp index.
   *
   * @param _initial - Whether this is the first initialization (informational)
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(_initial: boolean): Promise<void> {
    await this._waitForInit();
  }

  /**
   * Reads cached candles for the requested window. Every expected timestamp
   * (`sinceTimestamp + i * stepMs`) must be indexed, otherwise null (cache
   * miss → refetch). The records are then fetched with coalesced offset reads.
   * An unreadable line emits a warning via errorEmitter and counts as a miss.
   *
   * @param limit - Number of candles requested
   * @param sinceTimestamp - Aligned start timestamp (openTime of first candle)
   * @param _untilTimestamp - Reserved for API compatibility, unused
   * @returns Promise resolving to candles in order, or null on cache miss
   */
  async readCandlesData(limit: number, sinceTimestamp: number, _untilTimestamp: number): Promise<CandleData[] | null> {
    const stepMs = intervalStepMs(this.interval);
    const keys: string[] = [];
    for (let i = 0; i < limit; i++) {
      const key = String(sinceTimestamp + i * stepMs);
      if (!this._storage.has(key)) {
        return null;
      }
      keys.push(key);
    }
    try {
      return await this._storage.readMany(keys);
    } catch (error) {
      const message = `PersistCandleJsonlInstance.readCandlesData found invalid candle symbol=${this.symbol} interval=${this.interval} since=${sinceTimestamp} limit=${limit}`;
      const payload = {
        error: errorData(error),
        message: getErrorMessage(error),
      };
      LOGGER_SERVICE.warn(message, payload);
      console.warn(message, payload);
      errorEmitter.next(error);
      return null;
    }
  }

  /**
   * Appends candles to the journal. Skips incomplete candles (closeTime > now),
   * timestamps already indexed and duplicates inside the batch, so a fully
   * closed candle is written exactly once.
   *
   * @param candles - Array of candle data to cache
   * @returns Promise that resolves when the append reached the file
   */
  async writeCandlesData(candles: CandleData[]): Promise<void> {
    const stepMs = intervalStepMs(this.interval);
    const now = Date.now();
    const seen = new Set<string>();
    const rows: CandleData[] = [];
    for (const candle of candles) {
      const candleCloseTime = candle.timestamp + stepMs;
      if (candleCloseTime > now) {
        LOGGER_SERVICE.debug(
          "PersistCandleJsonlInstance.writeCandlesData: skipping incomplete candle",
          {
            symbol: this.symbol,
            interval: this.interval,
            exchangeName: this.exchangeName,
            timestamp: candle.timestamp,
            closeTime: candleCloseTime,
            now,
          }
        );
        continue;
      }
      const key = CANDLE_KEY_FN(candle);
      if (seen.has(key) || this._storage.has(key)) {
        continue;
      }
      seen.add(key);
      rows.push(candle);
    }
    if (!rows.length) {
      return;
    }
    await this._storage.writeValues(rows);
    for (const row of rows) {
      INSERT_SORTED_FN(this._timestamps, row.timestamp);
    }
  }

  /**
   * Streams cached candles in `[sinceTimestamp, untilTimestamp)` in ascending
   * order. Walks the sorted timestamp array from the lower bound of `since`,
   * reads JSONL_BASE_LIST_BATCH_SIZE records per coalesced read and yields them
   * one by one, so only the current batch is ever in memory.
   *
   * @param sinceTimestamp - Inclusive start (open time, ms)
   * @param untilTimestamp - Exclusive end (open time, ms)
   * @returns AsyncGenerator yielding cached candles one at a time
   */
  async *listCandlesData(sinceTimestamp: number, untilTimestamp: number): AsyncGenerator<CandleData> {
    let position = LOWER_BOUND_FN(this._timestamps, sinceTimestamp);
    while (position < this._timestamps.length && this._timestamps[position] < untilTimestamp) {
      const batch: string[] = [];
      while (
        batch.length < JSONL_BASE_LIST_BATCH_SIZE &&
        position < this._timestamps.length &&
        this._timestamps[position] < untilTimestamp
      ) {
        batch.push(String(this._timestamps[position]));
        position += 1;
      }
      const rows = await this._storage.readMany(batch);
      for (const row of rows) {
        yield row;
      }
    }
  }

  /**
   * Closes the journal handles. The file stays on disk.
   */
  dispose(): void {
    this._storage.dispose();
  }
}

/**
 * Constructor type for IPersistCandleInstance.
 * Used by PersistCandleUtils.usePersistCandleAdapter() to register custom adapters.
 */
export type TPersistCandleInstanceCtor = new (
  symbol: string,
  interval: CandleInterval,
  exchangeName: ExchangeName,
) => IPersistCandleInstance;

/**
 * Utility class for managing candles cache persistence.
 *
 * Features:
 * - Default backend is the JSONL journal (PersistCandleJsonlInstance): one
 *   append-only file per (exchange, symbol, interval) with an in-memory
 *   `timestamp -> byte range` index. `useJson()` switches to the per-candle
 *   file layout (PersistCandleInstance), `useJsonl()` switches back
 * - Memoized instance per (symbol, interval, exchange) triple; instances hold
 *   open handles, so `clear()` and adapter switches dispose them first
 * - Cache validation: a window is served only when every expected timestamp
 *   is present, otherwise null so the caller refetches
 * - `listCandlesData` streams a cached range in ascending order as an async
 *   iterator (used by `_checkFsCandles` for alignment and gap checks)
 *
 * Used by ClientExchange for candle data caching.
 */
export class PersistCandleUtils {
  /**
   * Constructor used to create per-context candle cache instances.
   * Replaceable via usePersistCandleAdapter() / useJsonl() / useJson() / useDummy().
   */
  private PersistCandleInstanceCtor: TPersistCandleInstanceCtor = PersistCandleJsonlInstance;

  /**
   * Memoized factory creating one IPersistCandleInstance per (symbol, interval, exchange) triple.
   */
  private getCandlesStorage = memoize(
    ([symbol, interval, exchangeName]: [string, CandleInterval, ExchangeName]): string =>
      `${symbol}:${interval}:${exchangeName}`,
    (
      symbol: string,
      interval: CandleInterval,
      exchangeName: ExchangeName
    ): IPersistCandleInstance =>
      Reflect.construct(this.PersistCandleInstanceCtor, [symbol, interval, exchangeName])
  );

  /**
   * Disposes every memoized instance (closes journal handles). Runs before the
   * memo cache is dropped so no file handle outlives its instance.
   */
  private disposeInstances(): void {
    for (const instance of this.getCandlesStorage.values()) {
      DISPOSE_INSTANCE_FN(instance);
    }
  }

  /**
   * Registers a custom IPersistCandleInstance constructor.
   * Disposes the current instances and clears the memoization cache so
   * subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistCandleInstance constructor
   */
  public usePersistCandleAdapter(Ctor: TPersistCandleInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_CANDLE_UTILS_METHOD_NAME_USE_PERSIST_CANDLE_ADAPTER);
    this.PersistCandleInstanceCtor = Ctor;
    this.disposeInstances();
    this.getCandlesStorage.clear();
  }

  /**
   * Reads cached candles for the given context and time window.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param interval - Candle interval
   * @param exchangeName - Exchange identifier
   * @param limit - Number of candles requested
   * @param sinceTimestamp - Aligned start timestamp (openTime of first candle)
   * @param untilTimestamp - Reserved for API compatibility
   * @returns Promise resolving to candles in order, or null on cache miss
   */
  public readCandlesData = async (
    symbol: string,
    interval: CandleInterval,
    exchangeName: ExchangeName,
    limit: number,
    sinceTimestamp: number,
    untilTimestamp: number
  ): Promise<CandleData[] | null> => {
    LOGGER_SERVICE.info(PERSIST_CANDLE_UTILS_METHOD_NAME_READ_DATA, {
      symbol,
      interval,
      exchangeName,
      limit,
      sinceTimestamp,
    });
    const key = `${symbol}:${interval}:${exchangeName}`;
    const isInitial = !this.getCandlesStorage.has(key);
    const instance = this.getCandlesStorage(symbol, interval, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.readCandlesData(limit, sinceTimestamp, untilTimestamp);
  };

  /**
   * Writes candles to cache for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param candles - Array of candle data to cache
   * @param symbol - Trading pair symbol
   * @param interval - Candle interval
   * @param exchangeName - Exchange identifier
   * @returns Promise that resolves when all writes are complete
   */
  public writeCandlesData = async (
    candles: CandleData[],
    symbol: string,
    interval: CandleInterval,
    exchangeName: ExchangeName
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_CANDLE_UTILS_METHOD_NAME_WRITE_DATA, {
      symbol,
      interval,
      exchangeName,
      candleCount: candles.length,
    });
    const key = `${symbol}:${interval}:${exchangeName}`;
    const isInitial = !this.getCandlesStorage.has(key);
    const instance = this.getCandlesStorage(symbol, interval, exchangeName);
    await instance.waitForInit(isInitial);
    return instance.writeCandlesData(candles);
  };

  /**
   * Streams cached candles in `[sinceTimestamp, untilTimestamp)` for the given
   * context, in ascending order, one candle at a time. The range is never
   * materialized: a multi-year check walks the cache batch by batch.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param interval - Candle interval
   * @param exchangeName - Exchange identifier
   * @param sinceTimestamp - Inclusive start (open time, ms)
   * @param untilTimestamp - Exclusive end (open time, ms)
   * @returns AsyncGenerator yielding cached candles
   */
  public async *listCandlesData(
    symbol: string,
    interval: CandleInterval,
    exchangeName: ExchangeName,
    sinceTimestamp: number,
    untilTimestamp: number
  ): AsyncGenerator<CandleData> {
    LOGGER_SERVICE.info(PERSIST_CANDLE_UTILS_METHOD_NAME_LIST_DATA, {
      symbol,
      interval,
      exchangeName,
      sinceTimestamp,
      untilTimestamp,
    });
    const key = `${symbol}:${interval}:${exchangeName}`;
    const isInitial = !this.getCandlesStorage.has(key);
    const instance = this.getCandlesStorage(symbol, interval, exchangeName);
    await instance.waitForInit(isInitial);
    yield* instance.listCandlesData(sinceTimestamp, untilTimestamp);
  }

  /**
   * Disposes the memoized instances and clears the cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_CANDLE_UTILS_METHOD_NAME_CLEAR);
    this.disposeInstances();
    this.getCandlesStorage.clear();
  }

  /**
   * Switches to the per-candle file layout (PersistCandleInstance).
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_CANDLE_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistCandleAdapter(PersistCandleInstance);
  }

  /**
   * Switches to the default JSONL journal (PersistCandleJsonlInstance).
   */
  public useJsonl() {
    LOGGER_SERVICE.log(PERSIST_CANDLE_UTILS_METHOD_NAME_USE_JSONL);
    this.usePersistCandleAdapter(PersistCandleJsonlInstance);
  }

  /**
   * Switches to PersistCandleDummyInstance (always returns null on read, discards writes).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_CANDLE_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistCandleAdapter(PersistCandleDummyInstance);
  }
}

/**
 * Global singleton instance of PersistCandleUtils.
 * Used by ClientExchange for candle data caching.
 *
 * @example
 * ```typescript
 * // Read cached candles
 * const candles = await PersistCandleAdapter.readCandlesData(
 *   "BTCUSDT", "1m", "binance", 100, since.getTime(), until.getTime()
 * );
 *
 * // Write candles to cache
 * await PersistCandleAdapter.writeCandlesData(candles, "BTCUSDT", "1m", "binance");
 *
 * // Walk a cached range without loading it
 * for await (const candle of PersistCandleAdapter.listCandlesData(
 *   "BTCUSDT", "1m", "binance", since.getTime(), until.getTime()
 * )) {
 *   console.log(candle.timestamp);
 * }
 * ```
 */
export const PersistCandleAdapter = new PersistCandleUtils();


/**
 * Type for persisted signal storage data.
 * Each signal is stored as a separate file keyed by its id.
 */
export type StorageData = IStorageSignalRow[];

/**
 * Per-context signal storage persistence instance interface.
 * Scoped to either backtest or live mode (one instance per mode).
 *
 * Each stored signal is keyed by its `signal.id` and the read operation
 * iterates over all stored entries to return them as an array.
 *
 * Custom adapters should implement this interface to override the default
 * file-based signal storage behavior.
 */
export interface IPersistStorageInstance {
  /**
   * Initialize storage for this mode.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read all persisted signals by iterating storage keys.
   *
   * @returns Promise resolving to array of signal entries
   */
  readStorageData(): Promise<StorageData>;

  /**
   * Write signals to storage. Each signal is keyed by its `signal.id`.
   *
   * @param signals - Signal entries to persist
   * @returns Promise that resolves when all writes are complete
   */
  writeStorageData(signals: StorageData): Promise<void>;
}

/**
 * Default file-based implementation of IPersistStorageInstance.
 *
 * Features:
 * - Each signal stored as separate JSON file keyed by signal.id
 * - Read iterates all keys via PersistJsonBase.keys()
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistStorageInstance(false);
 * await instance.waitForInit(true);
 * await instance.writeStorageData(signals);
 * const all = await instance.readStorageData();
 * ```
 */
export class PersistStorageInstance implements IPersistStorageInstance {
  /** Underlying file-based storage for this mode */
  private readonly _storage: IPersistJsonBase<IStorageSignalRow>;

  /**
   * Creates new signal storage persistence instance.
   *
   * @param backtest - True for backtest mode storage, false for live mode
   */
  constructor(readonly backtest: boolean) {
    this._storage = new PersistJsonBase(
      backtest ? `backtest` : `live`,
      `./dump/data/storage/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads all persisted signals by iterating storage keys.
   *
   * @returns Promise resolving to array of signal entries
   */
  async readStorageData(): Promise<StorageData> {
    const signals: IStorageSignalRow[] = [];
    for await (const signalId of this._storage.keys()) {
      const signal = await this._storage.readValue(signalId);
      // JSON serializes Infinity as null, so an eternal-hold signal
      // (minuteEstimatedTime: Infinity) reads back as null — restore it.
      if (signal && signal.minuteEstimatedTime == null) {
        signal.minuteEstimatedTime = Infinity;
      }
      // Back-compat: rows persisted before the multiplier field existed read
      // back without it — restore the config default.
      if (signal && signal.multiplier == null) {
        signal.multiplier = GLOBAL_CONFIG.CC_SIGNAL_LEVERAGE_MULTIPLIER;
      }
      if (signal && signal.isolated == null) {
        signal.isolated = GLOBAL_CONFIG.CC_SIGNAL_ISOLATED_MARGIN;
      }
      signals.push(signal);
    }
    return signals;
  }

  /**
   * Writes each signal as a separate entity keyed by `signal.id`.
   *
   * @param signals - Signal entries to persist
   * @returns Promise that resolves when all writes are complete
   */
  async writeStorageData(signals: StorageData): Promise<void> {
    for (const signal of signals) {
      await this._storage.writeValue(signal.id, signal);
    }
  }
}

/**
 * No-op IPersistStorageInstance implementation used by PersistStorageUtils.useDummy().
 * All reads return empty array, all writes are discarded.
 */
class PersistStorageDummyInstance implements IPersistStorageInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistStorageInstanceCtor.
   */
  constructor(_backtest: boolean) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns empty signals array.
   * @returns Promise resolving to []
   */
  async readStorageData(): Promise<StorageData> { return []; }
  /**
   * No-op write (discards signals).
   * @returns Promise that resolves immediately
   */
  async writeStorageData(_signals: StorageData): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistStorageInstance.
 * Used by PersistStorageUtils.usePersistStorageAdapter() to register custom adapters.
 */
export type TPersistStorageInstanceCtor = new (
  backtest: boolean,
) => IPersistStorageInstance;

/**
 * Utility class for managing signal storage persistence.
 *
 * Features:
 * - Memoized storage instances
 * - Custom adapter support
 * - Atomic read/write operations for StorageData
 * - Each signal stored as separate file keyed by id
 * - Crash-safe signal state management
 *
 * Used by SignalLiveUtils for live mode persistence of signals.
 */
export class PersistStorageUtils {
  /**
   * Constructor used to create per-mode signal storage instances.
   * Replaceable via usePersistStorageAdapter() / useJson() / useDummy().
   */
  private PersistStorageInstanceCtor: TPersistStorageInstanceCtor = PersistStorageInstance;

  /**
   * Memoized factory creating one IPersistStorageInstance per mode (backtest/live).
   * Key: "backtest" or "live".
   */
  private getStorage = memoize(
    ([backtest]: [boolean]): string => backtest ? `backtest` : `live`,
    (backtest: boolean): IPersistStorageInstance =>
      Reflect.construct(this.PersistStorageInstanceCtor, [backtest])
  );

  /**
   * Registers a custom IPersistStorageInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistStorageInstance constructor
   */
  public usePersistStorageAdapter(Ctor: TPersistStorageInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_STORAGE_UTILS_METHOD_NAME_USE_PERSIST_STORAGE_ADAPTER);
    this.PersistStorageInstanceCtor = Ctor;
    this.getStorage.clear();
  }

  /**
   * Reads all persisted signals for the given mode.
   * Lazily initializes the instance on first access.
   *
   * @param backtest - True for backtest mode storage, false for live mode
   * @returns Promise resolving to array of signal entries
   */
  public readStorageData = async (backtest: boolean): Promise<StorageData> => {
    LOGGER_SERVICE.info(PERSIST_STORAGE_UTILS_METHOD_NAME_READ_DATA);
    const key = backtest ? `backtest` : `live`;
    const isInitial = !this.getStorage.has(key);
    const instance = this.getStorage(backtest);
    await instance.waitForInit(isInitial);
    return instance.readStorageData();
  };

  /**
   * Writes signals for the given mode.
   * Lazily initializes the instance on first access.
   *
   * @param signalData - Signal entries to persist
   * @param backtest - True for backtest mode storage, false for live mode
   * @returns Promise that resolves when write is complete
   */
  public writeStorageData = async (
    signalData: StorageData,
    backtest: boolean
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_STORAGE_UTILS_METHOD_NAME_WRITE_DATA);
    const key = backtest ? `backtest` : `live`;
    const isInitial = !this.getStorage.has(key);
    const instance = this.getStorage(backtest);
    await instance.waitForInit(isInitial);
    return instance.writeStorageData(signalData);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_STORAGE_UTILS_METHOD_NAME_CLEAR);
    this.getStorage.clear();
  }

  /**
   * Switches to the default file-based PersistStorageInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_STORAGE_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistStorageAdapter(PersistStorageInstance);
  }

  /**
   * Switches to PersistStorageDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_STORAGE_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistStorageAdapter(PersistStorageDummyInstance);
  }
}

/**
 * Global singleton instance of PersistStorageUtils.
 * Used by SignalLiveUtils for signal storage persistence.
 */
export const PersistStorageAdapter = new PersistStorageUtils();

/**
 * Type for persisted notification data.
 * Each notification is stored as a separate file keyed by its id.
 */
export type NotificationData = NotificationModel[];

/**
 * Per-context notification persistence instance interface.
 * Scoped to either backtest or live mode (one instance per mode).
 *
 * Each notification is keyed by its id and the read operation iterates over
 * all stored notifications.
 *
 * Custom adapters should implement this interface to override the default
 * file-based notification storage behavior.
 */
export interface IPersistNotificationInstance {
  /**
   * Initialize storage for this mode.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read all persisted notifications by iterating storage keys.
   *
   * @returns Promise resolving to array of notification entries
   */
  readNotificationData(): Promise<NotificationData>;

  /**
   * Write notifications to storage. Each notification is keyed by its id.
   *
   * @param notifications - Notification entries to persist
   * @returns Promise that resolves when all writes are complete
   */
  writeNotificationData(notifications: NotificationData): Promise<void>;

  /**
   * Release any resources held by this instance (open file handles,
   * connections). Called by PersistNotificationUtils on `clear()`, on adapter
   * switch and on shutdown. Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Repairs the fields that do not survive JSON serialization on a notification
 * read back from disk. Mutates the notification in place.
 */
const RESTORE_NOTIFICATION_FN = (notification: NotificationModel): void => {
  if (!notification) {
    return;
  }
  // JSON serializes Infinity as null, so an eternal-hold signal
  // (minuteEstimatedTime: Infinity) reads back as null — restore it on the
  // notification variants that carry the field.
  if (
    "minuteEstimatedTime" in notification &&
    (notification as { minuteEstimatedTime: number | null }).minuteEstimatedTime == null
  ) {
    (notification as { minuteEstimatedTime: number }).minuteEstimatedTime = Infinity;
  }
  // Back-compat: notifications persisted before the multiplier field
  // existed read back without it — restore the config default on the
  // variants that carry the field.
  if (
    "cost" in notification &&
    (notification as { multiplier?: number | null }).multiplier == null
  ) {
    (notification as { multiplier: number }).multiplier = GLOBAL_CONFIG.CC_SIGNAL_LEVERAGE_MULTIPLIER;
  }
  if (
    "cost" in notification &&
    (notification as { isolated?: boolean | null }).isolated == null
  ) {
    (notification as { isolated: boolean }).isolated = GLOBAL_CONFIG.CC_SIGNAL_ISOLATED_MARGIN;
  }
};

/**
 * Default file-based implementation of IPersistNotificationInstance.
 *
 * Features:
 * - Each notification stored as separate JSON file keyed by id
 * - Read iterates all keys via PersistJsonBase.keys()
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistNotificationInstance(false);
 * await instance.waitForInit(true);
 * await instance.writeNotificationData(notifications);
 * const all = await instance.readNotificationData();
 * ```
 */
export class PersistNotificationInstance implements IPersistNotificationInstance {
  /** Underlying file-based storage for this mode */
  private readonly _storage: IPersistJsonBase<NotificationModel>;

  /**
   * Creates new notification persistence instance.
   *
   * @param backtest - True for backtest mode storage, false for live mode
   */
  constructor(readonly backtest: boolean) {
    this._storage = new PersistJsonBase(
      backtest ? `backtest` : `live`,
      `./dump/data/notification/`
    );
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads all persisted notifications by iterating storage keys.
   *
   * @returns Promise resolving to array of notification entries
   */
  async readNotificationData(): Promise<NotificationData> {
    const notifications: NotificationModel[] = [];
    for await (const notificationId of this._storage.keys()) {
      const notification = await this._storage.readValue(notificationId);
      RESTORE_NOTIFICATION_FN(notification);
      notifications.push(notification);
    }
    return notifications;
  }

  /**
   * Writes each notification as a separate entity keyed by `notification.id`.
   *
   * @param notifications - Notification entries to persist
   * @returns Promise that resolves when all writes are complete
   */
  async writeNotificationData(notifications: NotificationData): Promise<void> {
    for (const notification of notifications) {
      await this._storage.writeValue(notification.id, notification);
    }
  }

  /**
   * No-op: the per-file layout holds no open handles between calls.
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistNotificationInstance implementation used by PersistNotificationUtils.useDummy().
 * All reads return empty array, all writes are discarded.
 */
class PersistNotificationDummyInstance implements IPersistNotificationInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistNotificationInstanceCtor.
   */
  constructor(_backtest: boolean) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns empty notifications array.
   * @returns Promise resolving to []
   */
  async readNotificationData(): Promise<NotificationData> { return []; }
  /**
   * No-op write (discards notifications).
   * @returns Promise that resolves immediately
   */
  async writeNotificationData(_notifications: NotificationData): Promise<void> { void 0; }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Index key of a notification inside the JSONL journal: its id.
 */
const NOTIFICATION_KEY_FN = (notification: NotificationModel): string => notification.id;

/**
 * Default (JSONL) implementation of IPersistNotificationInstance.
 *
 * One journal per mode at `./dump/data/notification/<backtest|live>.jsonl`,
 * one notification per line. Every notification is created with a fresh random
 * id and never edited afterwards, so the journal is strictly append-only:
 * `writeNotificationData` receives the consumer's whole window (up to
 * CC_MAX_NOTIFICATIONS) and appends only the ids not yet indexed.
 *
 * `readNotificationData` replays the journal as a stream and returns the
 * NEWEST `CC_MAX_NOTIFICATIONS` records in file order — the consumer keeps
 * exactly that window — while the journal stays unbounded and intact for
 * debugging. `dispose()` of the consumer only empties its in-memory window;
 * nothing is removed from the journal, exactly like the per-file layout.
 *
 * @example
 * ```typescript
 * const instance = new PersistNotificationJsonlInstance(false);
 * await instance.waitForInit(true);
 * await instance.writeNotificationData(notifications);
 * const recent = await instance.readNotificationData();
 * instance.dispose();
 * ```
 */
export class PersistNotificationJsonlInstance implements IPersistNotificationInstance {
  /** Underlying journal for this mode */
  private readonly _storage: PersistJsonlBase<NotificationModel>;

  /**
   * Creates new JSONL notification persistence instance.
   *
   * @param backtest - True for backtest mode storage, false for live mode
   */
  constructor(readonly backtest: boolean) {
    this._storage = new PersistJsonlBase<NotificationModel>(
      backtest ? `backtest` : `live`,
      `./dump/data/notification/`,
      NOTIFICATION_KEY_FN,
    );
  }

  /**
   * Initializes the underlying journal (index, read handle, append stream).
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Streams the journal and returns the newest `CC_MAX_NOTIFICATIONS` records
   * with the non-serializable fields restored.
   *
   * @returns Promise resolving to the tail of the journal in file order
   */
  async readNotificationData(): Promise<NotificationData> {
    const notifications = await JSONL_TAIL_FN(
      this._storage.entries(),
      GLOBAL_CONFIG.CC_MAX_NOTIFICATIONS,
    );
    for (const notification of notifications) {
      RESTORE_NOTIFICATION_FN(notification);
    }
    return notifications;
  }

  /**
   * Appends the notifications whose id is not yet in the journal, as one chunk.
   *
   * @param notifications - Notification entries to persist (the consumer's whole window)
   * @returns Promise that resolves when the append reached the file
   */
  async writeNotificationData(notifications: NotificationData): Promise<void> {
    const seen = new Set<string>();
    const rows: NotificationModel[] = [];
    for (const notification of notifications) {
      if (seen.has(notification.id) || this._storage.has(notification.id)) {
        continue;
      }
      seen.add(notification.id);
      rows.push(notification);
    }
    await this._storage.writeValues(rows);
  }

  /**
   * Closes the journal handles. The file stays on disk.
   */
  dispose(): void {
    this._storage.dispose();
  }
}

/**
 * Constructor type for IPersistNotificationInstance.
 * Used by PersistNotificationUtils.usePersistNotificationAdapter() to register custom adapters.
 */
export type TPersistNotificationInstanceCtor = new (
  backtest: boolean,
) => IPersistNotificationInstance;

/**
 * Utility class for managing notification persistence.
 *
 * Features:
 * - Memoized storage instances
 * - Custom adapter support
 * - Atomic read/write operations for NotificationData
 * - Default backend is the JSONL journal (PersistNotificationJsonlInstance):
 *   one append-only `./dump/data/notification/<mode>.jsonl`, new ids appended
 *   as one chunk, reads return the newest `CC_MAX_NOTIFICATIONS` records.
 *   `useJson()` switches to one file per notification
 *   (PersistNotificationInstance), `useJsonl()` switches back
 * - Instances hold open handles, so `clear()` and adapter switches dispose them first
 *
 * Used by NotificationPersistLiveUtils/NotificationPersistBacktestUtils for persistence.
 */
export class PersistNotificationUtils {
  /**
   * Constructor used to create per-mode notification instances.
   * Replaceable via usePersistNotificationAdapter() / useJsonl() / useJson() / useDummy().
   */
  private PersistNotificationInstanceCtor: TPersistNotificationInstanceCtor = PersistNotificationJsonlInstance;

  /**
   * Memoized factory creating one IPersistNotificationInstance per mode (backtest/live).
   * Key: "backtest" or "live".
   */
  private getNotificationStorage = memoize(
    ([backtest]: [boolean]): string => backtest ? `backtest` : `live`,
    (backtest: boolean): IPersistNotificationInstance =>
      Reflect.construct(this.PersistNotificationInstanceCtor, [backtest])
  );

  /**
   * Registers a custom IPersistNotificationInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistNotificationInstance constructor
   */
  public usePersistNotificationAdapter(Ctor: TPersistNotificationInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_PERSIST_NOTIFICATION_ADAPTER);
    this.PersistNotificationInstanceCtor = Ctor;
    this.disposeInstances();
    this.getNotificationStorage.clear();
  }

  /**
   * Disposes every memoized instance (closes journal handles). Runs before the
   * memo cache is dropped so no file handle outlives its instance.
   */
  private disposeInstances(): void {
    for (const instance of this.getNotificationStorage.values()) {
      DISPOSE_INSTANCE_FN(instance);
    }
  }

  /**
   * Reads persisted notifications for the given mode.
   * Lazily initializes the instance on first access.
   *
   * @param backtest - True for backtest mode storage, false for live mode
   * @returns Promise resolving to array of notification entries
   */
  public readNotificationData = async (backtest: boolean): Promise<NotificationData> => {
    LOGGER_SERVICE.info(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_READ_DATA);
    const key = backtest ? `backtest` : `live`;
    const isInitial = !this.getNotificationStorage.has(key);
    const instance = this.getNotificationStorage(backtest);
    await instance.waitForInit(isInitial);
    return instance.readNotificationData();
  };

  /**
   * Writes notifications for the given mode.
   * Lazily initializes the instance on first access.
   *
   * @param notificationData - Notification entries to persist
   * @param backtest - True for backtest mode storage, false for live mode
   * @returns Promise that resolves when write is complete
   */
  public writeNotificationData = async (
    notificationData: NotificationData,
    backtest: boolean
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_WRITE_DATA);
    const key = backtest ? `backtest` : `live`;
    const isInitial = !this.getNotificationStorage.has(key);
    const instance = this.getNotificationStorage(backtest);
    await instance.waitForInit(isInitial);
    return instance.writeNotificationData(notificationData);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations so new
   * instances are created with the updated base path.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_CLEAR);
    this.disposeInstances();
    this.getNotificationStorage.clear();
  }

  /**
   * Switches to the per-notification file layout (PersistNotificationInstance).
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistNotificationAdapter(PersistNotificationInstance);
  }

  /**
   * Switches to the default JSONL journal (PersistNotificationJsonlInstance).
   */
  public useJsonl() {
    LOGGER_SERVICE.log(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_JSONL);
    this.usePersistNotificationAdapter(PersistNotificationJsonlInstance);
  }

  /**
   * Switches to PersistNotificationDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_NOTIFICATION_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistNotificationAdapter(PersistNotificationDummyInstance);
  }
}

/**
 * Global singleton instance of PersistNotificationUtils.
 * Used by NotificationPersistLiveUtils/NotificationPersistBacktestUtils for notification persistence.
 */
export const PersistNotificationAdapter = new PersistNotificationUtils();

export { PersistJsonBase, PersistJsonlBase }

/**
 * Type for persisted log data.
 * Each log entry is stored as a separate file keyed by its id.
 */
export type LogData = ILogEntry[];

/**
 * Global log entry persistence instance interface.
 * Unlike other Persist instances, log storage has no context — there is
 * a single global instance per process.
 *
 * Each log entry is keyed by its id and the read operation iterates over
 * all stored entries.
 *
 * Custom adapters should implement this interface to override the default
 * file-based log storage behavior.
 */
export interface IPersistLogInstance {
  /**
   * Initialize the global log storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read all persisted log entries by iterating storage keys.
   *
   * @returns Promise resolving to array of log entries
   */
  readLogData(): Promise<LogData>;

  /**
   * Write log entries to storage. Each entry is keyed by its id.
   * Implementations should skip entries whose id already exists to keep
   * the log append-only.
   *
   * @param entries - Log entries to persist
   * @returns Promise that resolves when all writes are complete
   */
  writeLogData(entries: LogData): Promise<void>;

  /**
   * Release any resources held by this instance (open file handles,
   * connections). Called by PersistLogUtils on `clear()`, on adapter switch
   * and on shutdown. Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistLogInstance.
 *
 * Features:
 * - Each log entry stored as separate JSON file keyed by entry.id
 * - Read iterates all keys via PersistJsonBase.keys()
 * - Append-only: existing keys are skipped on write
 * - Crash-safe via atomic writes
 *
 * @example
 * ```typescript
 * const instance = new PersistLogInstance();
 * await instance.waitForInit(true);
 * await instance.writeLogData(entries);
 * const all = await instance.readLogData();
 * ```
 */
export class PersistLogInstance implements IPersistLogInstance {
  /** Underlying file-based storage for log entries */
  private readonly _storage: IPersistJsonBase<ILogEntry>;

  /**
   * Creates new log persistence instance.
   * No context parameters — there is a single global log storage.
   */
  constructor() {
    this._storage = new PersistJsonBase(`log`, `./dump/data/log/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads all persisted log entries by iterating storage keys.
   *
   * @returns Promise resolving to array of log entries
   */
  async readLogData(): Promise<LogData> {
    const entries: ILogEntry[] = [];
    for await (const entryId of this._storage.keys()) {
      const entry = await this._storage.readValue(entryId);
      entries.push(entry);
    }
    return entries;
  }

  /**
   * Writes log entries append-only — skips entries whose id already exists
   * so the log file is never overwritten.
   *
   * @param logData - Log entries to persist
   * @returns Promise that resolves when all writes are complete
   */
  async writeLogData(logData: LogData): Promise<void> {
    for (const entry of logData) {
      if (await this._storage.hasValue(entry.id)) {
        continue;
      }
      await this._storage.writeValue(entry.id, entry);
    }
  }

  /**
   * No-op: the per-file layout holds no open handles between calls.
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistLogInstance implementation used by PersistLogUtils.useDummy().
 * All reads return empty array, all writes are discarded.
 */
class PersistLogDummyInstance implements IPersistLogInstance {
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns empty log entries array.
   * @returns Promise resolving to []
   */
  async readLogData(): Promise<LogData> { return []; }
  /**
   * No-op write (discards log entries).
   * @returns Promise that resolves immediately
   */
  async writeLogData(_entries: LogData): Promise<void> { void 0; }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Index key of a log entry inside the JSONL journal: its id.
 */
const LOG_KEY_FN = (entry: ILogEntry): string => entry.id;

/**
 * Default (JSONL) implementation of IPersistLogInstance.
 *
 * One journal at `./dump/data/log/log.jsonl`, one entry per line. Log entries
 * carry a fresh random id and are never edited, so the journal is strictly
 * append-only: `writeLogData` receives the consumer's whole buffer (up to
 * CC_MAX_LOG_LINES entries) and appends only the ids not yet indexed.
 *
 * `readLogData` replays the journal as a stream and returns the NEWEST
 * `CC_MAX_LOG_LINES` entries in file order — the consumer keeps exactly that
 * window — while the journal itself stays unbounded and intact for debugging.
 *
 * @example
 * ```typescript
 * const instance = new PersistLogJsonlInstance();
 * await instance.waitForInit(true);
 * await instance.writeLogData(entries);
 * const recent = await instance.readLogData();
 * instance.dispose();
 * ```
 */
export class PersistLogJsonlInstance implements IPersistLogInstance {
  /** Underlying journal for log entries */
  private readonly _storage: PersistJsonlBase<ILogEntry>;

  /**
   * Creates new JSONL log persistence instance.
   * No context parameters — there is a single global log journal.
   */
  constructor() {
    this._storage = new PersistJsonlBase<ILogEntry>(`log`, `./dump/data/log/`, LOG_KEY_FN);
  }

  /**
   * Initializes the underlying journal (index, read handle, append stream).
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Streams the journal and returns the newest `CC_MAX_LOG_LINES` entries.
   *
   * @returns Promise resolving to the tail of the log in file order
   */
  async readLogData(): Promise<LogData> {
    return await JSONL_TAIL_FN(this._storage.entries(), GLOBAL_CONFIG.CC_MAX_LOG_LINES);
  }

  /**
   * Appends the entries whose id is not yet in the journal, as one chunk.
   *
   * @param logData - Log entries to persist (the consumer's whole buffer)
   * @returns Promise that resolves when the append reached the file
   */
  async writeLogData(logData: LogData): Promise<void> {
    const seen = new Set<string>();
    const rows: ILogEntry[] = [];
    for (const entry of logData) {
      if (seen.has(entry.id) || this._storage.has(entry.id)) {
        continue;
      }
      seen.add(entry.id);
      rows.push(entry);
    }
    await this._storage.writeValues(rows);
  }

  /**
   * Closes the journal handles. The file stays on disk.
   */
  dispose(): void {
    this._storage.dispose();
  }
}

/**
 * Constructor type for IPersistLogInstance.
 * Used by PersistLogUtils.usePersistLogAdapter() to register custom adapters.
 */
export type TPersistLogInstanceCtor = new () => IPersistLogInstance;

/**
 * Utility class for managing log entry persistence.
 *
 * Features:
 * - Default backend is the JSONL journal (PersistLogJsonlInstance): one
 *   append-only `./dump/data/log/log.jsonl`, new ids appended as one chunk,
 *   reads return the newest `CC_MAX_LOG_LINES` entries. `useJson()` switches
 *   to one file per entry (PersistLogInstance), `useJsonl()` switches back
 * - Cached singleton instance; it holds open handles, so `clear()` and
 *   adapter switches dispose it first
 * - Custom adapter support
 *
 * Used by LogPersistUtils for log entry persistence.
 */
export class PersistLogUtils {
  /**
   * Constructor used to create the global log instance.
   * Replaceable via usePersistLogAdapter() / useJsonl() / useJson() / useDummy().
   */
  private PersistLogInstanceCtor: TPersistLogInstanceCtor = PersistLogJsonlInstance;

  /**
   * Cached singleton log instance. Lazily created on first access.
   * Reset to null by clear() and usePersistLogAdapter().
   */
  private _logInstance: IPersistLogInstance | null = null;

  /**
   * Returns the cached log instance, creating it on first access.
   *
   * @returns The IPersistLogInstance singleton
   */
  private getLogInstance(): IPersistLogInstance {
    if (!this._logInstance) {
      this._logInstance = Reflect.construct(this.PersistLogInstanceCtor, []);
    }
    return this._logInstance!;
  }

  /**
   * Registers a custom IPersistLogInstance constructor.
   * Drops the cached instance so the next access uses the new adapter.
   *
   * @param Ctor - Custom IPersistLogInstance constructor
   */
  public usePersistLogAdapter(Ctor: TPersistLogInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_LOG_UTILS_METHOD_NAME_USE_PERSIST_LOG_ADAPTER);
    this.PersistLogInstanceCtor = Ctor;
    DISPOSE_INSTANCE_FN(this._logInstance);
    this._logInstance = null;
  }

  /**
   * Reads all persisted log entries.
   * Lazily initializes the instance on first access.
   *
   * @returns Promise resolving to array of log entries
   */
  public readLogData = async (): Promise<LogData> => {
    LOGGER_SERVICE.info(PERSIST_LOG_UTILS_METHOD_NAME_READ_DATA);
    const isInitial = !this._logInstance;
    const instance = this.getLogInstance();
    await instance.waitForInit(isInitial);
    return instance.readLogData();
  };

  /**
   * Writes log entries (append-only — duplicates by id are skipped).
   * Lazily initializes the instance on first access.
   *
   * @param logData - Log entries to persist
   * @returns Promise that resolves when write is complete
   */
  public writeLogData = async (logData: LogData): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_LOG_UTILS_METHOD_NAME_WRITE_DATA);
    const isInitial = !this._logInstance;
    const instance = this.getLogInstance();
    await instance.waitForInit(isInitial);
    return instance.writeLogData(logData);
  };

  /**
   * Drops the cached log instance.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_LOG_UTILS_METHOD_NAME_CLEAR);
    DISPOSE_INSTANCE_FN(this._logInstance);
    this._logInstance = null;
  }

  /**
   * Switches to the per-entry file layout (PersistLogInstance).
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_LOG_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistLogAdapter(PersistLogInstance);
  }

  /**
   * Switches to the default JSONL journal (PersistLogJsonlInstance).
   */
  public useJsonl() {
    LOGGER_SERVICE.log(PERSIST_LOG_UTILS_METHOD_NAME_USE_JSONL);
    this.usePersistLogAdapter(PersistLogJsonlInstance);
  }

  /**
   * Switches to PersistLogDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_LOG_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistLogAdapter(PersistLogDummyInstance);
  }
}

/**
 * Global singleton instance of PersistLogUtils.
 * Used by LogPersistUtils for log entry persistence.
 */
export const PersistLogAdapter = new PersistLogUtils();

/**
 * Per-bucket measure cache persistence instance interface.
 * Used by Cache.file for caching external API responses.
 *
 * Supports soft delete: removed entries stay on disk with `removed: true`
 * flag and are filtered out by read/list operations.
 *
 * Custom adapters should implement this interface to override the default
 * file-based measure cache behavior.
 */
export interface IPersistMeasureInstance {
  /**
   * Initialize storage for this bucket.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read cached entry by key.
   *
   * @param key - Cache key within the bucket
   * @returns Promise resolving to cached value, or null if not found or soft-deleted
   */
  readMeasureData(key: string): Promise<MeasureData | null>;

  /**
   * Write entry to cache.
   *
   * @param data - Data to cache
   * @param key - Cache key within the bucket
   * @returns Promise that resolves when write is complete
   */
  writeMeasureData(data: MeasureData, key: string, when: Date): Promise<void>;

  /**
   * Soft-delete an entry by setting its `removed` flag.
   * File stays on disk, but subsequent reads return null.
   *
   * @param key - Cache key within the bucket
   * @returns Promise that resolves when removal is complete
   */
  removeMeasureData(key: string): Promise<void>;

  /**
   * Iterate all non-removed entry keys for this bucket.
   *
   * @returns AsyncGenerator yielding entry keys
   */
  listMeasureData(): AsyncGenerator<string>;
}

/**
 * Default file-based implementation of IPersistMeasureInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Soft delete via `removed: true` flag
 * - listMeasureData filters out removed entries
 *
 * @example
 * ```typescript
 * const instance = new PersistMeasureInstance("my-bucket");
 * await instance.waitForInit(true);
 * await instance.writeMeasureData({ id: "x", data: {}, removed: false }, "key1");
 * const data = await instance.readMeasureData("key1");
 * await instance.removeMeasureData("key1");
 * ```
 */
export class PersistMeasureInstance implements IPersistMeasureInstance {
  /** Underlying file-based storage for this bucket */
  private readonly _storage: IPersistJsonBase<MeasureData>;

  /**
   * Creates new measure cache persistence instance.
   *
   * @param bucket - Cache bucket identifier
   */
  constructor(readonly bucket: string) {
    this._storage = new PersistJsonBase(bucket, `./dump/data/measure/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads a measure entry by key. Returns null if entry is missing or soft-deleted.
   *
   * @param key - Cache key within the bucket
   * @returns Promise resolving to entry data, or null
   */
  async readMeasureData(key: string): Promise<MeasureData | null> {
    if (await this._storage.hasValue(key)) {
      const data = await this._storage.readValue(key);
      return data.removed ? null : data;
    }
    return null;
  }

  /**
   * Writes a measure entry under the given key.
   *
   * @param data - Data to cache
   * @param key - Cache key within the bucket
   * @returns Promise that resolves when write is complete
   */
  async writeMeasureData(data: MeasureData, key: string): Promise<void> {
    await this._storage.writeValue(key, data);
  }

  /**
   * Soft-deletes an entry by writing `removed: true` flag while preserving the file.
   *
   * @param key - Cache key within the bucket
   * @returns Promise that resolves when removal is complete
   */
  async removeMeasureData(key: string): Promise<void> {
    if (await not(this._storage.hasValue(key))) {
      return;
    }
    const data = await this._storage.readValue(key);
    if (data) {
      await this._storage.writeValue(key, Object.assign({}, data, { removed: true }));
    }
  }

  /**
   * Iterates all entries in the bucket, yielding keys of non-removed entries only.
   *
   * @returns AsyncGenerator yielding entry keys
   */
  async *listMeasureData(): AsyncGenerator<string> {
    for await (const key of this._storage.keys()) {
      const data = await this._storage.readValue(String(key));
      if (data === null || data.removed) {
        continue;
      }
      yield String(key);
    }
  }
}

/**
 * No-op IPersistMeasureInstance implementation used by PersistMeasureUtils.useDummy().
 * All reads return null, all writes/removes are discarded, list yields nothing.
 */
class PersistMeasureDummyInstance implements IPersistMeasureInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistMeasureInstanceCtor.
   */
  constructor(_bucket: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no cached entries).
   * @returns Promise resolving to null
   */
  async readMeasureData(_key: string): Promise<MeasureData | null> { return null; }
  /**
   * No-op write (discards entry).
   * @returns Promise that resolves immediately
   */
  async writeMeasureData(_data: MeasureData, _key: string): Promise<void> { void 0; }
  /**
   * No-op remove.
   * @returns Promise that resolves immediately
   */
  async removeMeasureData(_key: string): Promise<void> { void 0; }
  /**
   * Empty generator — yields no entries.
   * @returns AsyncGenerator that immediately completes
   */
  async *listMeasureData(): AsyncGenerator<string> { /* empty */ }
}

/**
 * Constructor type for IPersistMeasureInstance.
 * Used by PersistMeasureUtils.usePersistMeasureAdapter() to register custom adapters.
 */
export type TPersistMeasureInstanceCtor = new (
  bucket: string,
) => IPersistMeasureInstance;

/**
 * Utility class for managing external API response cache persistence.
 *
 * Features:
 * - Memoized storage instances per cache bucket (aligned timestamp + symbol)
 * - Custom adapter support
 * - Atomic read/write operations
 * - Crash-safe cache state management
 *
 * Used by Cache.file for persistent caching of external API responses.
 */
export class PersistMeasureUtils {
  /**
   * Constructor used to create per-bucket measure cache instances.
   * Replaceable via usePersistMeasureAdapter() / useJson() / useDummy().
   */
  private PersistMeasureInstanceCtor: TPersistMeasureInstanceCtor = PersistMeasureInstance;

  /**
   * Memoized factory creating one IPersistMeasureInstance per bucket.
   */
  private getMeasureStorage = memoize(
    ([bucket]: [string]): string => bucket,
    (bucket: string): IPersistMeasureInstance =>
      Reflect.construct(this.PersistMeasureInstanceCtor, [bucket])
  );

  /**
   * Registers a custom IPersistMeasureInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistMeasureInstance constructor
   */
  public usePersistMeasureAdapter(Ctor: TPersistMeasureInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_MEASURE_UTILS_METHOD_NAME_USE_PERSIST_MEASURE_ADAPTER);
    this.PersistMeasureInstanceCtor = Ctor;
    this.getMeasureStorage.clear();
  }

  /**
   * Reads a measure entry from the given bucket by key.
   * Lazily initializes the bucket instance on first access.
   *
   * @param bucket - Storage bucket identifier
   * @param key - Cache key within the bucket
   * @returns Promise resolving to cached value, or null if not found / soft-deleted
   */
  public readMeasureData = async (
    bucket: string,
    key: string
  ): Promise<MeasureData | null> => {
    LOGGER_SERVICE.info(PERSIST_MEASURE_UTILS_METHOD_NAME_READ_DATA, { bucket, key });
    const isInitial = !this.getMeasureStorage.has(bucket);
    const instance = this.getMeasureStorage(bucket);
    await instance.waitForInit(isInitial);
    return instance.readMeasureData(key);
  };

  /**
   * Writes a measure entry to the given bucket under the given key.
   * Lazily initializes the bucket instance on first access.
   *
   * @param data - Data to cache
   * @param bucket - Storage bucket identifier
   * @param key - Cache key within the bucket
   * @returns Promise that resolves when write is complete
   */
  public writeMeasureData = async (
    data: MeasureData,
    bucket: string,
    key: string,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_MEASURE_UTILS_METHOD_NAME_WRITE_DATA, { bucket, key });
    const isInitial = !this.getMeasureStorage.has(bucket);
    const instance = this.getMeasureStorage(bucket);
    await instance.waitForInit(isInitial);
    return instance.writeMeasureData(data, key, when);
  };

  /**
   * Soft-deletes a measure entry in the given bucket by setting `removed: true`.
   * Lazily initializes the bucket instance on first access.
   *
   * @param bucket - Storage bucket identifier
   * @param key - Cache key within the bucket
   * @returns Promise that resolves when removal is complete
   */
  public removeMeasureData = async (
    bucket: string,
    key: string
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_MEASURE_UTILS_METHOD_NAME_REMOVE_DATA, { bucket, key });
    const isInitial = !this.getMeasureStorage.has(bucket);
    const instance = this.getMeasureStorage(bucket);
    await instance.waitForInit(isInitial);
    return instance.removeMeasureData(key);
  };

  /**
   * Iterates all non-removed measure entries for the given bucket.
   * Lazily initializes the bucket instance on first access.
   *
   * @param bucket - Storage bucket identifier
   * @returns AsyncGenerator yielding entry keys
   */
  public async *listMeasureData(bucket: string): AsyncGenerator<string> {
    LOGGER_SERVICE.info(PERSIST_MEASURE_UTILS_METHOD_NAME_LIST_DATA, { bucket });
    const isInitial = !this.getMeasureStorage.has(bucket);
    const instance = this.getMeasureStorage(bucket);
    await instance.waitForInit(isInitial);
    yield* instance.listMeasureData();
  }

  /**
   * Clears the memoized bucket instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_MEASURE_UTILS_METHOD_NAME_CLEAR);
    this.getMeasureStorage.clear();
  }

  /**
   * Switches to the default file-based PersistMeasureInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_MEASURE_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistMeasureAdapter(PersistMeasureInstance);
  }

  /**
   * Switches to PersistMeasureDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_MEASURE_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistMeasureAdapter(PersistMeasureDummyInstance);
  }
}

/**
 * Global singleton instance of PersistMeasureUtils.
 * Used by Cache.file for persistent caching of external API responses.
 */
export const PersistMeasureAdapter = new PersistMeasureUtils();

/**
 * Per-bucket interval marker persistence instance interface.
 * Used by Interval.file for once-per-interval signal firing.
 *
 * A record's presence means the interval has already fired for that
 * bucket+key. Soft-deleted records (removed=true) act as if absent,
 * allowing the function to fire again.
 *
 * Custom adapters should implement this interface to override the default
 * file-based interval marker behavior.
 */
export interface IPersistIntervalInstance {
  /**
   * Initialize storage for this bucket.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read interval marker by key.
   *
   * @param key - Marker key within the bucket
   * @returns Promise resolving to stored value, or null if not found or soft-deleted
   */
  readIntervalData(key: string): Promise<IntervalData | null>;

  /**
   * Write interval marker.
   *
   * @param data - Data to store
   * @param key - Marker key within the bucket
   * @returns Promise that resolves when write is complete
   */
  writeIntervalData(data: IntervalData, key: string, when: Date): Promise<void>;

  /**
   * Soft-delete a marker. After this call the function will fire again
   * on the next IntervalFileInstance.run call for the same key.
   *
   * @param key - Marker key within the bucket
   * @returns Promise that resolves when removal is complete
   */
  removeIntervalData(key: string): Promise<void>;

  /**
   * Iterate all non-removed marker keys for this bucket.
   *
   * @returns AsyncGenerator yielding marker keys
   */
  listIntervalData(): AsyncGenerator<string>;
}

/**
 * Default file-based implementation of IPersistIntervalInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Soft delete via `removed: true` flag
 * - listIntervalData filters out removed markers
 *
 * @example
 * ```typescript
 * const instance = new PersistIntervalInstance("my-interval-bucket");
 * await instance.waitForInit(true);
 * await instance.writeIntervalData({ id: "x", data: {}, when, removed: false }, "key1");
 * const marker = await instance.readIntervalData("key1");
 * await instance.removeIntervalData("key1");
 * ```
 */
export class PersistIntervalInstance implements IPersistIntervalInstance {
  /** Underlying file-based storage for this bucket */
  private readonly _storage: IPersistJsonBase<IntervalData>;

  /**
   * Creates new interval marker persistence instance.
   *
   * @param bucket - Marker bucket identifier
   */
  constructor(readonly bucket: string) {
    this._storage = new PersistJsonBase(bucket, `./dump/data/interval/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads an interval marker by key. Returns null if marker is missing or soft-deleted.
   *
   * @param key - Marker key within the bucket
   * @returns Promise resolving to stored data, or null
   */
  async readIntervalData(key: string): Promise<IntervalData | null> {
    if (await this._storage.hasValue(key)) {
      const data = await this._storage.readValue(key);
      return data.removed ? null : data;
    }
    return null;
  }

  /**
   * Writes an interval marker under the given key.
   *
   * @param data - Data to store
   * @param key - Marker key within the bucket
   * @returns Promise that resolves when write is complete
   */
  async writeIntervalData(data: IntervalData, key: string): Promise<void> {
    await this._storage.writeValue(key, data);
  }

  /**
   * Soft-deletes a marker by writing `removed: true` flag while preserving the file.
   * Subsequent reads will return null, allowing the interval to fire again.
   *
   * @param key - Marker key within the bucket
   * @returns Promise that resolves when removal is complete
   */
  async removeIntervalData(key: string): Promise<void> {
    if (await not(this._storage.hasValue(key))) {
      return;
    }
    const data = await this._storage.readValue(key);
    if (data) {
      await this._storage.writeValue(key, Object.assign({}, data, { removed: true }));
    }
  }

  /**
   * Iterates all markers in the bucket, yielding keys of non-removed markers only.
   *
   * @returns AsyncGenerator yielding marker keys
   */
  async *listIntervalData(): AsyncGenerator<string> {
    for await (const key of this._storage.keys()) {
      const data = await this._storage.readValue(String(key));
      if (data === null || data.removed) {
        continue;
      }
      yield String(key);
    }
  }
}

/**
 * No-op IPersistIntervalInstance implementation used by PersistIntervalUtils.useDummy().
 * All reads return null, all writes/removes are discarded, list yields nothing.
 */
class PersistIntervalDummyInstance implements IPersistIntervalInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistIntervalInstanceCtor.
   */
  constructor(_bucket: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no interval markers).
   * @returns Promise resolving to null
   */
  async readIntervalData(_key: string): Promise<IntervalData | null> { return null; }
  /**
   * No-op write (discards marker).
   * @returns Promise that resolves immediately
   */
  async writeIntervalData(_data: IntervalData, _key: string): Promise<void> { void 0; }
  /**
   * No-op remove.
   * @returns Promise that resolves immediately
   */
  async removeIntervalData(_key: string): Promise<void> { void 0; }
  /**
   * Empty generator — yields no markers.
   * @returns AsyncGenerator that immediately completes
   */
  async *listIntervalData(): AsyncGenerator<string> { /* empty */ }
}

/**
 * Constructor type for IPersistIntervalInstance.
 * Used by PersistIntervalUtils.usePersistIntervalAdapter() to register custom adapters.
 */
export type TPersistIntervalInstanceCtor = new (
  bucket: string,
) => IPersistIntervalInstance;

/**
 * Persistence layer for Interval.file once-per-interval signal firing.
 *
 * Stores fired-interval markers under `./dump/data/interval/`.
 * A record's presence means the interval has already fired for that bucket+key;
 * absence means the function has not yet fired (or returned null last time).
 */
export class PersistIntervalUtils {
  /**
   * Constructor used to create per-bucket interval marker instances.
   * Replaceable via usePersistIntervalAdapter() / useJson() / useDummy().
   */
  private PersistIntervalInstanceCtor: TPersistIntervalInstanceCtor = PersistIntervalInstance;

  /**
   * Memoized factory creating one IPersistIntervalInstance per bucket.
   */
  private getIntervalStorage = memoize(
    ([bucket]: [string]): string => bucket,
    (bucket: string): IPersistIntervalInstance =>
      Reflect.construct(this.PersistIntervalInstanceCtor, [bucket])
  );

  /**
   * Registers a custom IPersistIntervalInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistIntervalInstance constructor
   */
  public usePersistIntervalAdapter(Ctor: TPersistIntervalInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_INTERVAL_UTILS_METHOD_NAME_USE_PERSIST_INTERVAL_ADAPTER);
    this.PersistIntervalInstanceCtor = Ctor;
    this.getIntervalStorage.clear();
  }

  /**
   * Reads an interval marker from the given bucket by key.
   * Lazily initializes the bucket instance on first access.
   *
   * @param bucket - Storage bucket identifier
   * @param key - Marker key within the bucket
   * @returns Promise resolving to marker data, or null if not found / soft-deleted
   */
  public readIntervalData = async (
    bucket: string,
    key: string
  ): Promise<IntervalData | null> => {
    LOGGER_SERVICE.info(PERSIST_INTERVAL_UTILS_METHOD_NAME_READ_DATA, { bucket, key });
    const isInitial = !this.getIntervalStorage.has(bucket);
    const instance = this.getIntervalStorage(bucket);
    await instance.waitForInit(isInitial);
    return instance.readIntervalData(key);
  };

  /**
   * Writes an interval marker to the given bucket under the given key.
   * Lazily initializes the bucket instance on first access.
   *
   * @param data - Data to store
   * @param bucket - Storage bucket identifier
   * @param key - Marker key within the bucket
   * @returns Promise that resolves when write is complete
   */
  public writeIntervalData = async (
    data: IntervalData,
    bucket: string,
    key: string,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_INTERVAL_UTILS_METHOD_NAME_WRITE_DATA, { bucket, key });
    const isInitial = !this.getIntervalStorage.has(bucket);
    const instance = this.getIntervalStorage(bucket);
    await instance.waitForInit(isInitial);
    return instance.writeIntervalData(data, key, when);
  };

  /**
   * Soft-deletes a marker in the given bucket by setting `removed: true`.
   * Lazily initializes the bucket instance on first access.
   *
   * @param bucket - Storage bucket identifier
   * @param key - Marker key within the bucket
   * @returns Promise that resolves when removal is complete
   */
  public removeIntervalData = async (
    bucket: string,
    key: string
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_INTERVAL_UTILS_METHOD_NAME_REMOVE_DATA, { bucket, key });
    const isInitial = !this.getIntervalStorage.has(bucket);
    const instance = this.getIntervalStorage(bucket);
    await instance.waitForInit(isInitial);
    return instance.removeIntervalData(key);
  };

  /**
   * Iterates all non-removed markers for the given bucket.
   * Lazily initializes the bucket instance on first access.
   *
   * @param bucket - Storage bucket identifier
   * @returns AsyncGenerator yielding marker keys
   */
  public async *listIntervalData(bucket: string): AsyncGenerator<string> {
    LOGGER_SERVICE.info(PERSIST_INTERVAL_UTILS_METHOD_NAME_LIST_DATA, { bucket });
    const isInitial = !this.getIntervalStorage.has(bucket);
    const instance = this.getIntervalStorage(bucket);
    await instance.waitForInit(isInitial);
    yield* instance.listIntervalData();
  }

  /**
   * Clears the memoized bucket instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_INTERVAL_UTILS_METHOD_NAME_CLEAR);
    this.getIntervalStorage.clear();
  }

  /**
   * Switches to the default file-based PersistIntervalInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_INTERVAL_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistIntervalAdapter(PersistIntervalInstance);
  }

  /**
   * Switches to PersistIntervalDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_INTERVAL_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistIntervalAdapter(PersistIntervalDummyInstance);
  }
}

/**
 * Global singleton instance of PersistIntervalUtils.
 * Used by Interval.file for persistent once-per-interval signal firing.
 */
export const PersistIntervalAdapter = new PersistIntervalUtils();

/**
 * Type for persisted memory entry data.
 * Each memory entry is an arbitrary JSON-serializable object.
 */
export type MemoryData = {
  priority: number;
  data: object;
  removed: boolean;
  index: string;
  when: number;
};

/**
 * Per-context memory entry persistence instance interface.
 * Scoped to a specific (signalId, bucketName) pair.
 *
 * Used by MemoryPersistInstance for LLM memory storage. Supports soft delete
 * via `removed: true` flag — soft-deleted entries stay on disk but are
 * filtered out by read/list operations.
 *
 * Custom adapters should implement this interface to override the default
 * file-based memory entry behavior.
 */
export interface IPersistMemoryInstance {
  /**
   * Initialize storage for this memory context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read a memory entry by id.
   *
   * @param memoryId - Memory entry identifier
   * @returns Promise resolving to entry data, or null if not found or soft-deleted
   */
  readMemoryData(memoryId: string): Promise<MemoryData | null>;

  /**
   * Check whether a memory entry exists (regardless of removed flag).
   *
   * @param memoryId - Memory entry identifier
   * @returns Promise resolving to true if entry exists on disk
   */
  hasMemoryData(memoryId: string): Promise<boolean>;

  /**
   * Write a memory entry.
   *
   * @param data - Entry data to persist (already carries `data.when`)
   * @param memoryId - Memory entry identifier
   * @param when - Logical timestamp this entry belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeMemoryData(data: MemoryData, memoryId: string, when: Date): Promise<void>;

  /**
   * Soft-delete a memory entry. File stays on disk; subsequent reads return null.
   *
   * @param memoryId - Memory entry identifier
   * @returns Promise that resolves when removal is complete
   */
  removeMemoryData(memoryId: string): Promise<void>;

  /**
   * Iterate all non-removed memory entries for this context.
   * Used by MemoryPersistInstance to rebuild the BM25 index on init.
   *
   * @returns AsyncGenerator yielding entry id + data tuples
   */
  listMemoryData(): AsyncGenerator<{ memoryId: string; data: MemoryData }>;

  /**
   * Release any resources held by this instance.
   * Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistMemoryInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Soft delete via `removed: true` flag
 * - listMemoryData filters out removed entries
 * - dispose is a no-op (memo cache is managed by PersistMemoryUtils)
 *
 * @example
 * ```typescript
 * const instance = new PersistMemoryInstance("signal-1", "context-bucket");
 * await instance.waitForInit(true);
 * await instance.writeMemoryData(entryData, "memory-id-1", when);
 * const data = await instance.readMemoryData("memory-id-1");
 * ```
 */
export class PersistMemoryInstance implements IPersistMemoryInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<MemoryData>;

  /**
   * Creates new memory persistence instance.
   *
   * @param signalId - Signal identifier (entity folder name)
   * @param bucketName - Bucket name (subfolder under memory/)
   */
  constructor(
    readonly signalId: string,
    readonly bucketName: string,
  ) {
    this._storage = new PersistJsonBase(bucketName, `./dump/memory/${signalId}/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads a memory entry by id. Returns null if entry is missing or soft-deleted.
   *
   * @param memoryId - Memory entry identifier
   * @returns Promise resolving to entry data, or null
   */
  async readMemoryData(memoryId: string): Promise<MemoryData | null> {
    if (await this._storage.hasValue(memoryId)) {
      const data = await this._storage.readValue(memoryId);
      return data.removed ? null : data;
    }
    return null;
  }

  /**
   * Checks whether a memory entry exists on disk (regardless of removed flag).
   *
   * @param memoryId - Memory entry identifier
   * @returns Promise resolving to true if entry file exists
   */
  async hasMemoryData(memoryId: string): Promise<boolean> {
    return await this._storage.hasValue(memoryId);
  }

  /**
   * Writes a memory entry under the given id.
   *
   * @param data - Entry data to persist
   * @param memoryId - Memory entry identifier
   * @returns Promise that resolves when write is complete
   */
  async writeMemoryData(data: MemoryData, memoryId: string, _when: Date): Promise<void> {
    await this._storage.writeValue(memoryId, data);
  }

  /**
   * Soft-deletes a memory entry by writing `removed: true` flag.
   * No-op when the entry does not exist (readValue throws on a missing
   * entity, so existence must be checked first to keep removal idempotent).
   *
   * @param memoryId - Memory entry identifier
   * @returns Promise that resolves when removal is complete
   */
  async removeMemoryData(memoryId: string): Promise<void> {
    if (await not(this._storage.hasValue(memoryId))) {
      return;
    }
    const data = await this._storage.readValue(memoryId);
    if (data) {
      await this._storage.writeValue(memoryId, Object.assign({}, data, { removed: true }));
    }
  }

  /**
   * Iterates all memory entries in the bucket, yielding id + data tuples
   * for non-removed entries only.
   *
   * @returns AsyncGenerator yielding `{ memoryId, data }` tuples
   */
  async *listMemoryData(): AsyncGenerator<{ memoryId: string; data: MemoryData }> {
    for await (const memoryId of this._storage.keys()) {
      const data = await this._storage.readValue(String(memoryId));
      if (data === null || data.removed) {
        continue;
      }
      yield { memoryId: String(memoryId), data };
    }
  }

  /**
   * No-op for the default file-based implementation.
   * Resource cleanup (memo cache invalidation) is handled by PersistMemoryUtils.dispose().
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistMemoryInstance implementation used by PersistMemoryUtils.useDummy().
 * All reads return null/false, all writes/removes are discarded, list yields nothing.
 */
class PersistMemoryDummyInstance implements IPersistMemoryInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistMemoryInstanceCtor.
   */
  constructor(_signalId: string, _bucketName: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no memory entries).
   * @returns Promise resolving to null
   */
  async readMemoryData(_memoryId: string): Promise<MemoryData | null> { return null; }
  /**
   * Always returns false (no memory entries exist).
   * @returns Promise resolving to false
   */
  async hasMemoryData(_memoryId: string): Promise<boolean> { return false; }
  /**
   * No-op write (discards entry).
   * @returns Promise that resolves immediately
   */
  async writeMemoryData(_data: MemoryData, _memoryId: string, _when: Date): Promise<void> { void 0; }
  /**
   * No-op remove.
   * @returns Promise that resolves immediately
   */
  async removeMemoryData(_memoryId: string): Promise<void> { void 0; }
  /**
   * Empty generator — yields no entries.
   * @returns AsyncGenerator that immediately completes
   */
  async *listMemoryData(): AsyncGenerator<{ memoryId: string; data: MemoryData }> { /* empty */ }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Constructor type for IPersistMemoryInstance.
 * Used by PersistMemoryUtils.usePersistMemoryAdapter() to register custom adapters.
 */
export type TPersistMemoryInstanceCtor = new (
  signalId: string,
  bucketName: string,
) => IPersistMemoryInstance;

/**
 * Utility class for managing memory entry persistence.
 *
 * Features:
 * - Memoized storage instances per (signalId, bucketName) pair
 * - Custom adapter support
 * - Atomic read/write/remove operations
 * - Async iteration over stored keys for index rebuilding
 *
 * Storage layout: ./dump/memory/<signalId>/<bucketName>/<memoryId>.json
 *
 * Used by MemoryPersistInstance for crash-safe memory persistence.
 */
export class PersistMemoryUtils {
  /**
   * Constructor used to create per-context memory instances.
   * Replaceable via usePersistMemoryAdapter() / useJson() / useDummy().
   */
  private PersistMemoryInstanceCtor: TPersistMemoryInstanceCtor = PersistMemoryInstance;

  /**
   * Memoized factory creating one IPersistMemoryInstance per (signalId, bucketName) pair.
   */
  private getMemoryStorage = memoize(
    ([signalId, bucketName]: [string, string]): string =>
      `${signalId}:${bucketName}`,
    (signalId: string, bucketName: string): IPersistMemoryInstance =>
      Reflect.construct(this.PersistMemoryInstanceCtor, [signalId, bucketName])
  );

  /**
   * Registers a custom IPersistMemoryInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistMemoryInstance constructor
   */
  public usePersistMemoryAdapter(Ctor: TPersistMemoryInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_USE_PERSIST_MEMORY_ADAPTER);
    this.PersistMemoryInstanceCtor = Ctor;
    this.getMemoryStorage.clear();
  }

  /**
   * Initializes the memory storage for the given context.
   * Skips initialization when `initial` is false (used to gate first-time setup).
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  public waitForInit = async (
    signalId: string,
    bucketName: string,
    initial: boolean
  ): Promise<void> => {
    const key = `${signalId}:${bucketName}`;
    const isInitial = initial && !this.getMemoryStorage.has(key);
    const instance = this.getMemoryStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
  };

  /**
   * Reads a memory entry for the given context and id.
   * Lazily initializes the instance on first access.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param memoryId - Memory entry identifier
   * @returns Promise resolving to entry data, or null if not found / soft-deleted
   */
  public readMemoryData = async (
    signalId: string,
    bucketName: string,
    memoryId: string
  ): Promise<MemoryData | null> => {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_READ_DATA, { signalId, bucketName, memoryId });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getMemoryStorage.has(key);
    const instance = this.getMemoryStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    return instance.readMemoryData(memoryId);
  };

  /**
   * Checks whether a memory entry exists on disk for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param memoryId - Memory entry identifier
   * @returns Promise resolving to true if entry exists
   */
  public hasMemoryData = async (
    signalId: string,
    bucketName: string,
    memoryId: string
  ): Promise<boolean> => {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_HAS_DATA, { signalId, bucketName, memoryId });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getMemoryStorage.has(key);
    const instance = this.getMemoryStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    return instance.hasMemoryData(memoryId);
  };

  /**
   * Writes a memory entry for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param data - Entry data to persist (already carries `data.when`)
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param memoryId - Memory entry identifier
   * @param when - Logical timestamp this entry belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeMemoryData = async (
    data: MemoryData,
    signalId: string,
    bucketName: string,
    memoryId: string,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_WRITE_DATA, { signalId, bucketName, memoryId });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getMemoryStorage.has(key);
    const instance = this.getMemoryStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    return instance.writeMemoryData(data, memoryId, when);
  };

  /**
   * Soft-deletes a memory entry for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param memoryId - Memory entry identifier
   * @returns Promise that resolves when removal is complete
   */
  public removeMemoryData = async (
    signalId: string,
    bucketName: string,
    memoryId: string
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_REMOVE_DATA, { signalId, bucketName, memoryId });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getMemoryStorage.has(key);
    const instance = this.getMemoryStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    return instance.removeMemoryData(memoryId);
  };

  /**
   * Iterates all non-removed memory entries for the given context.
   * Used by MemoryPersistInstance to rebuild the BM25 index on init.
   * Lazily initializes the instance on first access.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @returns AsyncGenerator yielding `{ memoryId, data }` tuples
   */
  public async *listMemoryData(
    signalId: string,
    bucketName: string
  ): AsyncGenerator<{ memoryId: string; data: MemoryData }> {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_LIST_DATA, { signalId, bucketName });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getMemoryStorage.has(key);
    const instance = this.getMemoryStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    yield* instance.listMemoryData();
  }

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear = () => {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_CLEAR);
    this.getMemoryStorage.clear();
  }

  /**
   * Drops the memoized instance for the given context.
   * Call when a signal is removed to clean up its associated storage entry.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   */
  public dispose = (signalId: string, bucketName: string) => {
    LOGGER_SERVICE.info(PERSIST_MEMORY_UTILS_METHOD_NAME_DISPOSE);
    const key = `${signalId}:${bucketName}`;
    this.getMemoryStorage.clear(key);
  }

  /**
   * Switches to the default file-based PersistMemoryInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_MEMORY_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistMemoryAdapter(PersistMemoryInstance);
  }

  /**
   * Switches to PersistMemoryDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_MEMORY_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistMemoryAdapter(PersistMemoryDummyInstance);
  }
}

/**
 * Global singleton instance of PersistMemoryUtils.
 * Used by MemoryPersistInstance for crash-safe memory entry persistence.
 *
 * @example
 * ```typescript
 * // Custom adapter
 * PersistMemoryAdapter.usePersistMemoryAdapter(RedisPersist);
 *
 * // Write entry
 * await PersistMemoryAdapter.writeMemoryData(
 *   { priority: 1, data: { note: "support at 42000" }, removed: false, index: "support 42000", when: when.getTime() },
 *   "sig-1", "context-bucket", "memory-id-1", when
 * );
 *
 * // Read entry
 * const data = await PersistMemoryAdapter.readMemoryData("sig-1", "context-bucket", "memory-id-1");
 * ```
 */
export const PersistMemoryAdapter = new PersistMemoryUtils();

/**
 * Type for persisted recent signal data.
 * Stores the latest active signal per context key.
 */
export type RecentData = IPublicSignalRow | null;

/**
 * Per-context recent signal persistence instance interface.
 * Scoped to a specific (symbol, strategyName, exchangeName, frameName, backtest) tuple.
 *
 * Stores the latest active signal for the given context, allowing live/backtest
 * separation. Custom adapters should implement this interface to override the
 * default file-based recent signal behavior.
 */
export interface IPersistRecentInstance {
  /**
   * Initialize storage for this recent signal context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read the latest persisted recent signal for this context.
   *
   * @returns Promise resolving to recent signal or null if none persisted
   */
  readRecentData(): Promise<IPublicSignalRow | null>;

  /**
   * Write the latest recent signal for this context.
   *
   * @param signalRow - Recent signal data to persist (already carries `signalRow.timestamp`)
   * @param when - Logical timestamp this signal belongs to (duplicates `signalRow.timestamp` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeRecentData(signalRow: IPublicSignalRow, when: Date): Promise<void>;
}

/**
 * Default file-based implementation of IPersistRecentInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses symbol as entity ID within a per-context PersistJsonBase
 * - Context key includes backtest/live mode and optional frameName
 *
 * @example
 * ```typescript
 * const instance = new PersistRecentInstance("BTCUSDT", "my-strategy", "binance", "frame-1", false);
 * await instance.waitForInit(true);
 * await instance.writeRecentData(publicSignalRow, when);
 * const recent = await instance.readRecentData();
 * ```
 */
export class PersistRecentInstance implements IPersistRecentInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<IPublicSignalRow>;

  /**
   * Creates new recent signal persistence instance.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier (may be empty for live mode)
   * @param backtest - True for backtest mode, false for live mode
   */
  constructor(
    readonly symbol: string,
    readonly strategyName: StrategyName,
    readonly exchangeName: ExchangeName,
    readonly frameName: FrameName,
    readonly backtest: boolean,
  ) {
    const parts = [symbol, strategyName, exchangeName];
    if (frameName) parts.push(frameName);
    parts.push(backtest ? "backtest" : "live");
    this._storage = new PersistJsonBase(parts.join("_"), `./dump/data/recent/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted recent signal using `symbol` as the entity key.
   *
   * @returns Promise resolving to recent signal or null if not found
   */
  async readRecentData(): Promise<IPublicSignalRow | null> {
    if (await this._storage.hasValue(this.symbol)) {
      const signalRow = await this._storage.readValue(this.symbol);
      // JSON serializes Infinity as null, so an eternal-hold signal
      // (minuteEstimatedTime: Infinity) reads back as null — restore it.
      if (signalRow && signalRow.minuteEstimatedTime == null) {
        signalRow.minuteEstimatedTime = Infinity;
      }
      // Back-compat: rows persisted before the multiplier field existed read
      // back without it — restore the config default.
      if (signalRow && signalRow.multiplier == null) {
        signalRow.multiplier = GLOBAL_CONFIG.CC_SIGNAL_LEVERAGE_MULTIPLIER;
      }
      if (signalRow && signalRow.isolated == null) {
        signalRow.isolated = GLOBAL_CONFIG.CC_SIGNAL_ISOLATED_MARGIN;
      }
      return signalRow;
    }
    return null;
  }

  /**
   * Writes the recent signal using `symbol` as the entity key.
   *
   * @param signalRow - Recent signal data to persist
   * @returns Promise that resolves when write is complete
   */
  async writeRecentData(signalRow: IPublicSignalRow, _when: Date): Promise<void> {
    await this._storage.writeValue(this.symbol, signalRow);
  }
}

/**
 * No-op IPersistRecentInstance implementation used by PersistRecentUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistRecentDummyInstance implements IPersistRecentInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistRecentInstanceCtor.
   */
  constructor(
    _symbol: string, _strategyName: StrategyName, _exchangeName: ExchangeName,
    _frameName: FrameName, _backtest: boolean,
  ) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no recent signal).
   * @returns Promise resolving to null
   */
  async readRecentData(): Promise<IPublicSignalRow | null> { return null; }
  /**
   * No-op write (discards recent signal).
   * @returns Promise that resolves immediately
   */
  async writeRecentData(_signalRow: IPublicSignalRow, _when: Date): Promise<void> { void 0; }
}

/**
 * Constructor type for IPersistRecentInstance.
 * Used by PersistRecentUtils.usePersistRecentAdapter() to register custom adapters.
 */
export type TPersistRecentInstanceCtor = new (
  symbol: string,
  strategyName: StrategyName,
  exchangeName: ExchangeName,
  frameName: FrameName,
  backtest: boolean,
) => IPersistRecentInstance;

/**
 * Utility class for managing recent signal persistence.
 *
 * Features:
 * - Memoized storage instances per (symbol, strategyName, exchangeName, frameName) context
 * - Custom adapter support
 * - Atomic read/write operations
 * - Crash-safe recent signal state management
 *
 * Used by RecentPersistBacktestUtils/RecentPersistLiveUtils for recent signal persistence.
 */
export class PersistRecentUtils {
  /**
   * Constructor used to create per-context recent signal instances.
   * Replaceable via usePersistRecentAdapter() / useJson() / useDummy().
   */
  private PersistRecentInstanceCtor: TPersistRecentInstanceCtor = PersistRecentInstance;

  /**
   * Builds the composite memoization key for a recent signal context.
   * Includes optional frameName and the backtest/live mode flag.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier (omitted from key if empty)
   * @param backtest - True for backtest mode, false for live mode
   * @returns Composite key string
   */
  private createKey(
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    backtest: boolean,
  ): string {
    const parts = [symbol, strategyName, exchangeName];
    if (frameName) parts.push(frameName);
    parts.push(backtest ? "backtest" : "live");
    return parts.join(":");
  }

  /**
   * Memoized factory creating one IPersistRecentInstance per context tuple.
   */
  private getStorage = memoize(
    ([symbol, strategyName, exchangeName, frameName, backtest]: [string, StrategyName, ExchangeName, FrameName, boolean]) =>
      this.createKey(symbol, strategyName, exchangeName, frameName, backtest),
    (
      symbol: string,
      strategyName: StrategyName,
      exchangeName: ExchangeName,
      frameName: FrameName,
      backtest: boolean,
    ): IPersistRecentInstance =>
      Reflect.construct(this.PersistRecentInstanceCtor, [symbol, strategyName, exchangeName, frameName, backtest])
  );

  /**
   * Registers a custom IPersistRecentInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistRecentInstance constructor
   */
  public usePersistRecentAdapter(Ctor: TPersistRecentInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_RECENT_UTILS_METHOD_NAME_USE_PERSIST_RECENT_ADAPTER);
    this.PersistRecentInstanceCtor = Ctor;
    this.getStorage.clear();
  }

  /**
   * Reads the latest recent signal for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier (may be empty)
   * @param backtest - True for backtest mode, false for live mode
   * @returns Promise resolving to recent signal or null if none persisted
   */
  public readRecentData = async (
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    backtest: boolean,
  ): Promise<IPublicSignalRow | null> => {
    LOGGER_SERVICE.info(PERSIST_RECENT_UTILS_METHOD_NAME_READ_DATA);
    const key = this.createKey(symbol, strategyName, exchangeName, frameName, backtest);
    const isInitial = !this.getStorage.has(key);
    const instance = this.getStorage(symbol, strategyName, exchangeName, frameName, backtest);
    await instance.waitForInit(isInitial);
    return instance.readRecentData();
  };

  /**
   * Writes the latest recent signal for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param signalRow - Recent signal data to persist (already carries `signalRow.timestamp`)
   * @param symbol - Trading pair symbol
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier (may be empty)
   * @param backtest - True for backtest mode, false for live mode
   * @param when - Logical timestamp this signal belongs to (duplicates `signalRow.timestamp` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeRecentData = async (
    signalRow: IPublicSignalRow,
    symbol: string,
    strategyName: StrategyName,
    exchangeName: ExchangeName,
    frameName: FrameName,
    backtest: boolean,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_RECENT_UTILS_METHOD_NAME_WRITE_DATA);
    const key = this.createKey(symbol, strategyName, exchangeName, frameName, backtest);
    const isInitial = !this.getStorage.has(key);
    const instance = this.getStorage(symbol, strategyName, exchangeName, frameName, backtest);
    await instance.waitForInit(isInitial);
    return instance.writeRecentData(signalRow, when);
  };

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear(): void {
    LOGGER_SERVICE.log(PERSIST_RECENT_UTILS_METHOD_NAME_CLEAR);
    this.getStorage.clear();
  }

  /**
   * Switches to the default file-based PersistRecentInstance.
   */
  public useJson() {
    LOGGER_SERVICE.log(PERSIST_RECENT_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistRecentAdapter(PersistRecentInstance);
  }

  /**
   * Switches to PersistRecentDummyInstance (all operations are no-ops).
   */
  public useDummy() {
    LOGGER_SERVICE.log(PERSIST_RECENT_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistRecentAdapter(PersistRecentDummyInstance);
  }
}

/**
 * Global singleton instance of PersistRecentUtils.
 * Used by RecentPersistBacktestUtils/RecentPersistLiveUtils for recent signal persistence.
 */
export const PersistRecentAdapter = new PersistRecentUtils();

/**
 * Type for persisted state entry data.
 * Wraps an arbitrary JSON-serializable object with a unique id.
 */
export type StateData = {
  id: string;
  data: object;
  when: number;
};

/**
 * Per-context state persistence instance interface.
 * Scoped to a specific (signalId, bucketName) pair.
 *
 * Used by StatePersistInstance for crash-safe strategy state storage.
 * Custom adapters should implement this interface to override the default
 * file-based state behavior.
 */
export interface IPersistStateInstance {
  /**
   * Initialize storage for this state context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted state for this context.
   *
   * @returns Promise resolving to state data or null if none persisted
   */
  readStateData(): Promise<StateData | null>;

  /**
   * Write state for this context.
   *
   * @param data - State data to persist (already carries `data.when`)
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeStateData(data: StateData, when: Date): Promise<void>;

  /**
   * Release any resources held by this instance.
   * Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistStateInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses bucketName as entity ID within a per-signal PersistJsonBase
 * - dispose is a no-op (memo cache is managed by PersistStateUtils)
 *
 * @example
 * ```typescript
 * const instance = new PersistStateInstance("signal-1", "counter");
 * await instance.waitForInit(true);
 * await instance.writeStateData({ id: "counter", data: { count: 1 }, when: when.getTime() }, when);
 * const state = await instance.readStateData();
 * ```
 */
export class PersistStateInstance implements IPersistStateInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<StateData>;

  /**
   * Creates new state persistence instance.
   *
   * @param signalId - Signal identifier (folder name under state/)
   * @param bucketName - Bucket name (file name)
   */
  constructor(
    readonly signalId: string,
    readonly bucketName: string,
  ) {
    this._storage = new PersistJsonBase(bucketName, `./dump/state/${signalId}/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted state using `bucketName` as the entity key.
   *
   * @returns Promise resolving to state data or null if not found
   */
  async readStateData(): Promise<StateData | null> {
    if (await this._storage.hasValue(this.bucketName)) {
      return await this._storage.readValue(this.bucketName);
    }
    return null;
  }

  /**
   * Writes the state using `bucketName` as the entity key.
   *
   * @param data - State data to persist
   * @returns Promise that resolves when write is complete
   */
  async writeStateData(data: StateData, _when: Date): Promise<void> {
    await this._storage.writeValue(this.bucketName, data);
  }

  /**
   * No-op for the default file-based implementation.
   * Resource cleanup (memo cache invalidation) is handled by PersistStateUtils.dispose().
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistStateInstance implementation used by PersistStateUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistStateDummyInstance implements IPersistStateInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistStateInstanceCtor.
   */
  constructor(_signalId: string, _bucketName: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted state).
   * @returns Promise resolving to null
   */
  async readStateData(): Promise<StateData | null> { return null; }
  /**
   * No-op write (discards state).
   * @returns Promise that resolves immediately
   */
  async writeStateData(_data: StateData, _when: Date): Promise<void> { void 0; }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Constructor type for IPersistStateInstance.
 * Used by PersistStateUtils.usePersistStateAdapter() to register custom adapters.
 */
export type TPersistStateInstanceCtor = new (
  signalId: string,
  bucketName: string,
) => IPersistStateInstance;

/**
 * Utility class for managing state persistence.
 *
 * Features:
 * - Memoized storage instances per (signalId, bucketName) pair
 * - Custom adapter support
 * - Atomic read/write operations
 *
 * Storage layout: ./dump/state/<signalId>/<bucketName>.json
 *
 * Used by StatePersistInstance for crash-safe state persistence.
 */
export class PersistStateUtils {
  /**
   * Constructor used to create per-context state instances.
   * Replaceable via usePersistStateAdapter() / useJson() / useDummy().
   */
  private PersistStateInstanceCtor: TPersistStateInstanceCtor = PersistStateInstance;

  /**
   * Memoized factory creating one IPersistStateInstance per (signalId, bucketName) pair.
   */
  private getStateStorage = memoize(
    ([signalId, bucketName]: [string, string]): string =>
      `${signalId}:${bucketName}`,
    (signalId: string, bucketName: string): IPersistStateInstance =>
      Reflect.construct(this.PersistStateInstanceCtor, [signalId, bucketName])
  );

  /**
   * Registers a custom IPersistStateInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistStateInstance constructor
   */
  public usePersistStateAdapter(Ctor: TPersistStateInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_STATE_UTILS_METHOD_NAME_USE_PERSIST_STATE_ADAPTER);
    this.PersistStateInstanceCtor = Ctor;
    this.getStateStorage.clear();
  }

  /**
   * Initializes the state storage for the given context.
   * Skips initialization when `initial` is false (used to gate first-time setup).
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  public waitForInit = async (
    signalId: string,
    bucketName: string,
    initial: boolean
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_STATE_UTILS_METHOD_NAME_WAIT_FOR_INIT, { signalId, bucketName, initial });
    const key = `${signalId}:${bucketName}`;
    const isInitial = initial && !this.getStateStorage.has(key);
    const instance = this.getStateStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
  };

  /**
   * Reads persisted state for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @returns Promise resolving to state data or null if none persisted
   */
  public readStateData = async (
    signalId: string,
    bucketName: string
  ): Promise<StateData | null> => {
    LOGGER_SERVICE.info(PERSIST_STATE_UTILS_METHOD_NAME_READ_DATA, { signalId, bucketName });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getStateStorage.has(key);
    const instance = this.getStateStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    return instance.readStateData();
  };

  /**
   * Writes state for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param data - State data to persist (already carries `data.when`)
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeStateData = async (
    data: StateData,
    signalId: string,
    bucketName: string,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_STATE_UTILS_METHOD_NAME_WRITE_DATA, { signalId, bucketName });
    const key = `${signalId}:${bucketName}`;
    const isInitial = !this.getStateStorage.has(key);
    const instance = this.getStateStorage(signalId, bucketName);
    await instance.waitForInit(isInitial);
    return instance.writeStateData(data, when);
  };

  /**
   * Switches to PersistStateDummyInstance (all operations are no-ops).
   */
  public useDummy = () => {
    LOGGER_SERVICE.log(PERSIST_STATE_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistStateAdapter(PersistStateDummyInstance);
  }

  /**
   * Switches to the default file-based PersistStateInstance.
   */
  public useJson = () => {
    LOGGER_SERVICE.log(PERSIST_STATE_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistStateAdapter(PersistStateInstance);
  }

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear = () => {
    LOGGER_SERVICE.info(PERSIST_STATE_UTILS_METHOD_NAME_CLEAR);
    this.getStateStorage.clear();
  };

  /**
   * Drops the memoized instance for the given context.
   * Call when a signal is removed to clean up its associated storage entry.
   *
   * @param signalId - Signal identifier
   * @param bucketName - Bucket name
   */
  public dispose = (signalId: string, bucketName: string) => {
    LOGGER_SERVICE.info(PERSIST_STATE_UTILS_METHOD_NAME_DISPOSE);
    const key = `${signalId}:${bucketName}`;
    this.getStateStorage.clear(key);
  };
}

/**
 * Global singleton instance of PersistStateUtils.
 * Used by StatePersistInstance for crash-safe state persistence.
 */
export const PersistStateAdapter = new PersistStateUtils();

/**
 * Type for persisted budget entry data.
 * Wraps the whole budget record (initial capital + ordered journal) with a
 * unique id; `when` is the logical timestamp of the last write.
 */
export type BudgetData = {
  id: string;
  data: object;
  when: number;
};

/**
 * Record key of a budget: one record per strategy run
 * (strategyName, exchangeName, frameName, backtest) — shared by every symbol of
 * that run, never branched by signalId.
 */
export type BudgetRecordKey = {
  strategyName: string;
  exchangeName: string;
  frameName: string;
  backtest: boolean;
};

/**
 * Folder name of a budget record under ./dump/budget/.
 * Mirrors the memo key of PersistStateUtils (`signalId:bucketName`) with the
 * record key in place of the signal.
 */
const CREATE_BUDGET_RECORD_KEY_FN = ({ strategyName, exchangeName, frameName, backtest }: BudgetRecordKey): string =>
  `${strategyName}:${exchangeName}:${frameName}:${backtest ? "backtest" : "live"}`;

/**
 * Per-context budget persistence instance interface.
 * Scoped to a budget record key and a budget name (bucket inside the record).
 *
 * Used by BudgetPersistInstance for crash-safe budget journal storage.
 * Custom adapters should implement this interface to override the default
 * file-based budget behavior.
 */
export interface IPersistBudgetInstance {
  /**
   * Initialize storage for this budget context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read the persisted budget record for this context.
   *
   * @returns Promise resolving to budget data or null if none persisted
   */
  readBudgetData(): Promise<BudgetData | null>;

  /**
   * Write the budget record for this context.
   *
   * @param data - Budget data to persist (already carries `data.when`)
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeBudgetData(data: BudgetData, when: Date): Promise<void>;

  /**
   * Release any resources held by this instance.
   * Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistBudgetInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses the budget name as entity ID within a per-record PersistJsonBase
 * - dispose is a no-op (memo cache is managed by PersistBudgetUtils)
 *
 * Storage layout: ./dump/budget/<strategyName>:<exchangeName>:<frameName>:<backtest|live>/<name>.json
 * — no signalId anywhere in the path: the record is shared by every symbol of the run.
 */
export class PersistBudgetInstance implements IPersistBudgetInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<BudgetData>;

  /**
   * Creates new budget persistence instance.
   *
   * @param key - Budget record key (folder name under budget/)
   * @param name - Budget name (file name)
   */
  constructor(
    readonly key: BudgetRecordKey,
    readonly name: string,
  ) {
    this._storage = new PersistJsonBase(name, `./dump/budget/${CREATE_BUDGET_RECORD_KEY_FN(key)}/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted budget record using `name` as the entity key.
   *
   * @returns Promise resolving to budget data or null if not found
   */
  async readBudgetData(): Promise<BudgetData | null> {
    if (await this._storage.hasValue(this.name)) {
      return await this._storage.readValue(this.name);
    }
    return null;
  }

  /**
   * Writes the budget record using `name` as the entity key.
   *
   * @param data - Budget data to persist
   * @returns Promise that resolves when write is complete
   */
  async writeBudgetData(data: BudgetData, _when: Date): Promise<void> {
    await this._storage.writeValue(this.name, data);
  }

  /**
   * No-op for the default file-based implementation.
   * Resource cleanup (memo cache invalidation) is handled by PersistBudgetUtils.dispose().
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistBudgetInstance implementation used by PersistBudgetUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistBudgetDummyInstance implements IPersistBudgetInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistBudgetInstanceCtor.
   */
  constructor(_key: BudgetRecordKey, _name: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted budget).
   * @returns Promise resolving to null
   */
  async readBudgetData(): Promise<BudgetData | null> { return null; }
  /**
   * No-op write (discards the record).
   * @returns Promise that resolves immediately
   */
  async writeBudgetData(_data: BudgetData, _when: Date): Promise<void> { void 0; }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Constructor type for IPersistBudgetInstance.
 * Used by PersistBudgetUtils.usePersistBudgetAdapter() to register custom adapters.
 */
export type TPersistBudgetInstanceCtor = new (
  key: BudgetRecordKey,
  name: string,
) => IPersistBudgetInstance;

/**
 * Utility class for managing budget persistence.
 *
 * Features:
 * - Memoized storage instances per (record key, name) pair
 * - Custom adapter support
 * - Atomic read/write operations
 *
 * Storage layout: ./dump/budget/<strategyName>:<exchangeName>:<frameName>:<backtest|live>/<name>.json
 *
 * Used by BudgetPersistInstance for crash-safe budget journal persistence.
 */
export class PersistBudgetUtils {
  /**
   * Constructor used to create per-context budget instances.
   * Replaceable via usePersistBudgetAdapter() / useJson() / useDummy().
   */
  private PersistBudgetInstanceCtor: TPersistBudgetInstanceCtor = PersistBudgetInstance;

  /**
   * Memoized factory creating one IPersistBudgetInstance per (record key, name) pair.
   */
  private getBudgetStorage = memoize(
    ([key, name]: [BudgetRecordKey, string]): string =>
      `${CREATE_BUDGET_RECORD_KEY_FN(key)}:${name}`,
    (key: BudgetRecordKey, name: string): IPersistBudgetInstance =>
      Reflect.construct(this.PersistBudgetInstanceCtor, [key, name])
  );

  /**
   * Registers a custom IPersistBudgetInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistBudgetInstance constructor
   */
  public usePersistBudgetAdapter(Ctor: TPersistBudgetInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_BUDGET_UTILS_METHOD_NAME_USE_PERSIST_BUDGET_ADAPTER);
    this.PersistBudgetInstanceCtor = Ctor;
    this.getBudgetStorage.clear();
  }

  /**
   * Initializes the budget storage for the given context.
   * Skips initialization when `initial` is false (used to gate first-time setup).
   *
   * @param key - Budget record key
   * @param name - Budget name
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  public waitForInit = async (
    key: BudgetRecordKey,
    name: string,
    initial: boolean
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_BUDGET_UTILS_METHOD_NAME_WAIT_FOR_INIT, { key, name, initial });
    const memoKey = `${CREATE_BUDGET_RECORD_KEY_FN(key)}:${name}`;
    const isInitial = initial && !this.getBudgetStorage.has(memoKey);
    const instance = this.getBudgetStorage(key, name);
    await instance.waitForInit(isInitial);
  };

  /**
   * Reads the persisted budget record for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param key - Budget record key
   * @param name - Budget name
   * @returns Promise resolving to budget data or null if none persisted
   */
  public readBudgetData = async (
    key: BudgetRecordKey,
    name: string
  ): Promise<BudgetData | null> => {
    LOGGER_SERVICE.info(PERSIST_BUDGET_UTILS_METHOD_NAME_READ_DATA, { key, name });
    const memoKey = `${CREATE_BUDGET_RECORD_KEY_FN(key)}:${name}`;
    const isInitial = !this.getBudgetStorage.has(memoKey);
    const instance = this.getBudgetStorage(key, name);
    await instance.waitForInit(isInitial);
    return instance.readBudgetData();
  };

  /**
   * Writes the budget record for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param data - Budget data to persist (already carries `data.when`)
   * @param key - Budget record key
   * @param name - Budget name
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeBudgetData = async (
    data: BudgetData,
    key: BudgetRecordKey,
    name: string,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_BUDGET_UTILS_METHOD_NAME_WRITE_DATA, { key, name });
    const memoKey = `${CREATE_BUDGET_RECORD_KEY_FN(key)}:${name}`;
    const isInitial = !this.getBudgetStorage.has(memoKey);
    const instance = this.getBudgetStorage(key, name);
    await instance.waitForInit(isInitial);
    return instance.writeBudgetData(data, when);
  };

  /**
   * Switches to PersistBudgetDummyInstance (all operations are no-ops).
   */
  public useDummy = () => {
    LOGGER_SERVICE.log(PERSIST_BUDGET_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistBudgetAdapter(PersistBudgetDummyInstance);
  }

  /**
   * Switches to the default file-based PersistBudgetInstance.
   */
  public useJson = () => {
    LOGGER_SERVICE.log(PERSIST_BUDGET_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistBudgetAdapter(PersistBudgetInstance);
  }

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear = () => {
    LOGGER_SERVICE.info(PERSIST_BUDGET_UTILS_METHOD_NAME_CLEAR);
    this.getBudgetStorage.clear();
  };

  /**
   * Drops the memoized instance for the given context.
   * Call when a budget record is cleared to clean up its associated storage entry.
   *
   * @param key - Budget record key
   * @param name - Budget name
   */
  public dispose = (key: BudgetRecordKey, name: string) => {
    LOGGER_SERVICE.info(PERSIST_BUDGET_UTILS_METHOD_NAME_DISPOSE);
    const memoKey = `${CREATE_BUDGET_RECORD_KEY_FN(key)}:${name}`;
    this.getBudgetStorage.clear(memoKey);
  };
}

/**
 * Global singleton instance of PersistBudgetUtils.
 * Used by BudgetPersistInstance for crash-safe budget journal persistence.
 */
export const PersistBudgetAdapter = new PersistBudgetUtils();

/**
 * Type for persisted dictionary entry data.
 * Wraps the whole dictionary as a single snapshot: `data` maps entry keys to
 * `{ value, when }` records (per-entry look-ahead timestamps), the top-level
 * `when` is the timestamp of the last write.
 */
export type DictionaryData = {
  id: string;
  data: Record<string, { value: unknown; when: number }>;
  when: number;
};

/**
 * Per-context dictionary persistence instance interface.
 * Scoped to a specific (signalId, dictionaryName) pair.
 *
 * Used by DictionaryPersistInstance for crash-safe per-signal dictionary storage.
 * Custom adapters should implement this interface to override the default
 * file-based dictionary behavior.
 */
export interface IPersistDictionaryInstance {
  /**
   * Initialize storage for this dictionary context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted dictionary snapshot for this context.
   *
   * @returns Promise resolving to dictionary data or null if none persisted
   */
  readDictionaryData(): Promise<DictionaryData | null>;

  /**
   * Write dictionary snapshot for this context.
   *
   * @param data - Dictionary data to persist (already carries `data.when`)
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeDictionaryData(data: DictionaryData, when: Date): Promise<void>;

  /**
   * Release any resources held by this instance.
   * Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistDictionaryInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses dictionaryName as entity ID within a per-signal PersistJsonBase
 * - dispose is a no-op (memo cache is managed by PersistDictionaryUtils)
 *
 * @example
 * ```typescript
 * const instance = new PersistDictionaryInstance("signal-1", "llm");
 * await instance.waitForInit(true);
 * await instance.writeDictionaryData({ id: "signal-1_llm", data: {}, when: when.getTime() }, when);
 * const dictionary = await instance.readDictionaryData();
 * ```
 */
export class PersistDictionaryInstance implements IPersistDictionaryInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<DictionaryData>;

  /**
   * Creates new dictionary persistence instance.
   *
   * @param signalId - Signal identifier (folder name under dictionary/)
   * @param dictionaryName - Dictionary name (file name)
   */
  constructor(
    readonly signalId: string,
    readonly dictionaryName: string,
  ) {
    this._storage = new PersistJsonBase(dictionaryName, `./dump/dictionary/${signalId}/`);
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted dictionary using `dictionaryName` as the entity key.
   *
   * @returns Promise resolving to dictionary data or null if not found
   */
  async readDictionaryData(): Promise<DictionaryData | null> {
    if (await this._storage.hasValue(this.dictionaryName)) {
      return await this._storage.readValue(this.dictionaryName);
    }
    return null;
  }

  /**
   * Writes the dictionary using `dictionaryName` as the entity key.
   *
   * @param data - Dictionary data to persist
   * @returns Promise that resolves when write is complete
   */
  async writeDictionaryData(data: DictionaryData, _when: Date): Promise<void> {
    await this._storage.writeValue(this.dictionaryName, data);
  }

  /**
   * No-op for the default file-based implementation.
   * Resource cleanup (memo cache invalidation) is handled by PersistDictionaryUtils.dispose().
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistDictionaryInstance implementation used by PersistDictionaryUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistDictionaryDummyInstance implements IPersistDictionaryInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistDictionaryInstanceCtor.
   */
  constructor(_signalId: string, _dictionaryName: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted dictionary).
   * @returns Promise resolving to null
   */
  async readDictionaryData(): Promise<DictionaryData | null> { return null; }
  /**
   * No-op write (discards the dictionary).
   * @returns Promise that resolves immediately
   */
  async writeDictionaryData(_data: DictionaryData, _when: Date): Promise<void> { void 0; }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Constructor type for IPersistDictionaryInstance.
 * Used by PersistDictionaryUtils.usePersistDictionaryAdapter() to register custom adapters.
 */
export type TPersistDictionaryInstanceCtor = new (
  signalId: string,
  dictionaryName: string,
) => IPersistDictionaryInstance;

/**
 * Utility class for managing dictionary persistence.
 *
 * Features:
 * - Memoized storage instances per (signalId, dictionaryName) pair
 * - Custom adapter support
 * - Atomic read/write operations
 *
 * Storage layout: ./dump/dictionary/<signalId>/<dictionaryName>.json
 *
 * Used by DictionaryPersistInstance for crash-safe dictionary persistence.
 */
export class PersistDictionaryUtils {
  /**
   * Constructor used to create per-context dictionary instances.
   * Replaceable via usePersistDictionaryAdapter() / useJson() / useDummy().
   */
  private PersistDictionaryInstanceCtor: TPersistDictionaryInstanceCtor = PersistDictionaryInstance;

  /**
   * Memoized factory creating one IPersistDictionaryInstance per (signalId, dictionaryName) pair.
   */
  private getDictionaryStorage = memoize(
    ([signalId, dictionaryName]: [string, string]): string =>
      `${signalId}:${dictionaryName}`,
    (signalId: string, dictionaryName: string): IPersistDictionaryInstance =>
      Reflect.construct(this.PersistDictionaryInstanceCtor, [signalId, dictionaryName])
  );

  /**
   * Registers a custom IPersistDictionaryInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistDictionaryInstance constructor
   */
  public usePersistDictionaryAdapter(Ctor: TPersistDictionaryInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_DICTIONARY_UTILS_METHOD_NAME_USE_PERSIST_DICTIONARY_ADAPTER);
    this.PersistDictionaryInstanceCtor = Ctor;
    this.getDictionaryStorage.clear();
  }

  /**
   * Initializes the dictionary storage for the given context.
   * Skips initialization when `initial` is false (used to gate first-time setup).
   *
   * @param signalId - Signal identifier
   * @param dictionaryName - Dictionary name
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  public waitForInit = async (
    signalId: string,
    dictionaryName: string,
    initial: boolean
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_DICTIONARY_UTILS_METHOD_NAME_WAIT_FOR_INIT, { signalId, dictionaryName, initial });
    const key = `${signalId}:${dictionaryName}`;
    const isInitial = initial && !this.getDictionaryStorage.has(key);
    const instance = this.getDictionaryStorage(signalId, dictionaryName);
    await instance.waitForInit(isInitial);
  };

  /**
   * Reads persisted dictionary snapshot for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param signalId - Signal identifier
   * @param dictionaryName - Dictionary name
   * @returns Promise resolving to dictionary data or null if none persisted
   */
  public readDictionaryData = async (
    signalId: string,
    dictionaryName: string
  ): Promise<DictionaryData | null> => {
    LOGGER_SERVICE.info(PERSIST_DICTIONARY_UTILS_METHOD_NAME_READ_DATA, { signalId, dictionaryName });
    const key = `${signalId}:${dictionaryName}`;
    const isInitial = !this.getDictionaryStorage.has(key);
    const instance = this.getDictionaryStorage(signalId, dictionaryName);
    await instance.waitForInit(isInitial);
    return instance.readDictionaryData();
  };

  /**
   * Writes dictionary snapshot for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param data - Dictionary data to persist (already carries `data.when`)
   * @param signalId - Signal identifier
   * @param dictionaryName - Dictionary name
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeDictionaryData = async (
    data: DictionaryData,
    signalId: string,
    dictionaryName: string,
    when: Date,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_DICTIONARY_UTILS_METHOD_NAME_WRITE_DATA, { signalId, dictionaryName });
    const key = `${signalId}:${dictionaryName}`;
    const isInitial = !this.getDictionaryStorage.has(key);
    const instance = this.getDictionaryStorage(signalId, dictionaryName);
    await instance.waitForInit(isInitial);
    return instance.writeDictionaryData(data, when);
  };

  /**
   * Switches to PersistDictionaryDummyInstance (all operations are no-ops).
   */
  public useDummy = () => {
    LOGGER_SERVICE.log(PERSIST_DICTIONARY_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistDictionaryAdapter(PersistDictionaryDummyInstance);
  }

  /**
   * Switches to the default file-based PersistDictionaryInstance.
   */
  public useJson = () => {
    LOGGER_SERVICE.log(PERSIST_DICTIONARY_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistDictionaryAdapter(PersistDictionaryInstance);
  }

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear = () => {
    LOGGER_SERVICE.info(PERSIST_DICTIONARY_UTILS_METHOD_NAME_CLEAR);
    this.getDictionaryStorage.clear();
  };

  /**
   * Drops the memoized instance for the given context.
   * Call when a signal is removed to clean up its associated storage entry.
   *
   * @param signalId - Signal identifier
   * @param dictionaryName - Dictionary name
   */
  public dispose = (signalId: string, dictionaryName: string) => {
    LOGGER_SERVICE.info(PERSIST_DICTIONARY_UTILS_METHOD_NAME_DISPOSE);
    const key = `${signalId}:${dictionaryName}`;
    this.getDictionaryStorage.clear(key);
  };
}

/**
 * Global singleton instance of PersistDictionaryUtils.
 * Used by DictionaryPersistInstance for crash-safe dictionary persistence.
 */
export const PersistDictionaryAdapter = new PersistDictionaryUtils();

/**
 * Session data structure for session persistence.
 * Each session is identified by a unique id and contains an arbitrary JSON-serializable data object.
 */
export type SessionData = {
  id: string;
  data: object | null;
  when: number;
};

/**
 * Per-context session persistence instance interface.
 * Scoped to a specific (strategyName, exchangeName, frameName, symbol, backtest) tuple.
 *
 * Used by SessionPersistInstance for crash-safe session storage.
 * Custom adapters should implement this interface to override the default
 * file-based session behavior.
 */
export interface IPersistSessionInstance {
  /**
   * Initialize storage for this session context.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  waitForInit(initial: boolean): Promise<void>;

  /**
   * Read persisted session data for this context.
   *
   * @returns Promise resolving to session data or null if none persisted
   */
  readSessionData(): Promise<SessionData | null>;

  /**
   * Write session data for this context.
   *
   * @param data - Session data to persist (already carries `data.when`)
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  writeSessionData(data: SessionData, when: Date): Promise<void>;

  /**
   * Release any resources held by this instance.
   * Default implementations may treat this as a no-op.
   */
  dispose(): void;
}

/**
 * Default file-based implementation of IPersistSessionInstance.
 *
 * Features:
 * - Wraps PersistJsonBase for atomic JSON writes
 * - Uses frameName as the PersistJsonBase entity directory under
 *   ./dump/session/<strategyName>/<exchangeName>/ and `<symbol>_<backtest|live>`
 *   as the entity ID inside it
 * - dispose is a no-op (memo cache is managed by PersistSessionUtils)
 *
 * @example
 * ```typescript
 * const instance = new PersistSessionInstance("my-strategy", "binance", "frame-1", "BTCUSDT", false);
 * await instance.waitForInit(true);
 * await instance.writeSessionData({ id: "frame-1", data: { session: "state" }, when: when.getTime() }, when);
 * const session = await instance.readSessionData();
 * ```
 */
export class PersistSessionInstance implements IPersistSessionInstance {
  /** Underlying file-based storage scoped to this context */
  private readonly _storage: IPersistJsonBase<SessionData>;

  /**
   * Entity key inside the per-strategy/exchange/frame storage directory.
   * Includes the symbol and backtest flag: without them two symbols running
   * the same strategy would clobber one shared record and restore each
   * other's session state after a restart.
   */
  private readonly _entityId: string;

  /**
   * Creates new session persistence instance.
   *
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier (storage subdirectory)
   * @param symbol - Trading pair symbol (part of the entity key)
   * @param backtest - Whether the session belongs to a backtest run (part of the entity key)
   */
  constructor(
    readonly strategyName: string,
    readonly exchangeName: string,
    readonly frameName: string,
    readonly symbol: string,
    readonly backtest: boolean,
  ) {
    this._storage = new PersistJsonBase(
      frameName,
      `./dump/session/${strategyName}/${exchangeName}/`
    );
    this._entityId = `${symbol}_${backtest ? "backtest" : "live"}`;
  }

  /**
   * Initializes the underlying PersistJsonBase storage.
   *
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  async waitForInit(initial: boolean): Promise<void> {
    await this._storage.waitForInit(initial);
  }

  /**
   * Reads the persisted session data using the per-symbol entity key.
   *
   * @returns Promise resolving to session data or null if not found
   */
  async readSessionData(): Promise<SessionData | null> {
    if (await this._storage.hasValue(this._entityId)) {
      return await this._storage.readValue(this._entityId);
    }
    return null;
  }

  /**
   * Writes the session data using the per-symbol entity key.
   *
   * @param data - Session data to persist
   * @returns Promise that resolves when write is complete
   */
  async writeSessionData(data: SessionData, _when: Date): Promise<void> {
    await this._storage.writeValue(this._entityId, data);
  }

  /**
   * No-op for the default file-based implementation.
   * Resource cleanup (memo cache invalidation) is handled by PersistSessionUtils.dispose().
   */
  dispose(): void { void 0; }
}

/**
 * No-op IPersistSessionInstance implementation used by PersistSessionUtils.useDummy().
 * All reads return null, all writes are discarded.
 */
class PersistSessionDummyInstance implements IPersistSessionInstance {
  /**
   * No-op constructor.
   * Context arguments are accepted to satisfy TPersistSessionInstanceCtor.
   */
  constructor(_strategyName: string, _exchangeName: string, _frameName: string) {}
  /**
   * No-op initialization.
   * @returns Promise that resolves immediately
   */
  async waitForInit(_initial: boolean): Promise<void> { void 0; }
  /**
   * Always returns null (no persisted session).
   * @returns Promise resolving to null
   */
  async readSessionData(): Promise<SessionData | null> { return null; }
  /**
   * No-op write (discards session data).
   * @returns Promise that resolves immediately
   */
  async writeSessionData(_data: SessionData, _when: Date): Promise<void> { void 0; }
  /**
   * No-op dispose.
   */
  dispose(): void { void 0; }
}

/**
 * Constructor type for IPersistSessionInstance.
 * Used by PersistSessionUtils.usePersistSessionAdapter() to register custom adapters.
 */
export type TPersistSessionInstanceCtor = new (
  strategyName: string,
  exchangeName: string,
  frameName: string,
  symbol: string,
  backtest: boolean,
) => IPersistSessionInstance;

/**
 * Utility class for managing session persistence.
 *
 * Features:
 * - Memoized storage instances per (strategyName, exchangeName, frameName, symbol, backtest) key
 * - Custom adapter support
 * - Atomic read/write operations
 *
 * Storage layout: ./dump/session/<strategyName>/<exchangeName>/<frameName>/<symbol>_<backtest|live>.json
 *
 * Used by SessionPersistInstance for crash-safe session persistence.
 */
export class PersistSessionUtils {
  /**
   * Constructor used to create per-context session instances.
   * Replaceable via usePersistSessionAdapter() / useJson() / useDummy().
   */
  private PersistSessionInstanceCtor: TPersistSessionInstanceCtor = PersistSessionInstance;

  /**
   * Memoized factory creating one IPersistSessionInstance per
   * (strategyName, exchangeName, frameName, symbol, backtest) tuple.
   */
  private getSessionStorage = memoize(
    ([strategyName, exchangeName, frameName, symbol, backtest]: [string, string, string, string, boolean]): string =>
      PersistSessionUtils.GET_KEY_FN(strategyName, exchangeName, frameName, symbol, backtest),
    (strategyName: string, exchangeName: string, frameName: string, symbol: string, backtest: boolean): IPersistSessionInstance =>
      Reflect.construct(this.PersistSessionInstanceCtor, [strategyName, exchangeName, frameName, symbol, backtest])
  );

  /**
   * Builds the memoization key for the given context.
   * Kept in sync with the getSessionStorage key function.
   */
  private static GET_KEY_FN = (
    strategyName: string,
    exchangeName: string,
    frameName: string,
    symbol: string,
    backtest: boolean,
  ): string => `${strategyName}:${exchangeName}:${frameName}:${symbol}:${backtest ? "backtest" : "live"}`;

  /**
   * Registers a custom IPersistSessionInstance constructor.
   * Clears the memoization cache so subsequent calls use the new adapter.
   *
   * @param Ctor - Custom IPersistSessionInstance constructor
   */
  public usePersistSessionAdapter(Ctor: TPersistSessionInstanceCtor): void {
    LOGGER_SERVICE.info(PERSIST_SESSION_UTILS_METHOD_NAME_USE_PERSIST_SESSION_ADAPTER);
    this.PersistSessionInstanceCtor = Ctor;
    this.getSessionStorage.clear();
  }

  /**
   * Initializes the session storage for the given context.
   * Skips initialization when `initial` is false (used to gate first-time setup).
   *
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier
   * @param initial - Whether this is the first initialization
   * @returns Promise that resolves when initialization is complete
   */
  public waitForInit = async (
    strategyName: string,
    exchangeName: string,
    frameName: string,
    initial: boolean,
    symbol: string,
    backtest: boolean,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_SESSION_UTILS_METHOD_NAME_WAIT_FOR_INIT, { strategyName, exchangeName, frameName, initial, symbol, backtest });
    const key = PersistSessionUtils.GET_KEY_FN(strategyName, exchangeName, frameName, symbol, backtest);
    const isInitial = initial && !this.getSessionStorage.has(key);
    const instance = this.getSessionStorage(strategyName, exchangeName, frameName, symbol, backtest);
    await instance.waitForInit(isInitial);
  };

  /**
   * Reads persisted session data for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier
   * @returns Promise resolving to session data or null if none persisted
   */
  public readSessionData = async (
    strategyName: string,
    exchangeName: string,
    frameName: string,
    symbol: string,
    backtest: boolean,
  ): Promise<SessionData | null> => {
    LOGGER_SERVICE.info(PERSIST_SESSION_UTILS_METHOD_NAME_READ_DATA, { strategyName, exchangeName, frameName, symbol, backtest });
    const key = PersistSessionUtils.GET_KEY_FN(strategyName, exchangeName, frameName, symbol, backtest);
    const isInitial = !this.getSessionStorage.has(key);
    const instance = this.getSessionStorage(strategyName, exchangeName, frameName, symbol, backtest);
    await instance.waitForInit(isInitial);
    return instance.readSessionData();
  };

  /**
   * Writes session data for the given context.
   * Lazily initializes the instance on first access.
   *
   * @param data - Session data to persist (already carries `data.when`)
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier
   * @param when - Logical timestamp this value belongs to (duplicates `data.when` for API consistency)
   * @returns Promise that resolves when write is complete
   */
  public writeSessionData = async (
    data: SessionData,
    strategyName: string,
    exchangeName: string,
    frameName: string,
    when: Date,
    symbol: string,
    backtest: boolean,
  ): Promise<void> => {
    LOGGER_SERVICE.info(PERSIST_SESSION_UTILS_METHOD_NAME_WRITE_DATA, { strategyName, exchangeName, frameName, symbol, backtest });
    const key = PersistSessionUtils.GET_KEY_FN(strategyName, exchangeName, frameName, symbol, backtest);
    const isInitial = !this.getSessionStorage.has(key);
    const instance = this.getSessionStorage(strategyName, exchangeName, frameName, symbol, backtest);
    await instance.waitForInit(isInitial);
    return instance.writeSessionData(data, when);
  };

  /**
   * Switches to PersistSessionDummyInstance (all operations are no-ops).
   */
  public useDummy = () => {
    LOGGER_SERVICE.log(PERSIST_SESSION_UTILS_METHOD_NAME_USE_DUMMY);
    this.usePersistSessionAdapter(PersistSessionDummyInstance);
  };

  /**
   * Switches to the default file-based PersistSessionInstance.
   */
  public useJson = () => {
    LOGGER_SERVICE.log(PERSIST_SESSION_UTILS_METHOD_NAME_USE_JSON);
    this.usePersistSessionAdapter(PersistSessionInstance);
  }

  /**
   * Clears the memoized instance cache.
   * Call when process.cwd() changes between strategy iterations.
   */
  public clear = () => {
    LOGGER_SERVICE.info(PERSIST_SESSION_UTILS_METHOD_NAME_CLEAR);
    this.getSessionStorage.clear();
  };

  /**
   * Drops the memoized instance for the given context.
   * Call when a session is removed to clean up its associated storage entry.
   *
   * @param strategyName - Strategy identifier
   * @param exchangeName - Exchange identifier
   * @param frameName - Frame identifier
   */
  public dispose = (strategyName: string, exchangeName: string, frameName: string, symbol: string, backtest: boolean) => {
    LOGGER_SERVICE.info(PERSIST_SESSION_UTILS_METHOD_NAME_DISPOSE);
    const key = PersistSessionUtils.GET_KEY_FN(strategyName, exchangeName, frameName, symbol, backtest);
    this.getSessionStorage.clear(key);
  };
}

/**
 * Global singleton instance of PersistSessionUtils.
 * Used by SessionPersistInstance for crash-safe session persistence.
 */
export const PersistSessionAdapter = new PersistSessionUtils();

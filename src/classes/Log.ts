import * as fs from "fs/promises";
import { createReadStream, createWriteStream, WriteStream } from "fs";
import { join } from "path";
import { randomString, singleshot, timeout, TIMEOUT_SYMBOL, getErrorMessage } from "functools-kit";
import { IAgentLogger, ILogEntry, ILogger } from "../interfaces/Logger.interface";
import { PersistLogAdapter } from "./Persist";
import backtest, { ExecutionContextService, MethodContextService } from "../lib";
import { GLOBAL_CONFIG } from "../config/params";
import { exitEmitter, shutdownEmitter } from "../config/emitters";
import { getContextTimestamp } from "../helpers/getContextTimestamp";
import { alignToInterval } from "../utils/alignToInterval";

const LOG_PERSIST_METHOD_NAME_WAIT_FOR_INIT = "LogPersistUtils.waitForInit";
const LOG_PERSIST_METHOD_NAME_LOG = "LogPersistUtils.log";
const LOG_PERSIST_METHOD_NAME_DEBUG = "LogPersistUtils.debug";
const LOG_PERSIST_METHOD_NAME_INFO = "LogPersistUtils.info";
const LOG_PERSIST_METHOD_NAME_WARN = "LogPersistUtils.warn";
const LOG_PERSIST_METHOD_NAME_AGENT = "LogPersistUtils.agent";
const LOG_PERSIST_METHOD_NAME_GET_LIST = "LogPersistUtils.getList";

const LOG_MEMORY_METHOD_NAME_LOG = "LogMemoryUtils.log";
const LOG_MEMORY_METHOD_NAME_DEBUG = "LogMemoryUtils.debug";
const LOG_MEMORY_METHOD_NAME_INFO = "LogMemoryUtils.info";
const LOG_MEMORY_METHOD_NAME_WARN = "LogMemoryUtils.warn";
const LOG_MEMORY_METHOD_NAME_AGENT = "LogMemoryUtils.agent";
const LOG_MEMORY_METHOD_NAME_GET_LIST = "LogMemoryUtils.getList";

const LOG_ADAPTER_METHOD_NAME_USE_LOGGER = "LogAdapter.useLogger";
const LOG_ADAPTER_METHOD_NAME_USE_PERSIST = "LogAdapter.usePersist";
const LOG_ADAPTER_METHOD_NAME_USE_MEMORY = "LogAdapter.useMemory";
const LOG_ADAPTER_METHOD_NAME_USE_DUMMY = "LogAdapter.useDummy";
const LOG_ADAPTER_METHOD_NAME_USE_JSONL = "LogAdapter.useJsonl";
const LOG_ADAPTER_METHOD_NAME_CLEAR = "LogAdapter.clear";
const LOG_ADAPTER_METHOD_NAME_DISPOSE_INSTANCE = "LogAdapter.disposeInstance";

const LOG_JSONL_METHOD_NAME_LOG = "LogJsonlUtils.log";
const LOG_JSONL_METHOD_NAME_DEBUG = "LogJsonlUtils.debug";
const LOG_JSONL_METHOD_NAME_INFO = "LogJsonlUtils.info";
const LOG_JSONL_METHOD_NAME_WARN = "LogJsonlUtils.warn";
const LOG_JSONL_METHOD_NAME_AGENT = "LogJsonlUtils.agent";
const LOG_JSONL_METHOD_NAME_GET_LIST = "LogJsonlUtils.getList";

const WAIT_FOR_INIT_SYMBOL = Symbol("wait-for-init");
const WRITE_SAFE_SYMBOL = Symbol("write-safe");

/**
 * Backtest execution time retrieval function.
 * Returns the 'when' priority from the execution context if available, otherwise returns the current time.
 * This allows log entries to be priorityed according to the backtest timeline rather than real-world time, improving log relevance and user experience during backtest analysis.
 */
const GET_DATE_FN = () => {
  if (ExecutionContextService.hasContext()) {
    return new Date(backtest.executionContextService.context.when);
  }
  return alignToInterval(new Date(), "1m");
};

/**
 * Method context retrieval function.
 * Returns the current method context from MethodContextService if available, otherwise returns null.
 * This allows log entries to include contextual information about the strategy, exchange, and frame associated with the log event, enhancing the ability to trace and analyze logs in relation to specific execution contexts within the backtest framework.
 */
const GET_METHOD_CONTEXT_FN = () => {
  if (MethodContextService.hasContext()) {
    return backtest.methodContextService.context;
  }
  return null;
}

/**
 * Execution context retrieval function.
 * Returns the current execution context from ExecutionContextService if available, otherwise returns null.
 * This allows log entries to include contextual information about the symbol, priority, and backtest mode associated with the log event, providing additional insights into the execution environment when analyzing logs.
 */
const GET_EXECUTION_CONTEXT_FN = () => {
  if (ExecutionContextService.hasContext()) {
    return backtest.executionContextService.context;
  }
  return null;
}

/**
 * Extended logger interface with log history access.
 * Combines the framework severity levels ({@link ILogger}) with the AI agent channel ({@link IAgentLogger}).
 */
export interface ILog extends ILogger, IAgentLogger {
  /**
   * Returns all stored log entries.
   * @returns Array of all log entries
   */
  getList(): Promise<ILogEntry[]>;

  /**
   * Releases resources held by the adapter (open file handles, streams).
   * Called by LogAdapter when the active adapter is replaced or cleared and
   * on shutdown. In-memory adapters implement it as a no-op.
   */
  dispose(): void;
}

/**
 * Calls `dispose()` on the active log utils. `TLogCtor` is `Partial<ILog>`,
 * so a custom adapter registered through `useLogger` may omit any method,
 * including this one; the call is guarded for that reason only.
 */
const DISPOSE_LOG_FN = (instance: Partial<ILog> | null): void => {
  if (!instance || typeof instance.dispose !== "function") {
    return;
  }
  try {
    instance.dispose();
  } catch (error) {
    console.error(
      `backtest-kit LogAdapter dispose failed error=${getErrorMessage(error)}`
    );
  }
};

/**
 * Constructor type for log adapters.
 * Used for custom log implementations.
 */
export type TLogCtor = new () => Partial<ILog>;

/**
 * Persistent log adapter.
 *
 * Features:
 * - Persists log entries to disk using PersistLogAdapter
 * - Lazy initialization with singleshot pattern
 * - Maintains up to CC_MAX_LOG_LINES most recent entries
 * - Each entry stored individually keyed by its id
 *
 * Use this adapter (default) for log persistence across sessions.
 */
export class LogPersistUtils implements ILog {
  /** Array of log entries */
  private _entries: ILogEntry[] = [];

  /**
   * Singleshot initialization function that loads entries from disk.
   * Protected by singleshot to ensure one-time execution.
   */
  private waitForInit = singleshot(async () => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_WAIT_FOR_INIT);
    const list = await PersistLogAdapter.readLogData();
    list.sort((a, b) => a.priority - b.priority);
    this._entries = list.slice(-GLOBAL_CONFIG.CC_MAX_LOG_LINES);
  });

  /**
   * Removes oldest entries if limit is exceeded.
   */
  private _enforceLimit(): void {
    if (this._entries.length > GLOBAL_CONFIG.CC_MAX_LOG_LINES) {
      this._entries.splice(
        0,
        this._entries.length - GLOBAL_CONFIG.CC_MAX_LOG_LINES,
      );
    }
  }

  /**
   * Logs a general-purpose message.
   * Persists entry to disk after appending.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public log = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_LOG, { topic });
    await this.waitForInit();
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "log",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
    await PersistLogAdapter.writeLogData(this._entries);
  };

  /**
   * Logs a debug-level message.
   * Persists entry to disk after appending.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public debug = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_DEBUG, { topic });
    await this.waitForInit();
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "debug",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
    await PersistLogAdapter.writeLogData(this._entries);
  };

  /**
   * Logs an info-level message.
   * Persists entry to disk after appending.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public info = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_INFO, { topic });
    await this.waitForInit();
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "info",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
    await PersistLogAdapter.writeLogData(this._entries);
  };

  /**
   * Logs a warning-level message.
   * Persists entry to disk after appending.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public warn = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_WARN, { topic });
    await this.waitForInit();
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "warn",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
    await PersistLogAdapter.writeLogData(this._entries);
  };

  /**
   * Logs an AI agent message.
   * Persists entry to disk after appending.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public agent = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_AGENT, { topic });
    await this.waitForInit();
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "agent",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
    await PersistLogAdapter.writeLogData(this._entries);
  };

  /**
   * Lists all stored log entries.
   * @returns Array of all log entries
   */
  public getList = async (): Promise<ILogEntry[]> => {
    backtest.loggerService.info(LOG_PERSIST_METHOD_NAME_GET_LIST);
    await this.waitForInit();
    return [...this._entries];
  };

  /**
   * No-op: the persist backend is owned by PersistLogAdapter, which closes
   * its own handles on `clear()` and on shutdown.
   */
  public dispose = (): void => {
    void 0;
  };
}

/**
 * In-memory log adapter.
 *
 * Features:
 * - Stores log entries in memory only (no persistence)
 * - Maintains up to CC_MAX_LOG_LINES most recent entries
 * - Data is lost when application restarts
 * - Handles all log levels (log, debug, info, warn, agent)
 *
 * Use this adapter for testing or when persistence is not required.
 */
export class LogMemoryUtils implements ILog {
  /** Array of log entries */
  private _entries: ILogEntry[] = [];

  /**
   * Removes oldest entries if limit is exceeded.
   */
  private _enforceLimit(): void {
    if (this._entries.length > GLOBAL_CONFIG.CC_MAX_LOG_LINES) {
      this._entries.splice(
        0,
        this._entries.length - GLOBAL_CONFIG.CC_MAX_LOG_LINES,
      );
    }
  }

  /**
   * Logs a general-purpose message.
   * Appends entry to in-memory array.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public log = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_MEMORY_METHOD_NAME_LOG, { topic });
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "log",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
  };

  /**
   * Logs a debug-level message.
   * Appends entry to in-memory array.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public debug = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_MEMORY_METHOD_NAME_DEBUG, { topic });
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "debug",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
  };

  /**
   * Logs an info-level message.
   * Appends entry to in-memory array.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public info = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_MEMORY_METHOD_NAME_INFO, { topic });
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "info",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
  };

  /**
   * Logs a warning-level message.
   * Appends entry to in-memory array.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public warn = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_MEMORY_METHOD_NAME_WARN, { topic });
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "warn",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
  };

  /**
   * Logs an AI agent message.
   * Appends entry to in-memory array.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public agent = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_MEMORY_METHOD_NAME_AGENT, { topic });
    const date = GET_DATE_FN();
    this._entries.push({
      id: randomString(),
      type: "agent",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
    this._enforceLimit();
  };

  /**
   * Lists all stored log entries.
   * @returns Array of all log entries
   */
  public getList = async (): Promise<ILogEntry[]> => {
    backtest.loggerService.info(LOG_MEMORY_METHOD_NAME_GET_LIST);
    return [...this._entries];
  };

  /**
   * No-op: nothing is held outside the in-memory array.
   */
  public dispose = (): void => {
    void 0;
  };
}

/** Chunk size of the restore scan: 1 MiB keeps the syscall count low on long-lived journals */
const LOG_JSONL_READ_HIGH_WATER_MARK = 1024 * 1024;

/** ASCII code of the line feed that terminates every JSONL record */
const LOG_JSONL_NEWLINE_BYTE = 0x0a;

/**
 * Resolves when the stream can take more data again, or when it was ended or
 * closed meanwhile: a stream that is ending never emits "drain", and a writer
 * parked on it would otherwise sit there until its timeout.
 */
const LOG_JSONL_WAIT_FOR_DRAIN_FN = (stream: WriteStream): Promise<void> =>
  new Promise<void>((resolve) => {
    const done = () => {
      stream.off("drain", done);
      stream.off("finish", done);
      stream.off("close", done);
      resolve();
    };
    stream.once("drain", done);
    stream.once("finish", done);
    stream.once("close", done);
  });

/**
 * Streams the log journal once and keeps only the newest `limit` parsed entries
 * in a ring buffer: memory stays O(limit) however long the file is. Lines are
 * split on the raw line-feed byte, so `consumed` is the exact byte count of
 * COMPLETE lines; the caller compares it with the file size to detect an
 * unterminated tail left by a crash mid-append. Unreadable lines are reported
 * and skipped, never removed. An unterminated last line is not consumed here.
 *
 * @param filePath - Journal path
 * @param limit - Entries to keep (CC_MAX_LOG_LINES); a non-finite limit keeps everything
 * @returns Entries in file order and the consumed byte count
 */
const LOG_JSONL_RESTORE_FN = async (
  filePath: string,
  limit: number,
): Promise<{ entries: ILogEntry[]; consumed: number }> => {
  const isRing = Number.isFinite(limit) && limit > 0;
  const ring: ILogEntry[] = isRing ? new Array(limit) : [];
  let total = 0;
  let consumed = 0;
  let pending: Buffer[] = [];
  let pendingLength = 0;
  const stream = createReadStream(filePath, {
    highWaterMark: LOG_JSONL_READ_HIGH_WATER_MARK,
  });
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    let start = 0;
    while (start < chunk.length) {
      const newline = chunk.indexOf(LOG_JSONL_NEWLINE_BYTE, start);
      if (newline === -1) {
        pending.push(chunk.subarray(start));
        pendingLength += chunk.length - start;
        break;
      }
      const part = chunk.subarray(start, newline);
      const buffer = pending.length ? Buffer.concat([...pending, part]) : part;
      const length = pendingLength + part.length;
      const offset = consumed;
      consumed += length + 1;
      pending = [];
      pendingLength = 0;
      start = newline + 1;
      if (!length) {
        continue;
      }
      let entry: ILogEntry;
      try {
        entry = JSON.parse(buffer.toString("utf8")) as ILogEntry;
      } catch (error) {
        console.error(
          `backtest-kit LogJsonlUtils skipping unreadable line file=${filePath} offset=${offset} length=${length} error=${getErrorMessage(error)}`
        );
        continue;
      }
      if (isRing) {
        ring[total % limit] = entry;
      } else if (Number.isFinite(limit)) {
        // limit <= 0: nothing is kept
      } else {
        ring.push(entry);
      }
      total += 1;
    }
  }
  if (!isRing) {
    return { entries: ring, consumed };
  }
  const count = Math.min(total, limit);
  const entries: ILogEntry[] = new Array(count);
  for (let i = 0; i < count; i++) {
    entries[i] = ring[(total - count + i) % limit];
  }
  return { entries, consumed };
};

/**
 * JSONL-based log adapter with append-only writes and file-restored reads.
 *
 * Features:
 * - Writes log entries as JSONL lines via WriteStream (append-only)
 * - Stream-based writes with backpressure handling
 * - 15-second timeout protection for write operations
 * - Automatic directory creation on first use
 * - Error handling via exitEmitter
 * - Init streams the journal once and restores the newest CC_MAX_LOG_LINES
 *   entries into the in-memory window, so `getList` (and the web UI behind
 *   it) shows the log across process restarts; the file itself is never
 *   rewritten, an unterminated tail is kept and terminated with a newline
 * - getList returns the restored window plus the entries appended since
 *
 * File format: {dirName}/{fileName}
 * Each line contains a full ILogEntry object.
 */
export class LogJsonlUtils implements ILog {
  /** Absolute path to the JSONL file */
  private _filePath: string;

  /** WriteStream instance for append-only writes, null until initialized */
  private _stream: WriteStream | null = null;

  /** In-memory ring buffer of recent log entries */
  private _entries: ILogEntry[] = [];

  /** Unsubscribe handle of the shutdownEmitter subscription, null until initialized or after dispose */
  private _unsubscribeShutdown: (() => void) | null = null;

  /**
   * Removes oldest entries if limit is exceeded.
   */
  private _enforceLimit(): void {
    if (this._entries.length > GLOBAL_CONFIG.CC_MAX_LOG_LINES) {
      this._entries.splice(
        0,
        this._entries.length - GLOBAL_CONFIG.CC_MAX_LOG_LINES,
      );
    }
  }

  /**
   * Creates a new JSONL log adapter instance.
   *
   * @param fileName - Base file name (without extension)
   * @param dirName - Directory path for the JSONL file
   */
  constructor(
    readonly fileName: string,
    readonly dirName: string,
  ) {
    this._filePath = join(this.dirName, this.fileName);
  }

  /**
   * Singleshot initialization: creates the directory and the journal, restores
   * the newest CC_MAX_LOG_LINES entries from it, repairs an unterminated tail
   * and opens the append stream. Sets up error handler that emits to exitEmitter.
   */
  [WAIT_FOR_INIT_SYMBOL] = singleshot(async (): Promise<void> => {
    await fs.mkdir(this.dirName, { recursive: true });
    {
      // Create the journal when it is missing; an existing one is never rewritten.
      const handle = await fs.open(this._filePath, "a");
      await handle.close();
    }
    const { entries, consumed } = await LOG_JSONL_RESTORE_FN(
      this._filePath,
      GLOBAL_CONFIG.CC_MAX_LOG_LINES,
    );
    this._entries = entries;
    const { size } = await fs.stat(this._filePath);
    if (size > consumed) {
      // A crash mid-append left an unterminated tail. The bytes are kept: a
      // whole record is restored into the window, a fragment is only reported.
      // A newline terminates the tail so the next append starts on its own line.
      const tail = Buffer.alloc(size - consumed);
      const handle = await fs.open(this._filePath, "r");
      try {
        await handle.read(tail, 0, tail.length, consumed);
      } finally {
        await handle.close();
      }
      try {
        this._entries.push(JSON.parse(tail.toString("utf8")) as ILogEntry);
        this._enforceLimit();
      } catch (error) {
        console.error(
          `backtest-kit LogJsonlUtils found unterminated tail file=${this._filePath} offset=${consumed} bytes=${tail.length} error=${getErrorMessage(error)}; keeping the bytes and appending a newline`
        );
      }
      await fs.appendFile(this._filePath, "\n");
    }
    this._stream = createWriteStream(this._filePath, { flags: "a" });
    this._stream.on("error", (err) => {
      exitEmitter.next(
        new Error(
          `LogJsonlUtils stream error for file=${this._filePath} message=${getErrorMessage(err)}`
        )
      );
    });
    this._unsubscribeShutdown = shutdownEmitter.subscribe(() => this.dispose());
  });

  /**
   * Timeout-protected write with backpressure handling.
   * Waits for drain event if write buffer is full.
   * Times out after 15 seconds and returns TIMEOUT_SYMBOL.
   * A write that arrives after dispose() is dropped: the stream is already
   * ended and writing to it would raise through exitEmitter.
   */
  [WRITE_SAFE_SYMBOL] = timeout(async (line: string) => {
    const stream = this._stream;
    if (!stream) {
      return;
    }
    if (!stream.write(line)) {
      await LOG_JSONL_WAIT_FOR_DRAIN_FN(stream);
    }
  }, 15_000);

  /**
   * Appends a log entry as a JSONL line. Waits for init first so the restored
   * window is in place before the new entry joins it. When the instance was
   * disposed while this entry waited, it stays in the retired window only.
   */
  private _append = async (entry: ILogEntry): Promise<void> => {
    await this[WAIT_FOR_INIT_SYMBOL]();
    this._entries.push(entry);
    this._enforceLimit();
    if (!this._stream) {
      return;
    }
    const line = JSON.stringify(entry) + "\n";
    const status = await this[WRITE_SAFE_SYMBOL](line);
    if (status === TIMEOUT_SYMBOL) {
      throw new Error(`LogJsonlUtils timeout writing to file=${this._filePath}`);
    }
  };

  /**
   * Logs a general-purpose message.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public log = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_JSONL_METHOD_NAME_LOG, { topic });
    const date = GET_DATE_FN();
    await this._append({
      id: randomString(),
      type: "log",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
  };

  /**
   * Logs a debug-level message.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public debug = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_JSONL_METHOD_NAME_DEBUG, { topic });
    const date = GET_DATE_FN();
    await this._append({
      id: randomString(),
      type: "debug",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
  };

  /**
   * Logs an info-level message.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public info = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_JSONL_METHOD_NAME_INFO, { topic });
    const date = GET_DATE_FN();
    await this._append({
      id: randomString(),
      type: "info",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
  };

  /**
   * Logs a warning-level message.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public warn = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_JSONL_METHOD_NAME_WARN, { topic });
    const date = GET_DATE_FN();
    await this._append({
      id: randomString(),
      type: "warn",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
  };

  /**
   * Logs an AI agent message.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public agent = async (topic: string, ...args: any[]): Promise<void> => {
    backtest.loggerService.info(LOG_JSONL_METHOD_NAME_AGENT, { topic });
    const date = GET_DATE_FN();
    await this._append({
      id: randomString(),
      type: "agent",
      priority: Date.now(),
      timestamp: getContextTimestamp(),
      createdAt: date.toISOString(),
      methodContext: GET_METHOD_CONTEXT_FN(),
      executionContext: GET_EXECUTION_CONTEXT_FN(),
      topic,
      args,
    });
  };

  /**
   * Lists the in-memory window: the newest CC_MAX_LOG_LINES entries restored
   * from the journal on init plus everything appended since.
   * @returns Array of log entries in file order
   */
  public getList = async (): Promise<ILogEntry[]> => {
    backtest.loggerService.info(LOG_JSONL_METHOD_NAME_GET_LIST);
    await this[WAIT_FOR_INIT_SYMBOL]();
    return [...this._entries];
  };

  /**
   * Ends the append stream and drops the shutdown subscription. Called by
   * LogAdapter when this instance is replaced or cleared and on shutdown.
   * The journal on disk is untouched; a new instance restores it on init.
   */
  public dispose = (): void => {
    if (this._unsubscribeShutdown) {
      this._unsubscribeShutdown();
      this._unsubscribeShutdown = null;
    }
    if (this._stream) {
      this._stream.end();
      this._stream = null;
    }
  };
}

/**
 * Dummy log adapter that discards all writes.
 *
 * Features:
 * - No-op implementation for all methods
 * - getList always returns empty array
 *
 * Use this adapter to disable log storage completely.
 */
export class LogDummyUtils implements ILog {
  /**
   * Always returns empty array (no storage).
   * @returns Empty array
   */
  async getList(): Promise<ILogEntry[]> {
    return [];
  }

  /**
   * No-op dispose.
   */
  dispose() {
    void 0;
  }

  /**
   * No-op handler for general-purpose log.
   */
  log() {
    void 0;
  }

  /**
   * No-op handler for debug-level log.
   */
  debug() {
    void 0;
  }

  /**
   * No-op handler for info-level log.
   */
  info() {
    void 0;
  }

  /**
   * No-op handler for warning-level log.
   */
  warn() {
    void 0;
  }

  /**
   * No-op handler for AI agent log.
   */
  agent() {
    void 0;
  }
}

/**
 * Log adapter with pluggable storage backend.
 *
 * Features:
 * - Adapter pattern for swappable log implementations
 * - Default adapter: LogMemoryUtils (in-memory storage)
 * - Alternative adapters: LogPersistUtils, LogDummyUtils
 * - Convenience methods: usePersist(), useMemory(), useDummy()
 */
export class LogAdapter implements ILog {
  /** Factory producing the active log utils instance */
  private _logFactory: () => Partial<ILog> = () => new LogMemoryUtils();

  /** The instance the factory produced, kept so it can be disposed on replace / clear */
  private _instance: Partial<ILog> | null = null;

  /**
   * Lazily constructs the log utils from the registered factory and memoizes
   * the result via `singleshot`.
   *
   * The instance is built on the first call and cached for all subsequent calls.
   * Reset via `disposeInstance()` so the next call rebuilds from the current
   * factory (e.g. when `process.cwd()` changes between strategy iterations).
   */
  private getInstance = singleshot((): Partial<ILog> => {
    this._instance = this._logFactory();
    return this._instance;
  });

  /**
   * Disposes the active log utils (closes the JSONL append stream when there is
   * one) and drops the memoized instance, so the next call rebuilds from the
   * current factory. Every `use*()` switch and `clear()` go through here, so no
   * file handle outlives the adapter that opened it.
   */
  private disposeInstance = (): void => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_DISPOSE_INSTANCE);
    DISPOSE_LOG_FN(this._instance);
    this._instance = null;
    this.getInstance.clear();
  };

  /**
   * Lists all stored log entries.
   * Proxies call to the underlying log adapter.
   * @returns Array of all log entries
   */
  public getList = async () => {
    const log = this.getInstance();
    if (log.getList) {
      return await log.getList();
    }
    return [];
  };

  /**
   * Logs a general-purpose message.
   * Proxies call to the underlying log adapter.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public log = (topic: string, ...args: any[]) => {
    const log = this.getInstance();
    if (log.log) {
      log.log(topic, ...args);
    }
  };

  /**
   * Logs a debug-level message.
   * Proxies call to the underlying log adapter.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public debug = (topic: string, ...args: any[]) => {
    const log = this.getInstance();
    if (log.debug) {
      log.debug(topic, ...args);
    }
  };

  /**
   * Logs an info-level message.
   * Proxies call to the underlying log adapter.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public info = (topic: string, ...args: any[]) => {
    const log = this.getInstance();
    if (log.info) {
      log.info(topic, ...args);
    }
  };

  /**
   * Logs a warning-level message.
   * Proxies call to the underlying log adapter.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public warn = (topic: string, ...args: any[]) => {
    const log = this.getInstance();
    if (log.warn) {
      log.warn(topic, ...args);
    }
  };

  /**
   * Logs an AI agent message.
   * Proxies call to the underlying log adapter.
   * @param topic - The log topic / method name
   * @param args - Additional arguments
   */
  public agent = (topic: string, ...args: any[]) => {
    const log = this.getInstance();
    if (log.agent) {
      log.agent(topic, ...args);
    }
  };

  /**
   * Sets the log adapter constructor.
   * All future log operations will use this adapter.
   * @param Ctor - Constructor for log adapter
   */
  public useLogger = (Ctor: TLogCtor) => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_USE_LOGGER);
    this._logFactory = () => Reflect.construct(Ctor, []);
    this.disposeInstance();
  };

  /**
   * Switches to persistent log adapter.
   * Log entries will be persisted to disk.
   */
  public usePersist = () => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_USE_PERSIST);
    this._logFactory = () => new LogPersistUtils();
    this.disposeInstance();
  };

  /**
   * Switches to in-memory log adapter (default).
   * Log entries will be stored in memory only.
   */
  public useMemory = () => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_USE_MEMORY);
    this._logFactory = () => new LogMemoryUtils();
    this.disposeInstance();
  };

  /**
   * Switches to dummy log adapter.
   * All future log writes will be no-ops.
   */
  public useDummy = () => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_USE_DUMMY);
    this._logFactory = () => new LogDummyUtils();
    this.disposeInstance();
  };

  /**
   * Switches to JSONL file log adapter.
   * Log entries will be appended to {dirName}/{fileName}. On first use the
   * newest CC_MAX_LOG_LINES entries are restored from that file, so getList
   * survives process restarts.
   *
   * @param fileName - File name including extension (default: "log.jsonl")
   * @param dirName - Directory for the JSONL file (default: ./dump/log)
   */
  public useJsonl = (fileName = "log.jsonl", dirName?: string) => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_USE_JSONL);
    this._logFactory = () => {
      const dir = dirName || join(process.cwd(), "./dump/log");
      return new LogJsonlUtils(fileName, dir);
    }
    this.disposeInstance();
  };

  /**
   * Clears the memoized log instance.
   * Call this when process.cwd() changes between strategy iterations
   * so a new adapter instance is created with the updated base path.
   */
  public clear = (): void => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_CLEAR);
    this.disposeInstance();
  };

  /**
   * ILog contract on the facade: releases the active adapter (closes the
   * JSONL append stream when there is one) and drops it, so the next log call
   * rebuilds from the current factory. The same operation as `clear()`.
   */
  public dispose = (): void => {
    backtest.loggerService.info(LOG_ADAPTER_METHOD_NAME_DISPOSE_INSTANCE);
    this.disposeInstance();
  };
}

/**
 * Global singleton instance of LogAdapter.
 * Provides unified log management with pluggable backends.
 */
export const Log = new LogAdapter();

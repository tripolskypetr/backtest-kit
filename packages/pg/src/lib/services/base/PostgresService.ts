import { DataSource } from "typeorm";
import { singleshot } from "functools-kit";
import { getPostgres } from "../../../config/postgres";
import { inject } from "../../core/di";
import LoggerService from "./LoggerService";
import TYPES from "../../core/types";

const CONNECTION_TIMEOUT = 15_000;
const TIMEOUT_SYMBOL = Symbol("timeout");

/** The connection timeout as a timer that is cleared once the connection wins the race and never holds the process meanwhile */
const CONNECTION_TIMEOUT_FN = () => {
  let handle: ReturnType<typeof setTimeout>;
  const promise = new Promise<typeof TIMEOUT_SYMBOL>((resolve) => {
    handle = setTimeout(() => resolve(TIMEOUT_SYMBOL), CONNECTION_TIMEOUT);
    handle.unref();
  });
  return { promise, clear: () => clearTimeout(handle) };
};

/**
 * Lazy Postgres bootstrap: nothing connects at package import time.
 * The data source is initialized on the first `waitForInit()` call, which happens when a
 * persistence adapter is actually used (see utils/waitForInit) — after `setup(config)` has
 * applied the connection string, and never for a process that only imports the package.
 */
export class PostgresService {

  readonly loggerService = inject<LoggerService>(TYPES.loggerService);

  public waitForInit = singleshot(async () => {
    this.loggerService.log("postgresService waitForInit");
    const timeout = CONNECTION_TIMEOUT_FN();
    const result = await Promise.race([
      getPostgres(),
      timeout.promise,
    ]);
    timeout.clear();
    if (result === TIMEOUT_SYMBOL) {
      this.waitForInit.clear();
      throw new Error("Postgres connection timeout");
    }
    this.loggerService.log("postgresService connected to the database");
    return result as DataSource;
  });
}

export default PostgresService;

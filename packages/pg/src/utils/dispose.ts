import ioc from "../lib";
import { closePostgres } from "../config/postgres";
import { closeRedis } from "../config/redis";
import { waitForInit } from "./waitForInit";

/**
 * Releases everything the package holds on the process — the Redis client with its keep-alive timer
 * and the Postgres data source — and resets the lazy initializers, so a later run in the same process
 * connects again on first use. Clients that were never created are not created to be closed.
 *
 * Wired to the shutdown of backtest-kit by `install()` (`listenShutdownOnce`): once every run has
 * settled the clients go and the event loop drains, so the process exits on its own. Callable
 * directly by an application that drives the lifecycle itself.
 */
export const dispose = async () => {
  ioc.loggerService.log("dispose");
  waitForInit.clear();
  ioc.postgresService.waitForInit.clear();
  ioc.redisService.waitForInit.clear();
  await Promise.all([closePostgres(), closeRedis()]);
};

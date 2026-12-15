import ioc from "../lib";
import { closeRedis } from "../config/redis";
import { waitForInit } from "./waitForInit";

/**
 * Releases everything the package holds on the process — the Redis client with its keep-alive timer;
 * the MinIO client is plain HTTP and holds nothing — and resets the lazy initializers, so a later run
 * in the same process connects again on first use. A client that was never created is not created to
 * be closed.
 *
 * Wired to the shutdown of backtest-kit by `install()` (`listenShutdownOnce`): once every run has
 * settled the client goes and the event loop drains, so the process exits on its own. Callable
 * directly by an application that drives the lifecycle itself.
 */
export const dispose = async () => {
  ioc.loggerService.log("dispose");
  waitForInit.clear();
  ioc.redisService.waitForInit.clear();
  await closeRedis();
};

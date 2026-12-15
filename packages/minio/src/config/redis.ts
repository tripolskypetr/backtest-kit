import { singleshot } from "functools-kit";
import { Redis } from "ioredis";
import { getConfig } from "./params";

/** Keep-alive beat of the Redis client */
const PING_INTERVAL = 30_000;

/**
 * The Redis client of the package, created on first use.
 *
 * The keep-alive timer is `unref`'d: it keeps the connection warm while the process runs and never
 * keeps the process alive by itself. The client is released by `closeRedis` (through `dispose`, which
 * the shutdown of backtest-kit runs once every run has settled). There is no SIGINT handler here: a
 * Ctrl+C is the orchestrator's to handle — stop the runs, then shutdown — and closing the socket under
 * a run that is still finishing would lose its last writes.
 */
export const getRedis = singleshot(() => {

  const GLOBAL_CONFIG = getConfig();

  const redis = new Redis({
    host: GLOBAL_CONFIG.CC_REDIS_HOST,
    port: GLOBAL_CONFIG.CC_REDIS_PORT,
    username: GLOBAL_CONFIG.CC_REDIS_USER,
    password: GLOBAL_CONFIG.CC_REDIS_PASSWORD,
  });

  const ping = setInterval(() => {
    // a client that is closing or reconnecting fails the ping: not an error of the run
    redis.ping().catch(() => void 0);
  }, PING_INTERVAL);
  ping.unref();
  redis.once("end", () => clearInterval(ping));

  return redis;
});

/**
 * Closes the Redis client if one was created and forgets it, so the next use connects again.
 * QUIT needs a live connection: a client still connecting or reconnecting would queue it until
 * the retries run out, so such a client is dropped at once instead.
 */
export const closeRedis = async () => {
  if (!getRedis.hasValue()) {
    return;
  }
  const redis = getRedis();
  getRedis.clear();
  if (redis.status === "ready") {
    await redis.quit().catch(() => redis.disconnect(false));
    return;
  }
  redis.disconnect(false);
};

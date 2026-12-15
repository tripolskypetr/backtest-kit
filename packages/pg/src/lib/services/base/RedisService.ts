import { Redis } from "ioredis";
import { singleshot } from "functools-kit";
import { getRedis } from "../../../config/redis";
import { inject } from "../../core/di";
import LoggerService from "./LoggerService";
import TYPES from "../../core/types";

const CONNECTION_TIMEOUT = 15_000;
const TIMEOUT_SYMBOL = Symbol('timeout');

/** The connection timeout as a timer that is cleared once the connection wins the race and never holds the process meanwhile */
const CONNECTION_TIMEOUT_FN = () => {
  let handle: ReturnType<typeof setTimeout>;
  const promise = new Promise<typeof TIMEOUT_SYMBOL>((resolve) => {
    handle = setTimeout(() => resolve(TIMEOUT_SYMBOL), CONNECTION_TIMEOUT);
    handle.unref();
  });
  return { promise, clear: () => clearTimeout(handle) };
};

const waitForConnect = (redis: Redis, self: RedisService) => new Promise<void>((resolve) => {
  redis.on('ready', () => {
    self.loggerService.log("redisService ready");
    resolve();
  });
});

export class RedisService {

  readonly loggerService = inject<LoggerService>(TYPES.loggerService);

  public waitForInit = singleshot(async () => {
    this.loggerService.log("redisService waitForInit");
    const redis = await getRedis();
    if (redis.status === 'ready') {
      return redis
    }
    const timeout = CONNECTION_TIMEOUT_FN();
    const result = await Promise.race([
      waitForConnect(redis, this),
      timeout.promise,
    ]);
    timeout.clear();
    if (result === TIMEOUT_SYMBOL) {
      this.waitForInit.clear();
      throw new Error("Redis connection timeout")
    }
    return redis;
  });

}

export default RedisService;

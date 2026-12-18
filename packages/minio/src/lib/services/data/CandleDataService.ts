import { ICandleDto, ICandleRow } from "../../../schema/Candle.schema";
import { inject } from "../../core/di";
import { TYPES } from "../../core/types";
import { LoggerService } from "../base/LoggerService";
import { CandleInterval } from "backtest-kit";
import BaseStorage from "../../common/BaseStorage";

const GET_STORAGE_KEY_FN = (exchangeName: string, symbol: string, interval: CandleInterval, timestamp: number) => {
    return `${exchangeName}/${symbol}/${interval}/${timestamp}`;
}

export class CandleDataService extends BaseStorage("backtest-kit/candle-items") {
  readonly loggerService = inject<LoggerService>(TYPES.loggerService);

  public create = async (dto: ICandleDto): Promise<ICandleRow> => {
    this.loggerService.log("candleDataService create", { dto });
    const key = GET_STORAGE_KEY_FN(dto.exchangeName, dto.symbol, dto.interval, dto.timestamp);
    const now = new Date();
    const row: ICandleRow = {
      id: key,
      exchangeName: dto.exchangeName,
      symbol: dto.symbol,
      interval: dto.interval,
      timestamp: dto.timestamp,
      open: dto.open,
      high: dto.high,
      low: dto.low,
      close: dto.close,
      volume: dto.volume,
      createDate: now,
      updatedDate: now,
    };
    // Candles are immutable: the row is fully determined by the dto, so an
    // existence check (stat) replaces downloading the stored body.
    if (await this.has(key)) {
      return row;
    }
    await this.set(key, row);
    return row;
  };

  public hasCandle = async (symbol: string, interval: CandleInterval, exchangeName: string, timestamp: number): Promise<boolean> => {
    this.loggerService.log("candleDataService hasCandle", {
      symbol,
      interval,
      timestamp,
    });
    return await this.has(GET_STORAGE_KEY_FN(exchangeName, symbol, interval, timestamp));
  };

  public findBySymbolIntervalTimestamp = async (symbol: string, interval: CandleInterval, exchangeName: string, timestamp: number): Promise<ICandleRow | null> => {
    this.loggerService.log("candleDataService findBySymbolIntervalTimestamp", { symbol, interval, timestamp });
    return await this.get<ICandleRow>(GET_STORAGE_KEY_FN(exchangeName, symbol, interval, timestamp));
  };

  /**
   * Streams the candles of one (exchange, symbol, interval) whose timestamp lies
   * in `[sinceTimestamp, untilTimestamp)`, ascending. Backs
   * `IPersistCandleInstance.listCandlesData`: the object listing is streamed
   * under the context prefix and only the in-range timestamps (numbers, not
   * bodies) are collected for sorting; the bodies are then fetched one by one.
   */
  public async *iterateRange(
    symbol: string,
    interval: CandleInterval,
    exchangeName: string,
    sinceTimestamp: number,
    untilTimestamp: number,
  ): AsyncGenerator<ICandleRow> {
    this.loggerService.log("candleDataService iterateRange", { symbol, interval, exchangeName, sinceTimestamp, untilTimestamp });
    const prefix = `${exchangeName}/${symbol}/${interval}/`;
    const timestamps: number[] = [];
    for await (const key of this.keys(prefix)) {
      const timestamp = Number(key.slice(prefix.length));
      if (!Number.isFinite(timestamp) || timestamp < sinceTimestamp || timestamp >= untilTimestamp) {
        continue;
      }
      timestamps.push(timestamp);
    }
    timestamps.sort((a, b) => a - b);
    for (const timestamp of timestamps) {
      const row = await this.get<ICandleRow>(GET_STORAGE_KEY_FN(exchangeName, symbol, interval, timestamp));
      if (row) {
        yield row;
      }
    }
  }

}

export default CandleDataService;

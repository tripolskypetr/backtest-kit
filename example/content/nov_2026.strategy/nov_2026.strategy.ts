import {
  addStrategySchema,
  listenError,
  listenSignal,
  listenActivePing,
  commitClosePending,
  getMinutesSinceLatestSignalCreated,
  getPositionHighestProfitDistancePnlPercentage,
  getPositionPnlPercent,
  Log,
  Position,
} from "backtest-kit";
import { errorData, getErrorMessage, randomString, singleshot, str } from "functools-kit";
import { existsSync } from "fs";
import { readFile } from "fs/promises";
import {
  getCrowdForecast,
  pickDataFile,
  type CrowdSnapshot,
} from "./utils/crowdSignal";

/**
 * Same exits as the February example, only the signal source differs:
 * instead of news headlines read by an LLM, the signal is the daily crowd
 * sentiment index for BTC from the AssetFeed API.
 */
const TRAILING_TAKE = 2.5;
const HARD_STOP = 3.0;
const ENTRY_COOLDOWN_MINUTES = 24 * 60;

const POSITION_LABEL_MAP = {
  bullish: "long",
  bearish: "short",
  neutral: "wait",
} as const;

/**
 * The backtest reads a data file, so the run itself makes no API calls and needs no key.
 * `scripts/fetch-crowd.mjs` fetches newer data into a second file that takes precedence.
 */
const getSnapshot = singleshot(async (): Promise<CrowdSnapshot> => {
  const file = await readFile(pickDataFile(existsSync), "utf-8");
  return JSON.parse(file) as CrowdSnapshot;
});

const getForecast = async (when: Date) => {
  const snapshot = await getSnapshot();
  return getCrowdForecast(snapshot, when);
};

/**
 * getMinutesSinceLatestSignalCreated throws until the first signal exists,
 * so "no signal yet" is turned into null here.
 */
const getSinceEntryMinutes = async (symbol: string): Promise<number | null> => {
  try {
    return await getMinutesSinceLatestSignalCreated(symbol);
  } catch {
    return null;
  }
};

addStrategySchema({
  strategyName: "nov_2026_strategy",
  getSignal: async (symbol, when, currentPrice) => {
    const sinceEntryMinutes = await getSinceEntryMinutes(symbol);

    if (sinceEntryMinutes !== null && sinceEntryMinutes < ENTRY_COOLDOWN_MINUTES) {
      return null;
    }

    const forecast = await getForecast(when);

    if (!forecast || forecast.confidence === "not_reliable") {
      return null;
    }

    const position = POSITION_LABEL_MAP[forecast.sentiment];

    if (position === "wait") {
      return null;
    }

    Log.info("signal generated", {
      symbol,
      when,
      position,
      forecast,
    });

    return {
      id: `${forecast.date}_${randomString()}`,
      ...Position.moonbag({
        position,
        currentPrice,
        percentStopLoss: HARD_STOP,
      }),
      minuteEstimatedTime: Infinity,
      note: str.newline(
        `# Crowd sentiment on ${forecast.date}: ${forecast.sentiment}`,
        "",
        `Sentiment index ${forecast.index} (0 = very bearish, 100 = very bullish).`,
        `Mentions ${forecast.mentions} against a median of ${forecast.baselineMentions} over the days before (up to 14).`,
      ),
    };
  },
});

listenActivePing(async ({ symbol, data, timestamp }) => {
  const forecast = await getForecast(new Date(timestamp));

  if (!forecast || forecast.confidence === "not_reliable") {
    return;
  }

  if (POSITION_LABEL_MAP[forecast.sentiment] === data.position) {
    return;
  }

  Log.info("position closed due to the sentiment change", {
    symbol,
    data,
    forecast,
  });

  await commitClosePending(symbol, {
    id: forecast.date,
    note: str.newline(
      `# Crowd sentiment changed to ${forecast.sentiment} on ${forecast.date}`,
      "",
      `Sentiment index ${forecast.index}, mentions ${forecast.mentions}.`,
    ),
  });
});

listenActivePing(async ({ symbol, data }) => {
  const currentProfit = await getPositionPnlPercent(symbol);
  if (currentProfit < 0) {
    return;
  }
  const peakProfitDistance =
    await getPositionHighestProfitDistancePnlPercentage(symbol);
  if (peakProfitDistance < TRAILING_TAKE) {
    return;
  }
  Log.info("position closed due to the trailing take", {
    symbol,
    data,
  });
  await commitClosePending(symbol, {
    id: "unknown",
    note: str.newline("# Position closed by the trailing take"),
  });
});

listenSignal((event) => {
  if (event.action !== "closed") {
    return;
  }
  const { symbol, signal, closeReason, closeTimestamp, pnl } = event;
  Log.info("position closed", {
    symbol,
    signalId: signal.id,
    closedAt: new Date(closeTimestamp).toISOString(),
    closeReason,
    pnl,
  });
});

listenError((error) => {
  Log.debug("error", {
    error: errorData(error),
    message: getErrorMessage(error),
  });
});

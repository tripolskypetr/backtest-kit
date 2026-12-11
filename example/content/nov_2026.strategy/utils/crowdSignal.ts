export interface DailyPoint {
  date: string;
  value: number;
}

export interface CrowdSnapshot {
  mentions: DailyPoint[];
  index: DailyPoint[];
}

export type Sentiment = "bullish" | "bearish" | "neutral";

export interface CrowdForecast {
  date: string;
  sentiment: Sentiment;
  confidence: "reliable" | "not_reliable";
  index: number;
  mentions: number;
  baselineMentions: number | null;
}

/** AssetFeed sentiment index: 0 = very bearish, 50 = neutral, 100 = very bullish. */
export const BULLISH_FROM = 55;
export const BEARISH_UNTIL = 45;

/** The crowd counts as talking "more than usual" against the median of this many previous days. */
export const BASELINE_DAYS = 14;
export const MIN_BASELINE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The data is daily and a UTC day is only complete after it ends,
 * so on day D the newest usable day is D-1. Today's point is never used.
 */
export const getLastFinishedDay = (when: Date): string =>
  new Date(Math.floor(when.getTime() / DAY_MS) * DAY_MS - DAY_MS)
    .toISOString()
    .slice(0, 10);

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const toSentiment = (index: number): Sentiment => {
  if (index >= BULLISH_FROM) {
    return "bullish";
  }
  if (index <= BEARISH_UNTIL) {
    return "bearish";
  }
  return "neutral";
};

/**
 * Forecast for the moment `when`, from the last finished day only.
 * Returns null when the snapshot has no sentiment index or no mention count for that day.
 */
export const getCrowdForecast = (
  snapshot: CrowdSnapshot,
  when: Date,
): CrowdForecast | null => {
  const date = getLastFinishedDay(when);
  const index = snapshot.index.find((point) => point.date === date);
  const mentions = snapshot.mentions.find((point) => point.date === date);
  if (!index || !mentions) {
    return null;
  }
  const previous = snapshot.mentions
    .filter((point) => point.date < date)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-BASELINE_DAYS);
  const baselineMentions =
    previous.length >= MIN_BASELINE_DAYS
      ? median(previous.map((point) => point.value))
      : null;
  const reliable =
    baselineMentions !== null && mentions.value >= baselineMentions;
  return {
    date,
    sentiment: toSentiment(index.value),
    confidence: reliable ? "reliable" : "not_reliable",
    index: index.value,
    mentions: mentions.value,
    baselineMentions,
  };
};

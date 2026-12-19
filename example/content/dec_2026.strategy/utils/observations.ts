import { readFileSync } from "node:fs";

interface Observation {
  symbol: string;
  uid: string;
  story: string;
  published: string;
  received: string;
}

export const minute = 60_000;
const file = process.env.LOCAL_NEWS === "1"
  ? "./local/observations.jsonl"
  : "./assets/observations.jsonl";

const rows: Observation[] = readFileSync(file, "utf8")
  .split(/\r?\n/)
  .filter(line => line.trim())
  .map(line => JSON.parse(line));

if (!rows.length) throw Error("No observations in " + file);

// Keep the first snapshot of each article, even if a later poll revises it.
const articles = new Set<string>();
const stories = new Map<string, { symbol: string; bar: number }>();
const entryBars = new Set<string>();
let first = Infinity;
let last = -Infinity;

rows.sort((a, b) => Date.parse(a.received) - Date.parse(b.received));
for (const { symbol, uid, story, published, received } of rows) {
  const available = Math.max(Date.parse(published), Date.parse(received));
  if (!symbol || !uid || !story || !Number.isFinite(available)) {
    throw Error("Invalid observation in " + file);
  }
  // An arrival exactly on the bar boundary waits until the next minute.
  const bar = (Math.floor(available / minute) + 1) * minute;
  first = Math.min(first, bar);
  last = Math.max(last, bar);
  const articleKey = symbol + "/" + uid;
  if (articles.has(articleKey)) continue;
  articles.add(articleKey);

  const key = symbol + "/" + story;
  const prior = stories.get(key);
  if (!prior || bar < prior.bar) stories.set(key, { symbol, bar });
}

for (const { symbol, bar } of stories.values()) {
  entryBars.add(symbol + "/" + bar);
}

export const hasNewStory = (symbol: string, when: Date) =>
  entryBars.has(symbol + "/" + when.getTime());

export const firstBar = first;
export const lastBar = last;

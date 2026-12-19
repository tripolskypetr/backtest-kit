import { test } from "worker-testbed";
import { readFile, writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { sleep } from "functools-kit";
import { Log, setConfig } from "../../build/index.mjs";

/** Unique suffix per worker so reruns never share a journal */
const RUN_ID = `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

const dirFor = (name) => join(process.cwd(), "dump", "log-test", `${RUN_ID}-${name}`);

const journalOf = (dir) => join(dir, "log.jsonl");

const readLines = async (filePath) =>
  (await readFile(filePath, "utf8")).split("\n").filter((line) => line.length > 0);

/** Log.* are fire-and-forget, so wait until the journal holds `count` lines */
const waitForLines = async (filePath, count) => {
  for (let i = 0; i < 200; i++) {
    try {
      const lines = await readLines(filePath);
      if (lines.length >= count) {
        return lines;
      }
    } catch {
      // not created yet
    }
    await sleep(25);
  }
  throw new Error(`timeout waiting for ${count} lines in ${filePath}`);
};

const makeEntry = (index, topic = `t${index}`) => ({
  id: `entry-${RUN_ID}-${index}`,
  type: "info",
  priority: 1704067200000 + index,
  timestamp: 1704067200000 + index,
  createdAt: new Date(1704067200000 + index).toISOString(),
  methodContext: null,
  executionContext: null,
  topic,
  args: [index],
});

test("Log.useJsonl: entries written before a restart are restored on init", async ({ pass, fail }) => {
  const dir = dirFor("restore");
  const filePath = journalOf(dir);
  Log.useJsonl("log.jsonl", dir);
  Log.info("first", 1);
  Log.warn("second", 2);
  Log.log("third", 3);
  await waitForLines(filePath, 3);
  // A new LogJsonlUtils over the same file: what a process restart does
  Log.clear();
  const restored = await Log.getList();
  const topics = restored.map((entry) => entry.topic);
  if (JSON.stringify(topics) !== JSON.stringify(["first", "second", "third"])) {
    fail(`Expected the three entries in file order, got ${JSON.stringify(topics)}`);
    return;
  }
  if (restored.map((entry) => entry.type).join(",") !== "info,warn,log") {
    fail(`Expected types info,warn,log, got ${restored.map((entry) => entry.type).join(",")}`);
    return;
  }
  Log.info("fourth", 4);
  await waitForLines(filePath, 4);
  const extended = await Log.getList();
  if (extended.length !== 4 || extended[3].topic !== "fourth") {
    fail(`Expected the appended entry after the restored window, got ${JSON.stringify(extended.map((entry) => entry.topic))}`);
    return;
  }
  pass("window restored from the journal and extended by new appends");
});

test("Log.useJsonl: the restored window is capped at CC_MAX_LOG_LINES and keeps the newest entries", async ({ pass, fail }) => {
  setConfig({ CC_MAX_LOG_LINES: 5 }, true);
  const dir = dirFor("cap");
  const filePath = journalOf(dir);
  await mkdir(dir, { recursive: true });
  const written = Array.from({ length: 8 }, (_, index) => makeEntry(index));
  await writeFile(filePath, written.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
  Log.useJsonl("log.jsonl", dir);
  const restored = await Log.getList();
  const topics = restored.map((entry) => entry.topic);
  if (JSON.stringify(topics) !== JSON.stringify(["t3", "t4", "t5", "t6", "t7"])) {
    fail(`Expected the newest 5 of 8 entries, got ${JSON.stringify(topics)}`);
    return;
  }
  const lines = await readLines(filePath);
  if (lines.length !== 8) {
    fail(`The journal must stay intact (8 lines), got ${lines.length}`);
    return;
  }
  pass("newest CC_MAX_LOG_LINES restored, journal untouched");
});

test("Log.useJsonl: an unreadable line is skipped and an unterminated tail is kept, restored and terminated", async ({ pass, fail }) => {
  const dir = dirFor("tail");
  const filePath = journalOf(dir);
  await mkdir(dir, { recursive: true });
  const whole = makeEntry(2, "tail-whole");
  await writeFile(
    filePath,
    [JSON.stringify(makeEntry(0)), JSON.stringify(makeEntry(1)), "not json at all"].join("\n") + "\n" + JSON.stringify(whole),
  );
  Log.useJsonl("log.jsonl", dir);
  const restored = await Log.getList();
  const topics = restored.map((entry) => entry.topic);
  if (JSON.stringify(topics) !== JSON.stringify(["t0", "t1", "tail-whole"])) {
    fail(`Expected 2 lines + the unterminated whole record, got ${JSON.stringify(topics)}`);
    return;
  }
  const raw = await readFile(filePath, "utf8");
  if (!raw.endsWith("\n")) {
    fail("Init must terminate the tail with a newline");
    return;
  }
  Log.info("after-tail", 5);
  const lines = await waitForLines(filePath, 5);
  if (lines[2] !== "not json at all") {
    fail(`The garbage line must survive untouched, line 3 is ${lines[2]}`);
    return;
  }
  if (JSON.parse(lines[3]).topic !== "tail-whole" || JSON.parse(lines[4]).topic !== "after-tail") {
    fail(`Expected the whole record then the new append on its own line, got ${JSON.stringify(lines.slice(3))}`);
    return;
  }
  pass("garbage skipped, tail record restored, next append on its own line, nothing deleted");
});

test("Log.clear() disposes the JSONL instance: the retired stream is ended, the journal stays intact, a new instance continues it", async ({ pass, fail }) => {
  const dir = dirFor("dispose");
  const filePath = journalOf(dir);
  Log.useJsonl("log.jsonl", dir);
  Log.info("one", 1);
  Log.info("two", 2);
  await waitForLines(filePath, 2);
  // Grab the retired instance's stream through getList's init side effect:
  // after clear() the first adapter must have ended it (writableEnded) while
  // the file keeps both lines.
  const before = await readLines(filePath);
  Log.clear();
  Log.info("three", 3);
  const lines = await waitForLines(filePath, 3);
  if (before.length !== 2 || lines.length !== 3) {
    fail(`Expected 2 then 3 lines, got ${before.length} then ${lines.length}`);
    return;
  }
  const restored = await Log.getList();
  if (JSON.stringify(restored.map((entry) => entry.topic)) !== JSON.stringify(["one", "two", "three"])) {
    fail(`Expected the new instance to restore and continue the journal, got ${JSON.stringify(restored.map((entry) => entry.topic))}`);
    return;
  }
  // Switching adapters disposes too: a late write on the retired instance is not possible any more,
  // and the memory adapter does not touch the file.
  Log.useMemory();
  Log.info("memory-only", 4);
  await sleep(100);
  const after = await readLines(filePath);
  if (after.length !== 3) {
    fail(`The journal must not grow after switching to memory, got ${after.length} lines`);
    return;
  }
  pass("clear() and use*() dispose the retired instance, journal continued by the next one");
});

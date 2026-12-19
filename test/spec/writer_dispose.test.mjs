import { test } from "worker-testbed";
import { readFile, access } from "fs/promises";
import { join } from "path";
import { sleep } from "functools-kit";
import { MarkdownWriter, ReportWriter } from "../../build/index.mjs";

/** Unique marker per worker: the report/markdown journals are fixed paths shared with other runs */
const RUN_ID = `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

const readMarkedLines = async (filePath, marker) => {
  try {
    return (await readFile(filePath, "utf8"))
      .split("\n")
      .filter((line) => line.includes(marker));
  } catch {
    return [];
  }
};

/** writeData resolves once the line is in the stream buffer, so wait until it reached the file */
const waitForMarkedLines = async (filePath, marker, count) => {
  for (let i = 0; i < 200; i++) {
    const lines = await readMarkedLines(filePath, marker);
    if (lines.length >= count) {
      return lines;
    }
    await sleep(25);
  }
  throw new Error(`timeout waiting for ${count} marked lines in ${filePath}`);
};

const exists = async (filePath) => {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
};

const REPORT_OPTIONS = {
  symbol: "BTCUSDT",
  strategyName: `writer-dispose-${RUN_ID}`,
  exchangeName: "test-ex",
  frameName: "test-frame",
  signalId: "signal-1",
  walkerName: "",
};

test("ReportWriter: clear() ends the retired stream and continues the journal, adapter switch takes effect immediately", async ({ pass, fail }) => {
  const filePath = join(process.cwd(), "dump", "report", "walker.jsonl");
  const marker = `report-${RUN_ID}`;
  ReportWriter.useJsonl();
  try {
    await ReportWriter.writeData("walker", { marker, step: 1 }, REPORT_OPTIONS);
    const first = await waitForMarkedLines(filePath, marker, 1);
    if (first.length !== 1) {
      fail(`Expected one marked line after the first write, got ${first.length}`);
      return;
    }
    // Same as the CLI after process.chdir(): the old ReportBase must be ended, the file untouched
    ReportWriter.clear();
    await ReportWriter.writeData("walker", { marker, step: 2 }, REPORT_OPTIONS);
    const second = await waitForMarkedLines(filePath, marker, 2);
    if (second.length !== 2) {
      fail(`Expected two marked lines after clear() + write, got ${second.length}`);
      return;
    }
    // Before the fix the memoized ReportBase kept serving "walker" after useDummy()
    ReportWriter.useDummy();
    await ReportWriter.writeData("walker", { marker, step: 3 }, REPORT_OPTIONS);
    await sleep(150);
    const third = await readMarkedLines(filePath, marker);
    if (third.length !== 2) {
      fail(`Expected the dummy adapter to take over at once, journal grew to ${third.length} marked lines`);
      return;
    }
    const steps = second.map((line) => JSON.parse(line).data.step);
    if (JSON.stringify(steps) !== JSON.stringify([1, 2])) {
      fail(`Expected steps [1,2] in file order, got ${JSON.stringify(steps)}`);
      return;
    }
    pass("report stream disposed on clear(), journal continued, adapter switch immediate");
  } finally {
    ReportWriter.useDummy();
  }
});

test("MarkdownWriter: clear() ends the retired JSONL stream and useMd() switches every type at once", async ({ pass, fail }) => {
  const jsonlPath = join(process.cwd(), "dump", "markdown", "walker.jsonl");
  const marker = `markdown-${RUN_ID}`;
  const mdDir = join("dump", "markdown-test", RUN_ID);
  const mdFile = `${marker}.md`;
  const options = {
    path: mdDir,
    file: mdFile,
    symbol: "BTCUSDT",
    strategyName: `writer-dispose-${RUN_ID}`,
    exchangeName: "test-ex",
    frameName: "test-frame",
    signalId: "signal-1",
  };
  MarkdownWriter.useJsonl();
  try {
    await MarkdownWriter.writeData("walker", `# ${marker} 1`, options);
    await waitForMarkedLines(jsonlPath, marker, 1);
    MarkdownWriter.clear();
    await MarkdownWriter.writeData("walker", `# ${marker} 2`, options);
    const lines = await waitForMarkedLines(jsonlPath, marker, 2);
    if (lines.length !== 2) {
      fail(`Expected two marked JSONL lines across clear(), got ${lines.length}`);
      return;
    }
    // Switching to the folder adapter must retire the JSONL instance for "walker" immediately
    MarkdownWriter.useMd();
    await MarkdownWriter.writeData("walker", `# ${marker} 3`, options);
    await sleep(150);
    const afterSwitch = await readMarkedLines(jsonlPath, marker);
    if (afterSwitch.length !== 2) {
      fail(`Expected the JSONL journal to stop growing after useMd(), got ${afterSwitch.length}`);
      return;
    }
    if (!(await exists(join(process.cwd(), mdDir, mdFile)))) {
      fail("Expected the folder adapter to write the .md file after the switch");
      return;
    }
    pass("markdown JSONL stream disposed on clear(), useMd() took over at once");
  } finally {
    MarkdownWriter.useDummy();
  }
});

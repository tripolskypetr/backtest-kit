import { appendFile } from "node:fs/promises";
import { capture } from "./observations.mjs";

const rows = await capture(process.argv[2], process.env.ALPHAI_API_KEY);
if (rows.length) {
  await appendFile("observations.jsonl", rows.map(row => JSON.stringify(row) + "\n").join(""));
}
console.log("Recorded %d observations", rows.length);

import "./config/setup.mjs"

import { run } from 'worker-testbed'

// The live mirror of e2e/lockstep.test.mjs on REAL minute candles: several
// Live.background runs in one process, CC_ENABLE_LOCKSTEP on and off. Every case
// takes minutes of wall-clock time, so it is not part of test/index.mjs:
// `node ./test/_run_live_lockstep.mjs`. The same cases on an accelerated clock
// are e2e/live_lockstep_fast.test.mjs, part of test/index.mjs.
import "./e2e/live_lockstep_fast.test.mjs";

run(import.meta.url, () => {
    console.log("All tests are finished");
    // Give tape a beat to finalize the LAST test record: an immediate exit
    // races its onEnd tick and reports "test exited without ending"
    setTimeout(() => process.exit(-1), 250);
});

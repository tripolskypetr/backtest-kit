import "./config/setup.mjs"

import { run } from 'worker-testbed'

// The live mirror of e2e/lockstep.test.mjs: several Live.background runs in one
// process, CC_ENABLE_LOCKSTEP on and off, on real minute candles. About an hour
// end to end, so it is not part of test/index.mjs: `node ./test/_run_live_lockstep.mjs`
// (LIVE_LOCKSTEP_CASES=on,off,join for a subset; the tags are the first argument
// of every livetest() in the file).
import "./e2e/live_lockstep.test.mjs";

run(import.meta.url, () => {
    console.log("All tests are finished");
    // Give tape a beat to finalize the LAST test record: an immediate exit
    // races its onEnd tick and reports "test exited without ending"
    setTimeout(() => process.exit(-1), 250);
});

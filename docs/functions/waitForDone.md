---
title: docs/function/waitForDone
group: docs
---

# waitForDone

```ts
declare function waitForDone(): Promise<void>;
```

Resolves once every started run (Backtest / Live / Walker background) has settled: the runs of
this process are over. Called before the launch it waits for the first run to start, then for
every run to settle; called after them it resolves at once. Holds (`holdShutdown`) do not delay
it — this is the moment to report "finished" even when the process goes on serving.

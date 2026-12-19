---
title: docs/function/shutdown
group: docs
---

# shutdown

```ts
declare function shutdown(): Promise<void>;
```

Ends the process's runs gracefully: once every started run (Backtest / Live / Walker background)
has settled and every hold (`holdShutdown`) has been released, `shutdownEmitter` fires exactly
once, so that every component that holds something closes it — the core ends its report and log
streams, the database packages close their Mongo / Postgres / Redis clients — and the event loop
drains: Node exits on its own, no `process.exit`.

Call it once, at any time: before the launch (the CLI does, at startup — the emit then waits for
the first run to start and for every run to settle), during the runs, or after them (the emit is
immediate). A graceful SIGINT handler stops the runs and lets this call finish them: a stopped run
settles and the emit follows. Returns a promise resolved after the emit, for callers that want to
await the teardown. Subscribe with `listenShutdown` / `listenShutdownOnce`.

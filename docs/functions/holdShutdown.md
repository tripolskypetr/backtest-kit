---
title: docs/function/holdShutdown
group: docs
---

# holdShutdown

```ts
declare function holdShutdown(reason: string): () => void;
```

Keeps `shutdown()` from emitting while a component still needs what the shutdown would release:
a UI server that reads candles from the database after the runs, a notifier still delivering.
Returns the release; calling it twice counts once. The shutdown fires when the runs are over
and every hold has been released, so the holder's own teardown (closing the server) comes first
and the database clients close after it.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `reason` | What holds the shutdown, for the logs |

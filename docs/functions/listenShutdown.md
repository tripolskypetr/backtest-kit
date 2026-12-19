---
title: docs/function/listenShutdown
group: docs
---

# listenShutdown

```ts
declare function listenShutdown(fn: () => void | Promise<void>): () => void;
```

Subscribes to the shutdown event: the end of the process's runs (see `shutdown()`). Fires once,
when every started run has settled, so the listener closes what it holds — a database client, a
server, a timer — and the event loop can drain. A listener that throws is logged and does not
stop the other listeners or the teardown.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `fn` | Callback run once on shutdown, awaited before the emit resolves |

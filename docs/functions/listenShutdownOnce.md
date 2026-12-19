---
title: docs/function/listenShutdownOnce
group: docs
---

# listenShutdownOnce

```ts
declare function listenShutdownOnce(fn: () => void | Promise<void>): () => void;
```

Subscribes to the shutdown event for a single delivery: the listener runs once and is removed.
The shutdown fires once per process anyway; the variant exists for the symmetry of the `listen*Once`
family and for code that must not hold a subscription afterwards.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `fn` | Callback run once on shutdown |

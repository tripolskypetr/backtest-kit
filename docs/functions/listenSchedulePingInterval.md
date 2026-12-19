---
title: docs/function/listenSchedulePingInterval
group: docs
---

# listenSchedulePingInterval

```ts
declare function listenSchedulePingInterval(fn: (event: SchedulePingContract) => void, { interval }: IListenPingIntervalOptions): () => void;
```

Subscribes to schedule ping events on a time grid anchored at the resting entry's creation time.

The first schedule ping of a scheduled signal is skipped; afterwards the callback runs
once per `interval` elapsed since `event.data.scheduledAt`.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `fn` | Callback function to handle the thinned schedule ping events |
| `__1` | |

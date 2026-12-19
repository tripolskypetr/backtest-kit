---
title: docs/function/listenActivePingInterval
group: docs
---

# listenActivePingInterval

```ts
declare function listenActivePingInterval(fn: (event: ActivePingContract) => void, { interval }: IListenPingIntervalOptions): () => void;
```

Subscribes to active ping events on a time grid anchored at the position's open time.

The first active ping of a position is skipped; afterwards the callback runs once
per `interval` elapsed since `event.data.pendingAt` (open + 1·interval, open + 2·interval, …).

## Parameters

| Parameter | Description |
|-----------|-------------|
| `fn` | Callback function to handle the thinned active ping events |
| `__1` | |

---
title: docs/function/listenIdlePingInterval
group: docs
---

# listenIdlePingInterval

```ts
declare function listenIdlePingInterval(fn: (event: IdlePingContract) => void, { interval }: IListenPingIntervalOptions): () => void;
```

Subscribes to idle ping events on a time grid.

There is no position to anchor on: the first idle ping of an execution is
delivered and anchors the grid, the following ones are delivered once per
`interval` from it. A position opening and closing in between does not move
the anchor.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `fn` | Callback function to handle the thinned idle ping events |
| `__1` | |

---
title: docs/function/listenIdlePing
group: docs
---

# listenIdlePing

```ts
declare function listenIdlePing(fn: (event: IdlePingContract) => void): () => void;
```

Subscribes to idle ping events with queued async processing.

Emits every tick when there is no pending or scheduled signal being monitored.
Before every delivery the listener asks the strategy for a pending position AND for a
resting entry and skips the ping when either exists. Both count a signal as present while
a deferred change still holds it (a close, a fill, a cancel or an activation waiting for
its drain, a refused open waiting for its retry), so the idle tick the engine returns from
those windows reaches the schema's `onIdle` but not this callback.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `fn` | Callback function to handle idle ping events |

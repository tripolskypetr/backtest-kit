---
title: docs/interface/ILog
group: docs
---

# ILog

Extended logger interface with log history access.
Combines the framework severity levels ({@link ILogger}) with the AI agent channel ({@link IAgentLogger}).

## Methods

### getList

```ts
getList: () => Promise<ILogEntry[]>
```

Returns all stored log entries.

### dispose

```ts
dispose: () => void
```

Releases resources held by the adapter (open file handles, streams).
Called by LogAdapter when the active adapter is replaced or cleared and
on shutdown. Optional: in-memory adapters have nothing to release.

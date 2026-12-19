---
title: docs/interface/IFrameParams
group: docs
---

# IFrameParams

Frame parameters passed to ClientFrame constructor.
Extends IFrameSchema with logger instance for internal logging.

## Properties

### logger

```ts
logger: ILogger
```

Logger service for debug output

### entryInterval

```ts
entryInterval: FrameInterval
```

Resolved tick interval: `entryInterval`, or `interval`, or `"1m"` (see IFrameSchema)

### watchInterval

```ts
watchInterval: FrameInterval
```

Resolved watch interval: `watchInterval` or `"1m"` (see IFrameSchema)

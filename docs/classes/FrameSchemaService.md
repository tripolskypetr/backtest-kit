---
title: docs/class/FrameSchemaService
group: docs
---

# FrameSchemaService

Service for managing frame schema registry.

Uses ToolRegistry from functools-kit for type-safe schema storage.
Frames are registered via addFrame() and retrieved by name.

## Constructor

```ts
constructor();
```

## Properties

### loggerService

```ts
loggerService: { readonly methodContextService: { readonly context: IMethodContext; }; readonly executionContextService: { readonly context: IExecutionContext; }; ... 7 more ...; setLogger: (logger: ILogger) => void; }
```

### _registry

```ts
_registry: any
```

### validateShallow

```ts
validateShallow: any
```

Validates frame schema structure for required properties.

Performs shallow validation to ensure all required properties exist
and have correct types before registration in the registry.

## Methods

### register

```ts
register(key: FrameName, value: IFrameSchema): void;
```

Registers a new frame schema.

### override

```ts
override(key: FrameName, value: Partial<IFrameSchema>): IFrameSchema;
```

Overrides an existing frame schema with partial updates.

### getEntryInterval

```ts
getEntryInterval(key: FrameName): FrameInterval;
```

Tick interval of a frame: spacing of its timeframe array (how often
`getSignal` runs). Resolves `entryInterval`, then the `interval` alias,
then `"1m"`.

### getWatchInterval

```ts
getWatchInterval(key: FrameName): FrameInterval;
```

Watch interval of a frame: stride of the candle loops that re-evaluate an
open or scheduled signal. Resolves `watchInterval`, then `"1m"` (every
candle); it does NOT follow `interval` / `entryInterval`.

### get

```ts
get(key: FrameName): IFrameSchema;
```

Retrieves a frame schema by name.

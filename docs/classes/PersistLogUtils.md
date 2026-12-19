---
title: docs/class/PersistLogUtils
group: docs
---

# PersistLogUtils

Utility class for managing log entry persistence.

Features:
- Default backend is the JSONL journal (PersistLogJsonlInstance): one
  append-only `./dump/data/log/log.jsonl`, new ids appended as one chunk,
  reads return the newest `CC_MAX_LOG_LINES` entries. `useJson()` switches
  to one file per entry (PersistLogInstance), `useJsonl()` switches back
- Cached singleton instance; it holds open handles, so `clear()` and
  adapter switches dispose it first
- Custom adapter support

Used by LogPersistUtils for log entry persistence.

## Constructor

```ts
constructor();
```

## Properties

### PersistLogInstanceCtor

```ts
PersistLogInstanceCtor: any
```

Constructor used to create the global log instance.
Replaceable via usePersistLogAdapter() / useJsonl() / useJson() / useDummy().

### _logInstance

```ts
_logInstance: any
```

Cached singleton log instance. Lazily created on first access.
Reset to null by clear() and usePersistLogAdapter().

### getLogInstance

```ts
getLogInstance: any
```

Returns the cached log instance, creating it on first access.

### readLogData

```ts
readLogData: () => Promise<LogData>
```

Reads all persisted log entries.
Lazily initializes the instance on first access.

### writeLogData

```ts
writeLogData: (logData: LogData) => Promise<void>
```

Writes log entries (append-only — duplicates by id are skipped).
Lazily initializes the instance on first access.

## Methods

### usePersistLogAdapter

```ts
usePersistLogAdapter(Ctor: TPersistLogInstanceCtor): void;
```

Registers a custom IPersistLogInstance constructor.
Drops the cached instance so the next access uses the new adapter.

### clear

```ts
clear(): void;
```

Drops the cached log instance.
Call when process.cwd() changes between strategy iterations.

### useJson

```ts
useJson(): void;
```

Switches to the per-entry file layout (PersistLogInstance).

### useJsonl

```ts
useJsonl(): void;
```

Switches to the default JSONL journal (PersistLogJsonlInstance).

### useDummy

```ts
useDummy(): void;
```

Switches to PersistLogDummyInstance (all operations are no-ops).

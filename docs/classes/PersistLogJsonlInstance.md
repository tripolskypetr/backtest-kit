---
title: docs/class/PersistLogJsonlInstance
group: docs
---

# PersistLogJsonlInstance

Implements `IPersistLogInstance`

Default (JSONL) implementation of IPersistLogInstance.

One journal at `./dump/data/log/log.jsonl`, one entry per line. Log entries
carry a fresh random id and are never edited, so the journal is strictly
append-only: `writeLogData` receives the consumer's whole buffer (up to
CC_MAX_LOG_LINES entries) and appends only the ids not yet indexed.

`readLogData` replays the journal as a stream and returns the NEWEST
`CC_MAX_LOG_LINES` entries in file order — the consumer keeps exactly that
window — while the journal itself stays unbounded and intact for debugging.

## Constructor

```ts
constructor();
```

## Properties

### _storage

```ts
_storage: any
```

Underlying journal for log entries

## Methods

### waitForInit

```ts
waitForInit(initial: boolean): Promise<void>;
```

Initializes the underlying journal (index, read handle, append stream).

### readLogData

```ts
readLogData(): Promise<LogData>;
```

Streams the journal and returns the newest `CC_MAX_LOG_LINES` entries.

### writeLogData

```ts
writeLogData(logData: LogData): Promise<void>;
```

Appends the entries whose id is not yet in the journal, as one chunk.

### dispose

```ts
dispose(): void;
```

Closes the journal handles. The file stays on disk.

---
title: docs/class/PersistJsonlBase
group: docs
---

# PersistJsonlBase

Base class for append-only JSONL persistence: one journal file per entity,
one JSON document per line, never rewritten.

Features:
- `waitForInit` streams the journal once and keeps only `key -&gt; byte range`
  in memory, so multi-GB files cost RAM proportional to the record count,
  not the file size
- A single append stream (`flags: "a"`) stays open for the instance lifetime;
  appends are serialized through a queue and resolve only after the bytes
  reached the file descriptor, so a key found in the index is always readable
- Point reads go through one persistent read handle by offset; neighbouring
  records are coalesced into one syscall
- `entries()` replays the whole journal as an async iterator for consumers
  that need everything (or its tail) without holding the file in memory
- Nothing is ever deleted or compacted: a record written twice simply has two
  lines and the LAST one wins; unreadable lines and crash fragments are kept
  and reported, which makes the journal the debugging record of the process

Suited for write-once keys (candles, log entries, notifications). Adapters
that rewrite the same key many times (positions updated every tick, soft
deletes) keep the per-key `PersistJsonBase` layout instead.

## Constructor

```ts
constructor(entityName: string, baseDir: string, keyOf: (row: T) => string);
```

## Properties

### entityName

```ts
entityName: string
```

### baseDir

```ts
baseDir: string
```

### keyOf

```ts
keyOf: (row: T) => string
```

### _filePath

```ts
_filePath: string
```

Absolute or cwd-relative path of the journal file

### _index

```ts
_index: Map<string, IJsonlLocation>
```

`key -&gt; byte range` of the LAST line written for that key

### _size

```ts
_size: number
```

Current journal length in bytes; the offset the next append lands at

### _readHandle

```ts
_readHandle: any
```

Persistent read handle for offset reads, null until initialized or after dispose

### _stream

```ts
_stream: WriteStream
```

Append stream, null until initialized or after dispose

### _streamError

```ts
_streamError: Error
```

First stream error; every later append fails fast with it

### _unsubscribeShutdown

```ts
_unsubscribeShutdown: () => void
```

Unsubscribe handle of the shutdownEmitter subscription

### __@JSONL_BASE_WAIT_FOR_INIT_SYMBOL@3890

```ts
__@JSONL_BASE_WAIT_FOR_INIT_SYMBOL@3890: (() => Promise<void>) & ISingleshotClearable<() => Promise<void>>
```

### __@JSONL_BASE_WRITE_SYMBOL@3891

```ts
__@JSONL_BASE_WRITE_SYMBOL@3891: IWrappedQueuedFn<void | unique symbol, [rows: T[]]>
```

Queued, timeout-protected append. The byte range is reserved BEFORE the
write is issued: the stream preserves write order, so an append that
starts after a timeout here still lands behind these bytes and the
reserved offsets stay exact. The index is updated only after the bytes
reached the file descriptor, so a reader that finds the key is
guaranteed to see the record.

## Methods

### waitForInit

```ts
waitForInit(initial: boolean): Promise<void>;
```

Initializes the journal: creates the file, builds the index with one
streaming pass, opens the read handle and the append stream.
Uses singleshot so repeated calls are no-ops.

### has

```ts
has(key: string): boolean;
```

Whether a record with this key is indexed.

### keys

```ts
keys(): IterableIterator<string>;
```

Indexed keys in journal (insertion) order. Synchronous: the index is in memory.

### readValue

```ts
readValue(key: string): Promise<T>;
```

Reads one record by key.

### readMany

```ts
readMany(keys: string[]): Promise<T[]>;
```

Reads several records by key, in the order of `keys`. Byte ranges are
sorted and neighbours within JSONL_BASE_READ_COALESCE_GAP are fetched
with one syscall, so a contiguous window costs a single read.

### writeValues

```ts
writeValues(rows: T[]): Promise<void>;
```

Appends records as one chunk and indexes them once the bytes are on the
file descriptor. Keys that already exist get a NEW line; the index then
points at the newest one and the old line stays in the journal.

### writeValue

```ts
writeValue(row: T): Promise<void>;
```

Appends one record. See writeValues.

### entries

```ts
entries(): AsyncGenerator<T>;
```

Replays every readable record of the journal in file order as an async
iterator. Duplicated keys appear as many times as they were written;
unreadable lines are reported and skipped. The file is streamed, so the
consumer decides how much to keep.

### dispose

```ts
dispose(): void;
```

Ends the append stream and closes the read handle. Called by the owning
Utils on `clear()` / adapter switch and on shutdownEmitter. The journal
on disk is untouched; a new instance re-indexes it.

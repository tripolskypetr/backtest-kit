---
title: docs/class/ReportBase
group: docs
---

# ReportBase

Implements `TReportBase`

JSONL-based report adapter with append-only writes.

Features:
- Writes events as JSONL entries to a single file per report type
- Stream-based writes with backpressure handling
- 15-second timeout protection for write operations
- Automatic directory creation
- Error handling via exitEmitter
- Search metadata for filtering (symbol, strategy, exchange, frame, signalId, walkerName)

File format: ./dump/report/{reportName}.jsonl
Each line contains: reportName, data, metadata, timestamp

Use this adapter for event logging and post-processing analytics.

## Constructor

```ts
constructor(reportName: keyof IReportTarget, baseDir: string);
```

## Properties

### reportName

```ts
reportName: keyof IReportTarget
```

### baseDir

```ts
baseDir: string
```

### _filePath

```ts
_filePath: string
```

Absolute path to the JSONL file for this report type

### _stream

```ts
_stream: WriteStream
```

WriteStream instance for append-only writes, null until initialized

### _unsubscribeShutdown

```ts
_unsubscribeShutdown: () => void
```

Unsubscribe handle of the shutdownEmitter subscription, null until initialized or after dispose

### __@WAIT_FOR_INIT_SYMBOL@6560

```ts
__@WAIT_FOR_INIT_SYMBOL@6560: (() => Promise<void>) & ISingleshotClearable<() => Promise<void>>
```

Singleshot initialization function that creates directory and stream.
Protected by singleshot to ensure one-time execution.
Sets up error handler that emits to exitEmitter.

### __@WRITE_SAFE_SYMBOL@6561

```ts
__@WRITE_SAFE_SYMBOL@6561: IWrappedQueuedFn<void | unique symbol, [line: string]>
```

Timeout-protected write function with backpressure handling.
Waits for drain event if write buffer is full.
Times out after 15 seconds and returns TIMEOUT_SYMBOL.
A line that reaches the queue after dispose() is reported and dropped:
the stream is already ended and writing to it would raise through exitEmitter.

## Methods

### waitForInit

```ts
waitForInit(initial: boolean): Promise<void>;
```

Initializes the JSONL file and write stream.
Safe to call multiple times - singleshot ensures one-time execution.

### write

```ts
write<T = any>(data: T, options: IReportDumpOptions): Promise<void>;
```

Writes event data to JSONL file with metadata.
Appends a single line with JSON object containing:
- reportName: Type of report
- data: Event data object
- Search flags: symbol, strategyName, exchangeName, frameName, signalId, walkerName
- timestamp: Current timestamp in milliseconds

### dispose

```ts
dispose(): void;
```

Ends the append stream and drops the shutdown subscription. Called by
ReportWriterAdapter when this instance is replaced or cleared and on
shutdown. The file on disk is untouched.

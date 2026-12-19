---
title: docs/class/PersistNotificationJsonlInstance
group: docs
---

# PersistNotificationJsonlInstance

Implements `IPersistNotificationInstance`

Default (JSONL) implementation of IPersistNotificationInstance.

One journal per mode at `./dump/data/notification/&lt;backtest&vert;live&gt;.jsonl`,
one notification per line. Every notification is created with a fresh random
id and never edited afterwards, so the journal is strictly append-only:
`writeNotificationData` receives the consumer's whole window (up to
CC_MAX_NOTIFICATIONS) and appends only the ids not yet indexed.

`readNotificationData` replays the journal as a stream and returns the
NEWEST `CC_MAX_NOTIFICATIONS` records in file order — the consumer keeps
exactly that window — while the journal stays unbounded and intact for
debugging. `dispose()` of the consumer only empties its in-memory window;
nothing is removed from the journal, exactly like the per-file layout.

## Constructor

```ts
constructor(backtest: boolean);
```

## Properties

### backtest

```ts
backtest: boolean
```

### _storage

```ts
_storage: any
```

Underlying journal for this mode

## Methods

### waitForInit

```ts
waitForInit(initial: boolean): Promise<void>;
```

Initializes the underlying journal (index, read handle, append stream).

### readNotificationData

```ts
readNotificationData(): Promise<NotificationData>;
```

Streams the journal and returns the newest `CC_MAX_NOTIFICATIONS` records
with the non-serializable fields restored.

### writeNotificationData

```ts
writeNotificationData(notifications: NotificationData): Promise<void>;
```

Appends the notifications whose id is not yet in the journal, as one chunk.

### dispose

```ts
dispose(): void;
```

Closes the journal handles. The file stays on disk.

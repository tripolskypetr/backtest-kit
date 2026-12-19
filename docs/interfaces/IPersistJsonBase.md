---
title: docs/interface/IPersistJsonBase
group: docs
---

# IPersistJsonBase

Persistence interface for custom adapters.
Defines only the essential CRUD operations required for persistence.
Custom adapters should implement this interface.

Architecture:
- IPersistJsonBase: Public API for custom adapters (5 methods: waitForInit, readValue, hasValue, writeValue, keys)
- PersistJsonBase: Default implementation with keys() method for validation and iteration
- TPersistJsonBaseCtor: Constructor type requiring IPersistJsonBase

## Methods

### waitForInit

```ts
waitForInit: (initial: boolean) => Promise<void>
```

Initialize persistence directory and validate existing files.
Uses singleshot to ensure one-time execution.

### readValue

```ts
readValue: (entityId: EntityId) => Promise<Entity>
```

Read entity from persistence storage.

### hasValue

```ts
hasValue: (entityId: EntityId) => Promise<boolean>
```

Check if entity exists in storage.

### writeValue

```ts
writeValue: (entityId: EntityId, entity: Entity) => Promise<void>
```

Write entity to storage with atomic file writes.

### keys

```ts
keys: () => AsyncGenerator<EntityId, any, any>
```

Async generator yielding all entity IDs.
Sorted alphanumerically.
Used for iteration and validation.

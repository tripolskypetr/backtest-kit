---
title: docs/type/TPersistBaseCtor
group: docs
---

# TPersistBaseCtor

```ts
type TPersistBaseCtor<EntityName extends string = string, Entity extends IEntity | null = IEntity> = new (entityName: EntityName, baseDir: string) => IPersistBase<Entity>;
```

Constructor type for PersistJsonBase.
Used for custom persistence adapters.

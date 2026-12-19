---
title: docs/type/TPersistJsonBaseCtor
group: docs
---

# TPersistJsonBaseCtor

```ts
type TPersistJsonBaseCtor<EntityName extends string = string, Entity extends IEntity | null = IEntity> = new (entityName: EntityName, baseDir: string) => IPersistJsonBase<Entity>;
```

Constructor type for PersistJsonBase.
Used for custom persistence adapters.

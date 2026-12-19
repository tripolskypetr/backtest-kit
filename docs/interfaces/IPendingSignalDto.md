---
title: docs/interface/IPendingSignalDto
group: docs
---

# IPendingSignalDto

Signal dto for setPendingSignal: a position that is already open on the exchange.
Registered as pending at priceOpen right away (never scheduled), without the open gate.
Validated against the current price before it is written; other fields keep the ISignalDto defaults.

## Properties

### id

```ts
id: string
```

Signal identifier the broker knows the position by (clientOrderId), used by the close and check gates; auto-generated if not provided

### priceOpen

```ts
priceOpen: number
```

Price the position was actually opened at (may differ from the current market price)

---
title: docs/type/FrameInterval
group: docs
---

# FrameInterval

```ts
type FrameInterval = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "6h" | "8h" | "12h" | "1d";
```

Interval of a backtest frame: the granularity of the generated timeframe
array (`entryInterval`) and the stride of the candle loops that watch an
open or scheduled signal (`watchInterval`).

Minutes: 1m, 3m, 5m, 15m, 30m
Hours: 1h, 2h, 4h, 6h, 8h, 12h
Days: 1d

import type { ReactNode } from "react";

export interface ISegment<K extends string = string> {
    key: K;
    label: ReactNode;
}

interface ISegmentsProps<K extends string> {
    items: ISegment<K>[];
    value: K;
    onChange: (key: K) => void;
    /** Compact 30px segments of the mobile mode row */
    compact?: boolean;
    ariaLabel?: string;
}

/** Segmented control: Backtest | Live, candle intervals, Preview | Content */
export const Segments = <K extends string>({ items, value, onChange, compact = false, ariaLabel }: ISegmentsProps<K>) => (
    <div role="group" aria-label={ariaLabel} className="seg-group" style={compact ? { padding: 2 } : undefined}>
        {items.map((item) => (
            <button
                key={item.key}
                type="button"
                className={`seg${item.key === value ? " on" : ""}`}
                style={compact ? { height: 30, padding: "0 12px" } : undefined}
                aria-pressed={item.key === value}
                onClick={() => onChange(item.key)}
            >
                {item.label}
            </button>
        ))}
    </div>
);

export default Segments;

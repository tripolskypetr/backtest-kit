import { useEffect, type CSSProperties, type ReactNode, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

interface IVirtualListProps<T> {
    items: T[];
    itemKey: (item: T, index: number) => string | number;
    renderItem: (item: T, index: number) => ReactNode;
    /** Row height assumed before the row is measured */
    estimateSize?: number;
    gap?: number;
    /** Padding inside the scroll container */
    padding?: string | number;
    /** Called when the last rows scroll into view and `hasMore` is set */
    onEndReached?: () => void;
    hasMore?: boolean;
    /** Rendered after the rows (load-more hint, totals) */
    footer?: ReactNode;
    className?: string;
    style?: CSSProperties;
}

/**
 * Windowed list: only the rows in view (plus a small overscan) are in the DOM,
 * rows are measured after render so cards of any height work. The list is its
 * own scroll container and fills the flex parent (`flex: 1; min-height: 0`).
 */
export const VirtualList = <T,>({
    items,
    itemKey,
    renderItem,
    estimateSize = 72,
    gap = 0,
    padding,
    onEndReached,
    hasMore = false,
    footer,
    className,
    style,
}: IVirtualListProps<T>) => {
    const scrollRef = useRef<HTMLDivElement>(null);

    const virtualizer = useVirtualizer({
        count: items.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => estimateSize,
        overscan: 8,
        gap,
        getItemKey: (index) => itemKey(items[index], index),
    });

    const rows = virtualizer.getVirtualItems();
    const lastIndex = rows.length ? rows[rows.length - 1].index : -1;

    useEffect(() => {
        if (hasMore && onEndReached && items.length && lastIndex >= items.length - 4) {
            onEndReached();
        }
    }, [lastIndex, hasMore, items.length, onEndReached]);

    return (
        <div ref={scrollRef} className={className} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding, ...style }}>
            <div style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%" }}>
                {rows.map((row) => (
                    <div
                        key={row.key}
                        data-index={row.index}
                        ref={virtualizer.measureElement}
                        style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${row.start}px)` }}
                    >
                        {renderItem(items[row.index], row.index)}
                    </div>
                ))}
            </div>
            {footer}
        </div>
    );
};

export default VirtualList;

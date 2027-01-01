import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Offset pages over an already loaded (and filtered) list: the first `limit`
 * rows are shown, `more()` reveals the next page; a new list restarts paging.
 */
export const usePagedList = <T>(rows: T[] | null, limit: number) => {
    const [shown, setShown] = useState(limit);

    useEffect(() => {
        setShown(limit);
    }, [rows, limit]);

    const total = rows?.length ?? 0;
    const items = useMemo(() => (rows || []).slice(0, shown), [rows, shown]);
    const hasMore = shown < total;
    const more = useCallback(() => setShown((value) => Math.min(total, value + limit)), [total, limit]);

    return { items, total, hasMore, more };
};

export default usePagedList;

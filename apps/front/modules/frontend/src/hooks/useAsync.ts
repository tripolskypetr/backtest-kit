import { useCallback, useEffect, useRef, useState } from "react";

export interface IAsyncState<T> {
    data: T | null;
    loading: boolean;
    error: Error | null;
    /** Re-runs the loader; the previous data stays visible while loading */
    reload: () => Promise<void>;
}

/**
 * Loads data for a view. `deps` restart the load (with a fresh loading state);
 * `reload` repeats it keeping the current data on screen. Results of an
 * outdated run are dropped.
 */
export const useAsync = <T>(loader: () => Promise<T>, deps: unknown[] = []): IAsyncState<T> => {
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);
    const runRef = useRef(0);
    const loaderRef = useRef(loader);
    loaderRef.current = loader;

    const run = useCallback(async (reset: boolean) => {
        const current = ++runRef.current;
        if (reset) {
            setData(null);
        }
        setLoading(true);
        setError(null);
        try {
            const result = await loaderRef.current();
            if (current !== runRef.current) {
                return;
            }
            setData(result);
        } catch (e) {
            if (current !== runRef.current) {
                return;
            }
            setError(e instanceof Error ? e : new Error(String(e)));
        } finally {
            if (current === runRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        void run(true);
        return () => {
            runRef.current++;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);

    const reload = useCallback(() => run(false), [run]);

    return { data, loading, error, reload };
};

export default useAsync;

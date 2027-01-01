import { useCallback, useEffect, useRef, useState } from "react";

export interface ILazyEntry<T> {
    data: T | null;
    loading: boolean;
    error: Error | null;
}

export interface ILazyMap<K extends string, T> {
    /** State of a key; null until `load` was asked for it */
    get: (key: K) => ILazyEntry<T> | null;
    /** Starts the load of a key once; `force` repeats it (retry after an error) */
    load: (key: K, force?: boolean) => void;
}

/**
 * Loads values by key on demand and keeps them for the life of the component:
 * a tab asks for its key when it opens, switching back to it costs no request.
 * Results of a superseded run of the same key are dropped.
 */
export const useLazyMap = <K extends string, T>(loader: (key: K) => Promise<T>): ILazyMap<K, T> => {
    const cacheRef = useRef(new Map<K, ILazyEntry<T>>());
    const tokenRef = useRef(new Map<K, number>());
    const mountedRef = useRef(true);
    const loaderRef = useRef(loader);
    loaderRef.current = loader;
    const [, setVersion] = useState(0);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const load = useCallback((key: K, force = false) => {
        const existing = cacheRef.current.get(key);
        if (existing && !force) {
            return;
        }
        const token = (tokenRef.current.get(key) || 0) + 1;
        tokenRef.current.set(key, token);
        cacheRef.current.set(key, { data: existing?.data ?? null, loading: true, error: null });
        setVersion((value) => value + 1);
        const settle = (entry: ILazyEntry<T>) => {
            if (!mountedRef.current || tokenRef.current.get(key) !== token) {
                return;
            }
            cacheRef.current.set(key, entry);
            setVersion((value) => value + 1);
        };
        loaderRef.current(key).then(
            (data) => settle({ data, loading: false, error: null }),
            (e) => settle({ data: existing?.data ?? null, loading: false, error: e instanceof Error ? e : new Error(String(e)) }),
        );
    }, []);

    const get = useCallback((key: K) => cacheRef.current.get(key) || null, []);

    return { get, load };
};

export default useLazyMap;

import { ttl as ttlBase } from "functools-kit";

type TtlParams<A extends unknown[], K> = {
    key?: (args: A) => K;
    timeout?: number;
};

/**
 * ttl кэширует и rejected-промисы: разовый сетевой сбой залипает на весь
 * timeout (для getAveragePrice это 2.5 минуты ошибки в торговой модалке без
 * ретрая). Обёртка сбрасывает ключ при reject, чтобы следующий вызов повторил
 * запрос. Сам rejected-промис доходит до всех, кто его уже ждал.
 */
export const ttl = <T extends (...args: A) => unknown, A extends unknown[], K = string>(
    run: T,
    params?: TtlParams<A, K>,
): ReturnType<typeof ttlBase<T, K>> => {
    const wrappedRun = ((...args: A) => {
        const result = run(...args);
        if (result instanceof Promise) {
            result.catch(() => {
                if (params?.key) {
                    wrapped.clear(params.key(args));
                } else {
                    wrapped.clear();
                }
            });
        }
        return result;
    }) as T;
    const wrapped = ttlBase<T, K>(wrappedRun, params as Parameters<typeof ttlBase<T, K>>[1]);
    return wrapped;
};

export default ttl;

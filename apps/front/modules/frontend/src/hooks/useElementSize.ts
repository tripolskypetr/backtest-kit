import { useEffect, useRef, useState, type RefObject } from "react";

export interface IElementSize {
    width: number;
    height: number;
}

/** Live size of an element through a ResizeObserver: charts that fill their card read it instead of a fixed box */
export const useElementSize = <T extends HTMLElement>(): [RefObject<T>, IElementSize] => {
    const ref = useRef<T>(null);
    const [size, setSize] = useState<IElementSize>({ width: 0, height: 0 });

    useEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const observer = new ResizeObserver(() => {
            const { width, height } = element.getBoundingClientRect();
            setSize((current) => (Math.round(current.width) === Math.round(width) && Math.round(current.height) === Math.round(height) ? current : { width, height }));
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return [ref, size];
};

export default useElementSize;

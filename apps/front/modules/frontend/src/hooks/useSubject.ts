import { useEffect, useState } from "react";
import type { Subject } from "functools-kit";

/** Latest value of a Subject, starting from `initial` */
export const useSubject = <T>(subject: Subject<T>, initial: T): T => {
    const [value, setValue] = useState<T>(initial);
    useEffect(() => subject.subscribe(setValue), [subject]);
    return value;
};

export default useSubject;

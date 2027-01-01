import { createContext, useContext, useEffect, type ReactNode, useState, useMemo } from "react";

export interface IPageCrumbs {
    /** Page title of the mobile app bar */
    title: string;
    /** Breadcrumb trail of the desktop header, last item is the current page */
    crumbs: string[];
}

interface ICrumbsContext {
    value: IPageCrumbs | null;
    setValue: (value: IPageCrumbs | null) => void;
}

const CrumbsContext = createContext<ICrumbsContext>({
    value: null,
    setValue: () => undefined,
});

export const CrumbsProvider = ({ children }: { children: ReactNode }) => {
    const [value, setValue] = useState<IPageCrumbs | null>(null);
    const context = useMemo(() => ({ value, setValue }), [value]);
    return <CrumbsContext.Provider value={context}>{children}</CrumbsContext.Provider>;
};

export const useCrumbs = () => useContext(CrumbsContext).value;

/** Pages declare their title and breadcrumb trail; the shell renders them in the header */
export const usePageCrumbs = (title: string, crumbs: string[]) => {
    const { setValue } = useContext(CrumbsContext);
    const key = `${title}\u0000${crumbs.join("\u0000")}`;
    useEffect(() => {
        setValue({ title, crumbs });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
};

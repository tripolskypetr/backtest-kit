import { useEffect, useState } from "react";

import { getLocale, localeChangedSubject, type Locale } from "./t";

/** Current locale; re-renders the subscriber when the globe button changes it */
export const useLocale = (): Locale => {
    const [locale, setLocaleState] = useState<Locale>(getLocale);
    useEffect(() => localeChangedSubject.subscribe(setLocaleState), []);
    return locale;
};

export default useLocale;

import { useEffect, useState } from "react";

import { CC_MOBILE_BREAKPOINT } from "../config/params";

const QUERY = `(max-width: ${CC_MOBILE_BREAKPOINT}px)`;

/** Mobile layout (drawer, bottom nav, sheets) at or below 768 px */
export const useIsMobile = (): boolean => {
    const [isMobile, setIsMobile] = useState(() => window.matchMedia(QUERY).matches);
    useEffect(() => {
        const media = window.matchMedia(QUERY);
        const handler = (event: MediaQueryListEvent) => setIsMobile(event.matches);
        media.addEventListener("change", handler);
        return () => media.removeEventListener("change", handler);
    }, []);
    return isMobile;
};

export default useIsMobile;

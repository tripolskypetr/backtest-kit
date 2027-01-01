import { forwardRef } from "react";
import { Link, useLocation, type LinkProps } from "react-router-dom";

/** Router link that carries the `?locale=` query along */
export const AppLink = forwardRef<HTMLAnchorElement, LinkProps>(({ to, ...props }, ref) => {
    const { search } = useLocation();
    const locale = new URLSearchParams(search).get("locale");
    let target = to;
    if (locale && typeof to === "string") {
        const [pathname, query = ""] = to.split("?");
        const params = new URLSearchParams(query);
        if (!params.has("locale")) {
            params.set("locale", locale);
        }
        target = `${pathname}?${params.toString()}`;
    }
    return <Link ref={ref} to={target} {...props} />;
});

AppLink.displayName = "AppLink";

export default AppLink;

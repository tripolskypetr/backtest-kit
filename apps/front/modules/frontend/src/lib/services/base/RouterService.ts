import type { Router } from "@remix-run/router";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "./LoggerService";

/**
 * Navigation from outside React (services, markdown links). The browser
 * router created in `src/router.tsx` is attached at bootstrap. Paths keep the
 * `?locale=` query so the chosen language survives navigation.
 */
export class RouterService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    private _router: Router | null = null;

    public attach = (router: Router) => {
        this._router = router;
        // The error screen is never a start page: a reload there begins from Main
        if (router.state.location.pathname === "/error_page") {
            router.navigate(this.withSearch("/main"), { replace: true });
        }
    };

    public get pathname() {
        return this._router?.state.location.pathname ?? window.location.pathname;
    }

    public withSearch = (path: string) => {
        const [pathname, query = ""] = path.split("?");
        const target = new URLSearchParams(query);
        const current = new URLSearchParams(window.location.search);
        const locale = current.get("locale");
        if (locale && !target.has("locale")) {
            target.set("locale", locale);
        }
        const search = target.toString();
        return search ? `${pathname}?${search}` : pathname;
    };

    public push = (path: string) => {
        this.loggerService.log("routerService push", { path });
        if (!this._router) {
            window.location.assign(this.withSearch(path));
            return;
        }
        this._router.navigate(this.withSearch(path));
    };

    public replace = (path: string) => {
        this.loggerService.log("routerService replace", { path });
        if (!this._router) {
            window.location.replace(this.withSearch(path));
            return;
        }
        this._router.navigate(this.withSearch(path), { replace: true });
    };

    public back = () => {
        this.loggerService.log("routerService back");
        if (!this._router) {
            window.history.back();
            return;
        }
        this._router.navigate(-1);
    };
}

export default RouterService;

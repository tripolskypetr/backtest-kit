import { Subject } from "functools-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "./LoggerService";

export type Mode = "backtest" | "live";

const STORAGE_KEY = "backtest-kit-ui2-mode";

/**
 * The single Backtest / Live switch of the application (header). Pages read
 * the mode to pick `storage_list/backtest | live`, `global/backtest_list |
 * live_list`, `markdown_view/backtest_* | live_*`. Kept in sessionStorage so
 * a reload keeps the choice; `/dashboard/:mode` and `/report/:mode` mirror it.
 */
export class ModeService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public readonly modeSubject = new Subject<Mode>();

    private _mode: Mode = this.restore();

    public get mode() {
        return this._mode;
    }

    public get backtest() {
        return this._mode === "backtest";
    }

    private restore(): Mode {
        const value = window.sessionStorage.getItem(STORAGE_KEY);
        return value === "live" ? "live" : "backtest";
    }

    public setMode = (mode: Mode) => {
        this.loggerService.log("modeService setMode", { mode });
        if (this._mode === mode) {
            return;
        }
        this._mode = mode;
        window.sessionStorage.setItem(STORAGE_KEY, mode);
        this.modeSubject.next(mode);
    };
}

export default ModeService;

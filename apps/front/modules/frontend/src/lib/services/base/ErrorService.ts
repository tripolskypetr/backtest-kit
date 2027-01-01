import { Subject } from "functools-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "./LoggerService";
import RouterService from "./RouterService";

export class ErrorService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly routerService = inject<RouterService>(TYPES.routerService);

    public readonly errorSubject = new Subject<Error>();

    /** The error the error page shows; it mounts after the subject has fired */
    private _lastError: Error | null = null;

    public get lastError() {
        return this._lastError;
    }

    public handleGlobalError = (error: Error) => {
        this.loggerService.error(error);
        this._lastError = error;
        // Replace, so Back does not return to the error screen
        this.routerService.replace("/error_page");
        this.errorSubject.next(error);
    };
}

export default ErrorService;

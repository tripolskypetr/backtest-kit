import { Subject, randomString } from "functools-kit";

export interface IAlert {
    key: string;
    message: string;
}

const ALERT_TIMEOUT = 2_500;

/** Short toast feedback after an action (copied, downloaded, failed) */
export class AlertService {
    public readonly alertSubject = new Subject<IAlert | null>();

    private _timeout: ReturnType<typeof setTimeout> | null = null;

    public notify = (message: string) => {
        if (this._timeout) {
            clearTimeout(this._timeout);
        }
        this.alertSubject.next({ key: randomString(), message });
        this._timeout = setTimeout(() => {
            this._timeout = null;
            this.alertSubject.next(null);
        }, ALERT_TIMEOUT);
    };
}

export default AlertService;

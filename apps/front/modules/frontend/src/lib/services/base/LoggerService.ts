export class LoggerService {
    private _enabled = false;

    public error = (error: Error) => {
        console.error(error);
    };

    public log = (msg: string, data?: Record<string, unknown>) => {
        this._enabled && console.log(msg, data);
    };

    public setEnabled = (enabled: boolean) => {
        this._enabled = enabled;
    };
}

export default LoggerService;

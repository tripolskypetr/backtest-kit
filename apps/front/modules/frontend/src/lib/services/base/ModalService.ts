import { Subject, randomString } from "functools-kit";

import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "./LoggerService";

export interface IControlContext {
    symbol: string;
    strategyName: string;
    exchangeName: string;
}

export interface IReportContext {
    symbol: string;
    strategyName: string;
    exchangeName: string;
    frameName: string;
    backtest: boolean;
}

/** Every global modal of the application with the data it needs to load itself */
export type ModalRequest =
    | { type: "signal"; signalId: string }
    | { type: "notification"; notificationId: string }
    | { type: "report"; context: IReportContext }
    | { type: "dump-content"; path: string }
    | { type: "wizard-open"; context: IControlContext }
    | { type: "wizard-average"; context: IControlContext }
    | { type: "wizard-breakeven"; context: IControlContext }
    | { type: "wizard-close"; context: IControlContext };

export type ModalEntry = ModalRequest & { key: string };

/**
 * Stack of the global modals. Opening a modal from another modal pushes it on
 * top; the Back arrow in the modal header pops it, Close empties the stack.
 */
export class ModalService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public readonly stackSubject = new Subject<ModalEntry[]>();

    private _stack: ModalEntry[] = [];

    public get stack() {
        return this._stack;
    }

    public get current(): ModalEntry | null {
        return this._stack.length ? this._stack[this._stack.length - 1] : null;
    }

    private emit = () => {
        this.stackSubject.next([...this._stack]);
    };

    public open = (request: ModalRequest) => {
        this.loggerService.log("modalService open", { request });
        this._stack = [...this._stack, { ...request, key: randomString() }];
        this.emit();
    };

    public back = () => {
        this.loggerService.log("modalService back");
        this._stack = this._stack.slice(0, -1);
        this.emit();
    };

    public close = () => {
        this.loggerService.log("modalService close");
        this._stack = [];
        this.emit();
    };

    public pickSignal = (signalId: string) => {
        this.open({ type: "signal", signalId });
    };

    public pickNotification = (notificationId: string) => {
        this.open({ type: "notification", notificationId });
    };

    public pickReport = (context: IReportContext) => {
        this.open({ type: "report", context });
    };

    public pickDumpContent = (path: string) => {
        this.open({ type: "dump-content", path });
    };

    public pickOpenPending = (context: IControlContext) => {
        this.open({ type: "wizard-open", context });
    };

    public pickAverageBuy = (context: IControlContext) => {
        this.open({ type: "wizard-average", context });
    };

    public pickBreakeven = (context: IControlContext) => {
        this.open({ type: "wizard-breakeven", context });
    };

    public pickClosePending = (context: IControlContext) => {
        this.open({ type: "wizard-close", context });
    };
}

export default ModalService;

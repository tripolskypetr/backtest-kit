import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

/** `replEval("...")` in the browser console evaluates a command on the backend */
export class ReplGlobalService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public eval = async (command: string): Promise<string | null> => {
        this.loggerService.log("replGlobalService eval", { command });
        try {
            const data = await request<string>("/api/v1/repl/eval", {
                data: { command },
            });
            console.log(data);
            return data;
        } catch (error) {
            console.error(error);
            return null;
        }
    };

    protected init = () => {
        this.loggerService.log("replGlobalService init");
        Object.assign(globalThis, { replEval: this.eval });
    };
}

export default ReplGlobalService;

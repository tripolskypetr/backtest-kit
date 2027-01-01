import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import { request } from "../../api/request";

export interface ISymbolData {
    icon: string;
    logo: string;
    symbol: string;
    displayName: string;
    color: string;
    priority: number;
    description: string;
    index: number;
}

type Pair = string;

const TTL_TIMEOUT = 45_000;

export class SymbolGlobalService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public getSymbolList = ttl(async (): Promise<Pair[]> => {
        this.loggerService.log("symbolGlobalService getSymbolList");
        return await request("/api/v1/dict/symbol/list");
    }, { timeout: TTL_TIMEOUT });

    public getSymbolMap = ttl(async (): Promise<Record<Pair, ISymbolData>> => {
        this.loggerService.log("symbolGlobalService getSymbolMap");
        return await request("/api/v1/dict/symbol/map");
    }, { timeout: TTL_TIMEOUT });

    public getSymbol = async (symbol: Pair): Promise<ISymbolData> => {
        this.loggerService.log("symbolGlobalService getSymbol", { symbol });
        return await request("/api/v1/dict/symbol/one", { id: symbol });
    };
}

export default SymbolGlobalService;

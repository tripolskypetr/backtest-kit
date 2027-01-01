import ioc from "../lib";
import type { ISymbolData } from "../lib/services/global/SymbolGlobalService";
import { useAsync } from "./useAsync";

/** `dict/symbol/map`: display name, icon and colour of every symbol */
export const useSymbolMap = () =>
    useAsync<Record<string, ISymbolData>>(() => ioc.symbolGlobalService.getSymbolMap(), []);

export default useSymbolMap;

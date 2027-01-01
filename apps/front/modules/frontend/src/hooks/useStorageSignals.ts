import type { IStorageSignalRow } from "backtest-kit";

import ioc from "../lib";
import type { Mode } from "../lib/services/base/ModeService";
import { useAsync } from "./useAsync";

/**
 * `storage_list/backtest | live` of the header mode. Backtest keeps the closed
 * rows; live also shows the opened (pending) ones.
 */
export const useStorageSignals = (mode: Mode, deps: unknown[] = []) =>
    useAsync<IStorageSignalRow[]>(async () => {
        if (mode === "live") {
            const rows = await ioc.storageViewService.listSignalLive();
            return rows.filter((row) => row.status === "closed" || row.status === "opened");
        }
        const rows = await ioc.storageViewService.listSignalBacktest();
        return rows.filter((row) => row.status === "closed");
    }, [mode, ...deps]);

export default useStorageSignals;

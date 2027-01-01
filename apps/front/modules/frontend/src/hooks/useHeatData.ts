import type { HeatmapStatisticsModel } from "backtest-kit";

import ioc from "../lib";
import { useAsync } from "./useAsync";

/** `view/heat_data`: per-symbol statistics and portfolio totals */
export const useHeatData = (deps: unknown[] = []) =>
    useAsync<HeatmapStatisticsModel>(() => ioc.heatViewService.getStrategyHeatData(), deps);

export default useHeatData;

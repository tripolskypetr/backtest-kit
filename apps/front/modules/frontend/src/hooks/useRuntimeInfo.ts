import type { IRuntimeInfo } from "backtest-kit";

import ioc from "../lib";
import { useAsync } from "./useAsync";

/** `view/runtime_info`: symbol · when · currentPrice of the header pill, `backtest` badge of the sidebar */
export const useRuntimeInfo = (deps: unknown[] = []) =>
    useAsync<IRuntimeInfo>(() => ioc.runtimeViewService.getRuntimeInfo(), deps);

export default useRuntimeInfo;

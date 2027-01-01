import ioc from "../lib";
import type { StatusInfoModel } from "../model/StatusInfo.model";
import { useAsync } from "./useAsync";

/** `view/status_info`: strategy context of the sidebar, portfolio metrics of Home */
export const useStatusInfo = (deps: unknown[] = []) =>
    useAsync<StatusInfoModel>(() => ioc.statusViewService.getStatusInfo(), deps);

export default useStatusInfo;

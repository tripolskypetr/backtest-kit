import { useEffect, useState } from "react";

import ioc from "../lib";
import type { Mode } from "../lib/services/base/ModeService";

/** Backtest / Live of the header switch */
export const useMode = (): Mode => {
    const [mode, setMode] = useState<Mode>(ioc.modeService.mode);
    useEffect(() => ioc.modeService.modeSubject.subscribe(setMode), []);
    return mode;
};

export default useMode;

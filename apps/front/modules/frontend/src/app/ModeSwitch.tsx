import { useLocation } from "react-router-dom";

import ioc from "../lib";
import { t } from "../i18n";
import { useMode } from "./useMode";
import { Segments } from "../widgets/common/Segments";
import type { Mode } from "../lib/services/base/ModeService";

interface IModeSwitchProps {
    compact?: boolean;
}

/** The only Backtest / Live switch; `/dashboard/:mode` and `/report/:mode` follow it */
export const ModeSwitch = ({ compact = false }: IModeSwitchProps) => {
    const mode = useMode();
    const { pathname } = useLocation();

    const handleChange = (next: Mode) => {
        ioc.modeService.setMode(next);
        if (pathname.startsWith("/dashboard")) {
            ioc.routerService.replace(`/dashboard/${next}`);
        }
        if (pathname.startsWith("/report")) {
            ioc.routerService.replace(`/report/${next}`);
        }
    };

    return (
        <Segments<Mode>
            ariaLabel={t("Dataset")}
            compact={compact}
            value={mode}
            onChange={handleChange}
            items={[
                { key: "backtest", label: t("Backtest") },
                { key: "live", label: t("Live") },
            ]}
        />
    );
};

export default ModeSwitch;

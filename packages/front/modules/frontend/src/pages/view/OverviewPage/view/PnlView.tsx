import { Box } from "@mui/material";
import {
    ITabsOutletProps,
    useActualValue,
    useAsyncValue,
    useElementSize,
    useOnce,
} from "react-declarative";

import ioc from "../../../../lib";
import actionSubject from "../config/actionSubject";
import DailyPnlWidget from "../../../../widgets/DailyPnlWidget";
import getDailyPnl from "../../../../utils/getDailyPnl";

interface IPnlViewData {
    type: "backtest" | "live";
}

/** Fallback height before the container is measured */
const DEFAULT_HEIGHT = 420;

/**
 * Daily portfolio PNL of one mode: every closed position of the Storage is
 * grouped by the local day of its close and drawn as bars with a cumulative
 * line. Shares the Navigation of the overview page, so the breadcrumb
 * actions are handled here too.
 */
export const PnlView = ({
    data: { type },
    setLoading,
}: ITabsOutletProps<IPnlViewData>) => {
    const { elementRef, size } = useElementSize<HTMLDivElement>({
        closest: ".MuiContainer-root",
        compute: (size) => {
            size.height -= 150;
            return size;
        },
    });

    const [items, { execute }] = useAsyncValue(
        async () => {
            const signalList =
                type === "live"
                    ? await ioc.storageViewService.listSignalLive()
                    : await ioc.storageViewService.listSignalBacktest();
            return getDailyPnl(signalList);
        },
        {
            onLoadStart: () => setLoading(true),
            onLoadEnd: () => setLoading(false),
            deps: [type],
        },
    );

    const items$ = useActualValue(items);
    const type$ = useActualValue(type);

    useOnce(() =>
        actionSubject.subscribe((action) => {
            if (action === "update-now") {
                execute();
            }
            if (action === "download-action") {
                const blob = new Blob([JSON.stringify(items$.current ?? [], null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                ioc.layoutService.downloadFile(url, `daily_pnl_${type$.current}_${Date.now()}.json`);
            }
            if (action === "dashboard-action") {
                ioc.routerService.push(`/dashboard/${type$.current}`);
            }
            if (action === "logs-action") {
                ioc.routerService.push(`/logs`);
            }
            if (action === "back-action") {
                ioc.routerService.push(`/main`);
            }
        }),
    );

    return (
        <Box ref={elementRef} sx={{ width: "100%", pt: 1 }}>
            <DailyPnlWidget
                transparentPaper
                items={items ?? []}
                sx={{
                    width: "100%",
                    height: size.height > 0 ? size.height : DEFAULT_HEIGHT,
                }}
            />
        </Box>
    );
};

export default PnlView;

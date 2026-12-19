/* eslint-disable max-lines */
import { ISwitchItem, heavy } from "react-declarative";
import { createRedirect } from "../utils/createRedirect";
import getMainRoute from "../utils/getMainRoute";
import { ioc } from "../lib";
import str from "../utils/str";
import ErrorPage from "../pages/base/ErrorPage";
import { HourglassTop, ListAlt, LiveTv, ShowChart } from "@mui/icons-material";
import PinePage from "../pages/view/PinePage";
import { t } from "../i18n";

export interface IRouteItem extends ISwitchItem {
    noHeader?: boolean;
    tabs?: ITab[];
}

export interface ITab {
    path: string;
    label: string;
    description: string;
    icon?: React.ComponentType<any>;
    visible?: boolean;
    disabled?: boolean;
    isActive: (dto: {
        routeItem: IRouteItem;
        routeParams: Record<string, string>;
        pathname: string;
    }) => boolean;
    navigate: (dto: {
        routeItem: IRouteItem;
        routeParams: Record<string, string>;
        pathname: string;
    }) => void;
}

export const baseRoutes: IRouteItem[] = [
    {
        path: "/error_page",
        noHeader: true,
        element: ErrorPage,
    },
    {
        path: "/pine_page",
        noHeader: true,
        element: heavy(() => import("../pages/view/PinePage")),
    },
];

type TTabActiveFn = (view: string, dto: Parameters<ITab["isActive"]>[0]) => boolean;

/**
 * Header tabs of the overview page. `/overview` has no `:view` param and is the
 * signals list; `/overview/:view` picks the tab from the param.
 */
const createOverviewTabs = (isActive: TTabActiveFn): ITab[] => [
    {
        label: t("Signals"),
        description: str.newline(
            t("Closed trading signals grouped by symbol for Backtest and Live modes"),
            t("Each card shows position type, entry price, TP/SL levels, PNL amount and percent"),
        ),
        isActive: (dto) => isActive("signals", dto),
        icon: ListAlt,
        path: "/overview/signals",
        navigate: () => ioc.routerService.push("/overview/signals"),
    },
    {
        label: t("Daily PNL"),
        description: str.newline(
            t("Portfolio PNL per day built from every closed position."),
            t("Bars show the realized PNL of the day, the line shows the cumulative result; Backtest and Live are separate."),
        ),
        isActive: (dto) => isActive("pnl", dto),
        icon: ShowChart,
        path: "/overview/pnl",
        navigate: () => ioc.routerService.push("/overview/pnl"),
    },
];

const dashboardRoutes: IRouteItem[] = [
    {
        path: "/main",
        element: heavy(() => import("../pages/view/MainPage")),
    },
    {
        path: "/about",
        element: heavy(() => import("../pages/view/AboutPage")),
    },
    {
        path: "/about/setup",
        element: heavy(() => import("../pages/view/AboutPage")),
    },
    {
        path: "/overview",
        tabs: createOverviewTabs((view) => view === "signals"),
        element: heavy(() => import("../pages/view/OverviewPage")),
    },
    {
        path: "/overview/:view",
        tabs: createOverviewTabs((view, { routeParams }) => routeParams.view === view),
        element: heavy(() => import("../pages/view/OverviewPage")),
    },
    {
        path: "/dashboard",
        tabs: [
            {
                label: t("Backtest Measures"),
                description: str.newline(
                    t("KPI metrics computed from historical backtest simulation runs."),
                    t("Includes success rate, trade performance, daily trade counts, and revenue aggregated across all symbols."),
                ),
                isActive: () => true,
                icon: HourglassTop,
                path: "/dashboard/backtest",
                navigate: () => ioc.routerService.push("/dashboard/backtest"),
            },
            {
                label: t("Live Measures"),
                description: str.newline(
                    t("KPI metrics collected from real-time live trading activity."),
                    t("Tracks live success rate, trade performance, daily trade counts, and revenue aggregated across all symbols."),
                ),
                isActive: () => false,
                icon: LiveTv,
                path: "/dashboard/live",
                navigate: () => ioc.routerService.push("/dashboard/live"),
            }
        ],
        element: heavy(() => import("../pages/view/DashboardPage")),
    },
    {
        path: "/dashboard/:mode",
        tabs: [
            {
                label: t("Backtest Measures"),
                description: str.newline(
                    t("KPI metrics computed from historical backtest simulation runs."),
                    t("Includes success rate, trade performance, daily trade counts, and revenue aggregated across all symbols."),
                ),
                isActive: ({ routeParams }) => routeParams.mode === "backtest",
                icon: HourglassTop,
                path: "/dashboard/backtest",
                navigate: () => ioc.routerService.push("/dashboard/backtest"),
            },
            {
                label: t("Live Measures"),
                description: str.newline(
                    t("KPI metrics collected from real-time live trading activity."),
                    t("Tracks live success rate, trade performance, daily trade counts, and revenue aggregated across all symbols."),
                ),
                isActive: ({ routeParams }) => routeParams.mode === "live",
                icon: LiveTv,
                path: "/dashboard/live",
                navigate: () => ioc.routerService.push("/dashboard/live"),
            }
        ],
        element: heavy(() => import("../pages/view/DashboardPage")),
    },
    {
        path: "/notifications",
        element: heavy(() => import("../pages/view/NotificationPage")),
    },
    {
        path: "/logs",
        element: heavy(() => import("../pages/view/LogPage")),
    },
    {
        path: "/status",
        element: heavy(() => import("../pages/view/StatusPage")),
    },
    {
        path: "/status/:id",
        element: heavy(() => import("../pages/view/StatusPage")),
    },
    {
        path: "/status/:id/control",
        element: heavy(() => import("../pages/view/StatusPage")),
    },
    {
        path: "/report",
        element: heavy(() => import("../pages/view/ReportPage")),
    },
    {
        path: "/report/backtest",
        element: heavy(() => import("../pages/view/ReportPage")),
    },
    {
        path: "/report/live",
        element: heavy(() => import("../pages/view/ReportPage")),
    },
    {
        path: "/dump",
        element: heavy(() => import("../pages/view/DumpPage")),
    },
    {
        path: "/dump/:search",
        element: heavy(() => import("../pages/view/DumpPage")),
    },
    {
        path: "/heat",
        element: heavy(() => import("../pages/view/HeatPage")),
    },
    {
        path: "/heat/balance",
        element: heavy(() => import("../pages/view/HeatPage")),
    },
    {
        path: "/price_chart",
        element: heavy(() => import("../pages/view/PriceChartPage")),
    },
    {
        path: "/price_chart/:symbol",
        element: heavy(() => import("../pages/view/PriceChartPage")),
    },
    {
        path: "/price_chart/:symbol/:interval",
        element: heavy(() => import("../pages/view/PriceChartPage")),
    },
];

export const routes: IRouteItem[] = [
    {
        path: "/",
        element: createRedirect(async () => {
            ioc.routerService.push(await getMainRoute());
        }),
    },
    ...baseRoutes,
    ...dashboardRoutes,
];

export default routes;

import {
    IOutlet,
    ITabsStep,
    TabsView,
    History,
    useOnce,
} from "react-declarative";
import { useMemo } from "react";
import Navigation from "./components/Navigation";
import ListView from "./view/ListView";
import PnlView from "./view/PnlView";
import { createMemoryHistory } from "history";
import { Background } from "../../../components/common/Background";
import ioc from "../../../lib";
import { Container } from "@mui/material";
import { t } from "../../../i18n";

/**
 * Header tab of the overview page (the `:view` route param):
 * "signals" lists the closed positions, "pnl" draws the daily portfolio PNL.
 */
export type OverviewView = "signals" | "pnl";

const history = createMemoryHistory();

/** Inner (backtest / live) tab paths of the memory history */
const TAB_PATHS = ["/backtest", "/live"];

const hasMatch = (templates: string[], pathname: string) => {
    return templates.some((template) => template.includes(pathname));
};

/**
 * Both inner tabs render the same outlet; the header tab decides which one.
 */
const createRoutes = (view: OverviewView): IOutlet[] => {
    const element = view === "pnl" ? PnlView : ListView;
    return [
        {
            id: "backtest",
            element,
            isActive: (pathname) => hasMatch(["/backtest"], pathname),
        },
        {
            id: "live",
            element,
            isActive: (pathname) => hasMatch(["/live"], pathname),
        },
    ];
};

const tabs: ITabsStep[] = [
    {
        id: "backtest",
        label: t("Backtest"),
    },
    {
        id: "live",
        label: t("Live"),
    },
];

interface IOverviewPageProps {
    view?: OverviewView;
}

export const OverviewPage = ({
    view = "signals",
}: IOverviewPageProps) => {

    // The memory history outlives the component: switching the header tab
    // remounts the TabsView, and the selected inner tab must survive that
    useOnce(() => {
        if (!TAB_PATHS.includes(history.location.pathname)) {
            history.replace("/backtest");
        }
    });

    const routes = useMemo(() => createRoutes(view), [view]);

    const handleTabChange = (id: string, history: History) => {
        if (id === "backtest") {
            history.replace(`/backtest`);
        }
        if (id === "live") {
            history.replace(`/live`);
        }
    };

    return (
        <Container>
            <TabsView
                key={view}
                withScroll
                sx={{
                    height: "calc(100vh - 105px)",
                }}
                BeforePaper={Navigation}
                onLoadStart={() => ioc.layoutService.setAppbarLoader(true)}
                onLoadEnd={() => ioc.layoutService.setAppbarLoader(false)}
                routes={routes}
                tabs={tabs}
                history={history}
                initialData={() => ({
                    backtest: {
                        type: "backtest"
                    },
                    live: {
                        type: "live"
                    },
                })}
                onTabChange={handleTabChange}
            />
            <Background />
        </Container>
    );
};

export default OverviewPage;

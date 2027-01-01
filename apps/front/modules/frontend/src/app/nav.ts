import type { ComponentType } from "react";

import {
    ActivityIcon,
    BellIcon,
    CandlesIcon,
    FileIcon,
    FolderIcon,
    GridIcon,
    HomeIcon,
    InfoIcon,
    ListIcon,
    TerminalIcon,
    TrendIcon,
} from "./icons";

export interface INavItem {
    /** Path the item links to */
    path: string;
    /** Prefix the item is active for */
    prefix: string;
    label: string;
    icon: ComponentType<{ size?: number }>;
    /** Icon tint of the Home section card */
    tone: "accent" | "warn" | "profit";
    /** Section card description on Home */
    description: string;
    /** Shorter description of the mobile section card */
    descriptionMobile?: string;
}

export interface INavGroup {
    label: string;
    items: INavItem[];
}

/** Sidebar groups — the same sections as the old routes, without the script editor */
export const NAV_GROUPS: INavGroup[] = [
    {
        label: "Application",
        items: [
            {
                path: "/main",
                prefix: "/main",
                label: "Home",
                icon: HomeIcon,
                tone: "accent",
                description: "",
            },
            {
                path: "/overview/signals",
                prefix: "/overview",
                label: "Portfolio Overview",
                icon: ListIcon,
                tone: "accent",
                description: "Closed trading signals grouped by symbol, plus daily PNL",
                descriptionMobile: "Closed signals by symbol, plus daily PNL",
            },
            {
                path: "/dashboard",
                prefix: "/dashboard",
                label: "PNL Performance",
                icon: TrendIcon,
                tone: "accent",
                description: "Success rate, trade performance, daily trade counts and revenue",
                descriptionMobile: "Success rate, trades per day, revenue",
            },
            {
                path: "/logs",
                prefix: "/logs",
                label: "System Logs",
                icon: TerminalIcon,
                tone: "accent",
                description: "Filterable feed of the engine's runtime log",
            },
        ],
    },
    {
        label: "Live",
        items: [
            {
                path: "/notifications",
                prefix: "/notifications",
                label: "Notifications",
                icon: BellIcon,
                tone: "warn",
                description: "Opens, closes, schedules and errors of every signal",
            },
            {
                path: "/status",
                prefix: "/status",
                label: "Pending Status",
                icon: ActivityIcon,
                tone: "warn",
                description: "Active signals by strategy, DCA ladder, manual control",
            },
            {
                path: "/dump",
                prefix: "/dump",
                label: "Dump Explorer",
                icon: FolderIcon,
                tone: "warn",
                description: "Everything the engine wrote to disk, with preview",
            },
        ],
    },
    {
        label: "Other",
        items: [
            {
                path: "/report",
                prefix: "/report",
                label: "Markdown Reports",
                icon: FileIcon,
                tone: "profit",
                description: "Strategy, risk, partial, drawdown, schedule and performance reports",
                descriptionMobile: "Strategy, risk, partial, drawdown, schedule reports",
            },
            {
                path: "/price_chart",
                prefix: "/price_chart",
                label: "Price Charts",
                icon: CandlesIcon,
                tone: "profit",
                description: "Candles by symbol and interval with entry, TP and SL lines",
                descriptionMobile: "Candles by symbol and interval with entry, TP and SL",
            },
            {
                path: "/heat",
                prefix: "/heat",
                label: "Heatmap",
                icon: GridIcon,
                tone: "profit",
                description: "Win rate, profit factor and Sharpe per symbol, plus balance",
            },
        ],
    },
];

export const ABOUT_ITEM: INavItem = {
    path: "/about",
    prefix: "/about",
    label: "About & Setup",
    icon: InfoIcon,
    tone: "accent",
    description: "",
};

/** Section cards of Home: every sidebar item except Home itself */
export const SECTION_ITEMS: INavItem[] = NAV_GROUPS.flatMap((group) => group.items).filter(
    (item) => item.path !== "/main",
);

export const ALL_NAV_ITEMS: INavItem[] = [...NAV_GROUPS.flatMap((group) => group.items), ABOUT_ITEM];

export const isNavActive = (item: INavItem, pathname: string) =>
    pathname === item.prefix || pathname.startsWith(`${item.prefix}/`);

export const findNavItem = (pathname: string): INavItem | null =>
    ALL_NAV_ITEMS.find((item) => isNavActive(item, pathname)) || null;

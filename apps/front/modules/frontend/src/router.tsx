import { lazy } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";

import { Shell } from "./app/Shell";
import { ErrorPage } from "./pages/base/ErrorPage";

const MainPage = lazy(() => import("./pages/view/MainPage"));
const AboutPage = lazy(() => import("./pages/view/AboutPage"));
const OverviewPage = lazy(() => import("./pages/view/OverviewPage"));
const DashboardPage = lazy(() => import("./pages/view/DashboardPage"));
const NotificationPage = lazy(() => import("./pages/view/NotificationPage"));
const LogPage = lazy(() => import("./pages/view/LogPage"));
const StatusPage = lazy(() => import("./pages/view/StatusPage"));
const ReportPage = lazy(() => import("./pages/view/ReportPage"));
const DumpPage = lazy(() => import("./pages/view/DumpPage"));
const HeatPage = lazy(() => import("./pages/view/HeatPage"));
const PriceChartPage = lazy(() => import("./pages/view/PriceChartPage"));

/** The old routes without the script editor; `/` goes to `/main` */
export const router = createBrowserRouter([
    {
        path: "/error_page",
        element: <ErrorPage />,
    },
    {
        element: <Shell />,
        children: [
            { index: true, element: <Navigate to="/main" replace /> },
            { path: "/main", element: <MainPage /> },
            { path: "/about", element: <AboutPage /> },
            { path: "/about/setup", element: <AboutPage /> },
            { path: "/overview", element: <OverviewPage /> },
            { path: "/overview/:view", element: <OverviewPage /> },
            { path: "/dashboard", element: <DashboardPage /> },
            { path: "/dashboard/:mode", element: <DashboardPage /> },
            { path: "/notifications", element: <NotificationPage /> },
            { path: "/logs", element: <LogPage /> },
            { path: "/status", element: <StatusPage /> },
            { path: "/status/control", element: <StatusPage /> },
            { path: "/status/control/:symbol", element: <StatusPage /> },
            { path: "/status/:id", element: <StatusPage /> },
            { path: "/report", element: <ReportPage /> },
            { path: "/report/:mode", element: <ReportPage /> },
            { path: "/dump", element: <DumpPage /> },
            { path: "/dump/:search", element: <DumpPage /> },
            { path: "/heat", element: <HeatPage /> },
            { path: "/heat/balance", element: <HeatPage /> },
            { path: "/price_chart", element: <PriceChartPage /> },
            { path: "/price_chart/:symbol", element: <PriceChartPage /> },
            { path: "/price_chart/:symbol/:interval", element: <PriceChartPage /> },
            { path: "*", element: <Navigate to="/main" replace /> },
        ],
    },
]);

export default router;

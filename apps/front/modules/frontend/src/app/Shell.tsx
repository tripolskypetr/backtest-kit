import { Suspense, useCallback, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";

import ioc from "../lib";
import { useIsMobile } from "./useIsMobile";
import { CrumbsProvider } from "./crumbs";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { MobileAppBar } from "./MobileAppBar";
import { BottomNav } from "./BottomNav";
import { MobileDrawer } from "./MobileDrawer";
import { NotificationsOverlay } from "./NotificationsOverlay";
import { AlertToast } from "./AlertToast";
import { ModalHost } from "../modals/ModalHost";
import { Spinner } from "../widgets/common/Spinner";
import "./shell.css";

const MODE_ROUTE = /^\/(dashboard|report)\/(backtest|live)(\/|$)/;

/** Application shell: sidebar + header on desktop, app bar + bottom nav + drawer on mobile */
export const Shell = () => {
    const isMobile = useIsMobile();
    const { pathname } = useLocation();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [bellOpen, setBellOpen] = useState(false);

    // `/dashboard/:mode` and `/report/:mode` opened directly set the header switch
    useEffect(() => {
        const match = pathname.match(MODE_ROUTE);
        if (match) {
            ioc.modeService.setMode(match[2] as "backtest" | "live");
        }
    }, [pathname]);

    useEffect(() => {
        setDrawerOpen(false);
        setBellOpen(false);
        window.scrollTo(0, 0);
    }, [pathname]);

    const closeDrawer = useCallback(() => setDrawerOpen(false), []);
    const closeBell = useCallback(() => setBellOpen(false), []);

    const outlet = (
        <Suspense fallback={<Spinner fill />}>
            <Outlet />
        </Suspense>
    );

    return (
        <CrumbsProvider>
            {isMobile ? (
                <div className="shell-mobile">
                    <MobileAppBar onMenu={() => setDrawerOpen(true)} onBell={() => setBellOpen(true)} />
                    <main className="shell-main">{outlet}</main>
                    <BottomNav onMenu={() => setDrawerOpen(true)} />
                    <MobileDrawer open={drawerOpen} onClose={closeDrawer} />
                </div>
            ) : (
                <div className="shell">
                    <Sidebar />
                    <div className="shell-content">
                        <Header onBell={() => setBellOpen(true)} />
                        <main className="shell-main">{outlet}</main>
                    </div>
                </div>
            )}
            <NotificationsOverlay open={bellOpen} onClose={closeBell} />
            <ModalHost />
            <AlertToast />
        </CrumbsProvider>
    );
};

export default Shell;

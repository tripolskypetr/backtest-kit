import { useLocation } from "react-router-dom";

import { t } from "../i18n";
import { AppLink } from "./AppLink";
import { ActivityIcon, BellIcon, HomeIcon, ListIcon, MenuIcon } from "./icons";

interface IBottomNavProps {
    onMenu: () => void;
}

const isActive = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Mobile bottom panel, 64px: Home · Overview · Status · Alerts · Menu */
export const BottomNav = ({ onMenu }: IBottomNavProps) => {
    const { pathname } = useLocation();
    return (
        <nav className="bnav bnav-fixed" aria-label={t("Sections")}>
            <AppLink to="/main" className={isActive(pathname, "/main") ? "on" : undefined}>
                <HomeIcon size={22} />
                {t("Home")}
            </AppLink>
            <AppLink to="/overview/signals" className={isActive(pathname, "/overview") ? "on" : undefined}>
                <ListIcon size={22} />
                {t("Overview")}
            </AppLink>
            <AppLink to="/status" className={isActive(pathname, "/status") ? "on" : undefined}>
                <ActivityIcon size={22} />
                {t("Status")}
            </AppLink>
            <AppLink to="/notifications" className={isActive(pathname, "/notifications") ? "on" : undefined}>
                <BellIcon size={22} />
                {t("Alerts")}
            </AppLink>
            <button type="button" onClick={onMenu}>
                <MenuIcon size={22} />
                {t("Menu")}
            </button>
        </nav>
    );
};

export default BottomNav;

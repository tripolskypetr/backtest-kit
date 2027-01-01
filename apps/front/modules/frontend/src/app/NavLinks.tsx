import { useLocation } from "react-router-dom";

import { t } from "../i18n";
import { AppLink } from "./AppLink";
import { NAV_GROUPS, ABOUT_ITEM, isNavActive, type INavItem } from "./nav";

interface INavLinksProps {
    onNavigate?: () => void;
}

const NavEntry = ({ item, onNavigate }: { item: INavItem; onNavigate?: () => void }) => {
    const { pathname } = useLocation();
    const Icon = item.icon;
    return (
        <AppLink to={item.path} className={isNavActive(item, pathname) ? "on" : undefined} onClick={onNavigate}>
            <Icon />
            {t(item.label)}
        </AppLink>
    );
};

/** Application / Live / Other groups of the sidebar and the mobile drawer */
export const NavLinks = ({ onNavigate }: INavLinksProps) => (
    <div className="nav">
        {NAV_GROUPS.map((group, index) => (
            <div key={group.label} className="nav" style={{ display: "contents" }}>
                <span className={`nav-group${index === 0 ? " first" : ""}`}>{t(group.label)}</span>
                {group.items.map((item) => (
                    <NavEntry key={item.path} item={item} onNavigate={onNavigate} />
                ))}
            </div>
        ))}
    </div>
);

export const AboutLink = ({ onNavigate }: INavLinksProps) => (
    <div className="nav">
        <NavEntry item={ABOUT_ITEM} onNavigate={onNavigate} />
    </div>
);

export default NavLinks;

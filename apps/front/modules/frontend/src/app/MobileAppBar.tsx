import { useLocation } from "react-router-dom";

import { t } from "../i18n";
import { useCrumbs } from "./crumbs";
import { findNavItem } from "./nav";
import { ModeSwitch } from "./ModeSwitch";
import { RuntimePill } from "./RuntimePill";
import { MoreMenu } from "./MoreMenu";
import { IconButton } from "../widgets/common/IconButton";
import { BellIcon, MenuIcon } from "./icons";

interface IMobileAppBarProps {
    onMenu: () => void;
    onBell: () => void;
}

/** Mobile app bar, 56px, plus the Backtest | Live row with the runtime pill */
export const MobileAppBar = ({ onMenu, onBell }: IMobileAppBarProps) => {
    const { pathname } = useLocation();
    const page = useCrumbs();
    const fallback = t(findNavItem(pathname)?.label || "Main");
    const title = page?.title || fallback;
    const crumbs = page?.crumbs?.length ? page.crumbs.slice(0, -1) : [];

    return (
        <header className="appbar">
            <div style={{ display: "flex", alignItems: "center", gap: 4, height: 56, padding: "0 8px" }}>
                <IconButton label={t("Menu")} ghost onClick={onMenu}>
                    <MenuIcon />
                </IconButton>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", lineHeight: 1.2, gap: 1, paddingLeft: 4 }}>
                    <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {title}
                    </span>
                    <span className="mono" style={{ fontSize: 11, color: "var(--text-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {crumbs.length ? crumbs.join(" / ") : t("Main")}
                    </span>
                </span>
                <IconButton label={t("Notifications")} ghost onClick={onBell}>
                    <BellIcon />
                </IconButton>
                <MoreMenu ghost withFullscreen />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px 10px", overflowX: "auto", scrollbarWidth: "none" }}>
                <ModeSwitch compact />
                <RuntimePill compact />
            </div>
        </header>
    );
};

export default MobileAppBar;

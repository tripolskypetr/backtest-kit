import { Fragment } from "react";
import { useLocation } from "react-router-dom";

import { t } from "../i18n";
import { useCrumbs } from "./crumbs";
import { findNavItem } from "./nav";
import { ModeSwitch } from "./ModeSwitch";
import { RuntimePill } from "./RuntimePill";
import { LocaleMenu } from "./LocaleMenu";
import { MoreMenu } from "./MoreMenu";
import { IconButton } from "../widgets/common/IconButton";
import { BellIcon, FullscreenIcon } from "./icons";
import { toggleFullscreen } from "./fullscreen";

interface IHeaderProps {
    onBell: () => void;
}

/** Desktop header, 64px: breadcrumbs, Backtest | Live, runtime pill, bell, language, fullscreen, more */
export const Header = ({ onBell }: IHeaderProps) => {
    const { pathname } = useLocation();
    const page = useCrumbs();
    const crumbs = page?.crumbs || [t(findNavItem(pathname)?.label || "Main")];

    return (
        <header className="header">
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-3)", flex: "1 1 160px", minWidth: 0, overflow: "hidden", whiteSpace: "nowrap" }}>
                {crumbs.map((crumb, index) => (
                    <Fragment key={`${index}-${crumb}`}>
                        {index > 0 && <span>/</span>}
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", ...(index === crumbs.length - 1 ? { color: "var(--text)", fontWeight: 600 } : {}) }}>
                            {crumb}
                        </span>
                    </Fragment>
                ))}
            </div>
            <ModeSwitch />
            <RuntimePill />
            <div style={{ display: "flex", gap: 8 }}>
                <IconButton label={t("Notifications")} onClick={onBell}>
                    <BellIcon />
                </IconButton>
                <LocaleMenu />
                <IconButton label={t("Fullscreen")} onClick={() => void toggleFullscreen()}>
                    <FullscreenIcon />
                </IconButton>
                <MoreMenu />
            </div>
        </header>
    );
};

export default Header;

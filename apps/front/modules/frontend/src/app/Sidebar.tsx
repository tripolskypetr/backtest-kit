import { t } from "../i18n";
import { CC_PACKAGE_NAME, CC_PACKAGE_VERSION } from "../config/params";
import { AppLink } from "./AppLink";
import { NavLinks, AboutLink } from "./NavLinks";
import { EngineContext } from "./EngineContext";

/** Desktop sidebar, 232px: logo, groups, engine context, About & Setup */
export const Sidebar = () => (
    <nav aria-label={t("Sections")} className="sidebar">
        <AppLink to="/main" className="brand">
            <img src="/logo/logo.png" alt="" width={34} height={34} style={{ borderRadius: 9 }} />
            <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "-0.01em" }}>{t("Backtest Kit")}</span>
                <span className="mono" style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 3, whiteSpace: "nowrap" }}>
                    {CC_PACKAGE_NAME} {CC_PACKAGE_VERSION}
                </span>
            </span>
        </AppLink>
        <NavLinks />
        <div style={{ flex: 1 }} />
        <EngineContext />
        <AboutLink />
    </nav>
);

export default Sidebar;

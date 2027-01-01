import { useEffect } from "react";

import { t } from "../i18n";
import { CC_PACKAGE_NAME, CC_PACKAGE_VERSION } from "../config/params";
import { IconButton } from "../widgets/common/IconButton";
import { CloseIcon } from "./icons";
import { NavLinks, AboutLink } from "./NavLinks";
import { EngineContext } from "./EngineContext";

interface IMobileDrawerProps {
    open: boolean;
    onClose: () => void;
}

/** Mobile navigation drawer, 300px from the left: same groups as the sidebar */
export const MobileDrawer = ({ open, onClose }: IMobileDrawerProps) => {
    useEffect(() => {
        if (!open) {
            return;
        }
        const handler = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [open, onClose]);

    if (!open) {
        return null;
    }

    return (
        <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", zIndex: 70 }} onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={t("Menu")}
                onClick={(event) => event.stopPropagation()}
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    bottom: 0,
                    width: 300,
                    maxWidth: "85vw",
                    display: "flex",
                    flexDirection: "column",
                    background: "var(--panel-2)",
                    borderRight: "1px solid var(--border-nav)",
                    boxShadow: "24px 0 80px rgba(0, 0, 0, 0.5)",
                    padding: "12px 12px 18px",
                    gap: 8,
                    overflowY: "auto",
                }}
            >
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 4px 4px 6px" }}>
                    <img src="/logo/logo.png" alt="" width={34} height={34} style={{ borderRadius: 9 }} />
                    <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, flex: 1 }}>
                        <span style={{ fontWeight: 700, fontSize: 15 }}>{t("Backtest Kit")}</span>
                        <span className="mono" style={{ fontSize: 10.5, color: "var(--text-3)", marginTop: 3, whiteSpace: "nowrap" }}>
                            {CC_PACKAGE_NAME} {CC_PACKAGE_VERSION}
                        </span>
                    </span>
                    <IconButton label={t("Close menu")} ghost onClick={onClose}>
                        <CloseIcon />
                    </IconButton>
                </div>
                <NavLinks onNavigate={onClose} />
                <div style={{ flex: 1 }} />
                <EngineContext />
                <AboutLink onNavigate={onClose} />
            </div>
        </div>
    );
};

export default MobileDrawer;

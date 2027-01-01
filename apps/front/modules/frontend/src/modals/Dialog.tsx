import type { ReactNode } from "react";
import { useEffect } from "react";

import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { IconButton } from "../widgets/common/IconButton";
import { CloseIcon } from "../app/icons";

interface IDialogProps {
    title: string;
    /** 440–620 on desktop; full width on mobile */
    width?: number;
    onClose: () => void;
    /** Buttons of the footer (right-aligned on desktop, full width on mobile) */
    actions?: ReactNode;
    children: ReactNode;
}

/** Small centred dialog: title, body, buttons */
export const Dialog = ({ title, width = 440, onClose, actions, children }: IDialogProps) => {
    const isMobile = useIsMobile();

    useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [onClose]);

    return (
        <div
            style={{ position: "fixed", inset: 0, background: "var(--overlay)", zIndex: 55, display: "flex", justifyContent: "center", alignItems: "flex-start", padding: isMobile ? "140px 16px" : "200px 24px", overflowY: "auto" }}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onClick={(event) => event.stopPropagation()}
                style={{ width: "100%", maxWidth: isMobile ? undefined : width, display: "flex", flexDirection: "column", background: "var(--panel-2)", border: "1px solid var(--border-3)", borderRadius: 14, boxShadow: "0 24px 80px rgba(0, 0, 0, 0.6)", overflow: "hidden" }}
            >
                {isMobile ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 8px 0 18px" }}>
                        <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>{title}</span>
                        <IconButton label={t("Close")} ghost onClick={onClose}>
                            <CloseIcon />
                        </IconButton>
                    </div>
                ) : (
                    <div style={{ padding: "18px 20px 0", fontSize: 16, fontWeight: 700 }}>{title}</div>
                )}
                <div style={{ padding: isMobile ? "10px 18px" : "14px 20px", display: "flex", flexDirection: "column", gap: isMobile ? 12 : 14 }}>{children}</div>
                {actions && (
                    <div style={{ display: "flex", gap: 8, padding: isMobile ? "10px 18px 18px" : "12px 20px 18px", justifyContent: "flex-end" }}>{actions}</div>
                )}
            </div>
        </div>
    );
};

export default Dialog;

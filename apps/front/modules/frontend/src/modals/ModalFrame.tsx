import type { ReactNode } from "react";
import { useEffect } from "react";

import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { IconButton } from "../widgets/common/IconButton";
import { BackIcon, CloseIcon } from "../app/icons";
import "./ModalFrame.css";

export interface IModalFrameProps {
    title: ReactNode;
    /** Mono line under the title */
    subtitle?: ReactNode;
    /** Icon tile between Back and the title */
    icon?: ReactNode;
    /** Chips after the title (desktop) or on their own row under the header (mobile) */
    chips?: ReactNode;
    /** Icon buttons before the menu; desktop only, the mobile sheet keeps just the menu and Close */
    actions?: ReactNode;
    /** Actions menu, shown on every screen size */
    menu?: ReactNode;
    /** Tab row under the header */
    tabs?: ReactNode;
    /** Back arrow: returns to the previous modal, or closes the only one */
    onBack?: () => void;
    onClose: () => void;
    children: ReactNode;
    /** Narrow dialog (440–620) instead of the 1200 frame */
    width?: number;
    /** Body without the default padding (charts, markdown) */
    flush?: boolean;
    ariaLabel?: string;
}

/**
 * Modal chrome: 1200 × (100vh − 80) dialog on desktop, full-screen sheet on
 * mobile. Header: Back, icon, title + mono subtitle, chips, actions, menu, Close
 * (the sheet moves the chips under the header and keeps only the menu); then the
 * tab row and a scrollable body.
 */
export const ModalFrame = ({
    title,
    subtitle,
    icon,
    chips,
    actions,
    menu,
    tabs,
    onBack,
    onClose,
    children,
    width,
    flush = false,
    ariaLabel,
}: IModalFrameProps) => {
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

    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = previous;
        };
    }, []);

    const dialog = (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel || (typeof title === "string" ? title : undefined)}
            className={`modal${isMobile ? " sheet" : ""}${width ? " narrow" : ""}`}
            style={width && !isMobile ? { maxWidth: width, height: "auto", maxHeight: "calc(100vh - 80px)" } : undefined}
            onClick={(event) => event.stopPropagation()}
        >
            <div className="modal-head">
                {onBack && (
                    <IconButton label={t("Back")} onClick={onBack} ghost={isMobile}>
                        <BackIcon />
                    </IconButton>
                )}
                {icon}
                <span className="modal-title">
                    <span className="modal-title-text">{title}</span>
                    {subtitle && <span className="mono modal-subtitle">{subtitle}</span>}
                </span>
                {!isMobile && chips}
                <span style={{ flex: 1 }} />
                {!isMobile && actions}
                {menu}
                <IconButton label={t("Close")} onClick={onClose} ghost={isMobile}>
                    <CloseIcon />
                </IconButton>
            </div>
            {isMobile && chips && <div className="modal-chips">{chips}</div>}
            {tabs}
            <div className={`modal-body${flush ? " flush" : ""}`}>{children}</div>
        </div>
    );

    return (
        <div className="modal-overlay" onClick={onClose}>
            {dialog}
        </div>
    );
};

export default ModalFrame;

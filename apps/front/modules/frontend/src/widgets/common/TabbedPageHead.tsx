import type { ReactNode } from "react";

import { useIsMobile } from "../../app/useIsMobile";

interface ITabbedPageHeadProps {
    title: ReactNode;
    subtitle?: ReactNode;
    /** Tab row (desktop: between title and actions, mobile: above everything) */
    tabs: ReactNode;
    actions?: ReactNode;
}

/**
 * Page header with tabs: desktop keeps h1, tabs and actions on one underlined
 * row; mobile puts the tab strip first, then the subtitle and full-width buttons.
 */
export const TabbedPageHead = ({ title, subtitle, tabs, actions }: ITabbedPageHeadProps) => {
    const isMobile = useIsMobile();
    if (isMobile) {
        return (
            <>
                {tabs}
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {subtitle && <span style={{ fontSize: 12.5, color: "var(--text-2)", lineHeight: 1.45 }}>{subtitle}</span>}
                    {actions && <div style={{ display: "flex", gap: 8 }}>{actions}</div>}
                </div>
            </>
        );
    }
    return (
        <div style={{ display: "flex", alignItems: "flex-end", flexWrap: "wrap", gap: 16, borderBottom: "1px solid var(--border-nav)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 320px", minWidth: 0, paddingBottom: 12 }}>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2 }}>{title}</h1>
                {subtitle && <span style={{ fontSize: 12.5, color: "var(--text-2)" }}>{subtitle}</span>}
            </div>
            {tabs}
            {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingBottom: 12, marginLeft: "auto" }}>{actions}</div>}
        </div>
    );
};

export default TabbedPageHead;

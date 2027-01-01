import type { ReactNode } from "react";

interface IPageHeadProps {
    title: ReactNode;
    /** Chips and counters under the title */
    subtitle?: ReactNode;
    /** Page tabs / buttons on the right */
    actions?: ReactNode;
}

/** h1 + subtitle row on the left, actions on the right (wraps on mobile) */
export const PageHead = ({ title, subtitle, actions }: IPageHeadProps) => (
    <div className="page-head">
        <div className="page-title">
            <h1>{title}</h1>
            {subtitle && <div className="page-sub">{subtitle}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
    </div>
);

export default PageHead;

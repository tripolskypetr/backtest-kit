import type { ReactNode } from "react";

export interface ITab<K extends string = string> {
    key: K;
    label: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
}

interface ITabBarProps<K extends string> {
    tabs: ITab<K>[];
    value: K;
    onChange: (key: K) => void;
    /** Padding of each tab, 4 on pages, 10 in modals */
    padding?: number;
    style?: React.CSSProperties;
}

/** Underlined tabs, 44px, horizontally scrollable when they do not fit */
export const TabBar = <K extends string>({ tabs, value, onChange, padding, style }: ITabBarProps<K>) => (
    <div className="tabs" role="tablist" style={style}>
        {tabs.map((tab) => (
            <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={tab.key === value}
                className={`tab${tab.key === value ? " on" : ""}`}
                style={padding != null ? { padding: `0 ${padding}px` } : undefined}
                disabled={tab.disabled}
                onClick={() => onChange(tab.key)}
            >
                {tab.icon}
                {tab.label}
            </button>
        ))}
    </div>
);

export default TabBar;

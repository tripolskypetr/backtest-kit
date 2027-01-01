import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const Base = ({ size = 18, children, ...props }: IconProps) => (
    <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
    >
        {children}
    </svg>
);

/* Navigation */
export const HomeIcon = (p: IconProps) => (
    <Base {...p}>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </Base>
);
export const ListIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M4 6h16M4 12h16M4 18h10" />
    </Base>
);
export const TrendIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M3 17l5-6 4 4 5-7 4 3" />
    </Base>
);
export const TerminalIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M4 17l6-5-6-5M12 19h8" />
    </Base>
);
export const BellIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M6 16v-5a6 6 0 0112 0v5l2 2H4l2-2zM10 20a2 2 0 004 0" />
    </Base>
);
export const ActivityIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M3 12h4l3-8 4 16 3-8h4" />
    </Base>
);
export const FolderIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    </Base>
);
export const FileIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6" />
    </Base>
);
export const CandlesIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M7 4v3M7 13v7M5 7h4v6H5zM17 3v5M17 16v5M15 8h4v8h-4z" />
    </Base>
);
export const GridIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18" />
    </Base>
);
export const InfoIcon = (p: IconProps) => (
    <Base {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
    </Base>
);

/* Controls */
export const MenuIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M4 7h16M4 12h16M4 17h16" />
    </Base>
);
export const CloseIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M6 6l12 12M18 6L6 18" />
    </Base>
);
/** Leaving a position: an arrow out of the door, unlike the dismiss cross */
export const ExitIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4M16 16l4-4-4-4M20 12H9" />
    </Base>
);
export const BackIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M15 6l-6 6 6 6" />
    </Base>
);
export const ChevronRightIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M9 6l6 6-6 6" />
    </Base>
);
export const ChevronDownIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M6 9l6 6 6-6" />
    </Base>
);
export const CopyIcon = (p: IconProps) => (
    <Base {...p}>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V5h10" />
    </Base>
);
export const DownloadIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 4v11M7 10l5 5 5-5M4 19h16" />
    </Base>
);
export const RefreshIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M20 12a8 8 0 11-2.3-5.7M20 4v5h-5" />
    </Base>
);
export const PrintIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M6 9V3h12v6M6 17H4v-6h16v6h-2M6 14h12v7H6z" />
    </Base>
);
export const SearchIcon = (p: IconProps) => (
    <Base {...p}>
        <circle cx="11" cy="11" r="6" />
        <path d="M20 20l-4.5-4.5" />
    </Base>
);
export const MoreIcon = (p: IconProps) => (
    <Base {...p} fill="currentColor" stroke="none">
        <circle cx="12" cy="5" r="1.6" />
        <circle cx="12" cy="12" r="1.6" />
        <circle cx="12" cy="19" r="1.6" />
    </Base>
);
export const GlobeIcon = (p: IconProps) => (
    <Base {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18" />
    </Base>
);
export const FullscreenIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </Base>
);
export const PlayIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M7 5l12 7-12 7z" />
    </Base>
);
export const PauseIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M8 5v14M16 5v14" />
    </Base>
);
export const DollarIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 3v18M16 7.5A3.5 3.5 0 0012.5 5h-1a3.5 3.5 0 000 7h1a3.5 3.5 0 010 7h-1A3.5 3.5 0 018 16.5" />
    </Base>
);
export const CheckIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M5 12l5 5L20 7" />
    </Base>
);
export const WarningIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 3l10 18H2zM12 10v4M12 18h.01" />
    </Base>
);
export const ClockIcon = (p: IconProps) => (
    <Base {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
    </Base>
);
export const ArrowUpIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 19V5M5 12l7-7 7 7" />
    </Base>
);
export const ArrowDownIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 5v14M5 12l7 7 7-7" />
    </Base>
);
export const ExternalIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1h5" />
    </Base>
);
export const SlidersIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
        <circle cx="16" cy="6" r="2" />
        <circle cx="10" cy="12" r="2" />
        <circle cx="18" cy="18" r="2" />
    </Base>
);
export const LinkIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />
    </Base>
);
export const ImageIcon = (p: IconProps) => (
    <Base {...p}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="10" r="1.5" />
        <path d="M21 16l-5-5-8 8" />
    </Base>
);
export const TableIcon = (p: IconProps) => (
    <Base {...p}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M3 10h18M9 4v16" />
    </Base>
);
export const CodeIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14" />
    </Base>
);
export const LayersIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />
    </Base>
);
export const TargetIcon = (p: IconProps) => (
    <Base {...p}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2" />
    </Base>
);
export const ShieldIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
    </Base>
);
export const ScissorsIcon = (p: IconProps) => (
    <Base {...p}>
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <path d="M20 4L8.5 15.5M8.5 8.5L20 20" />
    </Base>
);
export const RepeatIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M17 2l4 4-4 4M3 11V9a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 01-4 4H3" />
    </Base>
);
export const MinusIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M5 12h14" />
    </Base>
);
export const PlusIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M12 5v14M5 12h14" />
    </Base>
);
export const CalendarIcon = (p: IconProps) => (
    <Base {...p}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
    </Base>
);
export const ChartBarIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </Base>
);
export const WalletIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M3 7a2 2 0 012-2h13a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM16 12h4" />
        <circle cx="16" cy="12" r="1" />
    </Base>
);
export const FolderOpenIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v1H6l-3 9z" />
    </Base>
);
export const FileTextIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
    </Base>
);
export const BracesIcon = (p: IconProps) => (
    <Base {...p}>
        <path d="M8 4H7a2 2 0 00-2 2v4a2 2 0 01-2 2 2 2 0 012 2v4a2 2 0 002 2h1M16 4h1a2 2 0 012 2v4a2 2 0 002 2 2 2 0 00-2 2v4a2 2 0 01-2 2h-1" />
    </Base>
);

import type { ReactNode } from "react";

export type ChipTone = "long" | "short" | "profit" | "loss" | "warn" | "accent" | "muted";

interface IChipProps {
    tone?: ChipTone;
    mono?: boolean;
    children: ReactNode;
    title?: string;
}

/** Small status chip: position, close reason, notification type, log level, run status */
export const Chip = ({ tone = "muted", mono = false, children, title }: IChipProps) => (
    <span className={`chip${tone === "muted" ? "" : ` ${tone}`}${mono ? " mono" : ""}`} title={title}>
        {children}
    </span>
);

export const positionTone = (position: string | null | undefined): ChipTone =>
    position === "long" ? "long" : position === "short" ? "short" : "muted";

export const pnlTone = (value: number | null | undefined): ChipTone =>
    value == null || value === 0 ? "muted" : value > 0 ? "profit" : "loss";

export const closeReasonTone = (reason: string | null | undefined): ChipTone => {
    if (reason === "take_profit") {
        return "profit";
    }
    if (reason === "stop_loss") {
        return "loss";
    }
    return "muted";
};

export default Chip;

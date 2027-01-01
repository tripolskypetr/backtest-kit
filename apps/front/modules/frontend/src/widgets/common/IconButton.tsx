import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

interface IIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    label: string;
    children: ReactNode;
    /** Transparent variant of the mobile app bar */
    ghost?: boolean;
    small?: boolean;
}

/** Square 44px icon button (`.ib`); forwards the ref so it can anchor a Mantine Menu */
export const IconButton = forwardRef<HTMLButtonElement, IIconButtonProps>(
    ({ label, children, ghost = false, small = false, className, ...props }, ref) => (
        <button
            ref={ref}
            type="button"
            aria-label={label}
            title={label}
            className={`ib${ghost ? " g" : ""}${small ? " sm" : ""}${className ? ` ${className}` : ""}`}
            {...props}
        >
            {children}
        </button>
    ),
);

IconButton.displayName = "IconButton";

export default IconButton;

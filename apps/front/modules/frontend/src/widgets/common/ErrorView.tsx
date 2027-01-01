import { t } from "../../i18n";
import { RefreshIcon } from "../../app/icons";

interface IErrorViewProps {
    error: Error;
    onRetry?: () => void;
}

/** Inline failure of a data load with a retry button */
export const ErrorView = ({ error, onRetry }: IErrorViewProps) => (
    <div className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
        <span style={{ fontWeight: 600 }}>{t("Failed to load")}</span>
        <span className="mono muted" style={{ fontSize: 12, wordBreak: "break-word" }}>{error.message}</span>
        {onRetry && (
            <button className="btn" type="button" onClick={onRetry}>
                <RefreshIcon />
                {t("Retry")}
            </button>
        )}
    </div>
);

export default ErrorView;
